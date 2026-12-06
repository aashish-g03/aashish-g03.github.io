// The history adapter (§4.2, §9.4; plan "History transition protocol"). Engine bundle only, one per document: the only
// code that calls pushState, replaceState or history.back(), or listens to popstate.
import type { V3State } from './v3-events';
import { emit, on, post } from './v3-events';
import type { Mount } from '@/engine/module';

type Entry = Record<string, unknown> & { __v3?: V3State | null; __v3n?: number };

/** Pushes made in this document; each pushed layer keeps its own n (entry ownership). */
let n = 0;
/** The pathname last reported by `v3:route` (or loaded): a route is posted only when the path changes. */
let lastPath = '';
/** `back()` callers waiting for the popstate they caused, oldest first. */
let pending: { resolve: () => void; drop: () => void }[] = [];

const current = (): Entry => (history.state && typeof history.state === 'object' ? history.state : {});

/**
 * True once Next's App Router has patched `history` (an effect after hydration). Before that, Next's first
 * `HistoryUpdater` write is still to come: it marks the entry current at hydration with `__NA` and resets its URL to the
 * one Next read at startup.
 */
const patched = () => history.pushState !== History.prototype.pushState;

/**
 * The state to hand to pushState/replaceState: the current entry's state, Next's keys included, merged with ours.
 * Keeping `__NA` makes Next's patched pushState/replaceState pass the write straight through, with no `ACTION_RESTORE`
 * and so no React commit (§9.4's "no re-render", measured in history-proto); every entry stays one Next restores on
 * popstate (an entry with no `__NA` makes Next reload). Next's router keeps its own URL until a pop traverses to the
 * entry's, which it does on every Back and Forward.
 */
// Keeps __NA on every write (checkpoint 4 ruling (a)): 0 commits on push/replace; Back costs Next's one traverse commit.
function merged(extra: Entry): Entry {
  return { ...current(), ...extra };
}

/** Writes that waited for Next's patch (see `deferred`), replayed in order once it lands. */
let waiting: (() => void)[] = [];
let waitTimer = 0;
/** How long writes wait for Next's patch before they are dropped (a page whose React never hydrates). */
const PATCH_CEILING_MS = 30_000;

/**
 * Before Next's patch, a push, or a write that would turn a `null` entry into a non-null one, waits for it: a non-null
 * entry without `__NA` would make Next reload on a pop to it, and a pushed URL would be reset by Next's first write.
 * Returns true when `fn` was deferred.
 */
function deferred(fn: () => void): boolean {
  if (patched()) return false;
  waiting.push(fn);
  if (!waitTimer) {
    const since = performance.now();
    const tick = () => {
      waitTimer = 0;
      if (!patched()) {
        if (performance.now() - since < PATCH_CEILING_MS) waitTimer = window.setTimeout(tick, 50);
        else waiting = [];
        return;
      }
      const fns = waiting;
      waiting = [];
      for (const f of fns) f();
    };
    waitTimer = window.setTimeout(tick, 50);
  }
  return true;
}

// Always called through `history` at call time: Next installs its patch after hydration, which may follow the mount.
function write(kind: 'push' | 'replace', data: Entry | null, url?: string): void {
  if (kind === 'push') {
    if (url === undefined) history.pushState(data, '');
    else history.pushState(data, '', url);
  } else if (url === undefined) history.replaceState(data, '');
  else history.replaceState(data, '', url);
}

/** Posts `v3:route` when `location.pathname` has changed since the last route. */
function routeIfMoved(): void {
  if (location.pathname === lastPath) return;
  lastPath = location.pathname;
  post('v3:route', { path: lastPath });
}

const detailPath = (slug: string) => `/projects/${slug}/`;

/**
 * Pushes `state` (on `url` when given, else the same URL). Returns this entry's n. Before Next's patch the entry is
 * written once the patch lands, and only if its layer is still open then (a layer closed in place meanwhile owns none).
 */
export function push(state: V3State, url?: string): number {
  n += 1;
  // No scroll restoration between layer entries: the mode is kept per entry and a push copies the current one, so the
  // base entry is set first. Back to it then leaves the page where the layer left it (pagehide sets 'auto' again).
  manualScroll();
  const own = n;
  // A project view counts, on Home too where the URL stays `/` (§9.4); it counts when it opens.
  if (state.kind === 'detail') post('v3:route', { path: detailPath(state.slug) });
  const run = () => {
    write('push', merged({ __v3: state, __v3n: own }), url);
    if (state.kind === 'detail' && location.pathname === detailPath(state.slug)) lastPath = location.pathname;
    else routeIfMoved();
  };
  const later = () => {
    if (isOpen(state, openNow())) run();
  };
  if (!deferred(later)) run();
  return own;
}

export function replace(state: V3State | null, url?: string): void {
  const run = () => {
    write('replace', merged({ __v3: state }), url);
    routeIfMoved();
  };
  // Before Next's patch: a null entry stays null, and only a hash may change in place.
  const nullEntry = !history.state;
  const hashOnly = url === undefined || url.startsWith('#');
  if (!patched() && hashOnly && (!nullEntry || state === null)) {
    if (nullEntry) write('replace', null, url);
    else run();
    return;
  }
  if (!deferred(run)) run();
}

/**
 * Replaces the hash only (Home's section, Experience's item); a no-op when it is already the hash. The entry's state is
 * kept as it is, so before Next's patch a `null` entry stays `null`.
 */
export function replaceHash(hash: string): void {
  // '' (or '#') means no hash: the path and query alone (Home back on the hero, Task 35).
  if (hash === '' || hash === '#') {
    if (!location.hash) return;
    return write('replace', history.state ? merged({}) : null, location.pathname + location.search);
  }
  const h = hash.startsWith('#') ? hash : `#${hash}`;
  if (location.hash === h) return;
  write('replace', history.state ? merged({}) : null, h);
}

/** How long a `back()` waits for its popstate before it resolves anyway (no earlier entry, or a cross-document Back). */
const BACK_CEILING_MS = 1000;

/**
 * Goes back one entry. Resolves after the popstate it causes has been handled (`v3:pop` dispatched and every listener
 * run), and answers `v3:history-done {id}` then when an id is given. If no popstate comes within about a second it
 * resolves (and answers) anyway, silently.
 */
export function back(id?: number): Promise<void> {
  return new Promise((resolve) => {
    const waiter = {
      drop: () => {
        clearTimeout(timer);
        pending = pending.filter((w) => w !== waiter);
      },
      resolve: () => {
        waiter.drop();
        resolve();
        if (id !== undefined) emit('v3:history-done', { id });
      },
    };
    const timer = window.setTimeout(waiter.resolve, BACK_CEILING_MS);
    pending.push(waiter);
    history.back();
  });
}

/** The layers open now, read from the DOM: the board's `data-detail` and the open takeover's `data-art`. */
export function openNow(): V3State | null {
  const slug = document.documentElement.getAttribute('data-detail');
  const take = document.querySelector('[data-testid=takeover][data-layer]')?.getAttribute('data-art');
  if (slug) return { kind: 'detail', slug, ...(take ? { take } : {}) } as V3State;
  if (take) return { kind: 'take', art: take } as V3State;
  return null;
}

/** Home keeps its URL; on /projects/* an open detail is /projects/<slug>/, else /projects/ (plan call P4). */
function urlFor(s: V3State | null): string {
  if (!location.pathname.startsWith('/projects/')) return location.pathname + location.search + location.hash;
  return s?.kind === 'detail' ? detailPath(s.slug) : '/projects/';
}

/** True when every layer the state names is open now. */
function isOpen(s: V3State, now: V3State | null): boolean {
  if (s.kind === 'take') return (now?.kind === 'take' ? now.art : now?.take) === s.art;
  return now?.kind === 'detail' && now.slug === s.slug && (!s.take || now.take === s.take);
}

/** Scroll restoration off for this entry (and every entry pushed from it). */
function manualScroll(): void {
  try {
    if (history.scrollRestoration !== 'manual') history.scrollRestoration = 'manual';
  } catch {
    /* not supported */
  }
}

/** The focus guard's state: the element focused last since the pop, and its end. */
let guard: { last: HTMLElement | null; stop: () => void } | null = null;
/** How long after a pop a focus dropped to nothing goes back (Next's traverse commit lands within it). */
const FOCUS_GUARD_MS = 1000;

const shown = (el: HTMLElement) => el.isConnected && el.getClientRects().length > 0;

/**
 * Next answers a pop with one traverse commit (§9.4), and that commit drops the focus to <body> with no script caller
 * (measured: a focus set in the pop's handler is lost a frame later). For a second after a pop, a focus dropped to
 * nothing goes back to the element focused last: the one a layer's close focused in its `v3:pop` listener, or later in
 * its own render (the board's card).
 */
function guardFocus(): void {
  guard?.stop();
  const a = document.activeElement;
  const g = {
    last: a instanceof HTMLElement && a !== document.body ? a : null,
    stop: () => {
      clearTimeout(timer);
      document.removeEventListener('focusin', onIn, true);
      document.removeEventListener('focusout', onOut, true);
      if (guard === g) guard = null;
    },
  };
  const onIn = (e: FocusEvent) => {
    if (e.target instanceof HTMLElement) g.last = e.target;
  };
  const onOut = (e: FocusEvent) => {
    if (e.relatedTarget) return;
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if ((!now || now === document.body) && g.last && shown(g.last)) g.last.focus({ preventScroll: true });
    });
  };
  const timer = window.setTimeout(g.stop, FOCUS_GUARD_MS);
  document.addEventListener('focusin', onIn, true);
  document.addEventListener('focusout', onOut, true);
  guard = g;
}

function onPop(e: PopStateEvent): void {
  const state = ((e.state as Entry | null)?.__v3 ?? null) as V3State | null;
  const before = JSON.stringify(openNow());
  emit('v3:pop', { state });
  // Only when this pop closed a layer: otherwise a deliberate blur in the next second is the visitor's (CP9 minor 4).
  if (JSON.stringify(openNow()) !== before) guardFocus();
  // Forward sanitation: a pop never opens a layer, so an entry naming a closed one is rewritten to what is open now.
  if (state) {
    const now = openNow();
    if (!isOpen(state, now)) write('replace', merged({ __v3: now }), urlFor(now));
  }
  routeIfMoved();
  pending[0]?.resolve();
}

export const mount: Mount = () => {
  lastPath = location.pathname;
  // An entry that kept a layer state through a reload (or a Back that skipped the bfcache) names a layer no longer
  // open: rewrite it to what is open now, keeping Next's keys, so one Back closes what that entry names.
  const s = history.state as Entry | null;
  if (s && typeof s === 'object' && s.__v3) write('replace', { ...s, __v3: openNow(), __v3n: undefined });
  addEventListener('popstate', onPop);
  const off = on('v3:history', (r) => {
    if (r.op === 'push' && r.state) push(r.state, r.url);
    else if (r.op === 'replace') replace(r.state ?? null, r.url);
    else if (r.op === 'back') void back(r.id);
  });
  // A bfcache restore: a popstate the page never saw will not come now; settle every waiter.
  const onShow = (e: PageTransitionEvent) => {
    if (e.persisted) for (const w of [...pending]) w.resolve();
  };
  addEventListener('pageshow', onShow);
  // Leaving the document (a reload, a link): the entry restores its scroll again, as the browser's default.
  const onHide = () => {
    try {
      history.scrollRestoration = 'auto';
    } catch {
      /* not supported */
    }
  };
  addEventListener('pagehide', onHide);
  return () => {
    removeEventListener('popstate', onPop);
    removeEventListener('pageshow', onShow);
    removeEventListener('pagehide', onHide);
    guard?.stop();
    off();
    for (const w of [...pending]) w.drop();
    waiting = [];
    clearTimeout(waitTimer);
    waitTimer = 0;
  };
};
