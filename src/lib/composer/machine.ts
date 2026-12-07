// The composer machine (§7.6 "One module owns it", §7.6.1, §7.6.2; ported from the mockup's setPlate/wantState,
// chat-mockup.html:1794–1840). The one writer of the composer's state: `data-state`, the hide attributes, the morph
// class and the published geometry. Labels, keys and traces are Task 29's; the Contact zone's events are Task 37's.
import { removeEngAttr, setEngAttr, setEngStyle, written } from '@/engine/dom';
import { afterRestore } from '@/engine/module';
import { use } from '@/engine/services';
import { local, session } from '@/lib/safe-storage';
import { emit, on, type ComposerGeom, type ComposerState } from '@/lib/v3-events';
import type { ComposerEvent, Machine, Unsubscribe } from './types';

export type { ComposerState };

export type Route = 'home' | 'projects' | 'detail' | 'experience' | 'contact';
type Visible = Exclude<ComposerState, 'hidden'>;
type By = 'hero' | 'drawer' | 'takeover';

/** The hide that names the state (`data-hidden-by`), the modal ones first: CSS fades the composer out under them. */
const HIDE_ORDER: By[] = ['takeover', 'drawer', 'hero'];
/** A transient empty PLATE returns to BAR after this much visitor scroll from where it opened (§7.6.2). */
const PEEK_SCROLL = 200;
/**
 * The morph's registered properties whose target values the root carries for readers (§7.6.2), each under its own
 * name (`--a-ph`, `--a-mw`, `--a-kh`, `--a-lblw`): the registered names inherit, so a copy under the same name on the
 * root would reach every child that doesn't set its own.
 */
const TARGET_PROPS = ['--ph', '--mw', '--kh', '--lblw'] as const;
const rootName = (p: string) => `--a-${p.slice(2)}`;
const FORM_CLOSED = 'v3.formClosed';
/** A confirmed send from Home's FORM: the zone doesn't reopen it this visit (owner, 2026-11-29; §7.6.5). */
const FORM_SENT = 'v3.formSent';

/** A machine for a page with no composer (the 404): it accepts every event and shows nothing. */
function inert(): Machine {
  const geom: ComposerGeom = { top: innerHeight, left: 0, width: 0, height: 0, state: 'hidden' };
  return {
    dispatch() {},
    state: () => 'hidden',
    geometry: () => geom,
    draft: () => '',
    subscribe(fn) {
      fn('hidden', geom);
      return () => {};
    },
    dispose() {},
  };
}

/**
 * The composer machine on `root` (`[data-testid=composer]`), or a machine that does nothing when there is none.
 * Precedence, highest first: HIDDEN > FORM > PLATE with a draft > PLATE stored > PLATE transient > BAR (§7.6.2).
 */
export function createMachine(root: HTMLElement | null, opts: { route: Route }): Machine {
  if (!root) return inert();
  const m = root.querySelector<HTMLElement>('.m')!;
  const field = root.querySelector<HTMLInputElement>('[data-testid=ask-field]');
  const message = root.querySelector<HTMLTextAreaElement>('[data-testid=form-message]');
  /** A value the machine writes is announced like typing (untrusted), so the knob's arming follows it (Task 29 review). */
  const announce = (el: HTMLElement) => el.dispatchEvent(new Event('input', { bubbles: true }));
  const transcript = document.querySelector<HTMLElement>('[data-testid=transcript]');
  const home = opts.route === 'home';
  const contact = opts.route === 'contact';
  const motion = use('motion');

  // ---- the conditions (§7.6.1) ----
  const hidden = new Set<By>();
  /** The stored preference: only the knob (`plate`) and "–" in PLATE (`bar`) write it. */
  let stored: 'plate' | 'bar' = local.get('v3.plate') === 'plate' ? 'plate' : 'bar';
  /** PLATE for the moment (focus, typing, a press on the screen): never stored. */
  let transient = false;
  /**
   * Where the transient PLATE opened (`scrollY`), moved along by the page's own scrolls, so only the visitor's count. A
   * position, not a sum of deltas: a scroll event that arrives after the plate opened may report a move made before.
   */
  let peekY = 0;
  let draft = field?.value ?? '';
  /** "–" over a draft: BAR until the visitor opens the plate again. */
  let draftDismissed = false;
  /**
   * A FORM asked for: on `/contact/` from load; "Write a message"; a question routed to contact or no owner. `routed`
   * is a FORM opened by such a question outside the Contact zone, which closes after 1 H of visitor scroll.
   */
  let forced: null | 'contact' | 'write' | 'routed' | 'zone' = contact ? 'contact' : null;
  /** Where a routed FORM opened, likewise. */
  let formY = 0;
  /** The router's pre-fill of the message, cleared if still untouched when its FORM closes. */
  let prefill = '';
  /** Home's Contact zone (Task 37 dispatches the events). */
  let inZone = false;
  let contactWritten = false;
  /** "Close form" in Home's Contact zone, for the visit. Never read or written on `/contact/`. */
  let formClosed = home && session.get(FORM_CLOSED) === '1';
  /** A confirmed send from Home's FORM this visit: the zone opens it no more. */
  let formSent = home && session.get(FORM_SENT) === '1';
  /**
   * In the zone with the Contact beat's first answer written: FORM, on every entry (owner, 2026-11-29; the mockup),
   * unless it was closed there ("–") or a message was sent this visit.
   */
  const openZoneForm = () => {
    if (!home || !inZone || !contactWritten || formClosed || formSent) return;
    if (forced && forced !== 'zone') return;
    forced = 'zone';
  };

  const visible = (): Visible => {
    if (forced) return 'form';
    if (draft.trim() && !draftDismissed) return 'plate';
    if (stored === 'plate') return 'plate';
    if (transient) return 'plate';
    return 'bar';
  };
  const current = (): ComposerState => (hidden.size ? 'hidden' : visible());

  // ---- the writes: only on change; restoreReadableState strips the hide attributes, so a re-apply forgets them ----
  const wrote = new Map<string, string | null>();
  const attr = (name: string, v: string | null) => {
    if (wrote.has(name) && wrote.get(name) === v) return;
    wrote.set(name, v);
    if (v === null) removeEngAttr(root, name);
    else setEngAttr(root, name, v);
  };
  const prop = (el: HTMLElement | null, name: string, v: string) => {
    const key = `${el === root ? 'r' : 't'}${name}`;
    if (!el || wrote.get(key) === v) return;
    wrote.set(key, v);
    setEngStyle(el, name, v);
  };

  // ---- geometry: the plate at the end of any running morph, so readers get A once per change, never per frame ----
  let geom: ComposerGeom = { top: 0, left: 0, width: 0, height: 0, state: current() };
  const measure = (state: ComposerState): ComposerGeom => {
    // Seek the morph's running transitions to their end, read, then put them back: one synchronous task, so nothing
    // paints in between. Only the plate's own registered properties: its transform is the 4 px typing lift, which A
    // ignores, and the offsets below ignore transforms anyway.
    const runs = m
      .getAnimations()
      .filter((a): a is CSSTransition => 'transitionProperty' in a && (a as CSSTransition).transitionProperty.startsWith('--'));
    const at = runs.map((a) => a.currentTime);
    for (const a of runs) a.currentTime = Number(a.effect?.getComputedTiming().endTime ?? 0);
    // Layout offsets, not the root's client rect: the root is fixed, and its rect includes transforms (the hero's
    // rise, the past-hero-down animation). A is where the plate rests.
    const g: ComposerGeom = {
      top: Math.round(root.offsetTop + m.offsetTop),
      left: Math.round(root.offsetLeft + m.offsetLeft),
      width: m.offsetWidth,
      height: m.offsetHeight,
      state,
    };
    const cs = getComputedStyle(m);
    const targets = TARGET_PROPS.map((p) => [p, cs.getPropertyValue(p).trim()] as const);
    runs.forEach((a, i) => (a.currentTime = at[i]));
    for (const [p, v] of targets) if (v) prop(root, rootName(p), v);
    // The transcript's bottom padding: the composer's height and its offset from the viewport's bottom (§5.3).
    prop(transcript, '--pad', `${Math.max(0, Math.round(innerHeight - g.top))}px`);
    return g;
  };

  // ---- apply and publish ----
  const subs = new Set<(s: ComposerState, g: ComposerGeom) => void>();
  const call = (fn: (s: ComposerState, g: ComposerGeom) => void, g = geom) => {
    try {
      fn(g.state, g);
    } catch (err) {
      console.error('[v3] composer subscriber failed', err);
    }
  };
  let publishing = false;
  let again = false;
  /**
   * Never nested: a listener that dispatches a change makes the publish run once more after this one ends, so every
   * listener sees the changes in order and the last one it gets is the current state.
   */
  const publish = () => {
    if (publishing) {
      again = true;
      return;
    }
    publishing = true;
    try {
      do {
        again = false;
        // This round's geometry for every listener, even if one dispatches a change (that is the next round's).
        const g = geom;
        emit('v3:composer', g);
        for (const fn of [...subs]) call(fn, g);
      } while (again);
    } finally {
      publishing = false;
    }
  };
  /** Writes the state and publishes when the state or the geometry changed (or always, with `force`). */
  const apply = (force = false) => {
    const state = current();
    // HIDDEN changes nothing visual (§7.6.1): data-state keeps the state underneath, so the plate keeps its size.
    root.setAttribute('data-state', visible());
    // "Write a message" shows on /contact/ and in Home's Contact zone, outside FORM (CSS keys on data-inc).
    // A plain attribute, like data-state: restoreReadableState strips every data-eng-attrs name, and a written page
    // still needs "Write a message" where it belongs. It neither hides nor moves focus.
    if (contact || (home && inZone)) root.setAttribute('data-inc', '');
    else root.removeAttribute('data-inc');
    const by = HIDE_ORDER.find((b) => hidden.has(b)) ?? null;
    attr('data-hidden-by', by);
    attr('inert', by ? '' : null);
    attr('aria-hidden', by ? 'true' : null);
    const g = measure(state);
    const changed = force || (['top', 'left', 'width', 'height', 'state'] as const).some((k) => g[k] !== geom[k]);
    geom = g;
    if (changed) publish();
  };

  const blurField = () => {
    if (field && document.activeElement === field) field.blur();
  };
  /** Opens the plate for the moment from BAR (focus, typing, a press on the screen). */
  const peek = () => {
    draftDismissed = false;
    // Always transient, even over a draft or a stored PLATE: once that goes (the text deleted after "–", a browser-restored
    // value), the focused field keeps PLATE instead of dropping to BAR. The origin is where the transient PLATE began.
    if (!transient) peekY = scrollY;
    transient = true;
  };
  /** A FORM closes: an untouched router pre-fill goes (§7.6.2). */
  const leaveForm = () => {
    if (prefill && message && message.value === prefill) {
      message.value = '';
      announce(message);
    }
    prefill = '';
    forced = null;
  };

  function dispatch(e: ComposerEvent): void {
    switch (e.t) {
      case 'hide':
        // A writer's hide (the hero's) never lands on a written page (plan "Writers and the failure state").
        if (hidden.has(e.by) || (e.by === 'hero' && written())) return;
        hidden.add(e.by);
        // Back on the hero, a transient PLATE ends: the hero unhides into the stored state, never a PLATE that then
        // flicks to BAR (§7.6.2: "HIDDEN (hero) → the stored state").
        if (e.by === 'hero') transient = false;
        break;
      case 'unhide':
        if (!hidden.has(e.by)) return;
        hidden.delete(e.by);
        break;
      case 'focus':
      case 'screen':
        if (hidden.size) return;
        peek();
        break;
      case 'input':
        draft = e.value;
        if (hidden.size) return;
        if (draft.trim()) peek();
        break;
      case 'knob':
        if (current() !== 'bar') return;
        stored = 'plate';
        local.set('v3.plate', 'plate');
        transient = false;
        draftDismissed = false;
        break;
      case 'minimise': {
        const s = current();
        // In FORM the "–" is "Close form".
        if (s === 'form') return dispatch({ t: 'close-form' });
        if (s !== 'plate') return;
        stored = 'bar';
        local.set('v3.plate', 'bar');
        transient = false;
        draftDismissed = !!draft.trim();
        blurField();
        break;
      }
      case 'scroll': {
        // Scroll events come every frame: apply only when one ends a state. The page's own scroll moves the origins.
        if (e.own) {
          peekY += e.dy;
          formY += e.dy;
          return;
        }
        let ends = false;
        if (forced === 'routed' && !inZone) {
          if (Math.abs(scrollY - formY) > innerHeight) {
            leaveForm();
            ends = true;
          }
        }
        if (transient && current() === 'plate' && stored !== 'plate' && !draft.trim()) {
          if (Math.abs(scrollY - peekY) > PEEK_SCROLL) {
            transient = false;
            blurField();
            ends = true;
          }
        }
        if (!ends) return;
        break;
      }
      case 'contact-written':
        contactWritten = true;
        openZoneForm();
        break;
      case 'contact-enter':
        inZone = true;
        if (forced === 'routed') forced = 'zone';
        openZoneForm();
        break;
      case 'contact-leave':
        inZone = false;
        // A "Write a message" FORM opened on Home belongs to the Contact zone too: it closes when the zone is left.
        if (forced === 'zone' || forced === 'routed' || (home && forced === 'write')) leaveForm();
        break;
      case 'route-form':
        // On `/contact/` the FORM is the page's own and stays; in Home's zone it is the zone's.
        forced = contact ? 'contact' : inZone ? 'zone' : 'routed';
        formY = scrollY;
        if (message && e.q && !message.value.trim()) {
          message.value = prefill = e.q;
          announce(message);
        }
        break;
      case 'write-message':
        // "Write a message" reopens a form closed in the zone, for the rest of the visit too.
        if (home && formClosed) {
          formClosed = false;
          session.remove(FORM_CLOSED);
        }
        forced = 'write';
        break;
      case 'close-form':
        if (current() !== 'form') return;
        if (home && inZone) {
          formClosed = true;
          session.set(FORM_CLOSED, '1');
        }
        leaveForm();
        // FORM → PLATE (transient), the typed values kept.
        transient = true;
        peekY = scrollY;
        break;
      case 'sent':
        // FORM stays FORM; the send cleared the fields, so a pre-fill is gone with them (§7.6.5). On Home the zone
        // doesn't reopen the form for the rest of the visit.
        prefill = '';
        if (home) {
          formSent = true;
          session.set(FORM_SENT, '1');
        }
        return;
    }
    apply();
  }

  // ---- the morph: none on the first paint; none under reduced motion (§3.3), and a running one ends at once ----
  // Mirrored on the chrome (`data-morph`) for the transcript's padding tween: a `.chrome:has(> .composer.morph)` rule made
  // the chrome a :has() anchor, and every :has()-relevant change below it (a word's data-on, each frame of a stream)
  // re-matched its subtree (U103).
  const morphOn = (on: boolean) => {
    root.classList.toggle('morph', on);
    root.closest('.chrome')?.toggleAttribute('data-morph', on);
  };
  let raf = requestAnimationFrame(() => {
    raf = 0;
    morphOn(!motion.reduced());
  });
  const offMotion = motion.subscribe((reduced) => {
    if (raf) return;
    if (reduced) for (const a of m.getAnimations({ subtree: true })) if ('transitionProperty' in a) a.finish();
    morphOn(!reduced);
  });

  // ---- listeners ----
  // A request is answered with a fresh measure: CSS may have moved the composer since the last change (the written
  // first screen keeps the chrome below the fold until the hero is passed). Task 31's layout model re-reads it. The
  // subscribers get it too, so a later apply() that finds nothing changed can't leave them on the old geometry.
  const offRequest = on('v3:composer-request', () => apply(true));
  let lastW = innerWidth;
  let lastH = innerHeight;
  const onResize = () => {
    if (innerWidth === lastW && innerHeight === lastH) return;
    lastW = innerWidth;
    lastH = innerHeight;
    apply();
  };
  /** `/contact/` is FORM after a bfcache restore too (§7.6.2). */
  const onPageShow = (e: PageTransitionEvent) => {
    if (!e.persisted || !contact) return;
    forced = 'contact';
    apply();
  };
  /**
   * The route changed under an open FORM (a project detail's path, posted by the history adapter): it closes to the stored
   * state, its typed values kept and nothing stored, as a scroll away does (ask bar A, owner, research 2 A). Only
   * `/contact/` keeps its FORM: there it is the page's own.
   */
  const offRoute = on('v3:route', ({ path }) => {
    if (contact || !forced || /^\/contact\/?$/.test(path)) return;
    leaveForm();
    apply();
  });
  addEventListener('resize', onResize);
  addEventListener('pageshow', onPageShow);
  /**
   * After the soft-failure path (§9.1 rule 5): the page is written and the hero, a writer, is gone, so its hide goes;
   * the restore stripped the hide attributes and the morph's targets, so everything is written again.
   */
  const offRestore = afterRestore(() => {
    hidden.delete('hero');
    wrote.clear();
    apply(true);
  });

  apply(true);

  return {
    dispatch,
    state: current,
    geometry: () => geom,
    draft: () => draft,
    /** Calls `fn` at once with the current state and geometry, then on every publish. */
    subscribe(fn) {
      subs.add(fn);
      call(fn);
      return (() => void subs.delete(fn)) as Unsubscribe;
    },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      offMotion();
      offRequest();
      offRoute();
      offRestore();
      removeEventListener('resize', onResize);
      removeEventListener('pageshow', onPageShow);
      subs.clear();
    },
  };
}
