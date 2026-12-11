// The board's drag, magnet and scan (§7.13.1; the mockup's chat-detail.js, T at :13, poseStep :385, release :410,
// scan :432, close :457). Plain DOM and Web Animations on the board's own cards (React renders them with no style, so
// these inline transforms are never overwritten). The board (Board.tsx) owns every open and close; this module only
// moves cards, the scan line and the detail layer.
import { bezier } from '@/lib/bezier';
import { liquidOpen } from '@/lib/motion/liquid';

/** The scan, timed from release (§7.13.1's table). */
export const T = { seat: 550, fly: 450, flyDur: 700, stag: 70, scan: 886, scanDur: 560, layer: 1500, copy: 1636 };
/** `--ease2`, the house move; leaving accelerates (§6.3). */
export const EZT = 'cubic-bezier(.625,.05,0,1)';
export const QIN = 'cubic-bezier(.55,.085,.68,.53)';
/** `--ease`: the seat's glide (owner recording 2026-11-30: on `--ease2` the press seat hesitated, then lurched). */
const EASE = 'cubic-bezier(.16,1,.3,1)';
/** The held card's shadow and the latched one's (globals.css `a[data-lift]`, `a[data-lift][data-latched]`). */
const LIFT = '0 0 0 1px #d3d9e0, 0 36px 56px -22px rgba(16,19,23,.42), 0 10px 18px -12px rgba(16,19,23,.3)';
const SETTLED = '0 0 0 1px #d3d9e0, 0 6px 12px -8px rgba(16,19,23,.35)';
/** The cards' rest rotations (−5, 4, −3, 5°), in board order. */
export const ROT = [-5, 4, -3, 5];

const thomas = bezier(0.625, 0.05, 0, 1);
const backOut = (t: number, s = 1.35) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export type Offset = { x: number; y: number };
type Pose = { x: number; y: number; rx: number; ry: number; rz: number; s: number };

export const cardsOf = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.bcards .pc[data-slug]')];
const indexOf = (c: HTMLElement) => cardsOf(c.closest<HTMLElement>('.board')!).indexOf(c);

/** A card at rest: its miss offset (if any), its rotation. */
export function homeT(c: HTMLElement, off?: Offset): string {
  const r = ROT[indexOf(c)] ?? 0;
  return off && (off.x || off.y) ? `translate(${off.x}px, ${off.y}px) rotate(${r}deg)` : `rotate(${r}deg)`;
}

/** The layout rect of a card, without its transform. */
function bare(c: HTMLElement): DOMRect {
  const keep = c.style.transform;
  c.style.transform = 'none';
  const r = c.getBoundingClientRect();
  c.style.transform = keep;
  return r;
}

/**
 * Seated in the slot: centred, upright, scaled to its glass less an even inset (the glass has the card's aspect ratio plus
 * that inset, so the gap is the same on every side; owner, 2026-12-03).
 */
export function slotT(c: HTMLElement, slot: HTMLElement): string {
  const cr = bare(c);
  const sr = slot.getBoundingClientRect();
  const cs = getComputedStyle(slot);
  // The bezel, then an even inset of glass on every side (--gap, globals.css).
  const bz = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.getPropertyValue('--gap')) || 0);
  const k = Math.min((sr.width - 2 * bz) / c.offsetWidth, (sr.height - 2 * bz) / c.offsetHeight);
  return `translate(${sr.left + sr.width / 2 - (cr.left + cr.width / 2)}px, ${sr.top + sr.height / 2 - (cr.top + cr.height / 2)}px) rotate(0deg) scale(${k})`;
}

/** Off the board's left edge (the other cards, while one is read). */
export function offT(c: HTMLElement, cards: HTMLElement): string {
  const i = indexOf(c);
  const left = bare(c).left - cards.getBoundingClientRect().left;
  return `translate(${-(left + c.offsetWidth * 1.4 + 40)}px, ${((i % 2) * 2 - 1) * 14}px) rotate(${(ROT[i] ?? 0) - 8}deg)`;
}

const poseCss = (p: Pose) =>
  `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) perspective(900px) rotateX(${p.rx.toFixed(2)}deg) rotateY(${p.ry.toFixed(2)}deg) rotate(${p.rz.toFixed(2)}deg) scale(${p.s.toFixed(4)})`;

export type DragDeps = {
  root: HTMLElement;
  /** True when a drag may start now (cards shown, nothing read). */
  can(): boolean;
  /** The card's miss offset. */
  offset(c: HTMLElement): Offset | undefined;
  setOffset(c: HTMLElement, o: Offset): void;
  /** The composer's rect, or null when it is hidden. */
  composer(): { left: number; top: number; right: number } | null;
  reduced(): boolean;
  /** The card near the slot (the dock's cue), or no longer. */
  near(on: boolean): void;
  /** The magnet captured this card, or let it go (null): called in the frame the capture is drawn. */
  capture(c: HTMLElement | null): void;
  /** A card dropped in the slot: read it, seated from this pose. */
  drop(c: HTMLElement, pose: string): void;
};

type Drag = {
  c: HTMLElement;
  id: number;
  sx: number;
  sy: number;
  px: number;
  py: number;
  touch: boolean;
  armed: boolean;
  lifted: boolean;
  timer: number;
  raf: number;
  home: { x: number; y: number; l: number; t: number };
  grab: { x: number; y: number };
  cur: { x: number; y: number };
  lean: { x: number; y: number };
  t0: number;
  last: number;
  L: number;
  L0: number;
  Lt: number;
  lat: boolean;
  near: boolean;
  rot: number;
  P: Pose;
  pose: string;
  nd: number;
};

/**
 * Grab (§7.13.1): a mouse lifts after 6 px, a finger after a 280 ms hold (a moving finger scrolls). Held, the card lifts
 * over 220 ms, tilts ≈ 20.6° / −11.5°, leans up to ≈ 6.9° with its travel; its shadow deepens (CSS on `data-lift`). The
 * magnet latches within 42% of the slot and lets go beyond 1.6×; latched, the card follows 8% of the pointer. Returns
 * the dispose and whether the last press was a drag (its click is not a press).
 */
export function bindDrag(d: DragDeps): { dispose(): void; dragged(): boolean } {
  let S: Drag | null = null;
  let wasDrag = false;
  const slot = () => d.root.querySelector<HTMLElement>('.slot')!;
  const cardsEl = () => d.root.querySelector<HTMLElement>('.bcards')!;

  function lift(s: Drag) {
    const { c } = s;
    s.lifted = true;
    wasDrag = true;
    c.getAnimations().forEach((a) => a.cancel());
    const r = bare(c);
    const off = d.offset(c) ?? { x: 0, y: 0 };
    // `home` is where the card rests now: its layout box moved by its miss offset.
    s.home = { x: r.left + r.width / 2 + off.x, y: r.top + r.height / 2 + off.y, l: off.x, t: off.y };
    // Grabbed where the press was, so the card moves exactly with the pointer (a miss lands where it was let go).
    s.grab = { x: s.sx - s.home.x, y: s.sy - s.home.y };
    s.cur = { x: s.home.x, y: s.home.y };
    s.lean = { x: 0, y: 0 };
    s.t0 = s.last = s.Lt = performance.now();
    s.L = s.L0 = 0;
    s.lat = false;
    s.rot = ROT[indexOf(c)] ?? 0;
    c.setAttribute('data-lift', '');
    d.root.setAttribute('data-drag', '');
    s.raf = requestAnimationFrame(frame);
  }

  function step(s: Drag, now: number) {
    const { c } = s;
    const dt = Math.max(1, now - s.last);
    s.last = now;
    const sr = slot().getBoundingClientRect();
    const scx = sr.left + sr.width / 2;
    const scy = sr.top + sr.height / 2;
    const nd = Math.hypot((s.px - scx) / (sr.width * 0.42), (s.py - scy) / (sr.height * 0.42));
    if (!s.lat && nd <= 1) {
      s.lat = true;
      s.L0 = s.L;
      s.Lt = now;
    } else if (s.lat && nd > 1.6) {
      s.lat = false;
      s.L0 = s.L;
      s.Lt = now;
    }
    const lt = clamp((now - s.Lt) / (s.lat ? 180 : 220));
    s.L = s.lat ? mix(s.L0, 1, backOut(lt)) : mix(s.L0, 0, thomas(lt));
    const near = nd < 1.6;
    if (near !== s.near) {
      s.near = near;
      d.near(near);
    }
    d.root.toggleAttribute('data-hot', s.lat);
    if (c.hasAttribute('data-latched') !== s.lat) {
      c.toggleAttribute('data-latched', s.lat);
      d.capture(s.lat ? c : null);
    }
    const tx = s.px - s.grab.x;
    const ty = s.py - s.grab.y;
    const px = s.cur.x;
    const py = s.cur.y;
    const k = 1 - Math.exp(-dt / 70);
    s.cur.x += (tx - s.cur.x) * k;
    s.cur.y += (ty - s.cur.y) * k;
    const vx = ((s.cur.x - px) / dt) * 16.7;
    const vy = ((s.cur.y - py) / dt) * 16.7;
    const dmp = 1 - Math.exp((-12 * dt) / 1000);
    s.lean.x += (clamp(vx * 0.45, -6.9, 6.9) - s.lean.x) * dmp;
    s.lean.y += (clamp(vy * 0.45, -6.9, 6.9) - s.lean.y) * dmp;
    const lp = thomas(clamp((now - s.t0) / 220));
    const tp = thomas(clamp((now - s.t0) / 360));
    const ks = Math.min(sr.width / c.offsetWidth, sr.height / c.offsetHeight) * 0.92;
    // Translations are from the card's layout box (its transform's origin), so the miss offset is part of `home`.
    const base = { x: s.home.x - s.home.l, y: s.home.y - s.home.t };
    const free: Pose = { x: s.cur.x - base.x, y: s.cur.y - base.y, rx: 20.6 * tp - s.lean.y, ry: -11.5 * tp + s.lean.x, rz: s.rot, s: 1 + 0.06 * lp };
    const lat: Pose = { x: scx + (s.px - scx) * 0.08 - base.x, y: scy + (s.py - scy) * 0.08 - base.y, rx: 0, ry: 0, rz: 0, s: ks };
    const P = {} as Pose;
    for (const q of Object.keys(free) as (keyof Pose)[]) P[q] = mix(free[q], lat[q], s.L);
    s.P = P;
    s.pose = poseCss(P);
    s.nd = nd;
    c.style.transform = s.pose;
  }

  function frame(now: number) {
    if (!S?.lifted) return;
    step(S, now);
    S.raf = requestAnimationFrame(frame);
  }

  function release(e: PointerEvent | null, cancel: boolean) {
    const s = S;
    if (!s || (e && e.pointerId !== s.id)) return;
    if (s.lifted) {
      s.cur = { x: s.px - s.grab.x, y: s.py - s.grab.y };
      step(s, performance.now() + 16);
      if (s.nd <= 1) s.lat = true;
    }
    S = null;
    clearTimeout(s.timer);
    cancelAnimationFrame(s.raf);
    if (!s.lifted) return;
    const { c } = s;
    d.root.removeAttribute('data-drag');
    d.root.removeAttribute('data-hot');
    c.removeAttribute('data-lift');
    const held = c.hasAttribute('data-latched');
    c.removeAttribute('data-latched');
    if (s.near) d.near(false);
    if (!cancel && s.lat) return d.drop(c, s.pose);
    if (held) d.capture(null);
    const ms = d.reduced() ? 1 : 400;
    const br = cardsEl().getBoundingClientRect();
    const cr = d.composer();
    const onPlate = !!cr && s.px > cr.left - 16 && s.px < cr.right + 16 && s.py > cr.top - 12;
    const inside = !cancel && !onPlate && s.px > br.left && s.px < br.right && s.py > br.top && s.py < Math.min(br.bottom, innerHeight);
    if (inside) {
      // A miss stays where it was dropped, kept inside the cards' area: no spring back.
      const r = bare(c);
      const x = clamp(s.P.x, br.left + 8 - r.left, br.right - 8 - r.right);
      const y = clamp(s.P.y, br.top + 8 - r.top, br.bottom - 8 - r.bottom);
      const off = { x: Math.round(x), y: Math.round(y) };
      d.setOffset(c, off);
      const to = homeT(c, off);
      c.style.transform = to;
      c.animate([{ transform: s.pose }, { transform: to }], { duration: ms, easing: EZT });
    } else {
      // Off the board, on the composer, or cancelled: it goes home.
      const to = homeT(c, d.offset(c));
      c.style.transform = to;
      c.animate([{ transform: s.pose }, { transform: to }], { duration: cancel ? Math.min(ms, 220) : ms, easing: EZT });
    }
  }

  const onDown = (e: PointerEvent) => {
    const c = (e.target as Element).closest<HTMLElement>('.bcards .pc[data-slug]');
    wasDrag = false;
    // A modified press is the card's link (a new tab or window): no drag, and no pointer capture, which would send its
    // click to the card's box instead of the link inside it (SEO T6).
    if (!c || !d.can() || e.button !== 0 || S || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const touch = e.pointerType === 'touch';
    const s = { c, id: e.pointerId, sx: e.clientX, sy: e.clientY, px: e.clientX, py: e.clientY, touch, armed: !touch, lifted: false, near: false } as Drag;
    S = s;
    if (touch)
      s.timer = window.setTimeout(() => {
        if (S === s && !s.lifted) {
          s.armed = true;
          lift(s);
        }
      }, 280);
    else
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        /* a synthetic pointer */
      }
  };
  const onMove = (e: PointerEvent) => {
    const s = S;
    if (!s || e.pointerId !== s.id) return;
    s.px = e.clientX;
    s.py = e.clientY;
    const m = Math.hypot(s.px - s.sx, s.py - s.sy);
    if (!s.armed) {
      // A finger that moves before the hold is a scroll.
      if (m > 8) {
        clearTimeout(s.timer);
        S = null;
      }
      return;
    }
    if (!s.lifted && m > 6) lift(s);
  };
  const onUp = (e: PointerEvent) => release(e, false);
  const onCancel = (e: PointerEvent) => release(e, true);
  const onBlur = () => release(null, true);
  // A held card owns the finger: the page does not scroll under it.
  const onTouchMove = (e: TouchEvent) => {
    if (S?.lifted) e.preventDefault();
  };
  const onContext = (e: Event) => {
    if (S) e.preventDefault();
  };
  d.root.addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onCancel);
  addEventListener('blur', onBlur);
  d.root.addEventListener('touchmove', onTouchMove, { passive: false });
  d.root.addEventListener('contextmenu', onContext);
  return {
    dragged: () => wasDrag,
    dispose() {
      if (S) release(null, true);
      d.root.removeEventListener('pointerdown', onDown);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onCancel);
      removeEventListener('blur', onBlur);
      d.root.removeEventListener('touchmove', onTouchMove);
      d.root.removeEventListener('contextmenu', onContext);
    },
  };
}

export type Scan = { finish(): void; cancel(): void; seated: HTMLElement };

/**
 * The scan (§7.13.1), from release: the card seats (0–550 ms), the others leave off the board's left edge from +450 ms,
 * 70 ms apart, accelerating, 700 ms each; the scan line sweeps the slot down once from +886 ms (560 ms). The board shows
 * the detail layer at +1,500 ms. `finish` puts everything at its end now (live reduced motion); `cancel` stops it.
 */
export function playScan(root: HTMLElement, c: HTMLElement, from: string | null): Scan {
  const slot = root.querySelector<HTMLElement>('.slot')!;
  const cardsEl = root.querySelector<HTMLElement>('.bcards')!;
  const anims: Animation[] = [];
  // The start pose is read before the slot pose is written (owner recording 2026-11-30: reading it after, a press
  // animated slot → slot and the card teleported): a drop's own pose, else where the card rests now.
  const start = from ?? (c.style.transform || homeT(c));
  const to = slotT(c, slot);
  c.style.zIndex = '6';
  c.style.transform = to;
  if (from) anims.push(c.animate([{ transform: start }, { transform: to }], { duration: T.seat, easing: EASE }));
  else {
    // A press: a FLIP glide. The card lifts 4 px with the grab's shadow at once (0–80 ms), then travels and scales into
    // the slot on an ease-out, landing at 550 ms, its shadow settling as the magnet's does.
    const rest = getComputedStyle(c).boxShadow;
    const k = 80 / T.seat;
    anims.push(
      c.animate(
        [
          { transform: start, boxShadow: rest, easing: 'cubic-bezier(.3,0,.4,1)' },
          { transform: `translate(0px, -4px) ${start}`, boxShadow: LIFT, offset: k, easing: EASE },
          { transform: to, boxShadow: SETTLED },
        ],
        { duration: T.seat },
      ),
    );
  }
  const others = cardsOf(root)
    .filter((o) => o !== c)
    .sort((a, b) => bare(a).left - bare(b).left);
  others.forEach((o, k) => {
    const home = o.style.transform || homeT(o);
    const off = offT(o, cardsEl);
    o.style.transform = off;
    anims.push(o.animate([{ transform: home }, { transform: off }], { duration: T.flyDur, delay: T.fly + k * T.stag, easing: QIN, fill: 'backwards' }));
  });
  // The scan line (owner recording 0d): across the whole slot, above the seated card, one sweep down that ends before
  // the layer arrives (+886 → +1,446 ms), then it leaves.
  const line = slot.querySelector<HTMLElement>('.sln');
  if (line)
    anims.push(
      line.animate(
        [
          { top: '0%', opacity: 0 },
          { top: '6%', opacity: 1, offset: 0.08 },
          { top: '100%', opacity: 1, offset: 0.92 },
          { top: '100%', opacity: 0 },
        ],
        { duration: T.scanDur, delay: T.scan, easing: 'linear', fill: 'both' },
      ),
    );
  return {
    seated: c,
    // Every final transform is already set inline, so ending the moves is cancelling them: finish and cancel are one.
    finish: () => anims.forEach((a) => a.cancel()),
    cancel: () => anims.forEach((a) => a.cancel()),
  };
}

/** The read card seated again where the slot is now (a resize while read), the others still off the board. */
export function reseat(root: HTMLElement, c: HTMLElement) {
  const cardsEl = root.querySelector<HTMLElement>('.bcards')!;
  c.style.transform = slotT(c, root.querySelector<HTMLElement>('.slot')!);
  for (const o of cardsOf(root)) if (o !== c && !o.getAnimations().length) o.style.transform = offT(o, cardsEl);
}

/**
 * Close (reverse, §7.13.1; uiux Pass 14): the board is never empty. The other cards are home at once, under the detail's
 * screen as it shrinks (they never leave on a close); the seated card hops home as the screen lands in the slot, so the
 * board is whole by ~1.36 s. Each card's final transform is set at once (its rest), the hop plays over it.
 */
/** From a close: the seated card's hop starts as the screen lands (OUT's +120 + 680 ms), and how long it takes. */
export const HOP = 800;
export const HOP_MS = 560;
/** The hop's lift share: until then the card swells in the slot, from then on it travels home. */
const HOP_LIFT = 0.28;

export function playUnscan(root: HTMLElement, c: HTMLElement, offset: (c: HTMLElement) => Offset | undefined): () => void {
  const anims: Animation[] = [];
  const inSlot = c.style.transform;
  for (const o of cardsOf(root).filter((x) => x !== c)) {
    o.getAnimations().forEach((a) => a.cancel());
    o.style.transform = homeT(o, offset(o));
  }
  c.getAnimations().forEach((a) => a.cancel());
  const home = homeT(c, offset(c));
  c.style.transform = home;
  if (inSlot && inSlot !== home) {
    const up = inSlot.replace(/scale\(([\d.]+)\)/, (_, k) => `scale(${(Number(k) * 1.08).toFixed(4)})`);
    const hop = c.animate([{ transform: inSlot }, { transform: up, offset: HOP_LIFT }, { transform: home }], { duration: HOP_MS, delay: HOP, easing: EZT, fill: 'backwards' });
    anims.push(hop);
    hop.finished.then(
      () => (c.style.zIndex = ''),
      () => (c.style.zIndex = ''),
    );
  } else c.style.zIndex = '';
  return () => anims.forEach((a) => a.finish());
}

/** Every card at rest now (a mode switch, reduced motion): no animation, transforms back to their rest. */
export function restAll(root: HTMLElement, offset: (c: HTMLElement) => Offset | undefined, list: boolean) {
  for (const c of cardsOf(root)) {
    c.getAnimations().forEach((a) => a.cancel());
    c.style.transform = list ? '' : homeT(c, offset(c));
    c.style.zIndex = '';
  }
}

const A = (anims: Animation[], el: Element | null, kf: Keyframe[], o: KeyframeAnimationOptions) => {
  if (el) anims.push(el.animate(kf, { fill: 'backwards', easing: EZT, ...o }));
};

/** A point's place in the layer's box (the layer is fixed at inset 0, so viewport px; the centre without a point). */
const originIn = (layer: HTMLElement, at: DOMRect | null) => {
  const b = layer.getBoundingClientRect();
  return at ? { x: at.left + at.width / 2 - b.left, y: at.top + at.height / 2 - b.top } : { x: b.width / 2, y: b.height / 2 };
};

/**
 * The layer enters (§7.13.4, U18; owner recording 0b/0c/0e): its first painted frame already holds the media, revealed by
 * the liquid edge growing from the seated card (`at`, the slot) over 720 ms; nothing fades a blank sheet in. The copy
 * enters 136 ms in (the +1,636 ms of the table): the title letter by letter (18 ms apart, each rising 0.2 em through a
 * 160 ms fade), then the summary, then the pills and the figures, each figure with its label as one unit.
 */
export function layerIn(layer: HTMLElement, at: DOMRect | null): Animation[] {
  return [liquidOpen(layer, originIn(layer, at), 720), ...copyIn(layer, T.copy - T.layer)];
}

/** The copy's entrance from `t0` ms: the title letter by letter, the summary, the pills and figures, the chrome. */
export function copyIn(layer: HTMLElement, t0: number): Animation[] {
  const anims: Animation[] = [];
  const letters = [...layer.querySelectorAll('.dsc-t .l')];
  letters.forEach((l, j) =>
    A(anims, l, [{ opacity: 0, top: '0.2em' }, { opacity: 1, top: '0em' }], { duration: 160, delay: t0 + j * 18, easing: 'cubic-bezier(.16,1,.3,1)' }),
  );
  const t1 = t0 + 120;
  A(anims, layer.querySelector('.dsc-sum'), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: t1 });
  layer.querySelectorAll('.dsc-pills > *').forEach((p, k) =>
    A(anims, p, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: t1 + 100 + k * 70 }),
  );
  layer.querySelectorAll('.dsc-figs > div').forEach((f, k) =>
    A(anims, f, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: t1 + 140 + k * 80 }),
  );
  A(anims, layer.querySelector('.dsc-k'), [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: t0 + 100 });
  A(anims, layer.querySelector('.dsc-x'), [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: t0 + 250 });
  A(anims, layer.querySelector('.dsc-deep'), [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: t0 + 300 });
  return anims;
}

/**
 * "Read another" (§7.13.1 "Swap inside the screen"; the mockup's swapLayer): the copy clears and the media fades
 * (`swapOut`, 320 ms), the board puts the new item in, and it enters (`swapIn`): the media cross-fades in, the copy
 * enters as on a read. The media is the deck with its caption row and its counter and keys (or a lone slide's strip):
 * they go and come together, so no blank deck or counter row ever stands alone (rstrip I-2).
 */
const MEDIA = '.dsc-strip, .dsc-sbox > .exp-strip';
export const SWAP_OUT = 320;
export function swapOut(layer: HTMLElement): void {
  layer
    .querySelectorAll('.dsc-t .l')
    .forEach((l, j) => l.animate([{ top: '0em', opacity: 1 }, { top: '-0.3em', opacity: 0 }], { duration: 240, delay: j * 6, easing: QIN, fill: 'forwards' }));
  layer
    .querySelectorAll(`.dsc-side, .dsc-figs, .dsc-deep, ${MEDIA}`)
    .forEach((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: QIN, fill: 'forwards' }));
}
export function swapIn(layer: HTMLElement): void {
  layer.getAnimations({ subtree: true }).forEach((a) => a.cancel());
  layer.querySelectorAll(MEDIA).forEach((el) => A([], el, [{ opacity: 0 }, { opacity: 1 }], { duration: 340, easing: 'linear' }));
  copyIn(layer, 60);
}

/**
 * The close (§7.13.4, owner 4 Dec: the entrance reversed): the copy leaves in the reverse of its entrance (the figures,
 * the pills, the summary, then the title's letters from the last, sinking back as they rose), while the screen itself
 * shrinks back into the card's place (`to`: the slot, or the board) and fades as it lands. The media goes with the
 * screen, so nothing holds alone and nothing goes in one frame. Transform and opacity only: the liquid edge's clip-path
 * close, on the compositor, could hold its first frame until the layer was removed (the owner's "stuck, then gone").
 * `at` is when the screen starts to move, `ms` how long it takes; the copy is out by ~360 ms.
 */
// Redesign: the screen leaves over 680 ms from +120 (800 ms in all), ~74% of the detail's own 1,080 ms entrance (the
// screen from +1,483, the copy done at +2,565; owner, 4 Dec: the exit ~70–80% of the entrance). wow-v4's 600 ms was
// tuned to its 850 ms open.
export const OUT = { at: 120, ms: 680 };
export function layerOut(layer: HTMLElement, to: DOMRect | null, at = OUT.at, ms = OUT.ms): Animation {
  const fade = (el: Element, delay: number, dy = 0, duration = 200) =>
    el.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: dy ? `translateY(${dy}px)` : 'none' },
      ],
      { duration, delay, easing: QIN, fill: 'forwards' },
    );
  [...layer.querySelectorAll('.dsc-figs > div')].reverse().forEach((f, k) => fade(f, k * 40, 10));
  [...layer.querySelectorAll('.dsc-pills > *')].reverse().forEach((p, k) => fade(p, 40 + k * 35, 8));
  layer.querySelectorAll('.dsc-sum').forEach((el) => fade(el, 110, 12));
  const letters = [...layer.querySelectorAll('.dsc-first .dsc-t .l')].reverse();
  letters.forEach((l, j) =>
    l.animate([{ opacity: 1, top: '0em' }, { opacity: 0, top: '0.2em' }], { duration: 160, delay: 150 + j * 12, easing: QIN, fill: 'forwards' }),
  );
  layer.querySelectorAll('.dsc-k, .dsc-x, .dsc-deep, .dsc-more').forEach((el) => fade(el, 0, 0, 180));
  const b = layer.getBoundingClientRect();
  const end = to
    ? `translate(${(to.left + to.width / 2 - (b.left + b.width / 2)).toFixed(1)}px, ${(to.top + to.height / 2 - (b.top + b.height / 2)).toFixed(1)}px) scale(${Math.max(0.05, to.width / b.width).toFixed(4)})`
    : 'scale(0.9)';
  return layer.animate(
    [
      { transform: 'none', opacity: 1, borderRadius: '0px' },
      { opacity: 1, offset: 0.7 },
      { transform: end, opacity: 0, borderRadius: '48px' },
    ],
    { duration: ms, delay: at, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' },
  );
}

/** A read with no scan (the list, reduced motion) closes as it opened: a short cross-fade, ~75% of the 240 ms open. */
export const FADE_OUT = 180;
export function layerFade(layer: HTMLElement): Animation {
  return layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_OUT, easing: 'linear', fill: 'forwards' });
}
