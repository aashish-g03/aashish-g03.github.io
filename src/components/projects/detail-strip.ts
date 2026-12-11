// The detail screen's behaviour (§7.13.4, §7.15): its media deck (lib/strip/deck.ts, as on /experience/; owner, Dec 10,
// replacing strip A's scroller), the "scroll for more ↓" cue and a wide diagram's edge fade. Plain DOM on the board's own
// detail; the board binds it to the open screen and disposes it on close or swap. The deck's size is CSS's (before first
// paint). In the poster layout (a layer above bp-drawer) a vertical wheel over the deck moves it a card per gesture until
// an end, then the screen scrolls (the mockup's carousel).

import { bindDeck } from '@/lib/strip/deck';

/** The scroll cue leaves after 40 px of scroll and returns at the top (§7.15). */
const CUE_AWAY = 40;
const AT_TOP = 2;
/** The cue's own band (globals.css `.dsc-more`, 48 px): a remainder it would cover is not "more below" (U112). */
const CUE_BAND = 48;
/** Above bp-drawer the detail is the poster layer (§7.13.4); at and below it, page content. */
const POSTER = '(min-width: 861px)';

export function bindDetail(dsc: HTMLElement, reduced: () => boolean): () => void {
  const poster = matchMedia(POSTER);
  const offs: (() => void)[] = [];
  const listen = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
    el.addEventListener(type, fn, o);
    offs.push(() => el.removeEventListener(type, fn, o));
  };

  // ---- the deck ----
  const box = dsc.querySelector<HTMLElement>('.dsc-first > .dsc-sbox > .exp-strip');
  const deck = box ? bindDeck(box, { wheelY: () => poster.matches }) : null;
  if (deck) offs.push(() => deck.dispose());

  // ---- "scroll for more ↓" (§7.15): while the screen has more below; away after 40 px, back at the top ----
  let away = false;
  const more = () => {
    const st = dsc.scrollTop;
    if (st > (reduced() ? AT_TOP : CUE_AWAY)) away = true;
    else if (st <= AT_TOP) away = false;
    const rest = dsc.scrollHeight - dsc.clientHeight - st;
    dsc.toggleAttribute('data-more', getComputedStyle(dsc).overflowY !== 'visible' && rest > CUE_BAND && !away);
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
    more();
    erMore();
  };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(relayout) : null;
  ro?.observe(dsc);
  const first = dsc.querySelector<HTMLElement>('.dsc-first');
  if (first) ro?.observe(first);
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
  };
}
