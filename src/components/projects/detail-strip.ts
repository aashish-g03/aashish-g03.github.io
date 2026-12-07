// The detail screen's behaviour (§7.13.4, §7.15; Task 42; strip A, owner, research 2 A): the media strip as a carousel of
// whole slides, its counter, keys and deck, its edge fades and pinch while it moves, and the "scroll for more ↓" cue (the
// strip's size is CSS's, before first paint). Plain DOM on the board's own
// detail (React renders it with none of these inline styles, so they are never overwritten); the board binds it to the
// open screen and disposes it on close or swap. Native scrolling throughout: touch, trackpads and keys scroll the strip
// as any scroller; a mouse drags it, and a vertical wheel over it moves it sideways until an end.

/** A fade: at most 48 px, over the clipped part of an off-screen slide only (§7.15). */
const FADE = 48;
/** The pinch: at most 12% toward an edge with more content (§7.13.4); a little more of it with speed. */
const PINCH = 0.12;
/** The scroll cue leaves after 40 px of scroll and returns at the top (§7.15). */
const CUE_AWAY = 40;
const AT_TOP = 2;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** Above bp-drawer the detail is the poster layer (§7.13.4); at and below it, page content. */
const POSTER = '(min-width: 861px)';
/** Strip A: a move of one slide, the leaving card 24 px out to the side as the arriving one rises from the deck (§7.14). */
const ADVANCE_MS = 320;
const ADVANCE_PX = 24;
const EASE2 = 'cubic-bezier(.625,.05,0,1)';
/** A vertical wheel's travel (px) for one slide; then the strip ignores the wheel until its move has ended. */
const WHEEL_STEP = 40;
/** A pause in the wheel (ms) that ends a gesture: the next wheel event starts a new one (one slide per gesture). */
const WHEEL_QUIET = 160;
const DECK = 'translate(14px, 5px) rotate(1.3deg)';

export function bindDetail(dsc: HTMLElement, reduced: () => boolean): () => void {
  const poster = matchMedia(POSTER);
  const first = dsc.querySelector<HTMLElement>('.dsc-first');
  const strip = first?.querySelector<HTMLElement>('.dsc-strip') ?? null;
  const track = strip?.querySelector<HTMLElement>('.dsc-track') ?? null;
  const slides = track ? [...track.children].filter((c): c is HTMLElement => c instanceof HTMLElement) : [];
  const box = strip?.parentElement ?? null;
  const fadeL = box?.querySelector<HTMLElement>('.dsc-fade.l') ?? null;
  const fadeR = box?.querySelector<HTMLElement>('.dsc-fade.r') ?? null;
  const keys = box ? [...box.querySelectorAll<HTMLElement>('.strip-key')] : [];
  const count = box?.querySelector<HTMLElement>('.strip-count') ?? null;
  const offs: (() => void)[] = [];
  const listen = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
    el.addEventListener(type, fn, o);
    offs.push(() => el.removeEventListener(type, fn, o));
  };

  // ---- the strip's size: CSS's (U25, 0f; the first band's column, globals.css), from before first paint ----
  const layout = () => {
    if (!first || !strip || !track) return;
    place();
    paint();
  };

  // The fades sit over the strip's edges (siblings in the strip's box, placed on the strip's own box).
  const place = () => {
    if (!strip) return;
    const box = { top: strip.offsetTop, left: strip.offsetLeft, w: strip.offsetWidth, h: strip.offsetHeight };
    // Each fade starts at its edge; its length is the clipped part (--w, ≤ 48 px), set by paint. CSS moves the far ones
    // back by their own length.
    for (const [f, end] of [
      [fadeL, false],
      [fadeR, true],
    ] as const) {
      if (!f) continue;
      f.style.top = `${box.top}px`;
      f.style.left = `${end ? box.left + box.w : box.left}px`;
      f.style.height = `${box.h}px`;
    }
  };

  // ---- strip A: whole slides; the counter, the keys and the deck follow the first slide in view ----
  /** A slide and the gap after it. */
  const step = () => (slides.length > 1 ? slides[1].offsetLeft - slides[0].offsetLeft : (strip?.clientWidth ?? 1)) || 1;
  /** How many whole slides the strip shows: two above bp-drawer where they fit (CSS sizes it so), else one. */
  const shown = () => {
    if (!strip || !slides.length) return 1;
    const gap = step() - slides[0].offsetWidth;
    return Math.max(1, Math.min(2, Math.floor((strip.clientWidth + gap + 1) / step())));
  };
  const end = () => Math.max(0, slides.length - shown());
  const at = () => (strip ? Math.max(0, Math.min(end(), Math.round(strip.scrollLeft / step()))) : 0);
  const sync = (k = at()) => {
    if (!box || slides.length < 2) return;
    const n = track?.children.length ?? slides.length;
    const v = shown();
    // Every slide already in view (two on a two-slide item above bp-drawer): nothing to page, so no counter, keys or deck,
    // as for a one-slide item (controller ruling, batch D; CSS hides them on `data-all`).
    const all = n <= v;
    if (box.hasAttribute('data-all') !== all) box.toggleAttribute('data-all', all);
    const one = `${k + 1} / ${n}`;
    const two = v > 1 ? `${k + 1}–${k + v} / ${n}` : one;
    for (const [sel, text] of [
      ['.sc-wide', two],
      ['.sc-narrow', one],
    ] as const) {
      const el = count?.querySelector<HTMLElement>(sel);
      if (el && el.textContent !== text) el.textContent = text;
    }
    for (const key of keys) {
      const stop = key.dataset.dir === '-1' ? k <= 0 : k >= end();
      if (key.getAttribute('aria-disabled') !== String(stop)) key.setAttribute('aria-disabled', String(stop));
    }
    // The caption under the keys keeps its end clear for them (the last slide shown); the others run their width.
    slides.forEach((sl, i) => sl.toggleAttribute('data-keys', !all && i === k + v - 1));
    const left = String(Math.max(0, Math.min(2, n - k - v)));
    if (box.getAttribute('data-left') !== left) box.setAttribute('data-left', left);
  };
  let moving = 0;
  /**
   * A key's, an arrow key's or a wheel's move to slide `to`: the strip lands on it at once, and over 320 ms (--ease2) the
   * cards slide there from where they were: the one leaving slides 24 px out and fades, the one arriving rises from the deck
   * (going back, comes in from the side as the leaving one sinks into the deck). Instant under reduced motion.
   */
  const go = (to: number) => {
    if (!strip) return;
    const from = at();
    to = Math.max(0, Math.min(end(), to));
    if (to === from) return;
    const v = shown();
    for (const sl of slides) for (const an of sl.getAnimations()) an.cancel();
    clearTimeout(moving);
    const s0 = strip.scrollLeft;
    if (!reduced()) strip.setAttribute('data-moving', '');
    strip.scrollLeft = to * step();
    const dx = strip.scrollLeft - s0;
    sync(to);
    paint();
    if (reduced()) return;
    moving = window.setTimeout(() => strip.removeAttribute('data-moving'), ADVANCE_MS + 20);
    const fwd = to > from;
    const was = (i: number) => i >= from && i < from + v;
    const now = (i: number) => i >= to && i < to + v;
    const o = { duration: ADVANCE_MS, easing: EASE2 };
    slides.forEach((sl, i) => {
      if (was(i) && now(i)) sl.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], o);
      else if (was(i))
        sl.animate(
          [
            { transform: `translateX(${dx}px)`, opacity: 1, zIndex: 1 },
            { transform: fwd ? `translateX(${dx - ADVANCE_PX}px)` : `translateX(${dx}px) ${DECK}`, opacity: 0, zIndex: 1 },
          ],
          o,
        );
      else if (now(i)) sl.animate([{ transform: fwd ? DECK : `translateX(${-ADVANCE_PX}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { ...o, fill: 'backwards' });
    });
  };

  // ---- fades, pinch and cue, from the scroll position ----
  let taper = 0.65;
  let last = { p: 0, t: 0 };
  let raf = 0;
  const paint = () => {
    if (!strip) return;
    const S = strip.clientWidth;
    const x = strip.scrollLeft;
    const max = strip.scrollWidth - S;
    const L = x > 2;
    const R = x < max - 2;
    const la = clamp(x / 24);
    const ra = clamp((max - x) / 24);
    let wl = 0;
    let wr = 0;
    for (const s of slides) {
      const pos = s.offsetLeft - x;
      const size = s.offsetWidth;
      // Cut by more than 1 px: the fade covers the clipped part only.
      if (pos < -1 && pos + size > 0) wl = clamp(pos + size, 0, FADE);
      if (pos < S && pos + size > S + 1) wr = clamp(S - pos, 0, FADE);
      // The pinch: toward an edge with more content, never at the true start or end, and never over a slide fully in
      // view (§7.15; rstrip I-1: with two in view the second sat at scaleY .98 at rest). Only a slide the strip cuts,
      // which is one moving past an edge, pinches.
      const c = pos + size / 2;
      const d = clamp(Math.abs(c - S / 2) / (S / 2));
      const g = c < S / 2 ? la : ra;
      const whole = pos >= -1 && pos + size <= S + 1;
      const k = whole ? 1 : 1 - d * d * PINCH * taper * g;
      // On the picture only, never on its caption row.
      const pic = s.querySelector<HTMLElement>('.dsl') ?? s;
      pic.style.transform = k < 0.9995 ? `scaleY(${k.toFixed(4)})` : '';
    }
    if (fadeL) {
      fadeL.toggleAttribute('data-on', L && wl > 0);
      fadeL.style.setProperty('--w', `${wl}px`);
    }
    if (fadeR) {
      fadeR.toggleAttribute('data-on', R && wr > 0);
      fadeR.style.setProperty('--w', `${wr}px`);
    }
  };
  // While it moves, the pinch deepens with speed and eases back once it stops.
  const frame = (now: number) => {
    raf = 0;
    if (!strip) return;
    const x = strip.scrollLeft;
    const dt = Math.max(1, now - (last.t || now - 16));
    const speed = Math.abs(x - last.p) / dt / Math.max(1, strip.clientHeight / 1000);
    last = { p: x, t: now };
    const want = reduced() ? 0.65 : 0.65 + 0.35 * clamp(speed / 2.4);
    taper += (want - taper) * (want > taper ? 1 - Math.exp(-dt / 80) : 1 - Math.exp(-dt / 140));
    paint();
    if (Math.abs(taper - want) > 0.004 || speed > 0.01) raf = requestAnimationFrame(frame);
    else last = { p: x, t: 0 };
  };
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };

  if (strip) {
    listen(
      strip,
      'scroll',
      () => {
        kick();
        if (!strip.hasAttribute('data-moving')) sync();
      },
      { passive: true },
    );
    // The keys, and the arrow keys with focus on the strip or its keys (strip A).
    if (box) {
      listen(box, 'click', (e) => {
        const key = (e.target as Element).closest<HTMLElement>('.strip-key');
        if (!key || key.getAttribute('aria-disabled') === 'true') return;
        go(at() + Number(key.dataset.dir));
      });
      listen(box, 'keydown', (e) => {
        if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        go(at() + (e.key === 'ArrowRight' ? 1 : -1));
      });
    }
    // A vertical wheel over the horizontal strip moves it sideways, until an end: then the screen scrolls (the
    // mockup's carousel). A sideways wheel or a trackpad's sideways swipe scrolls it natively.
    listen(
      strip,
      'wheel',
      (e) => {
        // Only in the poster layout (a layer above bp-drawer): in the page's flow (≤ bp-drawer) the page keeps its wheel.
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || !poster.matches) return;
        const dl = e.deltaY * (e.deltaMode === 1 ? 32 : 1);
        const k = at();
        if ((dl > 0 && k >= end()) || (dl < 0 && k <= 0)) return;
        e.preventDefault();
        // One slide per gesture (strip A: whole slides only; rstrip minor 4): a gesture is a run of wheel events with no
        // pause of WHEEL_QUIET, so a trackpad's inertial tail never steps through every slide; the next gesture starts
        // after the pause, and never while a move runs.
        const t = e.timeStamp;
        if (t - wheelT > WHEEL_QUIET) {
          wheel = 0;
          stepped = false;
        }
        wheelT = t;
        if (stepped || strip.hasAttribute('data-moving')) return;
        wheel += dl;
        if (Math.abs(wheel) < WHEEL_STEP) return;
        go(k + Math.sign(wheel));
        wheel = 0;
        stepped = true;
      },
      { passive: false },
    );
    let wheel = 0;
    let wheelT = -1e9;
    let stepped = false;
    // A mouse drags it (touch scrolls it natively), then it eases to the nearest slide; the click that ends a drag opens nothing.
    let drag: { id: number; p0: number; s0: number; moved: boolean } | null = null;
    listen(strip, 'pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { id: e.pointerId, p0: e.clientX, s0: strip.scrollLeft, moved: false };
    });
    listen(strip, 'pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = e.clientX - drag.p0;
      if (!drag.moved && Math.abs(d) < 4) return;
      if (!drag.moved) {
        drag.moved = true;
        strip.setAttribute('data-grab', '');
        try {
          strip.setPointerCapture(e.pointerId);
        } catch {
          /* a synthetic pointer */
        }
      }
      strip.scrollLeft = drag.s0 - d;
    });
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      if (!moved) {
        strip.removeAttribute('data-grab');
        return;
      }
      // Re-enabling snap jumps to a snap point: start from where the drag left it, then ease to the nearest slide.
      const left = strip.scrollLeft;
      const k = at();
      strip.removeAttribute('data-grab');
      strip.scrollLeft = left;
      strip.scrollTo({ left: k * step(), behavior: reduced() ? 'auto' : 'smooth' });
      const stop = (c: MouseEvent) => {
        c.preventDefault();
        c.stopPropagation();
      };
      strip.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => strip.removeEventListener('click', stop, { capture: true }), 0);
    };
    listen(strip, 'pointerup', up);
    listen(strip, 'pointercancel', up);
  }

  // ---- "scroll for more ↓" (§7.15): while the screen has more below; away after 40 px, back at the top ----
  let away = false;
  const more = () => {
    const st = dsc.scrollTop;
    if (st > (reduced() ? AT_TOP : CUE_AWAY)) away = true;
    else if (st <= AT_TOP) away = false;
    const rest = dsc.scrollHeight - dsc.clientHeight - st;
    dsc.toggleAttribute('data-more', getComputedStyle(dsc).overflowY !== 'visible' && rest > AT_TOP && !away);
  };
  listen(dsc, 'scroll', more, { passive: true });

  // A wide diagram (Spark's data model, `pre.dsc-er`) pans sideways in its own box, and iOS hides the scrollbar until a
  // swipe: while more of it lies to the right, its right edge fades (U104; globals.css `.dsc-er[data-more]`).
  const ers = [...dsc.querySelectorAll<HTMLElement>('.dsc-er')];
  const erMore = () => {
    for (const er of ers) er.toggleAttribute('data-more', er.scrollLeft + er.clientWidth < er.scrollWidth - 1);
  };
  for (const er of ers) listen(er, 'scroll', erMore, { passive: true });

  const relayout = () => {
    layout();
    sync();
    more();
    erMore();
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(relayout) : null;
  if (first) ro?.observe(first);
  ro?.observe(dsc);
  addEventListener('resize', relayout);
  relayout();
  // Webfonts can move the copy band once they land.
  let gone = false;
  void document.fonts?.ready.then(() => {
    if (!gone && dsc.isConnected) relayout();
  });

  return () => {
    gone = true;
    offs.forEach((f) => f());
    ro?.disconnect();
    removeEventListener('resize', relayout);
    cancelAnimationFrame(raf);
    clearTimeout(moving);
  };
}
