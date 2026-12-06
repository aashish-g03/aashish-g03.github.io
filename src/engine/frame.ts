// The frame coordinator (§9.3): one passive scroll listener and one rAF for every per-frame module. Each frame runs a
// running glide's step, then every registered read (from `scrollY` and the cached layout model), then every write.
// It is the one scroll handler: it hands the composer machine every scroll as `{t:'scroll', dy, own}`, the page's own
// (`scrollOwn`, `glide`) flagged at the write that made it. It keeps the visitor's speed (§7.4.3), the fast window
// (§7.4.4.2) and the touch window (§7.4.4.9). Its numbers are the mockup's (frameScroll, glideTo; chat-mockup.html
// :1487–1530) and `lines.ts`.
import { bezier } from '@/lib/bezier';
import { BIG_FRAME, BURST, QUICK, QUICK_MIN, QUICK_RESET, QUICK_WINDOW, TOUCH_TAIL } from './lines';
import { failed, guard, type Dispose, type Mount } from './module';
import { has, use } from './services';

/** What every read gets: the scroll position, its change since the last frame, the frame's time and H. */
export type FrameIn = { y: number; dy: number; t: number; H: number; own: boolean };
/** `name` is the failure guard's name: a read or write that throws takes the hard-failure path under it. */
type Reg = { name?: string; read?(f: FrameIn): void; write?(): void };

/** The fast window (§7.4.4.2): this long after a burst or a big frame (Appendix B "fast window"). */
const FAST_HOLD = 220;
/** A burst is measured over at least this much of the ~120 ms speed window (the mockup's `vel`). */
const BURST_MIN = 40;
const BURST_WINDOW = 120;
/** `--ease` (§6.3), the glide's curve (the mockup's EZ). */
const EASE = bezier(0.16, 1, 0.3, 1);
/** Keys that scroll the page: a visitor pressing one cancels a glide. */
const SCROLL_KEYS = /^(PageDown|PageUp|ArrowDown|ArrowUp|Home|End| )$/;

const regs = new Set<Reg>();
let on = false;
let raf = 0;
/** `scrollY` as this coordinator last accounted for it: own writes move it, so their scroll events carry dy 0. */
let lastY = 0;
/** `scrollY` at the last frame, for FrameIn.dy. */
let frameY = 0;
/** The page's own scroll so far: positions minus this are the visitor's own. */
let selfY = 0;
/** The visitor's move since the last frame (for the big-frame check), and whether any came at all. */
let visitorDy = 0;
let visitorMoved = false;
let lastInput = -1e9;
let fastT = -1e9;
/** Speed samples, `[event time, scrollY − selfY]`: the quick window (~150 ms) and the burst window (~120 ms). */
let qv: [number, number][] = [];
let bv: [number, number][] = [];

// ---- glides ----
type Glide = { y0: number; to: number | (() => number); ms: number; t0: number; done: () => void };
/** A glide's target now: a function is resolved at each step, so a target that moves under the glide is met. */
const targetOf = (g: { to: number | (() => number) }) => (typeof g.to === 'function' ? g.to() : g.to);
let gliding: Glide | null = null;

// ---- the touch window ----
let touching = false;
/** This touch has fired touch events (not only pointer events): touchend, not pointerup, ends it. */
let sawTouch = false;
let touchScrolled = false;
let tail: ReturnType<typeof setTimeout> | 0 = 0;
let queued: (() => void)[] = [];
/** Work run at the top of the next frame, before every read (a layout refresh): see `beforeReads`. */
let pre: (() => void)[] = [];
/** Every glide promise not yet resolved, queued ones included: dispose resolves them. */
const pendingGlides = new Set<() => void>();

const now = () => performance.now();
const maxY = () => Math.max(0, document.documentElement.scrollHeight - innerHeight);
const clampY = (y: number) => Math.min(maxY(), Math.max(0, Math.round(y)));

function resetSpeed() {
  qv = [];
  bv = [];
}

/** Hands the machine one scroll (checkpoint 6). Before the machine exists, or after a failure, nothing listens. */
function toMachine(dy: number, own: boolean) {
  if (dy && has('machine')) use('machine').dispatch({ t: 'scroll', dy, own });
}

function schedule() {
  if (on && !raf && !failed()) raf = requestAnimationFrame(tick);
}

/** One write of the page's own: the actual move (a scroll clamped at the page end moves less) is the page's, not the visitor's. */
function writeOwn(y: number) {
  const y0 = scrollY;
  scrollTo(0, y);
  const dy = scrollY - y0;
  if (!dy) return;
  lastY += dy;
  selfY += dy;
  toMachine(dy, true);
}

// ---- the frame ----
function tick(t: number) {
  raf = 0;
  if (failed()) return;
  // Pending layout refreshes first, while layout is still clean from the last paint: nothing has written yet.
  const first = pre;
  pre = [];
  for (const fn of first) {
    if (failed()) return;
    guard('layout', fn);
  }
  // A glide's step is this frame's first write, so every read sees where it moved the page.
  const g = gliding;
  if (g) {
    // Reduced motion turned on mid-glide: its end, this frame (plan "Live motion policy").
    const k = has('motion') && use('motion').reduced() ? 1 : Math.min(1, (now() - g.t0) / g.ms);
    writeOwn(g.y0 + (clampY(targetOf(g)) - g.y0) * EASE(k));
    if (k >= 1) endGlide(g);
  }
  const y = scrollY;
  const f: FrameIn = { y, dy: y - frameY, t, H: innerHeight, own: y !== frameY && !visitorMoved };
  frameY = y;
  // One frame that jumps a quarter screen is fast, before the speed window fills (the mockup's frameScroll).
  if (!gliding && now() - lastInput < QUICK_RESET && Math.abs(visitorDy) > innerHeight * BIG_FRAME) fastT = now();
  visitorDy = 0;
  visitorMoved = false;
  const list = [...regs];
  for (const r of list) {
    if (failed()) return;
    if (r.read && regs.has(r)) guard(r.name ?? 'frame', () => r.read!(f));
  }
  for (const r of list) {
    if (failed()) return;
    if (r.write && regs.has(r)) guard(r.name ?? 'frame', () => r.write!());
  }
  if (gliding) schedule();
}

// ---- input ----
function onScroll(e: Event) {
  const dy = scrollY - lastY;
  lastY = scrollY;
  if (dy) {
    // The visitor's move (the page's own were accounted for at their write). It cancels a glide too: some input (a
    // synthesized or assistive-tech scroll) reaches the page with no wheel, touch or key event to cancel it first.
    cancelGlide();
    visitorDy += dy;
    visitorMoved = true;
    toMachine(dy, false);
    if (touching || tail) touchScrolled = true;
    sample(e.timeStamp || now());
    // The touch tail runs from the visitor's last scroll event (momentum included).
    if (tail) armTail();
  }
  schedule();
}

/** One speed sample at an event time (the mockup's qvS and velS, in px/ms). */
function sample(t: number) {
  if (gliding || now() - lastInput > QUICK_RESET) return resetSpeed();
  const p = scrollY - selfY;
  qv.push([t, p]);
  while (qv.length > 2 && t - qv[1][0] >= QUICK_WINDOW) qv.shift();
  bv.push([t, p]);
  while (bv.length > 2 && t - bv[0][0] > BURST_WINDOW) bv.shift();
  const [t0, y0] = bv[0];
  if (t - t0 > BURST_MIN && Math.abs(p - y0) / Math.max(BURST_WINDOW, t - t0) > BURST) fastT = now();
}

const onInput = () => {
  lastInput = now();
};
/** A finger moving is a touch that scrolls: a short flick whose scroll lands after touchend still gets the tail. */
const onTouchMove = () => {
  onInput();
  if (touching) touchScrolled = true;
};
/** The visitor's wheel, touch or scroll key cancels a glide (§9.3). */
function cancelGlide() {
  if (gliding) endGlide(gliding);
}
const onWheel = () => {
  onInput();
  cancelGlide();
};
const onKey = (e: KeyboardEvent) => {
  onInput();
  if (SCROLL_KEYS.test(e.key)) cancelGlide();
};

function touchStart() {
  touching = true;
  touchScrolled = false;
  if (tail) clearTimeout(tail);
  tail = 0;
  onInput();
  cancelGlide();
}
const onTouchStart = () => {
  touchStart();
  sawTouch = true;
};
const onPointerDown = (e: PointerEvent) => {
  onInput();
  if (e.pointerType === 'touch' && !touching) {
    touchStart();
    sawTouch = false;
  }
};
/**
 * A touch with no touch events (pointer events only) ends at its pointerup, so the window can't stick open. Its
 * pointercancel is the browser taking the pan: the window then runs on until 150 ms after the last scroll.
 */
const onPointerUp = (e: PointerEvent) => {
  if (e.pointerType !== 'touch' || !touching || sawTouch) return;
  if (e.type === 'pointercancel') touchScrolled = true;
  liftTouch();
};
/** The last finger lifted: a touch that scrolled nothing (a tap) ends the window now; one that scrolled, 150 ms after the last scroll. */
const onTouchEnd = (e: TouchEvent) => {
  if (!e.touches.length) liftTouch();
};
function liftTouch() {
  touching = false;
  if (!touchScrolled) return endTouch();
  armTail();
}
function armTail() {
  if (tail) clearTimeout(tail);
  tail = setTimeout(() => {
    tail = 0;
    if (!touching) endTouch();
  }, TOUCH_TAIL);
}
function endTouch() {
  if (tail) clearTimeout(tail);
  tail = 0;
  touching = false;
  touchScrolled = false;
  const run = queued;
  queued = [];
  for (const fn of run) {
    if (failed() || inTouchWindow()) {
      // A new touch began inside a queued callback: the rest wait for it to end.
      queued.push(fn);
      continue;
    }
    guard('frame', fn);
  }
}

// ---- the exports ----

/**
 * Runs `fn` at the top of the next frame, before every read (and before a glide's step), guarded as `layout`: the layout
 * model's refresh and its subscribers' notifications go here, so they never force a layout after the frame's writes.
 */
export function beforeReads(fn: () => void): void {
  pre.push(fn);
  schedule();
}

/** Registers a per-frame module; its read runs before every write of the frame. Returns the unregister. */
export function register(m: Reg): Dispose {
  regs.add(m);
  schedule();
  return () => void regs.delete(m);
}

/**
 * Asks for one more frame. The coordinator otherwise ticks only on a scroll or a glide; a timed beat (its tail, SEND,
 * the flight, a stream at the timed pace, idle completion) asks for each next frame while it plays.
 */
export function request(): void {
  schedule();
}

/** True from a `touchstart` (or a touch `pointerdown`) until the touch ended and 150 ms passed with no scroll (§7.4.4.9). */
export function inTouchWindow(): boolean {
  return touching || !!tail;
}

/** A finger is down (a touch has begun and not lifted): the first part of the touch window, before its tail. */
export function touchDown(): boolean {
  return touching;
}

/** Runs `fn` now, or when the touch window ends. Queued callbacks run in order. */
export function afterTouch(fn: () => void): void {
  if (inTouchWindow()) queued.push(fn);
  else fn();
}

/**
 * The page's own scroll to `y`, flagged as the page's (never the visitor's speed); queued while a touch scrolls. A
 * function is resolved when the scroll is written, so a target queued behind a touch is read where the touch left the
 * page (the hero's "never backward").
 */
export function scrollOwn(y: number | (() => number)): void {
  afterTouch(() => {
    writeOwn(clampY(typeof y === 'function' ? y() : y));
    schedule();
  });
}

function endGlide(g: Glide) {
  if (gliding === g) gliding = null;
  resetSpeed();
  g.done();
}

/**
 * Glides the page to `y` over `ms` on `--ease`, as the page's own scroll. It waits for the touch window to end; the
 * visitor's wheel, touch or scroll key cancels it (it then resolves where it stopped). Instant under reduced motion. A
 * newer glide replaces it. A function target is read at each step (a target that moves under the glide, Task 35).
 */
export function glide(y: number | (() => number), ms: number): Promise<void> {
  return new Promise<void>((done) => {
    const resolve = () => {
      pendingGlides.delete(resolve);
      done();
    };
    pendingGlides.add(resolve);
    afterTouch(() => {
      if (gliding) endGlide(gliding);
      resetSpeed();
      if (ms <= 0 || (has('motion') && use('motion').reduced())) {
        writeOwn(clampY(targetOf({ to: y })));
        schedule();
        return resolve();
      }
      gliding = { y0: scrollY, to: y, ms, t0: now(), done: resolve };
      schedule();
    });
  });
}

/**
 * The browser's own scroll since the last accounting (a fragment scroll on `hashchange`, or the load's fragment scroll)
 * is booked as the page's, never the visitor's: it releases no hold and feeds no speed (Task 35).
 */
export function adoptScroll(): void {
  const dy = scrollY - lastY;
  if (!dy) return;
  lastY = scrollY;
  selfY += dy;
  toMachine(dy, true);
  schedule();
}

/** A glide is running (the page's own animated scroll): the index writes no hash under it (§4.2). */
export function isGliding(): boolean {
  return !!gliding;
}

/** The visitor's own speed in px/ms (§7.4.3): the mean over the last ~150 ms of event time, 0 until it holds 120 ms. */
export function speed(): number {
  if (gliding || now() - lastInput > QUICK_RESET || qv.length < 2) return 0;
  const [t0, y0] = qv[0];
  const [t1, y1] = qv[qv.length - 1];
  return t1 - t0 >= QUICK_MIN ? Math.abs(y1 - y0) / (t1 - t0) : 0;
}

/** The visitor scrolls quick (§7.4.3). */
export function quick(): boolean {
  return speed() > QUICK;
}

/** Within 220 ms of a burst faster than 2.5 px/ms, or of one frame that moved ≥ .25 H (§7.4.4.2). */
export function fastNow(): boolean {
  return now() - fastT < FAST_HOLD;
}

/** The coordinator's listeners, from the engine's start to its dispose (`main.ts` mounts it first, as module `frame`). */
export const mount: Mount = () => {
  on = true;
  lastY = frameY = scrollY;
  if (pre.length) schedule();
  const opts = { passive: true, capture: true } as const;
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('wheel', onWheel, opts);
  addEventListener('touchstart', onTouchStart, opts);
  addEventListener('touchmove', onTouchMove, opts);
  addEventListener('touchend', onTouchEnd, opts);
  addEventListener('touchcancel', onTouchEnd, opts);
  addEventListener('pointerdown', onPointerDown, opts);
  addEventListener('pointerup', onPointerUp, opts);
  addEventListener('pointercancel', onPointerUp, opts);
  addEventListener('keydown', onKey, opts);
  return () => {
    on = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (tail) clearTimeout(tail);
    tail = 0;
    touching = false;
    queued = [];
    pre = [];
    if (gliding) endGlide(gliding);
    // A glide still waiting behind a touch never starts: its promise resolves where the page is.
    for (const r of [...pendingGlides]) r();
    regs.clear();
    removeEventListener('scroll', onScroll);
    removeEventListener('wheel', onWheel, opts);
    removeEventListener('touchstart', onTouchStart, opts);
    removeEventListener('touchmove', onTouchMove, opts);
    removeEventListener('touchend', onTouchEnd, opts);
    removeEventListener('touchcancel', onTouchEnd, opts);
    removeEventListener('pointerdown', onPointerDown, opts);
    removeEventListener('pointerup', onPointerUp, opts);
    removeEventListener('pointercancel', onPointerUp, opts);
    removeEventListener('keydown', onKey, opts);
  };
};
