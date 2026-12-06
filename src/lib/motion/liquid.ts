// The liquid mask (§6.3; the mockup's liquidAt, chat-mockup.html:1555–1566): the site's one reveal edge, a 72-point
// polygon clip-path with a sine wobble, grown from an origin. Used for panel cards growing in (560 ms), and by the
// takeover and page opens later. Stateless: reduced motion is read at call time, and is an instant cut (§3.4). It returns
// Web Animations, so the restore's `getAnimations()` cancels them and a caller ends one with `finish()` or `cancel()`.
import { bezier } from '../bezier';

const N = 72;
/** The keyframes sampled per animation (linear between them). */
const STEPS = 24;
/** `--ease` (§6.3). */
const EASE = bezier(0.16, 1, 0.3, 1);

type Origin = { x: number; y: number };
type Box = { width: number; height: number };

/**
 * The polygon at progress `t` (0 → 1: the radius from 0 to past the box's far corner) around `origin`, in the box's px.
 * `ph` is the wobble's phase (one per animation, so two reveals never wobble alike).
 */
export function liquidAt(t: number, origin: Origin, box: Box, ph = 0): string {
  const { x: cx, y: cy } = origin;
  const R = Math.hypot(Math.max(cx, box.width - cx), Math.max(cy, box.height - cy)) + 40;
  const r = R * t;
  const wob = 0.16 * Math.sin(Math.PI * t);
  const pts: string[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const rr = r * (1 + wob * (0.55 * Math.sin(3 * a + ph + t * 5) + 0.45 * Math.sin(5 * a - ph * 1.7 - t * 3)));
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)}px ${(cy + Math.sin(a) * rr).toFixed(1)}px`);
  }
  return `polygon(${pts.join(',')})`;
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A finished animation with no effect: reduced motion's cut (no polygon keyframes, R8), whose `finished` resolves. */
function cut(): Animation {
  const a = new Animation();
  a.play();
  a.finish();
  return a;
}

function run(el: HTMLElement, origin: Origin, ms: number, open: boolean, ease: (t: number) => number = EASE): Animation {
  if (reduced()) return cut();
  const box = { width: el.offsetWidth, height: el.offsetHeight };
  const ph = Math.random() * 6.28;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const k = ease(i / STEPS);
    frames.push({ clipPath: liquidAt(open ? k : 1 - k, origin, box, ph) });
  }
  // fill 'none': once it ends the element has no clip left (an open shows all of it).
  return el.animate(frames, { duration: ms, easing: 'linear', fill: open ? 'none' : 'forwards' });
}

/** Reveals `el` through the liquid edge from `origin` (px in the element's box) over `ms`. */
export function liquidOpen(el: HTMLElement, origin: Origin, ms: number): Animation {
  return run(el, origin, ms, true);
}

/**
 * Hides `el` back into `origin` over `ms`; it stays hidden at the end until the caller cancels the animation. `ease`
 * (default `--ease`) shapes the radius over time: a large element's close reads better on a curve that keeps its edge
 * on screen longer (the detail screen's, `--ease2`).
 */
export function liquidClose(el: HTMLElement, origin: Origin, ms: number, ease?: (t: number) => number): Animation {
  return run(el, origin, ms, false, ease);
}
