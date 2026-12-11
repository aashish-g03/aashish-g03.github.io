'use client';
// The projects board (§7.13.1, §7.13.2, §9.4): React-owned. It renders the projects as the list, server-side and on the
// first client render (§3.5: the export, JS off and hydration all see the list), and after mount, at bp-list and up,
// shows the same nodes as cards with the scanner dock. A press, Enter, a v3:open (or, below bp-list with the engine, a
// row tap) reads a project: its detail screen opens as a layer. The board talks to the engine only through the v3:*
// channel: `data-detail` on <html> and `v3:detail` on each open and close (one task), every history write requested with
// `v3:history`, closes on `v3:pop`, opens on `v3:open`. Without the engine it opens and closes locally. Closes are
// synchronous: the history adapter reads `openNow()` from the DOM right after a pop; only the motion runs on after.
// With cards, a read plays the scan (Task 41: drag, magnet, the timed scan and its reverse, `board-motion.ts`); under
// reduced motion, or in the list, the detail cross-fades in at once.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { ArtId, ProjectSlug } from '@/content/types';
import { boardCopy, projectBySlug } from '@/content/work';
import { markGutter } from '@/lib/gutter';
import { closeLayer, isTopLayer, openLayer } from '@/lib/layers';
import { MOTION_QUERY } from '@/lib/motion/query';
import { drain, emit, on, type ComposerGeom, type V3State } from '@/lib/v3-events';
import { bindDrag, HOP, layerFade, layerIn, layerOut, playScan, playUnscan, reseat, restAll, swapIn, swapOut, SWAP_OUT, T, type Offset, type Scan } from './board-motion';
import { bindDetail } from './detail-strip';
import { imgSources } from '../media/Img';
import { Detail, STRIP_SIZES } from './Detail';
import { List } from './List';

/** Below bp-list (§0.4) the board stays the list. */
const LIST_MQ = '(max-width: 599px)';
/** At bp-drawer and below a direct load's detail is in the page, not a layer (globals.css; Task 40 ruling). */
const DRAWER_MQ = '(max-width: 860px)';

type Where = 'home' | 'projects' | 'slug';
type Line = [text: string, on?: boolean];
/** How long the board clips its cards after a close (the hop home, its last move, ends at 800 + 560 ms). */
const UNSCAN_MS = 1400;
/** A list row's press that ends this far (px) from where it went down is a drag: the card's mouse lift distance (§7.13.1). */
const ROW_SLOP = 6;
type Open = {
  slug: ProjectSlug;
  /** A direct load of /projects/<slug>/: no history entry of its own; × and Escape are the link to /projects/. */
  direct: boolean;
  /** The takeover it opened inside (Home), named in its entry. */
  take?: ArtId;
  /** Its entry's n, once written (a push deferred until Next's history patch is written later; see `owns`). */
  n?: number;
  /** A `back` was asked for: its pop closes the detail; a second × or Escape asks for nothing. */
  leaving: boolean;
  /** Where focus returns on close. */
  opener: HTMLElement | null;
  /** Its layer's React key: the same node plays the close (its media, scroll and strip position kept, U18). */
  k: number;
};
type History = { __v3?: V3State | null; __v3n?: number } | null;

/**
 * The first slides' files fetched and decoded during the scan, so the layer's first painted frame holds the media (U18):
 * the layer mounts at +1,500 ms with lazy images, which otherwise paint frames later.
 */
const warmed = new Set<string>();
function warm(s: ProjectSlug) {
  for (const m of projectBySlug(s).slides.slice(0, 3)) {
    const f = m.kind === 'img' ? imgSources(m.src, true, STRIP_SIZES) : m.kind === 'gif' ? imgSources(m.lastFrame, false) : m.kind === 'video' ? imgSources(m.poster, true, STRIP_SIZES) : null;
    if (!f || warmed.has(f.src)) continue;
    warmed.add(f.src);
    const img = new Image();
    if (f.sizes) img.sizes = f.sizes;
    if (f.srcSet) img.srcset = f.srcSet;
    img.src = f.src;
    img.decode().catch(() => warmed.delete(f.src));
  }
}

const engineOn = () => document.documentElement.getAttribute('data-engine') === 'on';
const shown = (el: HTMLElement | null): el is HTMLElement => !!el && el.isConnected && el.getClientRects().length > 0;
/** `back` request ids, unique in the document. */
let backIds = 0;
/** Layer keys, unique in the document (0: a direct load's). */
let layerKeys = 0;

/**
 * True when the current entry is this detail's own (§9.4 entry ownership): it names this detail (and its takeover) and
 * was pushed in this document (`__v3n` set; a reload clears it). Ruling (Task 40): a push made before Next patched history
 * is written later, so its n may be unknown at the request; then the entry's state decides alone.
 */
function owns(c: Open): boolean {
  const st = history.state as History;
  const v = st?.__v3;
  if (!v || v.kind !== 'detail' || v.slug !== c.slug || (v.take ?? null) !== (c.take ?? null)) return false;
  if (typeof st?.__v3n !== 'number') return false;
  return c.n === undefined || st.__v3n === c.n;
}

export function Board({ where, slug, bar }: { where: Where; slug?: ProjectSlug; bar?: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const layerEl = useRef<HTMLDivElement>(null);
  const direct = where === 'slug' && slug ? slug : null;
  const cur = useRef<Open | null>(direct ? { slug: direct, direct: true, leaving: false, opener: null, k: 0 } : null);
  const [open, setOpen] = useState<{ slug: ProjectSlug; direct: boolean; scan?: boolean; swap?: boolean; k: number } | null>(
    direct ? { slug: direct, direct: true, k: 0 } : null,
  );
  /** A closed layer still playing its way out (the reverse), no longer the layer: the same node, by its key. */
  const [exit, setExit] = useState<{ slug: ProjectSlug; k: number; fade: boolean } | null>(null);
  const exitEl = useRef<HTMLDivElement>(null);
  const [cards, setCards] = useState(false);
  const cardsNow = useRef(false);
  const [mounted, setMounted] = useState(false);
  /** A direct load's detail is in the page now (≤ bp-drawer): no dialog, no layer, no focus move, links work. */
  const [inPage, setInPage] = useState(false);
  const [lines, setLines] = useState<Line[]>([[boardCopy.idle]]);
  const [near, setNear] = useState(false);
  /** Reduced motion now (the board reads `matchMedia` itself: live motion policy). */
  const reduced = useRef(false);
  /** Each card's miss offset (a miss stays where it was dropped). */
  const offsets = useRef(new Map<HTMLElement, Offset>());
  const offsetOf = useCallback((c: HTMLElement) => offsets.current.get(c), []);
  /** The scan in progress, and its timer to the layer (+1,500 ms). */
  const scan = useRef<Scan | null>(null);
  const scanTimer = useRef(0);
  /** The seated card while a read is open (resize keeps it seated). */
  const seated = useRef<HTMLElement | null>(null);
  /** Ends the reverse now (live reduced motion). */
  const unscanEnd = useRef<(() => void) | null>(null);
  const clipTimer = useRef(0);
  /** At a close, the readout goes idle when the seated card leaves the slot (it names the card until then). */
  const idleTimer = useRef(0);
  const idleRaf = useRef(0);
  /** Stops a pending readout-idle (its timer to the hop, or its watch on the hopping card). */
  const stopIdle = () => {
    clearTimeout(idleTimer.current);
    cancelAnimationFrame(idleRaf.current);
  };
  /** Drag state: whether the last press was a drag (its click reads nothing). */
  const drag = useRef<ReturnType<typeof bindDrag> | null>(null);
  /** Where the last mouse press went down: a list row's click that ends more than ROW_SLOP px away is a drag. A touch's
   * click is the browser's tap, whose own slop decides (a finger's drag scrolls and sends no click). */
  const downAt = useRef<{ x: number; y: number } | null>(null);
  /** The board's rect, where the layer grows from and goes back to. */
  const boardRect = () => root.current?.querySelector('.bin')?.getBoundingClientRect() ?? null;
  /** Where focus goes once the closed layer is gone. */
  const focusTo = useRef<HTMLElement | null>(null);
  /** The open whose entrance has played. */
  const entered = useRef<object | null>(null);
  /** The composer's rect (§9.4: the board's only source for it; Task 41's drop on the composer). */
  const composer = useRef<ComposerGeom | null>(null);

  /** The open layer's screen ends above a shown composer in the lower half, clear of its 28 px fade (the mockup's fitLayer). */
  const fitLayer = useCallback(() => {
    const l = layerEl.current;
    const g = composer.current;
    if (!l) return;
    const lift = g && g.state !== 'hidden' && g.height > 0 && g.top > innerHeight * 0.5 ? Math.round(innerHeight - g.top + 36) : 0;
    // Until the composer's rect is known, CSS assumes it at rest (globals.css, gate:lh CLS); once known, always a length.
    if (!g) l.style.removeProperty('--cb');
    else l.style.setProperty('--cb', `${lift}px`);
  }, []);

  /** A card's box (`.pc`, List.tsx): what the board moves and seats; its link (the title) is what takes focus. */
  const cardOf = (s: ProjectSlug) => root.current?.querySelector<HTMLElement>(`.pc[data-slug="${s}"]`) ?? null;

  /** The close, synchronous: `data-detail`, the layer and `v3:detail` in this task; React removes the layer after. */
  const shut = useCallback(() => {
    const c = cur.current;
    if (!c) return;
    cur.current = null;
    const html = document.documentElement;
    if (html.getAttribute('data-detail') === c.slug) html.removeAttribute('data-detail');
    const l = layerEl.current;
    if (l) closeLayer(l);
    html.removeAttribute('data-dlayer');
    emit('v3:detail', { slug: null });
    focusTo.current = shown(c.opener) ? c.opener : cardOf(c.slug);
    // The motion runs on after the close: the screen back to the board, the cards back in, the seated one last.
    clearTimeout(scanTimer.current);
    clearTimeout(swapTimer.current);
    swapTimer.current = 0;
    scan.current?.cancel();
    scan.current = null;
    const r = root.current;
    const card = seated.current;
    seated.current = null;
    const motion = !reduced.current && cardsNow.current;
    if (r && card) {
      if (motion) {
        unscanEnd.current = playUnscan(r, card, offsetOf);
        clearTimeout(clipTimer.current);
        clipTimer.current = window.setTimeout(() => r.removeAttribute('data-scan'), UNSCAN_MS);
      } else {
        restAll(r, offsetOf, !cardsNow.current);
        r.removeAttribute('data-scan');
      }
    }
    // Every read plays its way out (owner, 4 Dec: never gone in one frame): after a scan the entrance reversed, after a
    // cross-fade (the list, reduced motion) a cross-fade out.
    if (l && !c.direct) setExit({ slug: c.slug, k: c.k, fade: !motion });
    // The readout names the card as long as it sits in the slot (owner, 2026-12-03: "no card yet" under a seated card):
    // its title, status and stack, without the put-back instruction, until its hop home takes it out of the slot (uiux
    // Pass 14: not over an empty scanner).
    stopIdle();
    if (r && card && motion) {
      const p = projectBySlug(c.slug);
      setLines([[p.title, true], [p.status.toLowerCase()], [p.stack]]);
      // From the hop's start, each frame: once the card's centre has left the slot, the readout goes idle.
      const slot = r.querySelector<HTMLElement>('.slot');
      const watch = () => {
        const s = slot?.getBoundingClientRect();
        const b = card.getBoundingClientRect();
        const x = b.left + b.width / 2,
          y = b.top + b.height / 2;
        if (!s || !card.isConnected || x < s.left || x > s.right || y < s.top || y > s.bottom) setLines([[boardCopy.idle]]);
        else idleRaf.current = requestAnimationFrame(watch);
      };
      idleTimer.current = window.setTimeout(() => (idleRaf.current = requestAnimationFrame(watch)), HOP);
    } else setLines([[boardCopy.idle]]);
    setOpen(null);
  }, [offsetOf]);

  /** ×, Escape and `v3:open {slug: null}`: `back` when the entry is this detail's own, else in place (§9.4). */
  const requestClose = useCallback(() => {
    const c = cur.current;
    if (!c || c.leaving) return;
    if (c.direct) {
      // A direct load owns no entry: × is the plain link to /projects/ (§4.2).
      c.leaving = true;
      layerEl.current?.querySelector<HTMLAnchorElement>('[data-testid=detail-close]')?.click();
      return;
    }
    if (engineOn() && owns(c)) {
      c.leaving = true;
      const id = ++backIds;
      // The pop closes it; if none comes (the adapter's ceiling answers anyway), it closes in place.
      const off = on('v3:history-done', (d) => {
        if (d.id !== id) return;
        off();
        if (cur.current === c) shut();
      });
      emit('v3:history', { op: 'back', id });
    } else shut();
  }, [shut]);

  /** Reads `s` (press, Enter, row tap, v3:open): blocked while a detail is open (one source of truth). */
  const read = useCallback(
    (s: ProjectSlug, opener: HTMLElement | null, from: string | null = null) => {
      if (cur.current) return;
      const html = document.documentElement;
      const take = (root.current?.closest('[data-testid=takeover][data-layer]')?.getAttribute('data-art') ?? undefined) as ArtId | undefined;
      const c: Open = { slug: s, direct: false, take, leaving: false, opener, k: ++layerKeys };
      warm(s);
      cur.current = c;
      // Open in the DOM before the push: a push deferred until Next's patch is written only if `openNow()` shows it.
      markGutter();
      html.setAttribute('data-detail', s);
      emit('v3:detail', { slug: s });
      const p = projectBySlug(s);
      const done: Line[] = [[p.title, true], [p.status.toLowerCase()], [p.stack], [boardCopy.putBack, true]];
      const r = root.current;
      const card = cardsNow.current ? cardOf(s) : null;
      stopIdle();
      if (r && card) {
        seated.current = card;
        unscanEnd.current?.();
        unscanEnd.current = null;
        clearTimeout(clipTimer.current);
        r.setAttribute('data-scan', '');
      }
      if (r && card && !reduced.current) {
        // The scan, timed from release (§7.13.1); the detail layer at +1,500 ms.
        setLines([[boardCopy.reading(p.title), true], [boardCopy.finding]]);
        scan.current = playScan(r, card, from);
        scanTimer.current = window.setTimeout(() => {
          if (cur.current !== c) return;
          scan.current = null;
          setLines(done);
          setOpen({ slug: s, direct: false, scan: true, k: c.k });
        }, T.layer);
      } else {
        // Reduced motion, or the list: a cross-fade straight to the detail (the card seated at once with cards).
        if (r && card) reseat(r, card);
        if (card) setLines(done);
        setOpen({ slug: s, direct: false, k: c.k });
      }
      if (!engineOn()) return;
      const state: V3State = take ? { kind: 'detail', slug: s, take } : { kind: 'detail', slug: s };
      const before = (history.state as History)?.__v3n;
      // On Home the URL stays /; on /projects/* it becomes /projects/<slug>/ (§4.2).
      emit('v3:history', where === 'home' ? { op: 'push', state } : { op: 'push', state, url: `/projects/${s}/` });
      // The adapter answers synchronously: the entry's n, unless the push waits for Next's patch.
      const after = (history.state as History)?.__v3n;
      if (typeof after === 'number' && after !== before) c.n = after;
    },
    [where],
  );

  /** The swap's timer to the new item (after the old copy clears). */
  const swapTimer = useRef(0);
  /**
   * "Read another" (§7.13.1 "Swap inside the screen"): the open read becomes `s` in the same screen. Its entry is
   * replaced (on /projects/* with the new URL), `data-detail` and `v3:detail` name it, the board seats its card. A
   * direct load's detail owns no entry: there each "Read another" is the plain link to its page.
   */
  const swap = useCallback(
    (s: ProjectSlug) => {
      const c = cur.current;
      const l = layerEl.current;
      if (!c || c.direct || c.leaving || !l || s === c.slug || swapTimer.current) return;
      const mine = engineOn() && owns(c);
      c.slug = s;
      document.documentElement.setAttribute('data-detail', s);
      emit('v3:detail', { slug: s });
      if (mine) {
        const state: V3State = c.take ? { kind: 'detail', slug: s, take: c.take } : { kind: 'detail', slug: s };
        emit('v3:history', where === 'home' ? { op: 'replace', state } : { op: 'replace', state, url: `/projects/${s}/` });
      }
      warm(s);
      const r = root.current;
      const card = cardsNow.current ? cardOf(s) : null;
      if (r && card) {
        // The new card in the slot, the old one off the board with the others (all under the screen).
        if (seated.current) seated.current.style.zIndex = '';
        seated.current = card;
        card.style.zIndex = '6';
        reseat(r, card);
      }
      const p = projectBySlug(s);
      setLines([[p.title, true], [p.status.toLowerCase()], [p.stack], [boardCopy.putBack, true]]);
      const put = () => {
        swapTimer.current = 0;
        if (cur.current !== c) return;
        setOpen({ slug: s, direct: false, swap: true, k: c.k });
      };
      if (reduced.current) put();
      else {
        swapOut(l);
        swapTimer.current = window.setTimeout(put, SWAP_OUT);
      }
    },
    [where],
  );

  useEffect(() => {
    const el = root.current!;
    const dq = matchMedia(DRAWER_MQ);
    const syncPage = () => setInPage(dq.matches);
    syncPage();
    dq.addEventListener('change', syncPage);
    const mq = matchMedia(LIST_MQ);
    const sync = () => {
      const on = !mq.matches;
      if (on !== cardsNow.current && cardsNow.current) restAll(el, offsetOf, true);
      cardsNow.current = on;
      setCards(on);
    };
    sync();
    mq.addEventListener('change', sync);
    const mm = matchMedia(MOTION_QUERY);
    // Live reduced motion: a scan in progress ends at the detail, a reverse at its rest, at once.
    const onMotion = () => {
      reduced.current = !mm.matches;
      if (!reduced.current) return;
      unscanEnd.current?.();
      unscanEnd.current = null;
      exitEl.current?.getAnimations({ subtree: true }).forEach((a) => a.finish());
      layerEl.current?.getAnimations({ subtree: true }).forEach((a) => a.finish());
      const c = cur.current;
      if (scan.current && c) {
        clearTimeout(scanTimer.current);
        scan.current.finish();
        scan.current = null;
        if (seated.current) reseat(el, seated.current);
        const p = projectBySlug(c.slug);
        setLines([[p.title, true], [p.status.toLowerCase()], [p.stack], [boardCopy.putBack, true]]);
        setOpen({ slug: c.slug, direct: false, k: c.k });
      }
    };
    onMotion();
    mm.addEventListener('change', onMotion);
    // A resize while a card is read keeps it seated.
    // (A browser with no ResizeObserver, r02's hard-failure case, follows window resizes only.)
    // The scanner's glass takes a card's aspect ratio (the cards share one height, globals.css): measured, untransformed.
    const fitSlot = () => {
      const c = el.querySelector<HTMLElement>('[data-testid^=board-card-]');
      if (c && c.offsetHeight) el.style.setProperty('--card-ar', (c.offsetWidth / c.offsetHeight).toFixed(4));
    };
    fitSlot();
    const onResize = () => {
      fitSlot();
      if (seated.current && cur.current && !scan.current) reseat(el, seated.current);
    };
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
    ro?.observe(el);
    if (!ro) addEventListener('resize', onResize);
    drag.current = bindDrag({
      root: el,
      can: () => cardsNow.current && !cur.current,
      offset: offsetOf,
      setOffset: (c, o) => offsets.current.set(c, o),
      composer: () => {
        const g = composer.current;
        return g && g.state !== 'hidden' && g.height > 0 ? { left: g.left, top: g.top, right: g.left + g.width } : null;
      },
      reduced: () => reduced.current,
      near: setNear,
      // The readout names a captured card in the frame the magnet draws it (owner recording 0g: it lagged a frame).
      capture: (c) =>
        flushSync(() => setLines(c ? [[boardCopy.release(projectBySlug(c.dataset.slug as ProjectSlug).title), true]] : [[boardCopy.idle]])),
      drop: (c, pose) => read(c.dataset.slug as ProjectSlug, c, pose),
    });
    setMounted(true);
    const offPop = on('v3:pop', ({ state }) => {
      const o = cur.current;
      // A direct load's detail owns no entry, so no pop concerns it (a fragment's Back keeps the page, §4.1, §4.2); only
      // its × link closes it.
      if (!o || o.direct) return;
      // A detail stays open only for its own state; anything else closes it in place, with no history request.
      if (state?.kind === 'detail' && state.slug === o.slug) return;
      shut();
    });
    const offComposer = on('v3:composer', (g) => {
      composer.current = g;
      fitLayer();
    });
    // The handshake (plan "The board handshake"): ready, then every command posted before mount, then the event.
    el.setAttribute('data-ready', '1');
    const offOpen = drain('v3:open', ({ slug: s }) => (s ? read(s, null) : requestClose()));
    emit('v3:board-ready', {});
    emit('v3:composer-request', {});
    return () => {
      mq.removeEventListener('change', sync);
      dq.removeEventListener('change', syncPage);
      mm.removeEventListener('change', onMotion);
      ro?.disconnect();
      removeEventListener('resize', onResize);
      drag.current?.dispose();
      clearTimeout(scanTimer.current);
      clearTimeout(clipTimer.current);
      stopIdle();
      offPop();
      offComposer();
      offOpen();
      const o = cur.current;
      if (o && document.documentElement.getAttribute('data-detail') === o.slug) {
        document.documentElement.removeAttribute('data-detail');
        // The engine's holds follow the event first (beats, panels): it must hear the close too (CP9 minor 6).
        emit('v3:detail', { slug: null });
      }
      document.documentElement.removeAttribute('data-dlayer');
    };
  }, [read, requestClose, shut, fitLayer, offsetOf]);

  // The layer opened: one layer up, and focus inside it (× after a read; the layer itself on a direct load, and only
  // when nothing else holds focus). Closed: focus back on what opened it.
  useLayoutEffect(() => {
    const l = layerEl.current;
    // (Read at once: on the first pass after mount `inPage` may not have caught up yet.)
    if (open && l && open.direct && (inPage || matchMedia(DRAWER_MQ).matches)) {
      closeLayer(l);
      document.documentElement.removeAttribute('data-dlayer');
      // A shared link lands on the detail, not the board above it (U51, §11 R12): its top at the anchor offset (the
      // header + 16 px, as U28's deep links), once per load, and again at `load` if nothing has moved the page since.
      if (entered.current !== open) {
        entered.current = open;
        const land = () => l.querySelector<HTMLElement>('[data-testid=detail]')?.scrollIntoView({ block: 'start' });
        land();
        const y = scrollY;
        const again = () => {
          if (scrollY === y && cur.current === open) land();
        };
        if (document.readyState === 'complete') requestAnimationFrame(again);
        else addEventListener('load', () => requestAnimationFrame(again), { once: true });
      }
    } else if (open && l) {
      openLayer(l);
      fitLayer();
      // The entrance plays once per open: a re-run (inPage flipping on a resize) never replays it (CP9 re-review M1).
      const first = entered.current !== open;
      entered.current = open;
      if (!first) {
        /* already entered */
      } else if (open.swap) {
        // The swapped-in item from the top of the screen, entering as on a read (a cut under reduced motion).
        const d = l.querySelector<HTMLElement>('.dsc');
        if (d) d.scrollTop = 0;
        // Its deck starts at its first card: bindDetail binds the new item's deck afresh (rendered at slide 1).
        if (reduced.current) l.getAnimations({ subtree: true }).forEach((a) => a.cancel());
        else swapIn(l);
      } else if (open.scan && !reduced.current) layerIn(l, root.current?.querySelector('.slot')?.getBoundingClientRect() ?? boardRect());
      // Otherwise a read cross-fades in (the reduced-motion presentation too, §7.13.1: from script, so the global
      // reduced-motion rule that removes CSS animations leaves it; it is a fade, not a move).
      else if (!open.direct) l.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'linear' });
      // The page under it leaves the tree and the Tab order (globals.css) once the layer has entered over it (the clip
      // from the board, or the cross-fade): never blank ground before the screen is there. A direct load's is at once.
      const entering = l.getAnimations();
      const up = () => {
        if (layerEl.current === l && l.isConnected && cur.current && !cur.current.leaving) document.documentElement.setAttribute('data-dlayer', '');
      };
      if (!entering.length) up();
      else void Promise.all(entering.map((a) => a.finished)).then(up, () => {});
      if (!open.direct) l.querySelector<HTMLElement>('[data-testid=detail-close]')?.focus({ preventScroll: true });
      else if (!document.activeElement || document.activeElement === document.body) l.focus({ preventScroll: true });
    } else if (!open && focusTo.current) {
      const to = focusTo.current;
      focusTo.current = null;
      if (shown(to)) (to.matches('.pc') ? (to.querySelector<HTMLElement>('a[href]') ?? to) : to).focus({ preventScroll: true });
    }
  }, [open, mounted, inPage, fitLayer]);

  // The open screen's behaviour (detail-strip.ts): the strip, its fades and pinch, its size against the copy band, the
  // scroll cue. Bound before paint, so the first frame has the strip's final size; again for a swapped-in item.
  useLayoutEffect(() => {
    const d = layerEl.current?.querySelector<HTMLElement>('.dsc');
    if (!open || !mounted || !d) return;
    return bindDetail(d, () => reduced.current);
  }, [open, mounted, inPage]);

  // A direct load's detail is a layer above bp-drawer (data-detail and v3:detail, as any open detail) and page content
  // at or below it (neither: nothing to hold, lock or hide).
  useEffect(() => {
    const c = cur.current;
    if (!mounted || !c?.direct) return;
    const html = document.documentElement;
    const want = !inPage;
    if (want === (html.getAttribute('data-detail') === c.slug)) return;
    if (want) {
      markGutter();
      html.setAttribute('data-detail', c.slug);
    }
    else html.removeAttribute('data-detail');
    emit('v3:detail', { slug: want ? c.slug : null });
  }, [mounted, inPage]);

  // A closed layer plays its way out (the text clears, the screen goes back to the board), then goes.
  useLayoutEffect(() => {
    const l = exitEl.current;
    if (!exit || !l) return;
    // Back into the scanner's slot, so the cards flying back in show around it.
    // Its entrance (or a swap's), if still running, gives way to the close: every element at its rest.
    l.getAnimations({ subtree: true }).forEach((x) => x.cancel());
    const a = exit.fade ? layerFade(l) : layerOut(l, root.current?.querySelector('.slot')?.getBoundingClientRect() ?? boardRect());
    const end = () => setExit((x) => (x === exit ? null : x));
    a.finished.then(end, end);
    return () => a.cancel();
  }, [exit]);

  /** The card whose empty place a press went down on while it moved home, until that press's click. */
  const pressAway = useRef<HTMLElement | null>(null);
  const onBoardDown = (e: PointerEvent<HTMLDivElement>) => {
    downAt.current = e.pointerType === 'mouse' ? { x: e.clientX, y: e.clientY } : null;
    const item = (e.target as Element).closest('.bcards li');
    const away = item && !(e.target as Element).closest('.pc[data-slug]') ? item.querySelector<HTMLElement>(':scope > .pc[data-slug]') : null;
    pressAway.current = away && moving(away) ? away : null;
  };
  /** A card on its way home: one of its own scripted motions (the close's hop) is running. */
  const moving = (c: Element) => c.getAnimations().some((x) => x.playState === 'running' && !(x instanceof CSSTransition) && !(x instanceof CSSAnimation));

  const onBoardClick = (e: MouseEvent<HTMLDivElement>) => {
    // U84: while a card is on its way home after a close (still in the slot, or hopping), its place in the row shows
    // empty and a press there lands on its list item; it reads that card, as a press on the card itself does. Only while
    // the card moves: at rest the item's bare corners around a tilted card are no press.
    // Moving is its own motion (the hop, its delay included), never a hover's shadow transition (rbatchb review I-3).
    const item = (e.target as Element).closest('.bcards li');
    const away = item && !(e.target as Element).closest('.pc[data-slug]') ? item.querySelector<HTMLElement>(':scope > .pc[data-slug]') : null;
    // A press that went down on the empty place while the card moved reads it too, though the card has landed by the
    // time it comes up (the click's target is then the item, their common ancestor).
    const pressed = pressAway.current;
    pressAway.current = null;
    const a = away && (moving(away) || pressed === away) ? away : (e.target as Element).closest<HTMLElement>('.pc[data-slug]');
    if (!a || !root.current?.contains(a)) return;
    // Modified and middle clicks keep the link's own behaviour (a new tab or window).
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    // The click after a drag is not a press (a drop reads; a miss stays). A list row never lifts (§7.13.2), so a mouse
    // drag across one ends in a click on it: one that travelled past the slop reads nothing either (R12, "a drag is
    // not a tap"). A finger's drag scrolls and sends no click.
    const d = downAt.current;
    const travelled = !cards && d !== null && Math.hypot(e.clientX - d.x, e.clientY - d.y) > ROW_SLOP;
    if ((drag.current?.dragged() || travelled) && e.detail !== 0) {
      e.preventDefault();
      return;
    }
    // Below bp-list without the engine, a row is the plain link to its page (§3.5); so is every card or row under a
    // direct load's detail (in the page at bp-drawer and below; above it the layer covers them).
    if ((!cards && !engineOn()) || cur.current?.direct) return;
    e.preventDefault();
    read(a.dataset.slug as ProjectSlug, a);
  };

  // Escape during the scan, before the layer is up (focus is still on the card).
  const onBoardKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape' || !cur.current || layerEl.current) return;
    e.preventDefault();
    requestClose();
  };

  const onLayerClick = (e: MouseEvent<HTMLDivElement>) => {
    const sw = (e.target as Element).closest<HTMLElement>('[data-swap]');
    if (sw && !cur.current?.direct && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) {
      e.preventDefault();
      swap(sw.dataset.swap as ProjectSlug);
      return;
    }
    if (!(e.target as Element).closest('[data-testid=detail-close]')) return;
    if (cur.current?.direct || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    requestClose();
  };

  // The layer is modal by CSS: everything under it is `visibility: hidden` (globals.css), so Tab reaches only the layer
  // and a shown composer above it. Escape closes it when it is the top layer.
  const onLayerKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const l = layerEl.current;
    if (!l || e.key !== 'Escape') return;
    // A direct load's detail in the page (≤ bp-drawer) is no layer, yet Escape still navigates to /projects/ (§4.2):
    // from inside the detail, as its × link does.
    const inPageDirect = cur.current?.direct && !l.hasAttribute('data-layer');
    if (!inPageDirect && !isTopLayer(l)) return;
    e.preventDefault();
    requestClose();
  };

  const boardEl = (
    <div ref={root} className="board" data-testid="board" data-mode={cards ? 'cards' : 'list'} onClick={onBoardClick} onKeyDown={onBoardKey} onPointerDown={onBoardDown}>
      <div className="bin">
        <div className="bcards">
          <List cards={cards} eager={where !== 'home'} />
        </div>
        <div className="dock js-only" data-testid="scanner" data-near={near ? '' : undefined} aria-hidden="true">
          <span className="dl">{boardCopy.scanner}</span>
          <div className="slot">
            <span className="dh">{near ? boardCopy.near : boardCopy.empty}</span>
            <i className="sln" />
          </div>
          <ul className="readout" data-testid="readout">
            {lines.map(([t, on], k) => (
              <li key={`${k}-${t}`} className={on ? 'on' : undefined}>
                › {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );

  // A dialog only where it is a layer: never on a direct load's detail in the page (an in-flow aria-modal traps VoiceOver).
  const modal = mounted && !!open && !(open.direct && inPage);
  const layer = open ? (
    <div
      key={open.k}
      ref={layerEl}
      className="dlayer"
      data-testid="detail-layer"
      data-direct={open.direct ? '' : undefined}
      data-scan={open.scan ? '' : undefined}
      role={modal ? 'dialog' : undefined}
      aria-modal={modal ? true : undefined}
      aria-labelledby={`dsc-t-${open.slug}`}
      tabIndex={-1}
      onKeyDown={onLayerKey}
      onClick={onLayerClick}
    >
      <Detail slug={open.slug} open live={!open.direct} h1={open.direct} />
    </div>
  ) : null;
  // A closed read's layer plays its way out as the same node (same key, same place among the portal's children), so its
  // images stay painted and its strip and scroll stay where the visitor left them (U18: never a blank sheet).
  const leaving =
    exit && mounted ? (
      <div key={exit.k} ref={exitEl} className="dlayer" data-closing="" data-testid="detail-leaving" aria-hidden="true" inert>
        <Detail slug={exit.slug} open live still />
      </div>
    ) : null;
  // A read's layer goes to <body>: a panel's clip-path and overflow would clip a fixed descendant (Task 39 ruling). A
  // direct load's is server-rendered in place, so it reads with JS off.
  const inline = open?.direct ? layer : null;
  const portal =
    mounted && ((layer && !open?.direct) || leaving) ? createPortal(<>{[open?.direct ? null : layer, leaving]}</>, document.body) : null;

  if (where === 'home')
    return (
      <>
        {boardEl}
        {inline}
        {portal}
      </>
    );
  return (
    <>
      <div className="art board-panel">
        {bar}
        {boardEl}
      </div>
      {inline}
      {portal}
    </>
  );
}
