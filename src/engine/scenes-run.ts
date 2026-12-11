// The scene controller (§7.9; Tasks 44a–c), a lazy chunk the scenes module loads after `load`. A leaf: its services come in
// as arguments (an import the engine shares would split into a chunk the engine entry loads up front).
//
// Every moving thing on the page is an item: a scene host (one runtime per composition, both driven, so a resize never shows a
// stale one) or a GIF. An item may move only while it is eligible: on screen (≥ 30% of it, in the viewport above the
// composer: the fixed composer covers what is under it, U100), shown (its composition displayed,
// its panel open), in the top layer, motion not reduced and the page not written by a failure path. Of the eligible ones, one
// moves (§7.9 "one moving thing in view", Task 44b): the hovered or tapped one, else the one whose centre is nearest the
// screen's. Every other eligible item shows its finished frame; an item that is not eligible holds where it is.
// Scenes in one row of tiles (Home's work log, `.wls`) take turns instead (owner 13:01): while two or more of them are
// eligible and the focus is the centre's, each plays one whole loop, then hands over to the next, left to right, repeating.
//
// The pause control (§7.9, §3.3 "Pause, stop, hide", R17; Task 44c): `pause-<id>` holds that item's current frame (a scene)
// or shows its still (a GIF) for the rest of the visit, and the picker skips it; Play gives it the focus. Under reduced motion
// every control starts paused, and Play moves that one item on request.
import type { SceneId } from '@/content/types';
import { sceneRuntime, type Driver, type Inst, type SceneRuntime } from '@/lib/scenes';

export type RunDeps = {
  reduced(): boolean;
  onReduced(fn: (reduced: boolean) => void): () => void;
  /** `dom.ts`'s `written()`: a failure path showed everything; nothing moves. */
  written(): boolean;
  /** `dom.ts`'s `setEngStyle`. */
  setStyle(el: HTMLElement, prop: string, value: string | null): void;
  /** The pause control's labels (`contactUnit.aria`). */
  labels: { pause: string; play: string };
  /**
   * The composer's cover (U100): calls `fn` at once and whenever it changes with how many px of the viewport's bottom the
   * composer hides (0 while it is hidden or absent). Published by the composer machine on a change, never per frame.
   */
  onCover(fn: (px: number) => void): () => void;
  /** The frame coordinator's `register` and `request` (§9.3: one scroll handler, one rAF; CP44c I5). */
  register(m: { name?: string; read?(f: { dy: number; t: number; own: boolean }): void; write?(): void }): () => void;
  request(): void;
};

type Item = {
  el: HTMLElement;
  /** The `pause-<id>` id: a scene's id or the GIF's. */
  id: string;
  seen: boolean;
  /** A scene's runtimes (one per composition); empty for a GIF. */
  run: SceneRuntime[];
  /** A GIF's image, its last-frame still and its trimmed copy. */
  img?: HTMLImageElement;
  last?: string;
  trim?: string;
  /** Mounted after the first scan (a detail, a takeover): it waits out its layer's entrance before it may move. */
  from: number;
  /** While a GIF plays: the attribute swapped (the matching <picture> source's srcset, else the image's src) and its value before. */
  swap?: { el: Element; name: 'src' | 'srcset'; was: string | null };
  /** Moving; on its finished frame; or held mid-loop (not eligible: it resumes there). */
  st: 'on' | 'rest' | 'held';
  /** A GIF's trimmed copy has loaded: the write fades it in. */
  loaded?: boolean;
};

const SCENES = '.scn[data-scene]:not([data-still]):not([data-own])';
/** The board and its detail screen (React's, §9.2, §7.13.1). */
const BOARD = '[data-testid=board], [data-testid=detail]';
const GIFS = '[data-gif-id]';
/** A media strip (the /experience/ reading frame's): its slides rest on their loop's start out of view (U88). */
const STRIPS = '.exp-media';
/** A row of tiles whose scenes take turns (Home's work log). */
const TURNS = '.wls';
/** The GIF's cross-fade from its still (the mockup's .25 s). */
const FADE = 250;
/**
 * A scene or GIF React mounts later (the board's detail) holds its finished frame through the read's entrance (the liquid edge,
 * then the title letter by letter, about 2 s): starting a GIF's decode there costs the entrance frames.
 */
const SETTLE = 2000;

/** The top open layer (the drawer, the takeover, a detail), or null: read once per frame. */
function topLayer(): Element | null {
  let top: Element | null = null;
  let max = 0;
  for (const l of document.querySelectorAll('[data-layer]')) {
    const d = Number(l.getAttribute('data-layer')) || 0;
    if (d > max) [max, top] = [d, l];
  }
  return top;
}

/** A panel's body shows only while the panel is open (or written: no `data-p`). */
function shown(el: Element): boolean {
  const p = el.closest('[data-u=panel]')?.getAttribute('data-p');
  return !p || p === 'open';
}

export function run(doc: Document, deps: RunDeps): () => void {
  const items = new Map<HTMLElement, Item>();
  /** The hovered or tapped item: it keeps the focus while it is eligible. */
  let held: Item | null = null;
  /** Per row of tiles: the id whose turn it is, and (from the last pick) its eligible scenes in reading order. */
  const turn = new Map<Element, string>();
  const row = new Map<Element, Item[]>();
  // Work for the next frame: a rescan (the DOM changed), a re-pick (what is seen, held, paused or allowed changed), the
  // controls' state. Everything runs in the frame coordinator's frame (CP44c I5): reads in its read phase, writes in its write.
  let rescan = true;
  let repick = true;
  let repaint = true;
  const want = (scan = false) => {
    if (scan) rescan = true;
    repick = true;
    deps.request();
  };

  // The runtimes tick in the coordinator's write phase, one rAF for the page (lib/scenes' Driver).
  const ticking = new Set<Inst>();
  const driver: Driver = {
    add(i) {
      ticking.add(i);
      deps.request();
    },
    remove: (i) => void ticking.delete(i),
    has: (i) => ticking.has(i),
  };

  // What is seen: ≥ 30% of the item inside the viewport above the composer (U100). The observer's root is the viewport with
  // the composer's cover taken off its bottom; a new cover (BAR ↔ PLATE ↔ FORM, a hide, a resize that moves it) builds a new
  // observer over the same items. `seen` is left as it was until the new one's first report, which corrects it (resetting it
  // would flip a moving GIF back to its still).
  const seenBy = (es: IntersectionObserverEntry[]) => {
    for (const e of es) {
      const it = items.get(e.target as HTMLElement);
      // Its box from the observer (no layout read of ours): a hidden composition or a display:none slot has no width.
      if (it) it.seen = e.isIntersecting && e.intersectionRatio >= 0.3 && e.boundingClientRect.width > 0;
    }
    want();
  };
  let cover = -1;
  let io: IntersectionObserver | null = null;
  const observe = (px: number) => {
    const c = Math.max(0, Math.round(px));
    if (c === cover) return;
    cover = c;
    io?.disconnect();
    io = new IntersectionObserver(seenBy, { threshold: [0, 0.3, 0.6, 1], rootMargin: `0px 0px ${-c}px 0px` });
    for (const el of items.keys()) io.observe(el);
  };
  const offCover = deps.onCover(observe);
  // A cover that never reported (no machine): the whole viewport.
  if (cover < 0) observe(0);

  let first = true;
  let settle = 0;
  /** When an item may first move: at once in the first scan, after SETTLE for one mounted later (and a re-pick then). */
  const born = () => {
    if (first) return 0;
    clearTimeout(settle);
    settle = window.setTimeout(() => want(), SETTLE + 20);
    return performance.now() + SETTLE;
  };
  const add = (el: HTMLElement, gif: boolean) => {
    // The board's detail screen runs its own media (React, DetailMedia.tsx): the engine never writes inside it (§9.2).
    if (items.has(el) || el.closest(BOARD)) return;
    if (gif) {
      const img = el.querySelector<HTMLImageElement>('img[data-src]');
      if (!img) return;
      // The still is the image's own file (the head script may still be about to copy a deferred one in).
      const last = img.getAttribute('src') ?? img.dataset.deferSrc;
      items.set(el, { el, id: el.dataset.gifId!, seen: false, run: [], img, last, trim: img.dataset.src, st: 'rest', from: born() });
    } else {
      const id = el.dataset.scene as SceneId;
      const run = [...el.querySelectorAll<SVGSVGElement>('svg.scene')].map((svg) => sceneRuntime(id, svg, driver));
      items.set(el, { el, id, seen: false, run, st: 'rest', from: born() });
    }
    io!.observe(el);
  };

  /** A GIF in focus plays its trimmed copy from its first frame, faded in over its still; out of focus, the still. */
  const gifShow = (it: Item, on: boolean) => {
    const img = it.img!;
    it.loaded = false;
    if (!on) {
      // Back to exactly what was there (the head script's deferred copy, or nothing where a <picture> source serves it).
      const w = it.swap;
      it.swap = undefined;
      if (w) {
        if (w.was === null) w.el.removeAttribute(w.name);
        else w.el.setAttribute(w.name, w.was);
      }
      deps.setStyle(img, 'opacity', null);
      deps.setStyle(img, 'transition', null);
      // A fade still running ends now: the still shows at once (a pause mid-fade holds still).
      for (const a of img.getAnimations()) a.cancel();
      deps.setStyle(it.el, 'background', null);
      return;
    }
    if (!it.trim || !it.last) return;
    // The still stays under the image while the GIF loads, and the GIF fades in over it: never an empty terminal.
    deps.setStyle(it.el, 'background', `url("${it.last}") center top / contain no-repeat`);
    deps.setStyle(img, 'transition', null);
    deps.setStyle(img, 'opacity', '0');
    // A <picture> source that matches (the desktop strip's first slide) wins over the image's src: swap its srcset instead.
    // Never a `data-defer-*` attribute (Task 26b's swap).
    const src = img.parentElement instanceof HTMLPictureElement
      ? [...img.parentElement.querySelectorAll('source')].find((x) => matchMedia(x.media || 'all').matches)
      : undefined;
    const name = src ? 'srcset' : 'src';
    const el = src ?? img;
    if (!it.swap) it.swap = { el, name, was: el.getAttribute(name) };
    el.setAttribute(name, it.trim);
  };
  // One load listener per GIF (M9): the loaded copy fades in at the next frame's write, if it is still the one in focus.
  const onGifLoad = (e: Event) => {
    const it = [...items.values()].find((x) => x.img === e.target);
    if (it && it.st === 'on' && it.swap) {
      it.loaded = true;
      deps.request();
    }
  };
  // Test build only (r17's drift check): the controller's state per item against what its driver really ticks.
  if (V3_TEST)
    Object.assign((window as unknown as { __v3: object }).__v3, {
      scenes: () => {
        const list = [...items.values()];
        const mine = new Set(list.flatMap((it) => it.run.filter((r) => r.running())));
        return {
          items: list.filter((it) => !it.img).map((it) => ({ id: it.id, st: it.st, seen: it.seen, live: it.el.isConnected, ticking: it.run.filter((r) => r.running()).length })),
          ticking: ticking.size,
          owned: mine.size,
          flips: flips.slice(-40),
        };
      },
    });
  doc.addEventListener('load', onGifLoad, true);

  /** Test build only: every change of an item between moving and not, in order (r17's drift check). */
  const flips: { t: number; id: string; st: string }[] = [];
  /** Moves the item (true), or shows its finished frame (false). */
  const setOn = (it: Item, on: boolean) => {
    const st = on ? 'on' : 'rest';
    if (it.st === st) return;
    const was = it.st;
    it.st = st;
    if (V3_TEST) flips.push({ t: Math.round(performance.now()), id: it.id, st });
    if (it.img) {
      if (on || was === 'on') gifShow(it, on);
    } else for (const r of it.run) on ? r.play() : r.finish();
  };
  /**
   * Not eligible: a scene holds where it is (it resumes there); a GIF shows its still. A slide of a media strip out of view
   * (or a card of an Experience deck that is not on top: inert, its face blank) rests on its finished frame instead, where
   * its loop starts (U88): it plays from there the next time it is in view. A paused one still holds its frame (§7.9).
   */
  const hold = (it: Item) => {
    if (it.st !== 'on') return;
    if (!it.img && (!it.seen || it.el.closest('.exp-slide[inert]')) && it.el.closest(STRIPS)) {
      setOn(it, false);
      return;
    }
    if (it.img) {
      it.st = 'rest';
      gifShow(it, false);
      return;
    }
    it.st = 'held';
    for (const r of it.run) r.hold();
  };
  const drop = (it: Item) => {
    io!.unobserve(it.el);
    if (it.img) gifShow(it, false);
    for (const r of it.run) r.dispose();
    items.delete(it.el);
    if (held === it) held = null;
  };

  /** Paused for the visit, by id (a detail re-opened later is a new node of the same item); played on request under reduced motion. */
  const paused = new Set<string>();
  const played = new Set<string>();
  const stopped = (it: Pick<Item, 'id'>) => paused.has(it.id) || (deps.reduced() && !played.has(it.id));

  /** A control's item: the scene beside it in its wrapper, or the GIF it sits in. */
  const itemOf = (b: Element) => {
    const el = b.closest<HTMLElement>(GIFS) ?? b.parentElement?.querySelector<HTMLElement>(SCENES);
    return el ? (items.get(el) ?? null) : null;
  };
  /**
   * Each control shows its item's real state (U31/U32): II (unpressed, "Pause animation") only on the item moving now, ▶
   * (pressed, "Play animation") on every other: paused, or simply not the one in focus.
   */
  const paint = () => {
    for (const b of doc.querySelectorAll<HTMLButtonElement>('button[data-testid^=pause-]')) {
      if (b.closest(BOARD)) continue;
      const on = itemOf(b)?.st !== 'on';
      const label = on ? deps.labels.play : deps.labels.pause;
      if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on));
      if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label);
    }
  };

  // ---- the frame ----
  /** The read phase's verdict for the write: what plays, what holds, what is gone. */
  let plan: { gone: Item[]; ok: Item[]; out: Item[]; best: Item | null } | null = null;
  let now = 0;
  function read(f: { dy: number; t: number; own: boolean }) {
    now = f.t;
    if (rescan) {
      rescan = false;
      repick = true;
      repaint = true;
      for (const el of doc.querySelectorAll<HTMLElement>(SCENES)) add(el, false);
      for (const el of doc.querySelectorAll<HTMLElement>(GIFS)) add(el, true);
    }
    // A scroll re-picks only between two or more items on screen (the most centred can change).
    // A paused item the reader pressed holds the focus (nothing else starts under it) until the reader scrolls (their own
    // scroll, not the page's compensation of a panel) or points away.
    if (f.dy !== 0 && !f.own && held && paused.has(held.id)) {
      held = null;
      repick = true;
    }
    if (!repick && f.dy !== 0) {
      let n = 0;
      for (const it of items.values()) if (it.seen) n++;
      repick = n > 1;
    }
    if (!repick) return;
    repick = false;
    const top = topLayer();
    const t = performance.now();
    const gone: Item[] = [];
    const ok: Item[] = [];
    const out: Item[] = [];
    for (const it of items.values()) {
      if (!it.el.isConnected) gone.push(it);
      else if (
        it.seen &&
        t >= it.from &&
        shown(it.el) &&
        (!top || top.contains(it.el)) &&
        !it.el.closest('[inert], [data-closing]') &&
        !stopped(it) &&
        !deps.written()
      )
        ok.push(it);
      else out.push(it);
    }
    // II pressed on the item in focus: it stills, and no other starts while it keeps the focus (U32).
    const still = !!held && paused.has(held.id) && held.seen;
    let best: Item | null = still ? null : held && ok.includes(held) ? held : ok.length === 1 ? ok[0] : null;
    if (!best && !still && ok.length > 1) {
      let d0 = Infinity;
      const cx = innerWidth / 2;
      const cy = innerHeight / 2;
      for (const it of ok) {
        const r = it.el.getBoundingClientRect();
        const d = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy);
        if (d < d0) [d0, best] = [d, it];
      }
    }
    // The centre's pick in a row of tiles: the row's turn, among its eligible scenes (in document order: left to right).
    row.clear();
    const g = best && best !== held && !best.img ? best.el.closest(TURNS) : null;
    if (g) {
      const mates = ok.filter((it) => !it.img && g.contains(it.el));
      if (mates.length > 1) {
        row.set(g, mates);
        const cur = mates.find((it) => it.id === turn.get(g)) ?? mates[0];
        turn.set(g, cur.id);
        best = cur;
      }
    }
    plan = { gone, ok, out, best };
  }
  function write() {
    if (plan) {
      const { gone, ok, out, best } = plan;
      plan = null;
      for (const it of gone) drop(it);
      for (const it of out) hold(it);
      for (const it of ok) if (it !== best) setOn(it, false);
      if (best) setOn(best, true);
      repaint = true;
    }
    if (repaint) {
      repaint = false;
      paint();
    }
    for (const it of items.values())
      if (it.img && it.loaded && it.st === 'on') {
        it.loaded = false;
        deps.setStyle(it.img, 'transition', `opacity ${FADE}ms ease-out`);
        deps.setStyle(it.img, 'opacity', '1');
      }
    for (const i of ticking) i.tick(now || performance.now());
    // A turn ends after one whole loop: the next eligible tile in the row takes it (the one that played rests on its finished frame).
    for (const [g, mates] of row) {
      const k = mates.findIndex((it) => it.id === turn.get(g));
      const cur = mates[k];
      if (cur && cur.st === 'on' && held !== cur && cur.run.some((r) => r.lapped())) {
        turn.set(g, mates[(k + 1) % mates.length].id);
        want();
      }
    }
    if (ticking.size) deps.request();
  }
  const unregister = deps.register({ name: 'scenes', read, write });

  // React adds scenes later (a takeover, an answer), panels open by attribute and a deck's cards turn inert as they leave
  // the top: a rescan at the next frame.
  const mo = new MutationObserver(() => want(true));
  mo.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-p', 'data-layer', 'inert'] });
  const ctl = new AbortController();
  addEventListener('resize', () => want(true), { passive: true, signal: ctl.signal });
  // Hover (a mouse) or a tap moves the focus to the item under it; a mouse leaving it gives the focus back to the centre.
  // A press on a pause control is the control's, not a focus move (M8).
  const itemAt = (t: EventTarget | null) => {
    if ((t as Element | null)?.closest?.('button[data-testid^=pause-]')) return null;
    const el = (t as Element | null)?.closest?.<HTMLElement>(`${SCENES}, ${GIFS}`);
    return el ? (items.get(el) ?? null) : null;
  };
  doc.addEventListener(
    'pointerover',
    (e) => {
      const it = e.pointerType === 'mouse' ? itemAt(e.target) : null;
      if (it && it !== held) ((held = it), want());
    },
    { signal: ctl.signal },
  );
  doc.addEventListener(
    'pointerdown',
    (e) => {
      const it = itemAt(e.target);
      if (it && it !== held) ((held = it), want());
    },
    { capture: true, signal: ctl.signal },
  );
  doc.addEventListener(
    'pointerout',
    (e) => {
      if (e.pointerType !== 'mouse' || !held || held.el.contains(e.relatedTarget as Node | null) || itemAt(e.target) !== held) return;
      held = null;
      want();
    },
    { signal: ctl.signal },
  );
  // A control toggles its item (click, tap, Enter or Space): pausing holds the frame; Play gives the item the focus.
  doc.addEventListener(
    'click',
    (e) => {
      const b = (e.target as Element | null)?.closest?.<HTMLButtonElement>('button[data-testid^=pause-]');
      if (!b || b.closest(BOARD)) return;
      const id = b.dataset.testid!.slice(6);
      const it = itemOf(b);
      // As the control shows it (U32): II on the moving item stills it and keeps the focus on it; ▶ on any other makes it
      // the moving one (§7.9 "Play gives the item the focus"), stilling the one that moved.
      if (it && it.st === 'on') {
        paused.add(id);
        played.delete(id);
      } else {
        paused.delete(id);
        if (deps.reduced()) played.add(id);
      }
      held = it;
      repaint = true;
      want();
    },
    { signal: ctl.signal },
  );
  // Reduced motion, live (§3.3): everything goes to its finished frame within the frame, and every control shows Play.
  const offReduced = deps.onReduced((on) => {
    if (on) {
      played.clear();
      for (const it of items.values()) setOn(it, false);
    }
    repaint = true;
    want();
  });
  // The first scan now (the items mounted with the page never wait), then the frame takes over.
  for (const el of doc.querySelectorAll<HTMLElement>(SCENES)) add(el, false);
  for (const el of doc.querySelectorAll<HTMLElement>(GIFS)) add(el, true);
  first = false;
  rescan = false;
  deps.request();

  return () => {
    clearTimeout(settle);
    unregister();
    ctl.abort();
    doc.removeEventListener('load', onGifLoad, true);
    mo.disconnect();
    offCover();
    io!.disconnect();
    offReduced();
    for (const it of [...items.values()]) drop(it);
    ticking.clear();
    paused.clear();
    played.clear();
    // Back to the rendered state: the controls name Pause, unpressed.
    for (const b of doc.querySelectorAll<HTMLButtonElement>('button[data-testid^=pause-]')) {
      if (b.closest(BOARD)) continue;
      b.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-label', deps.labels.pause);
    }
  };
}
