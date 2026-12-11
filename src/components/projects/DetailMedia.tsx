// The detail screen's moving media (§7.9; CP44c B-I2/I3), React-owned: the engine never writes inside the board or its detail
// screen (§9.2, §7.13.1), so here the board itself runs the scene runtimes (`src/lib/scenes`), keyed by the item, the GIF's
// trimmed copy (a React-rendered overlay, faded in over the still) and the pause controls' state.
//
// The same rules as the engine's controller for everything outside the board (`src/engine/scenes-run.ts`): one moving thing
// (the hovered or tapped item, else the one nearest the screen's centre), off screen a scene holds where it is, paused for the
// visit by id and skipped, Play gives the item the focus, under reduced motion everything starts paused and Play moves that
// item; a read opened by the board holds its media still through its entrance (2 s); a direct load in the page's flow until
// the visitor's first input.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Media } from '@/content/types';
import { sceneRuntime, type SceneRuntime } from '@/lib/scenes';
import { gifId } from '../media/Gif';
import { Img, type Load } from '../media/Img';
import { PauseButton } from '../media/PauseButton';
import { Scene } from '../scenes/Scene';
import { Slide } from './Slide';

/** How long a read the board opens holds its media still: its entrance (the liquid edge, then the title's letters). */
const SETTLE = 2000;
/** At bp-drawer and below a direct load's detail is in the page's flow (§7.13.4, U51). */
const IN_PAGE = '(max-width: 860px)';

/** Paused for the visit, by id; played on request under reduced motion. Module state: a re-opened read is the same item. */
const PAUSED = new Set<string>();
const PLAYED = new Set<string>();

type Ctx = { on: string | null; stopped(id: string): boolean; toggle(id: string): void };
const MediaCtx = createContext<Ctx | null>(null);

const reducedNow = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const ITEMS = '.scn[data-scene]:not([data-still]), [data-gif-id]';
const idOf = (el: HTMLElement) => el.dataset.scene ?? el.dataset.gifId ?? '';

/**
 * The detail's media controller: its context value. `still` (the closing read): nothing moves. `live` (opened by the board):
 * the entrance hold.
 */
export function useDetailMedia(root: RefObject<HTMLElement | null>, slug: string, { live, still }: { live: boolean; still?: boolean }): Ctx {
  const [focus, setFocus] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  /** The items on screen, as a key: a change re-runs the scenes' effect (React bails out of an unchanged one, I-new-1). */
  const [seenKey, setSeenKey] = useState('');
  // A read the board opens mounts on the client: its first render already knows (no state change in the entrance).
  const [reduced, setReduced] = useState(() => (live ? reducedNow() : false));
  // A direct load in the page's flow (at bp-drawer and below) holds its media still until the visitor's first input: since
  // U51 it lands on the detail, and a GIF's moving copy swapped in at load painted as the page's LCP after its deferred
  // files had started (rf-deferred-images, t390). The browser takes no LCP candidate after an input. Same render as the
  // server's (nothing in focus yet), so hydration matches.
  const [settled, setSettled] = useState(() => !live && !(typeof matchMedia === 'function' && matchMedia(IN_PAGE).matches));
  const held = useRef<string | null>(null);
  const seen = useRef(new Map<string, HTMLElement>());
  const runs = useRef(new Map<string, { svgs: SVGSVGElement[]; rs: SceneRuntime[] }>());

  const stopped = useCallback((id: string) => PAUSED.has(id) || (reduced && !PLAYED.has(id)), [reduced]);

  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const on = (e: MediaQueryListEvent) => {
      if (e.matches) PLAYED.clear();
      setReduced(e.matches);
    };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // The entrance hold, from the mount and again on a swap to another item. Until it ends this controller does nothing at all
  // (no observer, no runtimes, no state change): its work in the read's first frames delayed the entrance's own animations
  // (ev-detail's title letters, CP44c gate on AC).
  const first = useRef(true);
  useEffect(() => {
    if (!live) return;
    if (!first.current) setSettled(false);
    first.current = false;
    const t = setTimeout(() => setSettled(true), SETTLE);
    return () => clearTimeout(t);
  }, [live, slug]);

  useEffect(() => {
    if (live || settled) return;
    const ctl = new AbortController();
    const go = () => {
      ctl.abort();
      setSettled(true);
    };
    for (const t of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const) addEventListener(t, go, { capture: true, passive: true, signal: ctl.signal });
    return () => ctl.abort();
  }, [live, settled]);

  // The item's hosts and scene runtimes, per item: a swap to another item disposes the old runtimes (I3).
  useEffect(() => {
    const el = root.current;
    if (!el || still || !settled) return;
    const hosts = [...el.querySelectorAll<HTMLElement>(ITEMS)];
    /**
     * The one to move: held (hovered or tapped), else nearest the screen's centre, among the items seen and not stopped. Run
     * in a frame (`soon`), at most once a frame; the centres are read only with two or more candidates. It sets state only
     * when the pick or the items on screen change, so an unchanged pick never re-renders the detail (CP44c I-new-1).
     */
    const pick = () => {
      // A deck's card that is not on top (its face blank behind the top one, or gone by) counts as out of view: it is never
      // the one to move, and a paused one there no longer holds the focus.
      const shown = [...seen.current].filter(([, h]) => !h.closest('.exp-slide:not([data-d="0"])'));
      const ok = shown.filter(([id]) => !PAUSED.has(id) && !(reducedNow() && !PLAYED.has(id)));
      // II pressed on the item in focus: it stills, and no other starts while it keeps the focus (U32).
      const still = !!held.current && PAUSED.has(held.current) && shown.some(([id]) => id === held.current);
      let best: string | null = still ? held.current : held.current && ok.some(([id]) => id === held.current) ? held.current : null;
      if (!best && ok.length === 1) best = ok[0][0];
      // In the strip, the first slide in view moves first (U88: reading order, never the second of two whole slides);
      // elsewhere the one nearest the screen's centre.
      if (!best && ok.length > 1) {
        const strip = ok.filter(([, h]) => h.closest('.dsc-strip, .exp-media'));
        if (strip.length) best = strip.sort(([, a], [, b]) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0][0];
      }
      if (!best && ok.length > 1) {
        let d0 = Infinity;
        for (const [id, h] of ok) {
          const r = h.getBoundingClientRect();
          const d = Math.hypot(r.left + r.width / 2 - innerWidth / 2, r.top + r.height / 2 - innerHeight / 2);
          if (d < d0) [d0, best] = [d, id];
        }
      }
      setFocus(best);
      setSeenKey([...seen.current.keys()].sort().join(' '));
    };
    // The strip scrolls sideways: the most centred may change, only with two or more on screen.
    let q = 0;
    const soon = () => {
      if (!q) q = requestAnimationFrame(() => ((q = 0), pick()));
    };
    const onScroll = () => {
      if (seen.current.size > 1) soon();
    };
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          const h = e.target as HTMLElement;
          if (e.isIntersecting && e.intersectionRatio >= 0.3 && e.boundingClientRect.width > 0) seen.current.set(idOf(h), h);
          else seen.current.delete(idOf(h));
        }
        soon();
      },
      { threshold: [0, 0.3, 0.6, 1] },
    );
    for (const h of hosts) io.observe(h);
    const ctl = new AbortController();
    const at = (t: EventTarget | null) => {
      if ((t as Element | null)?.closest?.('button[data-testid^=pause-]')) return null;
      const h = (t as Element | null)?.closest?.<HTMLElement>(ITEMS);
      return h && el.contains(h) ? idOf(h) : null;
    };
    el.addEventListener('pointerover', (e) => {
      const id = e.pointerType === 'mouse' ? at(e.target) : null;
      if (id && id !== held.current) ((held.current = id), soon());
    }, { signal: ctl.signal });
    el.addEventListener('pointerdown', (e) => {
      const id = at(e.target);
      if (id && id !== held.current) ((held.current = id), soon());
    }, { signal: ctl.signal, capture: true });
    el.addEventListener('pointerout', (e) => {
      if (e.pointerType !== 'mouse' || !held.current || at(e.target) !== held.current || at(e.relatedTarget) === held.current) return;
      held.current = null;
      soon();
    }, { signal: ctl.signal });
    el.addEventListener('scroll', onScroll, { signal: ctl.signal, capture: true, passive: true });
    // The deck's top card changed: the pick follows it.
    const mo = new MutationObserver(soon);
    mo.observe(el, { subtree: true, attributes: true, attributeFilter: ['data-d'] });
    ctl.signal.addEventListener('abort', () => mo.disconnect());
    addEventListener('scroll', onScroll, { signal: ctl.signal, passive: true });
    const scenes = runs.current;
    return () => {
      ctl.abort();
      cancelAnimationFrame(q);
      io.disconnect();
      for (const r of scenes.values()) for (const x of r.rs) x.dispose();
      scenes.clear();
      seen.current.clear();
      held.current = null;
      setFocus(null);
    };
  }, [root, slug, still, settled]);

  const on = !still && settled && focus && !stopped(focus) ? focus : null;
  const onRef = useRef(on);
  onRef.current = on;

  // The scenes follow: the one in focus plays; a paused or off-screen one holds where it is; every other shows its finished frame.
  useEffect(() => {
    const el = root.current;
    if (!el || still || !settled) return;
    // Each scene's runtimes, bound to the SVGs in the page now: React may replace a host's markup after mount (hydration
    // re-renders it), and a runtime on the old nodes would move nothing.
    for (const h of el.querySelectorAll<HTMLElement>('.scn[data-scene]:not([data-still])')) {
      const id = h.dataset.scene!;
      const svgs = [...h.querySelectorAll<SVGSVGElement>('svg.scene')];
      const cur = runs.current.get(id);
      if (cur && cur.svgs.length === svgs.length && cur.svgs.every((x, i) => x === svgs[i])) continue;
      for (const r of cur?.rs ?? []) r.dispose();
      runs.current.set(id, { svgs, rs: svgs.map((svg) => sceneRuntime(id as never, svg)) });
    }
    for (const [id, { rs }] of runs.current)
      for (const r of rs) {
        if (id === on) r.play();
        // Reduced motion (live too, §3.3): the finished frame, never a frame held mid-loop, as the engine's scenes do.
        else if (reduced && !PLAYED.has(id)) r.finish();
        else if (stopped(id)) r.hold();
        // Out of view (or not the one playing), a slide rests where its loop starts, and plays from there when back (U88).
        else r.finish();
      }
  }, [on, ver, seenKey, stopped, reduced, root, still, slug, settled]);

  const toggle = useCallback(
    (id: string) => {
      // As the control shows it (U32): II on the moving item stills it and keeps the focus on it (nothing else starts);
      // ▶ on any other makes it the moving one (§7.9 "Play gives the item the focus"), stilling the one that moved.
      if (id === onRef.current) {
        PAUSED.add(id);
        PLAYED.delete(id);
      } else {
        PAUSED.delete(id);
        if (reduced) PLAYED.add(id);
      }
      held.current = id;
      setFocus(id);
      setVer((v) => v + 1);
    },
    [reduced],
  );
  // `ver` re-renders the controls when the sets change.
  return useMemo(() => ({ on, stopped, toggle }), [on, stopped, toggle, ver]); // eslint-disable-line react-hooks/exhaustive-deps
}

export const MediaProvider = MediaCtx.Provider;

/** The GIF in focus: its trimmed copy over the still, faded in once loaded, from its first frame (a new image each time). */
function GifPlay({ src }: { src: string }) {
  const [shown, setShown] = useState(false);
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="gplay" src={src} alt="" aria-hidden="true" draggable={false} data-shown={shown ? '' : undefined} onLoad={() => setShown(true)} />;
}

/** A detail strip slide: a scene or a GIF under the detail's media controller; anything else as `Slide`. */
export function DetailSlide({ m, load, now, sizes }: { m: Media; load?: Load; now?: string; sizes?: string }) {
  const ctx = useContext(MediaCtx);
  if (ctx && m.kind === 'scene')
    return (
      <figure className="dsl sc">
        <Scene id={m.scene} pause pressed={ctx.on !== m.scene} onPause={() => ctx.toggle(m.scene)} />
      </figure>
    );
  const id = m.kind === 'gif' ? gifId(m) : undefined;
  if (ctx && m.kind === 'gif' && id)
    return (
      <figure className="dsl gif">
        <div className="gif-wrap" data-gif-id={id}>
          <Img src={m.lastFrame} alt={m.alt} two={false} load={load === 'lcp' ? 'eager' : load} now={now} />
          {ctx.on === id ? <GifPlay src={m.trim} /> : null}
          <PauseButton id={id} pressed={ctx.on !== id} onToggle={() => ctx.toggle(id)} />
        </div>
      </figure>
    );
  // Its caption is the strip's row under it (Detail's SlideCap), never Slide's chip over the picture.
  return <Slide m={m.kind === 'img' ? { ...m, caption: undefined } : m} load={load} now={now} sizes={sizes} />;
}
