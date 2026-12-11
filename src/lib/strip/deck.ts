// The Experience media deck (owner, Dec 10; §7.14): an item's slides as one stack of cards, no library and no scroller.
// The top card is always whole; behind it the next one or two show as offset blank edges. The keys, the arrow keys (focus
// on the deck), a mouse drag or a touch swipe take the top card off and bring the next one forward (or, going back, the
// last one back on top); so does a trackpad's sideways swipe, one card per gesture. A drag past COMMIT of the card's width commits; short of it the card springs back. Only
// horizontal gestures are claimed (CSS: touch-action: pan-y), so a vertical swipe over the deck still scrolls the page.
// Under reduced motion the cards swap at once (U115). Each card's place is its `data-d` (0 on top, 1–3 behind, -1
// gone by), rendered at slide 1 by ExpStrip; the CSS (globals.css, "the deck") draws every place and its transition.
// Bound by /experience/'s reading frame (each article's strip) and by StripBinder (Home's Forge Full view, U110).

import { removeEngAttr, setEngAttr, setEngStyle, written } from '@/engine/dom';

/** The CSS's --deck-ms: the advance, the spring back and a commit's travel. */
const MOVE_MS = 320;
/** The scan-line nod over a card that comes to the top going forward (globals.css .exp-slide[data-scan]). */
const SCAN_MS = 300;
/** A drag past this share of the card's width commits. */
const COMMIT = 0.4;
/** A touch flick commits from FLICK_MIN of the width at FLICK px/ms or faster (a mouse commits by distance only). */
const FLICK = 0.5;
const FLICK_MIN = 0.15;
/** A press moves this far before it is a drag (or, on touch, a vertical scroll the browser keeps). */
const SLOP = 6;
/** Past an end the card gives at most this much, at a quarter of the pointer's travel. */
const RUBBER = 24;
/** A wheel gesture (a trackpad swipe and its momentum) ends after this long with no wheel event (§7.14's 160 ms). */
const WHEEL_GAP = 160;
/** A card going by leaves this far past where it was let go (the CSS's -24 px for a key's advance). */
const OUT_PX = 24;

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export type Deck = {
  /** The top card's index. */
  at(): number;
  /** Brings card `to` to the top (clamped): animated, or `instant` (a newly selected item starts at its first card). */
  go(to: number, opts?: { instant?: boolean }): void;
  dispose(): void;
};

const decks = new WeakMap<HTMLElement, Deck>();

/** The deck bound to an `.exp-strip`, if any. */
export const deckOf = (box: HTMLElement): Deck | undefined => decks.get(box);

/** Binds the `.exp-strip` box; returns its deck. */
export function bindDeck(box: HTMLElement, opts: { wheelY?: () => boolean } = {}): Deck {
  const m = box.querySelector<HTMLElement>(':scope > .exp-media');
  const cards = m ? [...m.children].filter((c): c is HTMLElement => c.classList.contains('exp-slide')) : [];
  const n = cards.length;
  if (!m || n < 2) return { at: () => 0, go: () => {}, dispose: () => {} };
  decks.get(box)?.dispose();

  let k = 0;
  const ac = new AbortController();
  const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, type: K, fn: (e: HTMLElementEventMap[K]) => void, o: AddEventListenerOptions = {}) =>
    el.addEventListener(type, fn as EventListener, { ...o, signal: ac.signal });
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number) => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };

  /** The inline styles a drag or a commit's travel leaves on cards (cleared before any other move). */
  const styled = new Set<HTMLElement>();
  const style = (el: HTMLElement, prop: string, v: string | null) => {
    setEngStyle(el, prop, v);
    if (v !== null) styled.add(el);
  };
  const unstyle = () => {
    for (const el of styled) for (const p of ['transform', 'opacity', 'visibility', '--p', '--q']) setEngStyle(el, p, null);
    styled.clear();
  };

  /** Writes every card's place for top card `top`, the hidden cards out of reach, the counter, keys and caption row. */
  const place = (top: number) => {
    const ae = document.activeElement;
    cards.forEach((c, i) => {
      const d = String(Math.max(-1, Math.min(3, i - top)));
      if (c.getAttribute('data-d') !== d) c.setAttribute('data-d', d);
      if (written()) return;
      if (i === top) {
        if (c.hasAttribute('inert')) removeEngAttr(c, 'inert');
        if (c.hasAttribute('aria-hidden')) removeEngAttr(c, 'aria-hidden');
      } else {
        // Focus inside a card that leaves (a scene's pause key) goes to the deck, never to the page's start.
        if (ae && c.contains(ae)) m.focus({ preventScroll: true });
        if (!c.hasAttribute('inert')) setEngAttr(c, 'inert', '');
        if (c.getAttribute('aria-hidden') !== 'true') setEngAttr(c, 'aria-hidden', 'true');
      }
    });
    const count = box.querySelector<HTMLElement>('.strip-count');
    const text = `${top + 1} / ${n}`;
    if (count && count.textContent !== text) count.textContent = text;
    for (const key of box.querySelectorAll<HTMLElement>('.strip-key')) {
      const end = key.dataset.dir === '-1' ? top <= 0 : top >= n - 1;
      if (key.getAttribute('aria-disabled') !== String(end)) key.setAttribute('aria-disabled', String(end));
    }
    box.querySelectorAll<HTMLElement>('.exp-caps > .exp-cap').forEach((c, i) => {
      if (c.hasAttribute('data-on') !== (i === top)) c.toggleAttribute('data-on', i === top);
    });
  };

  const go = (to: number, opts: { instant?: boolean } = {}) => {
    to = Math.max(0, Math.min(n - 1, to));
    if (drag) endDrag(null);
    unstyle();
    const fwd = to > k;
    if (opts.instant) m.setAttribute('data-instant', '');
    k = to;
    place(k);
    if (opts.instant) {
      void m.offsetWidth; // the places land with no transition, then transitions are back for the next move
      m.removeAttribute('data-instant');
      return;
    }
    if (fwd && !reduced()) {
      const c = cards[k];
      c.setAttribute('data-scan', '');
      later(() => c.removeAttribute('data-scan'), SCAN_MS + 40);
    }
  };

  // ---- the keys and the arrow keys ----
  on(box, 'click', (e) => {
    const key = (e.target as Element).closest<HTMLElement>('.strip-key');
    if (!key || !box.contains(key) || key.getAttribute('aria-disabled') === 'true') return;
    go(k + Number(key.dataset.dir));
  });
  on(box, 'keydown', (e) => {
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || e.defaultPrevented) return;
    e.preventDefault();
    go(k + (e.key === 'ArrowRight' ? 1 : -1));
  });

  // ---- a drag (mouse) or a swipe (touch, pen): the top card follows the pointer sideways ----
  let drag: { id: number; type: string; x0: number; y0: number; t: number[]; x: number[]; dx: number; w: number; on: boolean } | null = null;
  /** The pointer's travel as the cards show it: a quarter of it, at most RUBBER, past an end. */
  const shown = (dx: number) => ((dx < 0 && k >= n - 1) || (dx > 0 && k <= 0) ? Math.sign(dx) * Math.min(RUBBER, Math.abs(dx) / 4) : dx);
  const render = (dx: number) => {
    if (!drag || reduced()) return;
    const x = shown(dx);
    // The card under the moving one shows its face fully by the commit point (no half-blank wash past it).
    const p = Math.min(1, Math.abs(x) / (drag.w * COMMIT));
    const top = cards[k];
    if (x > 0 && k > 0) {
      // Back: the card gone by comes in from the left over the top one, which starts to blank into an edge.
      const prev = cards[k - 1];
      style(top, 'transform', null);
      style(prev, 'transform', `translateX(${x - drag.w - OUT_PX}px)`);
      style(prev, 'opacity', String(p));
      style(prev, 'visibility', 'visible');
      style(m, '--q', String(p));
      style(m, '--p', null);
    } else {
      if (k > 0) for (const q of ['transform', 'opacity', 'visibility']) style(cards[k - 1], q, null);
      style(top, 'transform', `translateX(${x}px)`);
      style(m, '--p', String(k < n - 1 ? p : 0));
      style(m, '--q', null);
    }
  };
  const endDrag = (commit: -1 | 0 | 1 | null) => {
    const d = drag;
    drag = null;
    if (!d || !d.on) return;
    m.removeAttribute('data-grab');
    if (commit === null || commit === 0 || reduced()) {
      unstyle();
      if (commit) go(k + commit);
      else place(k);
      return;
    }
    const to = k + commit;
    if (to < 0 || to >= n) {
      unstyle();
      return;
    }
    // Forward: the card let go keeps going left from where it is as it fades (not back to the key's -24 px place).
    const out = commit === 1 ? cards[k] : null;
    const x = shown(d.dx);
    unstyle();
    k = to;
    if (out) {
      style(out, 'transform', `translateX(${Math.min(0, x) - OUT_PX}px)`);
      style(out, 'opacity', '0');
      later(() => {
        if (out.getAttribute('data-d') !== '0') for (const p of ['transform', 'opacity']) setEngStyle(out, p, null);
        styled.delete(out);
      }, MOVE_MS + 40);
    }
    place(k);
  };
  on(m, 'dragstart', (e) => e.preventDefault());
  on(m, 'pointerdown', (e) => {
    if (written() || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { id: e.pointerId, type: e.pointerType, x0: e.clientX, y0: e.clientY, t: [e.timeStamp], x: [e.clientX], dx: 0, w: cards[k].getBoundingClientRect().width || 1, on: false };
  });
  on(m, 'pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    // The button is up but no pointerup came (released over another window): the drag ends here, where it is.
    if (drag.type === 'mouse' && !(e.buttons & 1)) return release(e);
    const dx = e.clientX - drag.x0;
    const dy = e.clientY - drag.y0;
    if (!drag.on) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      // A vertical start on touch is the page's scroll (touch-action: pan-y gives it to the browser): let it go.
      if (Math.abs(dy) > Math.abs(dx)) {
        drag = null;
        return;
      }
      drag.on = true;
      m.setAttribute('data-grab', '');
      try {
        m.setPointerCapture(e.pointerId);
      } catch {
        /* a synthetic pointer */
      }
    }
    drag.dx = dx;
    drag.t.push(e.timeStamp);
    drag.x.push(e.clientX);
    if (drag.t.length > 6) {
      drag.t.shift();
      drag.x.shift();
    }
    render(dx);
  });
  const release = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    if (!d.on) {
      drag = null;
      return;
    }
    const dt = d.t[d.t.length - 1] - d.t[0];
    const v = dt > 0 ? (d.x[d.x.length - 1] - d.x[0]) / dt : 0;
    const far = Math.abs(d.dx) >= COMMIT * d.w;
    const flick = d.type !== 'mouse' && Math.abs(d.dx) >= FLICK_MIN * d.w && Math.abs(v) >= FLICK && Math.sign(v) === Math.sign(d.dx);
    endDrag(far || flick ? (d.dx < 0 ? 1 : -1) : 0);
    // A drag never clicks what it started on (a link, a scene's key).
    const stop = (c: MouseEvent) => {
      c.preventDefault();
      c.stopPropagation();
    };
    m.addEventListener('click', stop, { capture: true, once: true });
    later(() => m.removeEventListener('click', stop, { capture: true }), 0);
  };
  on(m, 'pointerup', release);
  // A cancel (the browser took the gesture) or a lost capture springs back. Only the deck's own capture: a touch is
  // captured to what it pressed, and taking it over fires that child's lostpointercapture, which bubbles here.
  on(m, 'pointercancel', (e) => drag && e.pointerId === drag.id && endDrag(0));
  on(m, 'lostpointercapture', (e) => e.target === m && drag && e.pointerId === drag.id && endDrag(0));
  on(window, 'blur', () => drag && endDrag(0));

  // ---- a trackpad's sideways swipe (or a shift-wheel): one card per gesture; a gesture ends after WHEEL_GAP ms quiet.
  // Taken (preventDefault) so it never reaches the page's history swipe; a vertical stroke falls through to the page. ----
  let wheelT = 0;
  let wheelUsed = false;
  on(
    m,
    'wheel',
    (e) => {
      if (written()) return;
      const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      // A vertical stroke moves it only where the owner asks (a project's poster layer: `wheelY`), until an end; then,
      // as everywhere else, it falls through to the page.
      const d = sideways ? e.deltaX : opts.wheelY?.() ? e.deltaY : 0;
      if (!d || (!sideways && ((d > 0 && k >= n - 1) || (d < 0 && k <= 0)) && !wheelUsed)) return;
      e.preventDefault();
      clearTimeout(wheelT);
      wheelT = window.setTimeout(() => (wheelUsed = false), WHEEL_GAP);
      if (wheelUsed || Math.abs(d) < 4) return;
      wheelUsed = true;
      go(k + (d > 0 ? 1 : -1));
    },
    { passive: false },
  );

  place(0);
  const deck: Deck = {
    at: () => k,
    go,
    dispose: () => {
      ac.abort();
      for (const t of timers) clearTimeout(t);
      timers.clear();
      clearTimeout(wheelT);
      unstyle();
      m.removeAttribute('data-grab');
      if (decks.get(box) === deck) decks.delete(box);
    },
  };
  decks.set(box, deck);
  return deck;
}
