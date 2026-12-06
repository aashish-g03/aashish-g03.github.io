
/**
 * TypeOn, the one phone typing primitive (phone-motion spec §2.4). A cosmetic clip over text that stays in the DOM:
 * `set(p)` shows the first floor(p·n) characters by clipping at their measured right edge (stepped, never
 * interpolated); `set(1)` removes the clip. Edges are measured with a Range per character, after `document.fonts.ready`,
 * on `loadingdone` and on width resizes. An element that renders on more than one line isn't a target: it rests static
 * and unclipped. The optional caret is an aria-hidden sibling at the clip edge, shown only while 0 < p < 1. It's
 * inserted *before* the element, so the element keeps its `:last-child` styling (the hero strip's row padding).
 *
 * Scroll-reached typing (controller ruling 2026-10-31, phone-motion checkpoint): `play()` types from empty to complete
 * on a timer of TYPE_MS, so a target never rests half-typed; `reset()` empties it (scrolled back above its start) so
 * it types again next time; `finish()` rests it complete at once (already past its start). play() is a no-op while
 * typing or once complete.
 */
export type TypeOn = { readonly isTarget: boolean; set(progress: number): void; play(): void; reset(): void; finish(): void; measure(): void; destroy(): void };

/** The one typing cadence on phones: every scroll-reached target types in this long, whatever its length. */
export const TYPE_MS = 500;

export function createTypeOn(el: HTMLElement, opts: { caret?: boolean } = {}): TypeOn {
  let edges: number[] = [0]; // edges[k] = right edge after k characters, from the element's left
  let target = false;
  let progress = 1;
  let alive = true;
  let width = typeof window !== 'undefined' ? window.innerWidth : 0;
  let raf = 0; // the running play() frame, 0 when idle
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };

  let caret: HTMLSpanElement | null = null;
  if (opts.caret) {
    caret = document.createElement('span');
    caret.setAttribute('aria-hidden', 'true');
    caret.className = 'pm-caret';
    caret.textContent = '▍';
    Object.assign(caret.style, { position: 'absolute', color: 'var(--color-accent)', pointerEvents: 'none', visibility: 'hidden' });
    el.before(caret);
  }

  function apply() {
    const typing = target && progress > 0 && progress < 1;
    if (!target || progress >= 1) {
      el.style.clipPath = '';
    } else {
      const n = edges.length - 1;
      const k = Math.min(n, Math.max(0, Math.floor(progress * n)));
      el.style.clipPath = `inset(0 calc(100% - ${edges[k]}px) 0 0)`;
      if (caret) {
        caret.style.left = `${el.offsetLeft + edges[k]}px`;
        caret.style.top = `${el.offsetTop}px`;
      }
    }
    if (caret) caret.style.visibility = typing ? 'visible' : 'hidden';
  }

  function measure() {
    if (!alive) return;
    const box = el.getBoundingClientRect();
    const left = box.left;
    // Range rects are in screen px; the clip is in the element's own px. An x-scaled ancestor would mis-place it.
    const scale = el.offsetWidth > 0 && box.width > 0 ? box.width / el.offsetWidth : 1;
    const next = [0];
    let top: number | null = null;
    let lines = 1;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      for (let i = 0; i < node.length; i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        const prev = next[next.length - 1];
        if (r.width === 0 && r.height === 0) {
          next.push(prev); // collapsed whitespace: no box, so it neither starts a line nor moves the edge
          continue;
        }
        if (top === null) top = r.top;
        else if (Math.abs(r.top - top) > r.height / 2) lines++;
        next.push(Math.max(prev, (r.right - left) / scale));
      }
    }
    range.detach?.();
    edges = next;
    target = edges.length > 1 && lines === 1;
    apply();
  }

  const onResize = () => {
    if (window.innerWidth === width) return;
    width = window.innerWidth;
    measure();
  };
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  fonts?.ready.then(measure, () => {});
  fonts?.addEventListener('loadingdone', measure);
  window.addEventListener('resize', onResize);
  measure();

  return {
    get isTarget() {
      return target;
    },
    set(p: number) {
      progress = p;
      apply();
    },
    play() {
      if (raf || progress >= 1) return;
      const t0 = performance.now();
      const tick = (now: number) => {
        progress = Math.min(1, Math.max(0, (now - t0) / TYPE_MS));
        apply();
        raf = progress < 1 ? requestAnimationFrame(tick) : 0;
      };
      progress = 0;
      apply();
      raf = requestAnimationFrame(tick);
    },
    reset() {
      stop();
      progress = 0;
      apply();
    },
    finish() {
      stop();
      progress = 1;
      apply();
    },
    measure,
    destroy() {
      stop();
      alive = false;
      fonts?.removeEventListener('loadingdone', measure);
      window.removeEventListener('resize', onResize);
      el.style.clipPath = '';
      caret?.remove();
      caret = null;
    },
  };
}

