/**
 * Physical press feel (measured on giga.ai): `--press` goes 0→1 linearly in 40ms on press and springs back exponentially
 * (τ = 50ms) on release. Space presses on keydown and releases on keyup; Enter releases after 110ms; leaving cancels.
 * Properties driven by `--press` must carry no CSS transition. Never preventDefault a Space keydown (the click needs it).
 *
 * React-free, so the engine can bind its own controls (`src/lib/press.ts` re-exports it and wraps it in `usePress`).
 * `write` sets `--press` (default: `el.style`); the engine passes its `dom.ts` writer so a restore can strip it.
 */
export function bindPress(el: HTMLElement, write: (v: string) => void = (v) => el.style.setProperty('--press', v)): () => void {
  // Reduced motion (read at each press, so an OS change applies at once): the press shows instantly, with no spring.
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let v = 0;
  let down = false;
  let raf = 0;
  let last = 0;
  let enterTimer: ReturnType<typeof setTimeout> | undefined;
  const frame = (t: number) => {
    const dt = last ? t - last : 16;
    last = t;
    v = down ? Math.min(1, v + dt / 40) : v * Math.exp(-dt / 50);
    if (!down && v < 0.01) v = 0;
    write(v.toFixed(3));
    // Held at full depth there is nothing left to draw until release restarts the loop.
    raf = (down && v < 1) || (!down && v > 0) ? requestAnimationFrame(frame) : 0;
    if (!raf) last = 0;
  };
  const run = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const press = () => {
    down = true;
    if (reduce.matches) write('1');
    else run();
  };
  const release = () => {
    down = false;
    if (reduce.matches) {
      v = 0;
      write('0');
    } else run();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === ' ' && !e.repeat) press();
    // Enter jumps straight to full depth: on an invalid form SEND moves focus away in the same tick (blur releases),
    // so a press that waited for the first frame would never show.
    if (e.key === 'Enter') {
      down = true;
      v = 1;
      write('1');
      clearTimeout(enterTimer);
      enterTimer = setTimeout(release, 110);
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === ' ') release();
  };
  const onDown = (e: PointerEvent) => {
    if (e.button === 0) press();
  };
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointerup', release);
  el.addEventListener('pointerleave', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('keydown', onKeyDown);
  el.addEventListener('keyup', onKeyUp);
  el.addEventListener('blur', release);
  return () => {
    cancelAnimationFrame(raf);
    clearTimeout(enterTimer);
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointerup', release);
    el.removeEventListener('pointerleave', release);
    el.removeEventListener('pointercancel', release);
    el.removeEventListener('keydown', onKeyDown);
    el.removeEventListener('keyup', onKeyUp);
    el.removeEventListener('blur', release);
  };
}
