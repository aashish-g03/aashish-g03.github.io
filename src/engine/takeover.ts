// The takeover (§7.8 "Open", §4.2, §9.4, §7.6.1; the mockup's openTake and closeTake, chat-mockup.html:1572–1605).
// Module 'takeover', kept by the soft-failure path. "Open", a card, or a click on a panel's body outside its links and
// controls shows that panel's body full screen, in place: the engine never moves React's nodes (§9.2), so each panel
// renders its own sheet wrapper and the engine only marks it. Open (`data-open`): the fixed 94% scrim and sheet (CSS),
// a modal dialog named as its panel, a layer, the page's scroll locked, the composer HIDDEN, one history entry pushed
// (its n kept), focus on Close. It grows out of its panel's slot (650 ms, S4). Closing follows the
// history transition protocol: × and Escape (top layer only) ask for `back` when the current entry is its own, else
// close in place; on `v3:pop` it stays open only for its own state or one carrying its `take`. The close itself is
// synchronous (the adapter reads `openNow()` right after the pop); only the sheet's return into its panel's slot (480 ms, U19)
// runs on after it, under `data-closing`. A wheel or swipe over the sheet scrolls the nearest scroller in it that can
// move, else nothing; a page scroll of more than 40 px by other means closes it.
import type { ArtId } from '@/content/types';
import { markGutter } from '@/lib/gutter';
import { back, push } from '@/lib/history';
import { HOME_PATHS } from '@/lib/home';
import { closeLayer, isTopLayer, openLayer } from '@/lib/layers';
import { bezier } from '@/lib/bezier';
import { on } from '@/lib/v3-events';
import { machine } from './composer';
import { removeEngAttr, setEngAttr, setEngStyle } from './dom';
import { register, request, type FrameIn } from './frame';
import { PANEL_MS } from './lines';
import { afterRestore, type Mount } from './module';
import { has, use } from './services';

type Origin = { x: number; y: number };

/** The close (§7.8): the sheet back into its panel's slot. */
const CLOSE_MS = 480;
/** `--ease` (§6.3): the close answers a press, so it moves on the next frame. */
const EASE = bezier(0.16, 1, 0.3, 1);
const STEPS = 16;

/**
 * The close (polish U19): the sheet returns into its panel's slot instead of shrinking into the click point. The slot
 * is empty while its body is lent, so a sheet shrinking elsewhere left a blank card there for ~300 ms. Here the sheet's
 * visible box (a translate plus an inset clip from its top-left) runs from the sheet's own box to the slot's, every edge
 * on one curve, so it always covers the slot, and the scrim fades out with it. At the end the body goes back into the
 * slot, at the same top-left. Reduced motion: an instant cut.
 */
/**
 * The box the panel shows in the page: the open panel's body, the frame mid-tween, or the card at rest. A card's `.full`
 * is the open panel's box laid over what follows the card, so a sheet grown from it covered that content.
 */
function slotOf(sec: HTMLElement, full: HTMLElement): DOMRect {
  const p = sec.getAttribute('data-p');
  if (p === 'open') return full.getBoundingClientRect();
  const el = p === 'opening' || p === 'closing' ? sec.querySelector<HTMLElement>(':scope > .frame') : sec.querySelector<HTMLElement>('.pv');
  return (el ?? full).getBoundingClientRect();
}

function toSlot(el: HTMLElement, sheet: HTMLElement | null, slot: DOMRect, reduced: boolean, open = false): Animation[] {
  if (sheet) sheet.scrollTop = 0;
  if (reduced || !sheet) {
    const a = new Animation();
    a.play();
    a.finish();
    return [a];
  }
  const s = sheet.getBoundingClientRect();
  const r = parseFloat(getComputedStyle(sheet).borderTopLeftRadius) || 0;
  const w = Math.min(slot.width, s.width);
  const h = Math.min(slot.height, s.height);
  const dx = slot.left - s.left;
  const dy = slot.top - s.top;
  const box: Keyframe[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const k = EASE(i / STEPS);
    const e = open ? 1 - k : k;
    box.push({
      transform: `translate(${(dx * e).toFixed(1)}px,${(dy * e).toFixed(1)}px)`,
      clipPath: `inset(0 ${((s.width - w) * e).toFixed(1)}px ${((s.height - h) * e).toFixed(1)}px 0 round ${r}px)`,
    });
  }
  const scrim = [{ backgroundColor: getComputedStyle(el).backgroundColor }, { backgroundColor: 'transparent' }];
  const ms = open ? PANEL_MS : CLOSE_MS;
  // An open ends with no fill (the sheet as CSS lays it out); a close holds its last frame until it is cancelled.
  const fill = open ? 'none' : 'forwards';
  return [
    sheet.animate(box, { duration: ms, easing: 'linear', fill }),
    el.animate(open ? scrim.reverse() : scrim, { duration: ms, easing: 'cubic-bezier(.16,1,.3,1)', fill }),
  ];
}
/** A page scroll by other means (a scrollbar drag, find-in-page) past this closes the sheet (§7.8). */
const DRIFT = 40;
/** What a body click on never opens the sheet from: links, controls, media controls, the board (mockup :1621). */
const NOT_BODY =
  'a, button, input, select, textarea, summary, label, video, [role=button], [tabindex]:not([tabindex="-1"]), [data-testid=board], [data-testid^=pause-]';
/** The sheet's Tab stops (the trap). */
const STOPS = 'a[href], button:not([disabled]), input, select, textarea, summary, [tabindex]:not([tabindex="-1"]), video[controls]';

type Open = {
  art: ArtId;
  el: HTMLElement;
  sec: HTMLElement;
  full: HTMLElement;
  /** `.full`'s height, pinned while its content is lent, so the panel engine measures it unchanged. */
  pin: string;
  opener: HTMLElement | null;
  from: Origin;
  /** Its history entry's n (null before the push). */
  n: number | null;
  /** A `back` was asked for: its pop closes the sheet; a second × or Escape asks for nothing. */
  leaving: boolean;
  anim: Animation | null;
  /** Every animation of the open (the sheet's box and the scrim): ended together. */
  anims: Animation[];
  /** Controls the panel engine had out of the Tab order (a closed body's), in the Tab order while the sheet is up. */
  tabbed: HTMLElement[];
  /** The page's scrollY when it opened, moved by the page's own writes (a panel's compensation): drift is measured from it. */
  base: number;
};

let live: { open(art: ArtId, origin: Origin, opener: HTMLElement | null): void; request(): void } | null = null;

/** Opens `art`'s sheet from `origin` (viewport px), as "Open" does; focus returns to the element focused now. */
export function openTake(art: ArtId, origin: Origin): void {
  const a = document.activeElement;
  live?.open(art, origin, a instanceof HTMLElement && a !== document.body ? a : null);
}

/** Closes the open sheet as × does (its own entry consumed by `back`, else in place). */
export function closeTake(): void {
  live?.request();
}

const centre = (el: Element): Origin => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

const visible = (el: HTMLElement | null): el is HTMLElement =>
  !!el && el.isConnected && el.getClientRects().length > 0 && (el.checkVisibility?.({ visibilityProperty: true }) ?? true);

/** True when the nearest scroller between `t` and the sheet can still move by `dy` (the mockup's canScroll, :1597). */
function canScroll(t: EventTarget | null, root: HTMLElement, dy: number): boolean {
  for (let e = t instanceof Element ? t : null; e && e !== root.parentElement; e = e.parentElement) {
    const o = getComputedStyle(e).overflowY;
    if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 1) {
      if (dy > 0 ? e.scrollTop + e.clientHeight < e.scrollHeight - 1 : dy < 0 && e.scrollTop > 0) return true;
    }
  }
  return false;
}

export const mount: Mount = (doc) => {
  if (!HOME_PATHS.includes(location.pathname)) return () => {};
  const takes = [...doc.querySelectorAll<HTMLElement>('[data-testid=takeover][data-art]')];
  if (!takes.length) return () => {};
  const html = doc.documentElement;
  const motion = use('motion');
  let cur: Open | null = null;
  /** A sheet whose close is still running, and how to end it now. */
  let closing: { o: Open; end: () => void } | null = null;
  let touchY = 0;

  const hide = (h: boolean) => {
    if (has('machine')) machine().dispatch({ t: h ? 'hide' : 'unhide', by: 'takeover' });
  };

  /** The open sheet's marks (re-applied after a restore): a modal dialog over the locked page. */
  function mark(o: Open) {
    setEngStyle(o.full, 'min-height', o.pin);
    setEngAttr(o.el, 'data-open', '');
    setEngAttr(o.el, 'role', 'dialog');
    setEngAttr(o.el, 'aria-modal', 'true');
    setEngAttr(o.el, 'aria-label', o.sec.getAttribute('aria-label') ?? '');
    markGutter();
    setEngAttr(html, 'data-lock', '1');
  }

  /** The sheet gone: every mark of it removed, and the panel engine given a frame to resume. */
  function unmark(o: Open) {
    for (const k of ['data-open', 'data-closing', 'role', 'aria-modal', 'aria-label']) removeEngAttr(o.el, k);
    setEngStyle(o.full, 'min-height', null);
    if (!cur) removeEngAttr(html, 'data-lock');
    request();
  }

  function onWheel(e: WheelEvent) {
    if (cur && !canScroll(e.target, cur.el, e.deltaY)) e.preventDefault();
  }
  function onTouchStart(e: TouchEvent) {
    touchY = e.touches[0]?.clientY ?? 0;
  }
  function onTouchMove(e: TouchEvent) {
    const y = e.touches[0]?.clientY ?? touchY;
    const dy = touchY - y;
    touchY = y;
    if (cur && !canScroll(e.target, cur.el, dy)) e.preventDefault();
  }
  const listen = (el: HTMLElement, add: boolean) => {
    const f = add ? el.addEventListener.bind(el) : el.removeEventListener.bind(el);
    f('wheel', onWheel as EventListener, { passive: false });
    f('touchstart', onTouchStart as EventListener, { passive: true });
    f('touchmove', onTouchMove as EventListener, { passive: false });
  };

  /** A close still running ends now (a new open, a dispose). */
  const finishClosing = () => closing?.end();

  function open(art: ArtId, from: Origin, opener: HTMLElement | null) {
    if (cur) return;
    finishClosing();
    const el = takes.find((t) => t.dataset.art === art);
    const sec = el?.closest<HTMLElement>('[data-u=panel]');
    const full = el?.parentElement;
    if (!el || !sec || !full) return;
    const o: Open = { art, el, sec, full, pin: `${full.offsetHeight}px`, opener, from, n: null, leaving: false, anim: null, anims: [], tabbed: [], base: scrollY };
    // The layer first: a push made before Next's history patch is written only if `openNow()` shows it open then.
    openLayer(el);
    cur = o;
    mark(o);
    for (const c of el.querySelectorAll<HTMLElement>('[data-eng-attrs~="tabindex"][tabindex="-1"]')) {
      removeEngAttr(c, 'tabindex');
      o.tabbed.push(c);
    }
    hide(true);
    o.n = push({ kind: 'take', art });
    el.querySelector<HTMLElement>('[data-testid^=takeover-close-]')?.focus({ preventScroll: true });
    listen(el, true);
    // The sheet grows out of its panel's slot (S4): its body left the slot as it was marked, so an edge opening from
    // the click point showed a blank slot, then covered a phone in ~130 ms. Every edge on --ease, so the sheet always
    // covers the slot; it opens at its top (scrollTop 0), never at the panel's scroll offset.
    const anims = toSlot(el, el.querySelector<HTMLElement>('.sheet'), slotOf(sec, full), motion.reduced(), true);
    o.anim = anims[0];
    o.anims = anims;
    request();
  }

  /** The close, synchronous: the layer, the dialog, the composer and the focus; then the sheet back into its slot. */
  function shut() {
    const o = cur;
    if (!o) return;
    cur = null;
    closeLayer(o.el);
    listen(o.el, false);
    for (const k of ['data-open', 'role', 'aria-modal', 'aria-label']) removeEngAttr(o.el, k);
    // The bar's Open shows again from here (CSS keys Close on `data-open`), so focus can return to it now.
    setEngAttr(o.el, 'data-closing', '');
    // Back out of the Tab order only while the panel engine still runs (it held the panel as it was).
    if (o.sec.hasAttribute('data-p')) for (const c of o.tabbed) setEngAttr(c, 'tabindex', '-1');
    hide(false);
    const openBtn = o.sec.querySelector<HTMLElement>('.bar .open');
    const card = o.sec.querySelector<HTMLElement>('.pv');
    const to = [o.opener, openBtn, card].find(visible);
    // After a close by a pop, the history adapter keeps this focus through Next's traverse commit and the page where it
    // was (no stale scroll restoration).
    to?.focus({ preventScroll: true });
    for (const x of o.anims) x.cancel();
    const anims = toSlot(o.el, o.el.querySelector<HTMLElement>('.sheet'), slotOf(o.sec, o.full), motion.reduced());
    const a = anims[0];
    const end = () => {
      if (closing?.o !== o) return;
      closing = null;
      for (const x of anims) x.cancel();
      unmark(o);
    };
    closing = { o, end };
    a.onfinish = end;
    a.oncancel = end;
    // Reduced motion's cut is already finished; its onfinish may never fire.
    if (a.playState === 'finished') end();
  }

  /** × and Escape (and the drift): `back` when the current entry is this sheet's own, else in place (§9.4). */
  function requestClose() {
    const o = cur;
    if (!o || o.leaving) return;
    const st = history.state as { __v3n?: number } | null;
    if (o.n !== null && st?.__v3n === o.n) {
      o.leaving = true;
      // The pop closes it; if none comes (the adapter's ceiling), it closes in place.
      void back().then(() => {
        if (cur === o) shut();
      });
    } else shut();
  }

  const onClick = (e: MouseEvent) => {
    const t = e.target as Element | null;
    if (!t?.closest) return;
    if (cur) {
      if (cur.el.contains(t) && t.closest('[data-testid^=takeover-close-]')) requestClose();
      return;
    }
    const sec = t.closest<HTMLElement>('[data-u=panel][data-art]');
    if (!sec || t.closest('.acts')) return;
    const art = sec.dataset.art as ArtId;
    const key = e.detail === 0;
    const btn = t.closest<HTMLElement>('.bar .open');
    if (btn) return open(art, key ? centre(btn) : { x: e.clientX, y: e.clientY }, btn);
    const card = t.closest<HTMLElement>('.pv');
    if (card) return open(art, key ? centre(card) : { x: e.clientX, y: e.clientY }, card);
    // The body outside its links and controls, never the board's (mockup :1621), never the end of a text selection.
    if (art === 'board' || !t.closest('.full .body') || t.closest(NOT_BODY)) return;
    const sel = getSelection();
    if (sel && !sel.isCollapsed && sec.contains(sel.anchorNode)) return;
    open(art, { x: e.clientX, y: e.clientY }, null);
  };

  const onKey = (e: KeyboardEvent) => {
    const o = cur;
    if (o) {
      if (!isTopLayer(o.el)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        return requestClose();
      }
      if (e.key !== 'Tab') return;
      // The trap: Tab and Shift+Tab wrap inside the sheet.
      const f = [...o.el.querySelectorAll<HTMLElement>(STOPS)].filter(visible);
      if (!f.length) return;
      const a = doc.activeElement;
      const inside = !!a && o.el.contains(a);
      if (e.shiftKey && (!inside || a === f[0])) {
        e.preventDefault();
        f[f.length - 1].focus();
      } else if (!e.shiftKey && (!inside || a === f[f.length - 1])) {
        e.preventDefault();
        f[0].focus();
      }
      return;
    }
    // The card is a button (role=button): Enter and Space open it from its centre.
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target instanceof HTMLElement && e.target.matches('[data-u=panel] .pv') ? e.target : null;
    const sec = card?.closest<HTMLElement>('[data-u=panel][data-art]');
    if (!card || !sec) return;
    e.preventDefault();
    open(sec.dataset.art as ArtId, centre(card), card);
  };

  /** A focus that escapes the open sheet (a click behind it, a screen reader's move) comes back to Close. */
  const onFocus = (e: FocusEvent) => {
    const o = cur;
    if (o && isTopLayer(o.el) && e.target instanceof Node && !o.el.contains(e.target))
      o.el.querySelector<HTMLElement>('[data-testid^=takeover-close-]')?.focus({ preventScroll: true });
  };

  // A page scroll by other means, from where the page was when the sheet opened (a scroll just before the open, such as
  // a focus scrolling its target into view, is not one); a frame the page's own write moved re-bases it.
  let drifted = false;
  const unregister = register({
    name: 'takeover',
    read(f: FrameIn) {
      if (!cur || cur.leaving) return;
      if (f.own) cur.base = f.y;
      drifted = Math.abs(f.y - cur.base) > DRIFT;
    },
    write() {
      if (!drifted) return;
      drifted = false;
      requestClose();
    },
  });

  const offPop = on('v3:pop', ({ state }) => {
    const o = cur;
    if (!o) return;
    const mine = state?.kind === 'take' ? state.art === o.art : state?.kind === 'detail' && state.take === o.art;
    if (!mine) shut();
  });
  // Reduced motion switched on mid-edge: the edge ends at once (live motion policy).
  const offMotion = motion.subscribe((r) => {
    if (!r) return;
    for (const x of cur?.anims ?? []) x.finish();
    finishClosing();
  });
  // A soft failure's restore strips the marks and cancels the edge: an open sheet is marked again.
  const offRestore = afterRestore(() => {
    if (cur) mark(cur);
  });

  doc.addEventListener('click', onClick);
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('focusin', onFocus);
  live = { open, request: requestClose };

  return () => {
    // In place, never through history: nothing of the engine asks for a Back as it stops.
    shut();
    finishClosing();
    unregister();
    offPop();
    offMotion();
    offRestore();
    doc.removeEventListener('click', onClick);
    doc.removeEventListener('keydown', onKey, true);
    doc.removeEventListener('focusin', onFocus);
    live = null;
  };
};
