// The proof drum's turns and its control (§7.1, wow-hero; WCAG 2.2.2). The page starts it in CSS (globals.css, one
// 16 s pass, so the first turns need no JS); on mount this module takes over and keeps turning, one proof every 4 s, for
// as long as the hero is at the top and the tab is shown (the owner's default; `?loop=0` keeps the one CSS pass). It
// holds while the reveal's idle sweep runs, while a pointer is over the drum or focus is in the hero copy; reduced
// motion never turns it. A press on a segment turns the drum to that proof, a press on the line stops it on the proof in
// front, and either is for good. Not a writer: it survives `degrade` and re-applies its state after the restore.
import { removeEngAttr, setEngAttr, setEngStyle } from './dom';
import { hp } from './hero';
import { atHome } from './land';
import { afterRestore, type Mount } from './module';
import { use } from './services';

/** One proof's share of the cycle, and its hold before the roll (globals.css `hero-drum`: 3.5 s, then 500 ms). */
const STEP = 4000;
const HOLD = 3500;
/** After the idle sweep ends, the next turn waits at least this long, so the two never read as one motion. */
const AFTER_SWEEP = 600;
/** How often the loop looks at its clock (ms). */
const TICK = 100;

export const mount: Mount = (doc) => {
  const root = atHome() ? doc.querySelector<HTMLElement>('[data-testid=proof-drum]') : null;
  const wheel = root?.querySelector<HTMLElement>('.hero-drum-wheel');
  const view = root?.querySelector<HTMLElement>('.hero-drum-view');
  if (!root || !wheel || !view) return () => {};
  const copy = root.closest<HTMLElement>('[data-testid=hero-copy]');
  const hero = root.closest<HTMLElement>('[data-testid=hero]');
  const n = root.querySelectorAll('.hero-drum-face').length || 4;
  const motion = use('motion');
  /** The wheel's angle once the module owns it (deg, unwrapped), or null while the CSS cycle does. */
  let angle: number | null = null;
  /** A press stopped it: nothing turns it again. */
  let stopped = false;

  /** The wheel's unwrapped angle now: from the CSS animation's clock while it runs, else the module's, else 0. */
  const now = (): number => {
    if (angle !== null) return angle;
    const a = wheel.getAnimations()[0];
    const t = a ? Number(a.currentTime ?? 0) : n * STEP;
    if (!a || a.playState === 'finished' || t >= n * STEP) return -360;
    const seg = Math.floor(t / STEP),
      local = t - seg * STEP;
    // Mid-roll counts as half-way: the target is then chosen on the side the roll is heading.
    return -90 * seg - (local > HOLD ? 45 : 0);
  };

  const apply = () => {
    if (angle === null) return;
    const at = (((Math.round(-angle / 90) % n) + n) % n).toString();
    setEngStyle(root, '--drum-a', `${angle}deg`);
    setEngAttr(root, 'data-drum-at', at);
  };

  /** Turns the drum to proof `to` (the one in front, or the one the roll is heading to, when null), the short way. */
  const turnTo = (to: number | null) => {
    const cur = now();
    // At a hold, ceil(−cur / 90) is the face in front; mid-roll (−90·seg − 45) it is the face rolling in.
    const k = to ?? ((Math.ceil(-cur / 90) % n) + n) % n;
    const base = -90 * k;
    angle = base + 360 * Math.round((cur - base) / 360);
    apply();
  };

  // ---- the loop: the default (owner); `?loop=0` flips back to the one CSS pass ----
  const loop = new URLSearchParams(location.search).get('loop') !== '0';
  let timer = 0;
  let last = performance.now();
  let holdFrom = last;
  let sweeping = false;
  let sweepEnd = -Infinity;
  let hovered = false;
  let held = false;
  const blocked = () =>
    stopped || motion.reduced() || document.visibilityState === 'hidden' || hp() > 0 || hovered || !!copy?.matches(':focus-within');
  /** Held: the turn's clock stops, and the segment's fill with it (`data-drum-hold` pauses it in CSS). */
  const hold = (on: boolean) => {
    if (on === held) return;
    held = on;
    if (on) setEngAttr(root, 'data-drum-hold', '');
    else removeEngAttr(root, 'data-drum-hold');
  };
  const step = () => {
    const t = performance.now(),
      dt = t - last;
    last = t;
    // Off the top, a hidden tab, hover, focus in the hero copy, and the reveal's idle sweep (and a beat after it) hold
    // the clock where it is; nothing turns until all are gone, so the drum resumes only back at the top.
    const wait = blocked() || sweeping || t - sweepEnd < AFTER_SWEEP;
    hold(wait);
    if (wait) {
      holdFrom += dt;
      return;
    }
    if (t - holdFrom < HOLD) return;
    setEngStyle(root, '--drum-fill-delay', '0s');
    angle = now() - 90;
    apply();
    holdFrom = t + (STEP - HOLD); // the roll itself, then the next hold
  };
  const onIdle = (e: Event) => {
    sweeping = !!(e as CustomEvent<boolean>).detail;
    if (!sweeping) sweepEnd = performance.now();
  };
  const onEnter = () => (hovered = true);
  const onLeave = () => (hovered = false);
  if (loop && !motion.reduced()) {
    // Take over from the CSS pass where it is: the same face, the same point in its turn, its segment's fill continued.
    const a = wheel.getAnimations()[0];
    const c = a && a.playState !== 'finished' ? Number(a.currentTime ?? 0) : n * STEP;
    const t = performance.now();
    if (c < n * STEP) {
      const seg = Math.floor(c / STEP),
        local = c - seg * STEP;
      if (local < HOLD) {
        holdFrom = t - local;
        // The segment began filling at its roll in (4·seg − .5 s), or at load for the first.
        setEngStyle(root, '--drum-fill-delay', `${-(local + (seg ? STEP - HOLD : 0))}ms`);
      } else {
        holdFrom = t + (STEP - local);
        setEngStyle(root, '--drum-fill-delay', `${-(local - HOLD)}ms`);
      }
    }
    turnTo(null);
    setEngAttr(root, 'data-drum-loop', '');
    last = t;
    timer = window.setInterval(step, TICK);
    hero?.addEventListener('v3:idle', onIdle);
    root.addEventListener('pointerenter', onEnter);
    root.addEventListener('pointerleave', onLeave);
  }

  const stop = (to: number | null) => {
    stopped = true;
    clearInterval(timer);
    hold(false);
    removeEngAttr(root, 'data-drum-loop');
    turnTo(to);
  };
  const onTick = (e: Event) => {
    const b = (e.target as Element | null)?.closest<HTMLElement>('[data-drum-to]');
    if (!b || !root.contains(b)) return;
    stop(Number(b.dataset.drumTo));
  };
  const onLine = () => stop(null);
  root.addEventListener('click', onTick);
  view.addEventListener('click', onLine);
  const offRestore = afterRestore(() => {
    apply();
    if (loop && !stopped && angle !== null) setEngAttr(root, 'data-drum-loop', '');
    if (held) setEngAttr(root, 'data-drum-hold', '');
  });
  return () => {
    clearInterval(timer);
    hero?.removeEventListener('v3:idle', onIdle);
    root.removeEventListener('pointerenter', onEnter);
    root.removeEventListener('pointerleave', onLeave);
    root.removeEventListener('click', onTick);
    view.removeEventListener('click', onLine);
    offRestore();
  };
};
