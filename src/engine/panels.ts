// Home's panels (§7.8; the mockup's layoutArts, applyArt, tick and collapseAll, chat-mockup.html:1416–1490). Module
// 'panels', a writer: the soft-failure path disposes it. At rest a panel is its card, in pure CSS (globals.css). A written
// panel whose card centre lies inside 6%–90% of the reading band grows in place into the full panel: its height tweens
// over 650 ms on an ease-out that keeps moving (owner), the clip opens from the card's edges (its moving edges liquid,
// polish U11), the body fades and rises in (e .05 → .4) and the card fades out (e .35 → .6), focus swaps at e .6; an
// open whose top leaves the band finishes in one compensated step. It
// closes back to the card only once it is wholly out of the band (controller ruling, mockup F10): with the tween while
// any of it is on screen, in one step otherwise. A height change above the band's top is compensated in the same frame
// (`scrollOwn`). Nothing starts while a touch scrolls, a glide or a fast scroll runs, a board detail or a takeover is
// open (§9.4), or a beat below plays (the hold, §7.4.4.5); the panel lent to an open takeover is left as it is, its
// tween paused, until the sheet has closed. A closed body's controls are out of the Tab order (`tabindex="-1"`, §3.3);
// a focus or activation inside one opens it at once. It writes attributes and inline styles only (§9.2): `data-p` and
// `--e` on the section, the geometry on its inner boxes.
import type { ArtId } from '@/content/types';
import { bezier } from '@/lib/bezier';
import { HOME_PATHS } from '@/lib/home';
import { on } from '@/lib/v3-events';
import { beatEl, beatParked, finishPlaying, playingEl, writeOne } from './beats';
import { removeEngAttr, setEngAttr, setEngStyle, written } from './dom';
import { afterTouch, fastNow, inTouchWindow, isGliding, register, request, scrollOwn, type FrameIn } from './frame';
import type { Band } from './layout-types';
import { unitTop, viewBand } from './layout';
import { PANEL_HOLD, PANEL_MS } from './lines';
import type { Mount } from './module';
import { use, type Unsubscribe } from './services';

type AskAbout = (art: ArtId) => void;
const askAbout = new Set<AskAbout>();

/** Registers the "ask about this" handler (Task 46's ask); while one is registered, the default pre-fill never runs. */
export function onAskAbout(fn: AskAbout): Unsubscribe {
  askAbout.add(fn);
  return () => void askAbout.delete(fn);
}

/** The registered "ask about this" handlers (read by the action row, `panel-acts.ts`). */
export function askAboutHandlers(): ReadonlySet<AskAbout> {
  return askAbout;
}

/**
 * The open's curve: e = EASE(p), p the linear open progress. An ease-out that keeps moving through the 650 ms (owner,
 * 2026-11-29 recording): --ease put 75% of the travel in the first 130 ms, so the card read as swapping for the panel in
 * one step. This one is half way at ~26% and settles over the rest, so the card's box visibly grows into the panel's; its
 * tail is shorter than the first build's (.5,1,.89,1): e .9 at 368 ms, not 444 (owner R5 option 2, 2026-11-30).
 */
const EASE = bezier(0.5, 1, 0.6, 1);
/** A reader at rest (case 1 iii): no visitor scroll for this long. */
const REST = 400;
/** How long a finger's swipe still owns the scroll that follows it (its momentum), for the wait for REST (U98). */
const SWIPE_SPAN = 3000;
/** How long after a Tab's focus its own scroll into view may still arrive (batch E, rbatchd M-6). */
const TAB_SCROLL_MS = 100;
/** The band's inner span a card centre must be in to open (§7.8): 6% from its top, 10% from its bottom. */
const IN_TOP = 0.06;
const IN_BOT = 0.1;
/** A closed body's controls, taken out of the Tab order (prep 38 ruling 11). */
const CTRLS = 'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"]), video[controls]';

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const sstep = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const now = () => performance.now();
/** A focus the browser shows as a keyboard focus (`:focus-visible`); false where the selector is unsupported. */
const focusVisible = (el: Element) => {
  try {
    return el.matches(':focus-visible');
  } catch {
    return false;
  }
};

type Els = { sec: HTMLElement; frame: HTMLElement; edge: HTMLElement; fill: HTMLElement; pv: HTMLElement; full: HTMLElement; open: HTMLElement | null };
/** A panel's geometry (cached per layout refresh and body resize): its width, the card's left, width and height, the body's height. */
type Geom = { W: number; offL: number; pw: number; h0: number; H1: number; fl: number };

function elsOf(sec: HTMLElement): Els | null {
  const frame = sec.querySelector<HTMLElement>(':scope > .frame');
  const edge = frame?.querySelector<HTMLElement>(':scope > .edge');
  const fill = frame?.querySelector<HTMLElement>(':scope > .fill');
  const pv = fill?.querySelector<HTMLElement>(':scope > .pv');
  const full = fill?.querySelector<HTMLElement>(':scope > .full');
  if (!frame || !edge || !fill || !pv || !full) return null;
  return { sec, frame, edge, fill, pv, full, open: full.querySelector<HTMLElement>('.bar .open') };
}

function measure(x: Els): Geom {
  return {
    W: x.frame.offsetWidth,
    offL: x.pv.offsetLeft,
    pw: x.pv.offsetWidth,
    h0: x.pv.offsetHeight,
    H1: Math.ceil(x.full.offsetHeight),
    fl: x.full.offsetLeft,
  };
}

const heightAt = (g: Geom, e: number) => Math.round(g.h0 + (g.H1 - g.h0) * e);

/** Back to the CSS card: every inline style this module writes removed. */
function rest(x: Els) {
  setEngStyle(x.frame, 'height', null);
  for (const b of [x.edge, x.fill]) setEngStyle(b, 'clip-path', null);
  for (const p of ['opacity', 'pointer-events', 'visibility']) {
    setEngStyle(x.pv, p, null);
    setEngStyle(x.full, p, null);
  }
  setEngStyle(x.full, 'transform', null);
  setEngStyle(x.full, 'mask-image', null);
  for (const b of [x.fill, x.full]) setEngStyle(b, 'position', null);
  setEngStyle(x.sec, '--e', null);
}

/** Test build only: the full panel in flow, so its height follows its body as images load (the posed reference). */
function flow(x: Els) {
  setEngStyle(x.frame, 'height', 'auto');
  for (const b of [x.edge, x.fill]) setEngStyle(b, 'clip-path', 'none');
  for (const b of [x.fill, x.full]) setEngStyle(b, 'position', 'relative');
  setEngStyle(x.full, 'opacity', '1');
  setEngStyle(x.full, 'transform', null);
  setEngStyle(x.full, 'mask-image', null);
  setEngStyle(x.full, 'pointer-events', 'auto');
  setEngStyle(x.pv, 'opacity', '0');
  setEngStyle(x.pv, 'visibility', 'hidden');
  setEngStyle(x.sec, '--e', '1');
}

/**
 * The liquid edges' peak wobble (px, at e .5), full once an edge travels WOB_FULL px, and the body's rise (px, at
 * e 0): polish U11.
 */
const WOB = 14;
/** The body's soft edge (px): text near a moving clip edge fades over this, never cut at a hard line (U11, S7). */
const SOFT = 88;
const WOB_FULL = 40;
const RISE = 8;
/** Points per corner arc and per side edge: 4 × 7 + 2 × 22 = 72, the liquid mask's count (§6.3). */
const ARC = 7;
const SIDE = 22;

/**
 * The open's clip at `e` (polish U11): the rounded box from x0 to x1 and 0 to h (radius r) in the element's own px (w
 * wide), its two side edges wobbling like the liquid mask (`liquidAt`) in proportion to how far each travels (`tl`,
 * `tr` px: an edge that stays put, as both do on phones, keeps straight), the wobble tapering to 0 at e 0 and 1 and at
 * the corners. The phase is the panel's own (from its card's left), so the test build's posed reference paints the same
 * edge.
 */
function clipAt(
  w: number,
  x0: number,
  x1: number,
  h: number,
  r: number,
  e: number,
  ph: number,
  tl: number,
  tr: number,
): string {
  const amp = WOB * Math.sin(Math.PI * e);
  const al = amp * Math.min(1, tl / WOB_FULL);
  const ar = amp * Math.min(1, tr / WOB_FULL);
  if (al < 0.5 && ar < 0.5) return `inset(0 ${(w - x1).toFixed(1)}px 0 ${x0.toFixed(1)}px round ${r}px)`;
  const pts: string[] = [];
  const pt = (x: number, y: number) => pts.push(`${x.toFixed(1)}px ${y.toFixed(1)}px`);
  const arc = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i < ARC; i++) {
      const a = a0 + (i / (ARC - 1)) * (Math.PI / 2);
      pt(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
  };
  const wob = (s: number, k: number, a: number) =>
    a * Math.sin(Math.PI * s) * (0.55 * Math.sin(6 * Math.PI * s + ph + k + e * 5) + 0.45 * Math.sin(10 * Math.PI * s - ph * 1.7 - k - e * 3));
  arc(x0 + r, r, Math.PI);
  arc(x1 - r, r, -Math.PI / 2);
  for (let i = 1; i <= SIDE; i++) {
    const s = i / (SIDE + 1);
    pt(x1 + wob(s, 1.3, ar), s * h);
  }
  arc(x1 - r, h - r, 0);
  arc(x0 + r, h - r, Math.PI / 2);
  for (let i = SIDE; i >= 1; i--) {
    const s = i / (SIDE + 1);
    pt(x0 - wob(s, 0, al), s * h);
  }
  return `polygon(${pts.join(',')})`;
}

/**
 * The panel at eased progress `e` (the mockup's applyArt): height, the clip from the card's edges to the panel's (its
 * moving edges liquid, polish U11), the crossfade (body 0 → 1 over e .05 → .4, rising 8 px → 0 over e .05 → .7; card
 * 1 → 0 over e .35 → .6) and the one swap at e .6. Returns the height.
 */
function paint(x: Els, g: Geom, e: number, h = heightAt(g, e)): number {
  setEngStyle(x.frame, 'height', `${h}px`);
  const rgt = (g.W - g.offL - g.pw) * (1 - e);
  const lft = g.offL * (1 - e);
  const ph = g.offL * 0.37;
  // The hairline box is 1 px larger on every side (inset −1 px): the same edge in its own px.
  const tl = g.offL;
  const tr = g.W - g.offL - g.pw;
  setEngStyle(x.edge, 'clip-path', clipAt(g.W + 2, lft, g.W + 2 - rgt, h + 2, 17, e, ph, tl, tr));
  setEngStyle(x.fill, 'clip-path', clipAt(g.W, lft, g.W - rgt, h, 16, e, ph, tl, tr));
  setEngStyle(x.full, 'mask-image', softEdge(g, lft, rgt, e));
  const big = e > 0.6;
  // The body fades and rises in from e .05 (to .4) while the card stays up, then the card fades out (e .35 → .6): one
  // crossfade that starts while the box is still small (owner R5 option 2), and card plus body never sum low, so no frame
  // of the open is a flat box (ev-panels F1).
  setEngStyle(x.pv, 'opacity', (1 - sstep(0.35, 0.6, e)).toFixed(3));
  setEngStyle(x.pv, 'pointer-events', e > 0.4 ? 'none' : null);
  setEngStyle(x.pv, 'visibility', big ? 'hidden' : null);
  setEngStyle(x.full, 'opacity', e > 0 ? sstep(0.05, 0.4, e).toFixed(3) : '0');
  // No transform once risen: a transformed ancestor would hold the takeover's fixed sheet (Task 39).
  const rise = RISE * (1 - sstep(0.05, 0.7, e));
  setEngStyle(x.full, 'transform', e > 0 && rise > 0.05 ? `translateY(${rise.toFixed(2)}px)` : null);
  setEngStyle(x.full, 'pointer-events', big ? 'auto' : null);
  setEngStyle(x.sec, '--e', e.toFixed(3));
  return h;
}

/**
 * The body's mask while its clip moves (U11, S7): a ramp of SOFT px inside each moving edge, so a word at the edge fades
 * rather than being sliced. The ramp starts just inside the edge's wobble and follows it in; none at rest or open.
 */
function softEdge(g: Geom, lft: number, rgt: number, e: number): string | null {
  if (e <= 0 || e >= 1 || (lft < 1 && rgt < 1)) return null;
  const a = Math.max(0, lft - g.fl);
  const d = g.W - rgt - g.fl;
  const stops = [lft >= 1 ? `transparent ${a.toFixed(1)}px, #000 ${(a + SOFT).toFixed(1)}px` : '#000 0px'];
  stops.push(rgt >= 1 ? `#000 ${(d - SOFT).toFixed(1)}px, transparent ${d.toFixed(1)}px` : '#000 100%');
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

/** A closed body's controls out of the Tab order, or back in (never inside the board, which is React's, §9.2). */
function tabOut(x: Els, out: boolean) {
  for (const c of x.full.querySelectorAll<HTMLElement>(out ? CTRLS : '[data-eng-attrs~="tabindex"]')) {
    if (c.closest('[data-testid=board]')) continue;
    if (out) setEngAttr(c, 'tabindex', '-1');
    else removeEngAttr(c, 'tabindex');
  }
}

type Panel = {
  art: ArtId;
  x: Els;
  g: Geom;
  /** Wants to be open; the linear progress p and the tween's start (`t0` null when still). */
  open: boolean;
  p: number;
  from: number;
  t0: number | null;
  /** The frame height last written (the CSS card's at rest). */
  h: number;
  /** Opened by `openNow` and not yet seen in view: the off-screen close skips it (the mockup's `_pre`, Task 46). */
  pre: boolean;
  /** The hold's start (§7.4.4.5), or null. */
  hold: number | null;
  /** Controls taken out of the Tab order. */
  tabbedOut: boolean;
  /** Read this frame: the viewport top. */
  top: number;
  /** The open started with the panel's top in the band: once it leaves the band the open finishes in one step. */
  topIn: boolean;
  /**
   * The open started with the reader at rest and the next section on screen below the card (case 1 iii, wow-pacing
   * merge): its growth is compensated, so what is below stays where the reader sees it, and the panel grows upward.
   */
  keep: boolean;
  /** The next section after this panel's own (its top read each frame for (iii)), or null at the page's end. */
  next: HTMLElement | null;
  nextTop: number;
};

/** The live module: `collapseAll`, `openNow` and `opening` go through it while it is mounted. */
let live: {
  collapseAll(): void;
  openNow(art: ArtId): void;
  openInBand(y: () => number): void;
  endPre(): void;
  opening(below?: Element): boolean;
  waiting(): boolean;
} | null = null;

/** Every open panel back to its card at once, compensated (before a jump's glide: §4.6). */
export function collapseAll(): void {
  live?.collapseAll();
}

/** The panel open at once, written if needed, compensated (Task 46's render-before-moving). */
export function openNow(art: ArtId): void {
  live?.openNow(art);
}

/**
 * Every panel whose card will sit in the reading band once the page is at `y()` opens now, at its final size and
 * compensated, ahead of a jump's glide (S5, the render-before-moving rule asks use, §7.11.2.4): the glide lands on
 * finished panels, not on cards that then grow. `endPre` after the glide lets the usual close rule take them again.
 */
export function openInBand(y: () => number): void {
  live?.openInBand(y);
}

/**
 * The page's glide to an asked question has ended, landed or cut short (Task 46, the mockup's `_pre = false`): a panel
 * `openNow` opened ahead of it closes again by the usual rule once it is wholly out of the band.
 */
export function endPre(): void {
  live?.endPre();
}

/**
 * A panel is tweening open (the beats' 900 ms wait between beats, §7.4.4.5); with `below`, one above that element, whose
 * growth would push it down (U99).
 */
export function opening(below?: Element): boolean {
  return !!live?.opening(below);
}

/**
 * A panel in the band wants to open and waits out the touch or fast window: the queue waits for it too, a question
 * included, within the same 900 ms (polish batch 3).
 */
export function waitingOpen(): boolean {
  return !!live?.waiting();
}

/**
 * Test build only (R5's reference, `__v3.pose`): one panel posed at `p` and eased progress `e`, measured from the DOM (the
 * module is disposed by `freeze`). `card` is the CSS card; `open` the full panel in flow at its natural height; `opening` and
 * `closing` paint `e`, then set the frame so the section's height is the logged `h`.
 */
export function poseArt(art: ArtId, p: 'card' | 'opening' | 'open' | 'closing', e: number, h: number): void {
  const sec = document.querySelector<HTMLElement>(`[data-u=panel][data-art="${art}"]`);
  const x = sec && elsOf(sec);
  if (!x) return;
  rest(x);
  setEngAttr(x.sec, 'data-p', p);
  if (p === 'card') return;
  if (p === 'open') {
    // In flow, not at a measured H1: a body image that loads after the pose (lazy) grows it, as it does on the live page.
    flow(x);
    return;
  }
  const g = measure(x);
  paint(x, g, e);
  paint(x, g, e, Math.max(0, h - (x.sec.offsetHeight - x.frame.offsetHeight)));
}

export const mount: Mount = (doc) => {
  if (!HOME_PATHS.includes(location.pathname) || written()) return () => {};
  const motion = use('motion');
  const layout = use('layout');
  const list: Panel[] = [];
  const secs = [...doc.querySelectorAll<HTMLElement>('[data-sec]')];
  for (const sec of doc.querySelectorAll<HTMLElement>('[data-u=panel][data-art]')) {
    const x = elsOf(sec);
    if (!x) continue;
    const g = measure(x);
    const own = sec.closest<HTMLElement>('[data-sec]');
    const next = (own && secs[secs.indexOf(own) + 1]) || null;
    list.push({
      art: sec.dataset.art as ArtId,
      x,
      g,
      open: false,
      p: 0,
      from: 0,
      t0: null,
      h: g.h0,
      pre: false,
      hold: null,
      tabbedOut: false,
      top: 0,
      topIn: false,
      keep: false,
      next,
      nextTop: Infinity,
    });
    setEngAttr(sec, 'data-p', 'card');
  }
  if (!list.length) return () => {};

  let reduced = motion.reduced();
  let detailEv: boolean | null = null;
  const detailNow = () => detailEv ?? doc.documentElement.hasAttribute('data-detail');
  /**
   * The panel whose body an open takeover holds (its sheet is up, closing included), read from the DOM (Task 39). Read
   * again only after a change to an attribute the query depends on, delivered or still pending (`takeRecords`), so it is
   * the query's answer at every call, without a document-wide query on every frame (U103).
   */
  let lentEl: HTMLElement | null = null;
  let lentStale = true;
  const lentMo = new MutationObserver(() => {
    lentStale = true;
  });
  lentMo.observe(doc.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-open', 'data-closing', 'data-testid', 'data-u'] });
  const lentNow = () => {
    if (lentMo.takeRecords().length) lentStale = true;
    if (lentStale) {
      lentStale = false;
      lentEl = doc.querySelector<HTMLElement>('[data-testid=takeover]:is([data-open], [data-closing])')?.closest<HTMLElement>('[data-u=panel]') ?? null;
    }
    return lentEl;
  };
  const hydrated = () => doc.documentElement.getAttribute('data-hydrated') === '1';

  // ---- geometry: per layout refresh and per body resize (deferred images, the board, fonts) ----
  const remeasure = () => {
    for (const P of list) {
      P.g = measure(P.x);
      if (P.p <= 0 && P.t0 === null) P.h = P.g.h0;
    }
    request();
  };
  const offLayout = layout.subscribe(remeasure);
  // Closed bodies' controls leave the Tab order once React has hydrated (their nodes carry no suppressHydrationWarning).
  const mo = new MutationObserver(() => {
    if (hydrated()) request();
  });
  if (!hydrated()) mo.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-hydrated'] });
  const ro = new ResizeObserver(remeasure);
  for (const P of list) ro.observe(P.x.full);

  // ---- this frame's reads ----
  let band: Band | null = null;
  let H = innerHeight;
  let t = 0;
  let lastVS = -1e9;
  /** The last visitor scroll made inside the touch window: a finger's swipe (its momentum frames follow it). */
  let lastTouchVS = -1e9;
  /**
   * The reader's last scroll for the Tab's own panel (batch D, rbatchc M-2; batch E, rbatchd M-6): a visitor scroll, but
   * not the browser's scroll of a Tab's focus into view, the keyboard reader's own move. Only that scroll: the first burst
   * after a Tab whose focus landed in a panel (`tabPanel`), within REST of the Tab; any scroll after the burst, or after a
   * Tab whose focus landed outside a panel, is the reader's. Every other panel waits on every visitor scroll (`lastVS`).
   */
  let lastReader = -1e9;
  let lastTab = -1e9;
  let tabPanel: Panel | undefined;
  /**
   * The Tab's own scroll burst: armed by the focus, ended by the first still frame after it scrolled, or 100 ms after the
   * focus (the browser's scroll of a focus into view is instant, in the next frame or two), so a Tab that scrolled
   * nothing exempts no later wheel.
   */
  let tabBurst = false;
  let tabScrolled = false;
  let tabAt = -1e9;
  const readerOf = (P: Panel) => (P === tabPanel ? lastReader : lastVS);
  /** The last frame of the page's own glide (a jump, a strip thumbnail, an ask): its landing is not a reader at rest. */
  let lastGlide = -1e9;
  let pausedAt: number | null = null;
  /** When the lent panel's paint was paused (its tween resumes from there once the sheet has closed). */
  let lentAt: { P: Panel; t: number } | null = null;
  let touchQueued = false;
  /** The playing unit's viewport top, read in the read phase (§9.3; review r38 M2). */
  let playTop = 0;
  /** Set by dispose: a focus queued behind a touch never writes after it (review r38 M5). */
  let disposed = false;
  /**
   * A panel in the band wants to open but waits out the touch or fast window (last frame's write): the queue's wait
   * counts it as it counts a panel growing (§7.4.4.5), so the next beat never starts below a panel about to open, even a
   * question the visitor scrolled to (`waitingOpen`). Else
   * the beat started inside the window, the panel's own hold ran out mid-beat, and the open pushed the playing beat
   * down (polish batch 3: worklog at 390, ~1,400 px).
   */
  let waiting = false;
  /** The plate's top edge A this frame (read phase): the screen the reader sees ends there (§0.3). */
  let A = 0;

  function read(f: FrameIn) {
    t = now();
    H = f.H;
    if (f.dy && !f.own) {
      lastVS = t;
      if (inTouchWindow()) lastTouchVS = t;
    }
    if (tabBurst && (t - tabAt > TAB_SCROLL_MS || (tabScrolled && !f.dy))) tabBurst = false;
    if (f.dy && !f.own) {
      if (tabBurst) tabScrolled = true;
      else lastReader = t;
    }
    if (isGliding()) lastGlide = t;
    band = viewBand();
    for (const P of list) {
      P.top = unitTop(P.x.sec) - f.y;
      P.nextTop = P.next ? unitTop(P.next) - f.y : Infinity;
    }
    A = layout.model().A;
    const pl = playingEl();
    playTop = pl ? unitTop(pl) - f.y : 0;
  }

  const eOf = (P: Panel) => (reduced ? P.p : EASE(P.p));
  const stateOf = (P: Panel) => (P.t0 !== null ? (P.open ? 'opening' : 'closing') : P.p >= 1 ? 'open' : 'card');

  /** Paints the panel at its progress (rest at 0 and still), keeps `data-p`, tabindex and the focus swap. Returns the height. */
  function apply(P: Panel): number {
    const e = eOf(P);
    let h: number;
    if (P.p <= 0 && P.t0 === null) {
      rest(P.x);
      h = P.g.h0;
    } else h = paint(P.x, P.g, e);
    const st = stateOf(P);
    if (P.x.sec.getAttribute('data-p') !== st) setEngAttr(P.x.sec, 'data-p', st);
    // One threshold, e .6: focus is handed across first, so it never lands on a hidden element (§7.8).
    const big = e > 0.6;
    const a = doc.activeElement;
    if (big && a === P.x.pv) P.x.open?.focus({ preventScroll: true });
    // Closing past e .6 with focus anywhere in the body (Open or a body control): to the card, never left on a hidden
    // control (§3.3; review r38 M8).
    else if (!big && a && a !== P.x.pv && P.x.full.contains(a)) P.x.pv.focus({ preventScroll: true });
    if (hydrated() && P.tabbedOut === big) {
      P.tabbedOut = !big;
      tabOut(P.x, !big);
    }
    return h;
  }

  /** A panel's card centre (its open box's, capped at the card's height, as the open rule reads it), this frame. */
  const centreOf = (Q: Panel, shift: number) => Q.top + shift + Math.min(Q.h, Q.g.h0) / 2;
  /** A panel the band holds by its own rule, read before this frame's changes below `shift`: open and in the band, or a
   *  written card whose centre is in the band's open span (§7.8). */
  function panelInBand(Q: Panel, shift: number, b: Band, span: number): boolean {
    if (Q.x.sec === lentNow()) return false;
    const top = Q.top + shift;
    if (Q.open) return top + Q.h > b.top && top < b.bot;
    if (Q.x.sec.getAttribute('data-b') !== 'written') return false;
    const c = centreOf(Q, shift);
    return c > b.top + IN_TOP * span && c < b.bot - IN_BOT * span;
  }

  function write() {
    if (!band) return;
    const b = band;
    const span = b.bot - b.top;
    const touchNow = inTouchWindow();
    // Running tweens pause inside the touch window (they write no height there, §7.4.4.9) and resume after it.
    if (touchNow) pausedAt ??= t;
    else if (pausedAt !== null) {
      for (const P of list) if (P.t0 !== null) P.t0 += t - pausedAt;
      pausedAt = null;
    }
    const lent = lentNow();
    const windowed = touchNow || fastNow();
    const blocked = windowed || isGliding() || detailNow() || !!lent;
    let waits = false;
    if (lentAt && lentAt.P.x.sec !== lent) {
      if (lentAt.P.t0 !== null) lentAt.P.t0 += t - lentAt.t;
      lentAt = null;
    }
    // The compensation's base, before any height below is written: a collapse near the page's end shrinks the document,
    // and a scrollY read after it may already be clamped, which would count the change twice (review r38 M1). Read just
    // before this write's first DOM write (`base`), not up front: the modules' writes before this one have dirtied
    // layout, and a frame that changes no panel then forces no style and layout here (U103).
    let y0: number | null = null;
    const base = () => (y0 ??= scrollY);
    const playing = reduced || isGliding() ? null : beatEl();
    let comp = 0;
    let shift = 0;
    let busy = false;
    for (const P of list) {
      // The lent panel is left exactly as it is (no paint, no focus hand-off): its body is the sheet's (Task 39). The
      // takeover requests a frame once its sheet has closed.
      if (P.x.sec === lent) {
        lentAt ??= { P, t };
        continue;
      }
      // Where it is once this frame's height changes above it land: compensated ones cancel; others push it down.
      const top = P.top + shift;
      const bottom = top + P.h;
      const inBand = bottom > b.top && top < b.bot;
      const onScreen = bottom > 0 && top < H;
      if (P.pre && inBand) P.pre = false;
      const isWritten = P.x.sec.getAttribute('data-b') === 'written';
      let want = P.open;
      if (P.open && !inBand && !P.pre) want = false;
      else if (!P.open && isWritten) {
        const c = top + Math.min(P.h, P.g.h0) / 2;
        if (c > b.top + IN_TOP * span && c < b.bot - IN_BOT * span) want = true;
      }
      const below = !!playing && playing !== P.x.sec && !!(P.x.sec.compareDocumentPosition(playing) & Node.DOCUMENT_POSITION_FOLLOWING);
      // A panel above a playing beat never closes under it either (R7: nothing above the beat changes size while it plays):
      // it closes once the beat is done (idle completion bounds it). A head unit waiting under S3 holds it too while the
      // panel sits on screen below the band, where its close is a tween that moves what is below it (Pass 9 fix round 1:
      // at 390 the work log, pushed below the band by Forge's open, closed while Awards' question waited, and Awards' rule
      // moved ~85 px mid-beat). Elsewhere it closes as with no beat below: above the band the close is compensated, and
      // off screen it is one step no one sees. For a waiting head it asks for no frame: nothing of it plays, idle
      // completion no longer bounds it, and a frame every frame while the reader rested was CP44c I2; the reader's next
      // scroll, or the beat's own frames once it plays, look again.
      if (!want && P.open && below) {
        if (!beatParked()) {
          want = true;
          busy = true;
        } else if (onScreen && top >= b.bot) want = true;
      }
      // The hold (§7.4.4.5): a panel never starts to open while a beat below it plays; at most 2.5 s from the later of
      // the hold's start and the visitor's last scroll. A beat wholly below the screen just finishes: this panel goes first.
      if (want && !P.open && below) {
        P.hold ??= t;
        if (t - Math.max(P.hold, lastVS) < PANEL_HOLD) {
          want = false;
          busy = true;
          if (playTop >= H && playingEl()) {
            base();
            finishPlaying();
          }
        }
      } else P.hold = null;
      if (want !== P.open) {
        if (want && windowed && !isGliding() && !detailNow() && !lent) waits = true;
        // Another panel below it in the band, open or opening, that the reader stopped on: its centre nearer the band's
        // middle than this one's. This open would push it out of the band, and it would close again unseen (batch C: at
        // 1440 × 600, with the work log straight after Forge, a scroll stopping on the work log opened both, and Forge's
        // growth pushed the work log out: card → opening → closing → card). It stays where the reader stopped it; this one
        // grows up from it, at the reader's rest (batch D, rbatchc M-2: a scrolling reader never meets the compensation,
        // §7.8): while the reader still scrolls, this open waits (`held`, counted as a waiting open), and it starts, grown
        // up, once the reader has been still for REST. Never within REST of a glide's landing: the panel the page just
        // landed on is the reader's, and this one grows down (ev-strip: a thumbnail's glide lands Forge 32 px under the
        // top, the work log's card below it). A panel the reader stopped on itself grows down, as before.
        const mid = (b.top + b.bot) / 2;
        const near = Math.abs(top + Math.min(P.h, P.g.h0) / 2 - mid);
        const lower =
          want &&
          !touchNow &&
          t - lastGlide > REST &&
          list.slice(list.indexOf(P) + 1).some((Q) => panelInBand(Q, shift, b, span) && Math.abs(centreOf(Q, shift) - mid) < near);
        const held = lower && !blocked && t - readerOf(P) <= REST;
        // After a finger's swipe the touch window ends TOUCH_TAIL (150 ms) after its last scroll, short of REST: an open
        // starting in that gap was neither held nor at rest, and grew down, pushing the section being read off the
        // screen (U98: the work log 508 → 2,069 px at 390). An open after a swipe (its momentum included) waits for the
        // reader's rest, so (iii) and the lower-panel rule apply: it grows up, compensated. Closes don't wait.
        const settling = want && !touchNow && t - lastTouchVS < SWIPE_SPAN && t - lastVS <= REST;
        if (held || (settling && !blocked)) {
          waits = true;
          busy = true;
        } else if (blocked) {
          // Waits for the window to end: frames while it lasts (a fast window, a detail), or the touch's end.
          if (touchNow) {
            if (!touchQueued) {
              touchQueued = true;
              afterTouch(() => {
                touchQueued = false;
                request();
              });
            }
          } else busy = true;
        } else {
          P.open = want;
          P.from = P.p;
          P.topIn = top >= b.top;
          // (iii): the reader at rest, and the next section's top visible below this card: under it, above the plate's
          // top edge A (the area under the composer is not on screen; CP44c I3). Read-phase tops, this frame's shift on. Not
          // within REST of a glide's landing: a panel opening under the one the page just landed on grows down, so the landing
          // stays where it put the reader (ev-strip's thumbnail glide, which the full run's load made land before the open).
          // Or a focus already on the panel's action row ("copy link", "ask about this", under the card): a Tab brought it
          // clear of the composer, so the open grows the panel up from it and the focused control stays where it is
          // (batch C: at 320 a Tab to Forge's "copy link" then its open pushed it +285 px, under the plate).
          const acts = P.x.sec.querySelector(':scope > .acts');
          // A keyboard focus only (batch D, rbatchc M-2): Chromium leaves focus on a button a mouse clicked ("copy link"),
          // and that stale focus must not grow a later open up.
          const fa = document.activeElement;
          const focused = !!acts && !!fa && acts.contains(fa) && focusVisible(fa);
          // Or the lower-panel rule above, once the reader is at rest. The focused path waits for the reader's rest too
          // (batch D, rbatchc M-2): never within REST of the reader's last scroll (a scrolling reader never meets the
          // compensation, §7.8) nor of a glide's landing; a Tab's own scroll of its focus into view is not the reader's
          // scroll (`lastReader`), so the focused control still stays where the Tab put it.
          P.keep =
            want &&
            !touchNow &&
            (lower || (focused && t - Math.max(readerOf(P), lastGlide) > REST) || (t - Math.max(lastVS, lastGlide) > REST && P.nextTop + shift > top + P.h && P.nextTop + shift < A));
          if (onScreen && !reduced) P.t0 = t;
          else {
            P.p = want ? 1 : 0;
            P.t0 = null;
          }
        }
      }
      if (P.t0 !== null && !touchNow) {
        let d = reduced ? 1 : clamp((t - P.t0) / PANEL_MS);
        // The one-step finish (owner R5 option 2): an open whose top has left the band since it started is finished now,
        // in one compensated step, rather than compensated a few px on every frame of its tail. One that started with
        // its top already above the band (opened while scrolling up into it) keeps its tween.
        if (P.open && P.topIn && top < b.top) d = 1;
        P.p = P.from + ((P.open ? 1 : 0) - P.from) * d;
        if (d >= 1) P.t0 = null;
        else busy = true;
      }
      // Inside the touch window no height above the band's top changes (§7.4.4.9): its compensation could not be written
      // until the window ends. Tweens are paused and opens and closes wait there, so this holds a geometry change (a late
      // body image, a board mount): its frame keeps its height, and the first frame after the window applies it, compensated.
      if (touchNow && (top < b.top || P.keep)) continue;
      const target = P.p <= 0 && P.t0 === null ? P.g.h0 : heightAt(P.g, eOf(P));
      const st = stateOf(P);
      if (target !== P.h || P.x.sec.getAttribute('data-p') !== st || (P.p > 0 && !P.x.frame.style.height)) {
        base();
        const h = apply(P);
        const dh = h - P.h;
        P.h = h;
        if (dh) {
          if (top < b.top || P.keep) comp += dh;
          else shift += dh;
        }
      } else if (hydrated() && P.tabbedOut === eOf(P) > 0.6) {
        base();
        apply(P);
      }
      // (iii) covers its own open only: cleared once the open's last height is written (its final step compensated too),
      // the instant open's single step included, so a later change of this panel pushes down as any other (CP44c I1).
      if (P.keep && P.t0 === null) P.keep = false;
    }
    waiting = waits;
    if (comp) scrollOwn(base() + comp);
    if (busy || touchNow) request();
  }

  // ---- outside events ----
  const byEl = (el: Element | null) => {
    const sec = el?.closest?.<HTMLElement>('[data-u=panel][data-art]');
    return sec ? list.find((P) => P.x.sec === sec) : undefined;
  };
  /** The panel open at once (e = 1), compensated, after any touch: a focus or activation inside a closed body (§3.3), Task 46. */
  function openAt(P: Panel, pre: boolean) {
    afterTouch(() => {
      if (disposed) return;
      if (P.x.sec.getAttribute('data-b') !== 'written') writeOne(P.x.sec);
      const top0 = P.x.sec.getBoundingClientRect().top;
      const y0 = scrollY;
      const b = viewBand();
      const h0 = P.h;
      P.open = true;
      P.p = 1;
      P.t0 = null;
      P.pre = pre;
      P.h = apply(P);
      if (top0 < b.top && P.h !== h0) scrollOwn(y0 + (P.h - h0));
      request();
    });
  }
  const closedBody = (e: Event) => {
    // Inside an open takeover the body is the sheet's: it never opens the panel under it (Task 39).
    if ((e.target as Element | null)?.closest?.('[data-testid=takeover][data-open]')) return;
    const P = byEl(e.target as Element);
    if (P && P.x.full.contains(e.target as Node) && eOf(P) <= 0.6) openAt(P, false);
  };
  doc.addEventListener('focusin', closedBody);
  const onTab = (e: KeyboardEvent) => {
    if (e.key === 'Tab') {
      lastTab = now();
      tabPanel = undefined;
      tabBurst = false;
    }
  };
  doc.addEventListener('keydown', onTab, true);
  /** The Tab's focus: the panel it landed in (or none) owns the scroll that brings it into view. */
  const onTabFocus = (e: Event) => {
    if (now() - lastTab > REST) return;
    tabPanel = byEl(e.target as Element);
    tabBurst = !!tabPanel;
    tabScrolled = false;
    tabAt = now();
  };
  doc.addEventListener('focusin', onTabFocus);
  doc.addEventListener('click', closedBody, true);
  const offDetail = on('v3:detail', ({ slug }) => {
    detailEv = !!slug;
    request();
  });
  const offMotion = motion.subscribe((r) => {
    reduced = r;
    request();
  });
  live = {
    collapseAll() {
      // Every rect first, then every write (§9.3; review r38 M2); compensated above the band's top, as `write` is (M4).
      const top = viewBand().top;
      const y0 = scrollY;
      const moving = list.filter((P) => P.open || P.p > 0 || P.t0 !== null).map((P) => ({ P, above: P.x.sec.getBoundingClientRect().top < top }));
      let comp = 0;
      for (const { P, above } of moving) {
        P.open = false;
        P.p = 0;
        P.t0 = null;
        P.pre = false;
        const h0 = P.h;
        P.h = apply(P);
        if (above) comp += P.h - h0;
      }
      if (comp) scrollOwn(y0 + comp);
    },
    openNow(art) {
      const P = list.find((x) => x.art === art);
      if (P) openAt(P, true);
    },
    openInBand(y) {
      if (reduced) return;
      // A few passes: each open grows the page below it, so the next panel's place at y is read again (live rects).
      for (let k = 0; k < 4; k++) {
        const b = viewBand();
        const span = b.bot - b.top;
        const at = y();
        let changed = false;
        for (const P of list) {
          if (P.open || P.p > 0) continue;
          const r = P.x.sec.getBoundingClientRect();
          const c = r.top + scrollY - at + Math.min(r.height, P.g.h0) / 2;
          if (c <= b.top + IN_TOP * span || c >= b.bot - IN_BOT * span) continue;
          openAt(P, true);
          changed = changed || P.open;
        }
        if (!changed) break;
      }
    },
    endPre() {
      for (const P of list) P.pre = false;
      request();
    },
    opening: (below) =>
      list.some((P) => P.t0 !== null && P.open && (!below || !!(P.x.sec.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING))),
    waiting: () => waiting,
  };
  const unregister = register({ name: 'panels', read, write });
  // A panel's deep link (`/#a-<art>`, the URL "copy link" hands out, §7.8) lands like a jump (§7.4.6, §7.11.2.4; U28): the
  // anchor scroll ran on the page as exported, before the panels above settled as cards and before any open, so the panel
  // drifted 450–1,340 px above the screen as they opened and closed. Here, with every panel at its card: the landing band's
  // panels open at their final size (the target among them), then the page is put at the panel's top less its scroll margin.
  const deep = /^#a-([a-z]+)$/.exec(location.hash)?.[1];
  const land = deep ? list.find((P) => P.art === deep) : undefined;
  if (land) {
    // Where the anchor scroll puts it: the document's scroll padding plus the panel's own scroll margin above its top.
    const off = (parseFloat(getComputedStyle(doc.documentElement).scrollPaddingTop) || 0) + (parseFloat(getComputedStyle(land.x.sec).scrollMarginTop) || 0);
    const at = () => land.x.sec.getBoundingClientRect().top + scrollY - off;
    live.openInBand(at);
    if (!land.open) openAt(land, true);
    scrollOwn(at);
  }

  return () => {
    disposed = true;
    unregister();
    offLayout();
    mo.disconnect();
    lentMo.disconnect();
    ro.disconnect();
    offDetail();
    offMotion();
    doc.removeEventListener('focusin', closedBody);
    doc.removeEventListener('keydown', onTab, true);
    doc.removeEventListener('focusin', onTabFocus);
    doc.removeEventListener('click', closedBody, true);
    live = null;
  };
};
