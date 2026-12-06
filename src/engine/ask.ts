// Asking on Home (§7.11.2, §7.8 "ask about this"). Module 'ask', not a writer: it hides nothing, so it is mounted in
// no-beats mode too and survives the soft-failure path. This eager part is small: the ask channel, "ask about this"'s
// pre-fill, the section in view written at once, and the two lazy loads, the `router` chunk (§9.1.3) and the turn
// (`ask-turn.ts`), on the field's first focus or once the visitor is past the hero and the page idles. A rejected router
// chunk takes the soft-failure path (`loadChunk`), and every question then takes the human path: FORM with the question
// pre-filled, trace "› no agent owns this · asking a human".
// Off Home (§4.4, §7.11.3; Task 47) a question goes to its destination: in place when that is this page (the lead slot,
// the board's close-then-open, the reading frame, /contact/'s message), otherwise by a full load carrying
// `sessionStorage['v3.pendingAsk']`, which every page's mount consumes (`consumePending`).
import { contactUnit as cu } from '@/content/contact-unit';
import { panelActs } from '@/content/panel-acts';
import type { ArtId, SectionId } from '@/content/types';
import { bezier } from '@/lib/bezier';
import type { Route } from '@/lib/composer/machine';
import { select } from '@/lib/experience/reading';
import { session } from '@/lib/safe-storage';
import { track } from '@/lib/track';
import { on, post } from '@/lib/v3-events';
import type { Unsubscribe } from '@/lib/composer/types';
import { completeInBand } from './beats';
import { loadChunk, loaded } from './chunks';
import { announce, machine, markAsked, onAsk, setTrace } from './composer';
import { removeEngAttr, setEngAttr, setEngStyle, written } from './dom';
import { glide, register, request } from './frame';
import { hp } from './hero';
import { atHome, landing, sectionAtIndexLine, writeThrough } from './land';
import { viewBand } from './layout';
import { ASK_GLIDE, ASK_HEAD, FLIGHT, ROUTE, ROUTE_NO_OWNER, WORK } from './lines';
import { afterRestore, type Dispose, type Mount } from './module';
import { endPre, onAskAbout, openNow } from './panels';
import { use } from './services';
import { formAnswer, holdZone } from './strip';

type RouterModule = typeof import('@/lib/router');

/**
 * GA's ask events (owner, Dec 6), once per question, on the page where it was asked (a carried question is not counted
 * again where it lands). `topic` is the route's answer key, a closed set (never the question): "ask about this" sends
 * `about:<panel>`, no router `none`. A deflection is the human path: no router, or a route to `human`.
 */
function countAsk(r: ReturnType<RouterModule['route']> | null, about?: ArtId) {
  if (about) return track('ask_sent', { topic: `about:${about}` });
  const topic = r ? String(r.answerKey) : 'none';
  track('ask_sent', { topic });
  if (!r || r.kind === 'human' || r.agent === 'human') track('ask_deflected', { topic });
}
type TurnModule = typeof import('./ask-turn');

/** The router loads idle past the hero once the visitor's scroll has been still this long. */
const QUIET = 1000;

let live: { ask(q: string, about: ArtId | undefined, from: DOMRect | null): Promise<void> } | null = null;

/**
 * Asks `q` (§7.11.2, §4.4): on Home, answered inline after the section in view, or, for contact and no owner, in FORM with
 * the question in the message; `about`: "ask about this" for that panel (§7.8). Off Home, by `destination(route(q))`: in
 * place when that is this page, otherwise a full load carrying `v3.pendingAsk`. Before the module is mounted, nothing.
 */
export function ask(q: string, opts: { about?: ArtId } = {}): Promise<void> {
  return live ? live.ask(q, opts.about, null) : Promise.resolve();
}

/** The cross-route key (§7.6.1) and how long it stays fresh (§4.4 rule 3). */
const PENDING = 'v3.pendingAsk';
const FRESH = 60_000;

/**
 * Reads and deletes `sessionStorage['v3.pendingAsk']` (§4.4 rule 3), once the engine has mounted, never waiting for
 * hydration. It is consumed only if its JSON parses with a string `q` and a number `at` younger than 60 s; anything else
 * (stale, malformed, unreadable storage) is dropped silently.
 */
export function consumePending(): { q: string } | null {
  const raw = session.get(PENDING);
  session.remove(PENDING);
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object') return null;
  const { q, at } = v as { q?: unknown; at?: unknown };
  if (typeof q !== 'string' || !q.trim() || typeof at !== 'number') return null;
  const age = Date.now() - at;
  return age >= 0 && age < FRESH ? { q } : null;
}

/** Resolves once React has hydrated: the slots are React's, so nothing goes into one before that (Task 37's #418). */
function hydratedNow(signal: AbortSignal): Promise<void> {
  const html = document.documentElement;
  if (html.getAttribute('data-hydrated') === '1') return Promise.resolve();
  return new Promise((resolve) => {
    const mo = new MutationObserver(() => {
      if (html.getAttribute('data-hydrated') !== '1') return;
      mo.disconnect();
      resolve();
    });
    mo.observe(html, { attributes: true, attributeFilter: ['data-hydrated'] });
    signal.addEventListener('abort', () => mo.disconnect());
  });
}

/** Resolves once the board has mounted (the plan's "board handshake"): `data-ready` on it, or its `v3:board-ready`. */
function boardReady(doc: Document, signal: AbortSignal): Promise<void> {
  if (doc.querySelector('[data-testid=board][data-ready]')) return Promise.resolve();
  return new Promise((resolve) => {
    const off = on('v3:board-ready', () => {
      off();
      resolve();
    });
    signal.addEventListener('abort', off);
  });
}

/**
 * A board detail open closes first, as × does, before the answer (the plan's "close, then open"; §4.4 rule 1): once the
 * board has mounted, `v3:open {slug: null}` to it, then its `v3:detail {slug: null}` (1,500 ms ceiling).
 */
async function detailClosed(doc: Document, signal: AbortSignal): Promise<void> {
  if (!doc.documentElement.hasAttribute('data-detail')) return;
  await boardReady(doc, signal);
  // The close returns focus to the board's card, which the answer's glide leaves off screen: focus comes back to the
  // field the visitor asked from, a frame after the close (the history adapter's guard then keeps it there).
  const askedFrom = doc.activeElement instanceof HTMLElement && doc.activeElement !== doc.body ? doc.activeElement : null;
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(t);
      off();
      requestAnimationFrame(() => {
        if (askedFrom?.isConnected) askedFrom.focus({ preventScroll: true });
        resolve();
      });
    };
    const off = on('v3:detail', ({ slug }) => {
      if (!slug) done();
    });
    const t = setTimeout(done, 1500);
    post('v3:open', { slug: null });
  });
}

export const mount: Mount = (doc) => {
  if (!atHome()) return mountOff(doc);
  // Read and deleted at mount, before anything waits for hydration (§4.4 rule 3).
  const pending = consumePending();
  const field = doc.querySelector<HTMLInputElement>('[data-testid=ask-field]');
  const ac = new AbortController();
  const motion = use('motion');
  const layout = use('layout');

  // ---- the lazy parts: on the field's first focus, or idle once past the hero, whichever is first ----
  let routerP: Promise<RouterModule | null> | null = null;
  let asker: ReturnType<TurnModule['createAsker']> | null = null;
  let turnP: Promise<ReturnType<TurnModule['createAsker']> | null> | null = null;
  const loadTurn = () =>
    (turnP ??= import('./ask-turn').then(
      (m) =>
        (asker = m.createAsker({
          doc,
          cu,
          reduced: () => motion.reduced(),
          ease2: bezier(0.625, 0.05, 0, 1),
          lines: {
            glide: ASK_GLIDE,
            head: ASK_HEAD,
            flight: FLIGHT,
            route: ROUTE,
            routeNoOwner: ROUTE_NO_OWNER,
            work: Math.min(WORK.base + WORK.per, WORK.max),
          },
          model: () => layout.model(),
          invalidate: () => layout.invalidate(),
          viewBand,
          register,
          request,
          glide,
          setEngAttr,
          removeEngAttr,
          setEngStyle,
          openNow,
          endPre,
          completeInBand,
          machine,
          setTrace,
          announce,
          holdZone,
          formAnswer,
        })),
      () => (turnP = null), // the next ask tries again
    ));
  const loadRouter = () => {
    void loadTurn();
    return (routerP ??= loadChunk<RouterModule>('router').catch(() => null)); // a rejection took the soft-failure path
  };
  field?.addEventListener('focus', () => void loadRouter(), { once: true, signal: ac.signal });
  // Idle past the hero: after `load`, once the visitor's scroll has been still for QUIET ms, at the browser's next idle
  // period, so a lazy chunk is never parsed under a scroll that is revealing the page (R5 at 4× CPU).
  let lastScroll = performance.now();
  let idleArmed = false;
  let poll: ReturnType<typeof setInterval> | 0 = 0;
  const offIdle = register({
    name: 'ask',
    read(f) {
      if (f.dy && !f.own) lastScroll = performance.now();
      if (idleArmed || routerP || (!written() && hp() < 1)) return;
      idleArmed = true;
      void loaded(ac.signal).then(() => {
        if (ac.signal.aborted) return;
        poll = setInterval(() => {
          if (routerP || ac.signal.aborted) return void clearInterval(poll);
          if (performance.now() - lastScroll < QUIET) return;
          clearInterval(poll);
          const go = () => void (ac.signal.aborted || loadRouter());
          if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 2000 });
          else setTimeout(go, 200);
        }, QUIET / 2);
      });
    },
  });

  async function run(raw: string, about: ArtId | undefined, from: DOMRect | null, carried = false) {
    const q = raw.trim();
    if (!q) return;
    await detailClosed(doc, ac.signal);
    if (ac.signal.aborted) return;
    markAsked();
    // The section in view, as the visitor saw it when they asked, is written first (§7.11.2 item 1). A carried question
    // takes the section this load lands on (its hash's), not the one under the index line: the browser may not have
    // scrolled to the hash yet at mount (WebKit), when the index line still reads the Intro.
    const secs = [...doc.querySelectorAll<HTMLElement>('[data-sec]')].map((el) => el.dataset.sec as SectionId);
    const land = carried ? landing() : 'top';
    const sec = (land !== 'top' ? land : sectionAtIndexLine()) ?? secs[0];
    if (!sec) return;
    writeThrough(sec);
    // "ask about this" needs no router (ABOUT_THIS); its scores come from it when it is there.
    const [router, turn] = await Promise.all([about ? routerP : loadRouter(), loadTurn(), hydratedNow(ac.signal)]);
    if (ac.signal.aborted) return;
    const r = router && !about ? router.route(q) : null;
    if (!carried) countAsk(r, about);
    if (!turn) {
      // Nothing to answer with (the turn failed to load too): the human path, without a turn.
      if (!about) {
        machine().dispatch({ t: 'route-form', q });
        setTrace(cu.trace.noOwner);
      }
      return;
    }
    turn.run(q, sec, secs[secs.indexOf(sec) + 1], about, router ? (r ?? router.route(q)) : null, from);
  }

  // ---- the ask channel and "ask about this" ----
  /** "ask about this" pre-fills the field (§7.8); the next ask of that same text routes through ABOUT_THIS. */
  let aboutCtx: { q: string; art: ArtId } | null = null;
  const offAsk: Unsubscribe = onAsk((q, from) => {
    const about = aboutCtx && aboutCtx.q === q.trim() ? aboutCtx.art : undefined;
    aboutCtx = null;
    void run(q, about, from);
  });
  const offAbout: Unsubscribe = onAskAbout((art) => {
    if (!field) return;
    const name = doc.querySelector(`[data-testid=transcript] [data-u=panel][data-art="${art}"]`)?.getAttribute('aria-label') ?? '';
    field.value = panelActs.tellMore(name);
    aboutCtx = { q: field.value, art };
    // Untrusted, like SUGGEST's: the machine and the knob's arming follow it (composer.ts).
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
    setTrace(cu.trace.filled);
  });
  // After the soft-failure path the page is written: running turns complete at once, as under reduced motion.
  const offRestore = afterRestore(() => asker?.completeAll());
  live = { ask: run };
  // A question carried here from another page is asked inline, as if typed here (§4.4 rule 3): Home has landed written
  // through the hash's section, so it lands in that section's ask slot.
  if (pending) void run(pending.q, undefined, null, true);

  return () => {
    ac.abort();
    if (poll) clearInterval(poll);
    offIdle();
    offAsk();
    offAbout();
    offRestore();
    asker?.dispose();
    live = null;
  };
};

/** Below bp-list the lead slot says `shortPhone` (§7.11.3). */
const LIST = '(max-width: 599px)';

/**
 * Asking off Home (§4.4, §7.11.3): `/projects/`, `/projects/<slug>/`, `/experience/` and `/contact/`. A question is routed
 * with the pure router (loaded on the field's first focus, or by the first ask) and goes to `destination(route(q))`:
 * - in place when that is this page (rule 1). The page is the one the document loaded as (the composer's `data-route`),
 *   so a `/projects/` whose scan pushed `/projects/<slug>/` is still `/projects/`, and a directly loaded slug page never
 *   is: its × is a link, so the ask goes to `/projects/` by a full load;
 * - otherwise by a full load (rule 2) that writes `v3.pendingAsk` first.
 * A question carried here (`consumePending`) is applied in place; it navigates again only to `/contact/` (the human path,
 * e.g. when the router chunk fails here), which takes any carried question in place, so nothing loops.
 */
function mountOff(doc: Document): Dispose {
  const page = doc.querySelector<HTMLElement>('[data-testid=composer]')?.dataset.route as Route | undefined;
  if (!page || page === 'home') return () => {};
  const pending = consumePending();
  const ac = new AbortController();
  const field = doc.querySelector<HTMLInputElement>('[data-testid=ask-field]');
  const list = matchMedia(LIST);
  let routerP: Promise<RouterModule | null> | null = null;
  let turnP: Promise<TurnModule | null> | null = null;
  const loadRouter = () => (routerP ??= loadChunk<RouterModule>('router').catch(() => null));
  const loadTurn = () =>
    (turnP ??= import('./ask-turn').catch(() => {
      turnP = null; // the next ask tries again
      return null;
    }));
  field?.addEventListener(
    'focus',
    () => {
      void loadRouter();
      void loadTurn();
    },
    { once: true, signal: ac.signal },
  );

  const here = (dest: string) =>
    (page === 'contact' && dest === '/contact/') ||
    (page === 'projects' && dest === '/projects/') ||
    (page === 'experience' && dest.startsWith('/experience/'));

  /** The latest ask wins: an older one still loading or waiting does nothing more. */
  let seq = 0;
  async function run(raw: string, carried: boolean) {
    const q = raw.trim();
    if (!q) return;
    const n = ++seq;
    const stale = () => ac.signal.aborted || n !== seq;
    markAsked();
    const router = await loadRouter();
    if (stale()) return;
    // No router (a rejected chunk took the soft-failure path): the human path, to /contact/.
    const r = router ? router.route(q) : null;
    if (!carried) countAsk(r);
    const dest = r && router ? router.destination(r) : '/contact/';
    // /contact/ takes any carried question into its message (§4.4 rule 3), whatever it re-routes to there.
    if (!here(dest) && !(carried && page === 'contact')) {
      // A carried question goes on only to /contact/ (a router that failed here: never a silent dead end, §7.11.3),
      // which answers in place, so it can't loop; any other re-route keeps it from bouncing between pages.
      if (carried && dest !== '/contact/') return;
      session.set(PENDING, JSON.stringify({ q, at: Date.now(), from: location.pathname }));
      location.href = dest;
      return;
    }
    // The slots, the message and the polite region are React's: nothing goes into one before it has hydrated (#418).
    await hydratedNow(ac.signal);
    if (stale()) return;
    const turn = await loadTurn();
    if (stale()) return;
    // The turn chunk failed too: /contact/ still takes the question; elsewhere the next ask tries again.
    if (!turn) return void (page === 'contact' && machine().dispatch({ t: 'route-form', q }));
    await turn.runOff(
      {
        doc,
        cu,
        field,
        phone: list.matches,
        stale,
        setEngStyle,
        machine,
        setTrace,
        announce,
        detailClosed: () => detailClosed(doc, ac.signal),
        open: (slug) => post('v3:open', { slug }),
        select,
      },
      page as 'projects' | 'experience' | 'contact',
      q,
      r,
      carried ? null : dest,
    );
  }

  const offAsk: Unsubscribe = onAsk((q) => void run(q, false));
  live = { ask: (q) => run(q, false) };
  if (pending) void run(pending.q, true);

  return () => {
    ac.abort();
    offAsk();
    live = null;
  };
}
