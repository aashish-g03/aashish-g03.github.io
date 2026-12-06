// The index (§4.6, §7.4.6, §3.3): jumps, the active item, the hash that follows the section, the About fit, the phone
// drawer, the sticky section header and the section announcer. Mounted on every route as module `index` (not a writer,
// so it survives `degrade`); the drawer runs everywhere, the rest on Home only. The mockup's toSection, syncIndex and aboutGap (chat-mockup.html:1916–1956).
import type { SectionId } from '@/content/types';
import { replaceHash } from '@/lib/history';
import { closeLayer, isTopLayer, openLayer } from '@/lib/layers';
import { aboutHeld, holdAbout, ZONE_ENTER } from './about-hold';
import { machine } from './composer';
import { setEngStyle } from './dom';
import { adoptScroll, glide, isGliding, register, request } from './frame';
import { heroEndY, hp } from './hero';
import { atHome, landAt, landing } from './land';
import { collapseAll, endPre, openInBand } from './panels';
import { unitTop, viewBand } from './layout';
import type { Model } from './layout-types';
import { JUMP_GLIDE } from './lines';
import { afterRestore, type Mount } from './module';
import { has, use } from './services';
import { leaveZone } from './strip';

/** A jump lands its section this far under the top (§4.6, `toSection`): 32 px desktop, 72 px on phones. */
const OFF = { desktop: 32, phone: 72 };
/** After a jump the item stays active until the visitor's scroll moves this far from the landing (the mockup's pinSec). */
const PIN = 48;
/** The page end within this many px counts as the bottom: Contact is active there (the mockup's syncIndex). */
const END = 6;
/** After a resize, the page-end hold (`endAt`) stays off this long: the re-flow and About's refit land within it. */
const RESIZE_SETTLE = 600;
/** About reaches its landing with this much page left below it, so the landing is never the page end (§4.5, `aboutGap`). */
const ABOUT_ROOM = 48;
const DRAWER = '(max-width: 860px)';
/** The section announcer speaks at most this often (§3.3). */
const ANNOUNCE_MS = 1000;

let live: { jump(sec: SectionId, opts: { focus?: boolean }): Promise<void> } | null = null;

/**
 * A jump (§7.4.6, §4.6), Home only: collapses open panels, writes everything through `sec` and holds the beats
 * (`landAt`), writes the target hash (§4.2), then glides to 32 px under the top (72 px on phones). The beats' hold is
 * released only by the visitor's own wheel, touch or scroll key. `focus` moves focus to the Intro's first line.
 */
export function jumpTo(sec: SectionId, opts: { focus?: boolean } = {}): Promise<void> {
  return live && atHome() ? live.jump(sec, opts) : Promise.resolve();
}

/** The engine's inline px value of a property, 0 when unset (read from the style attribute: no layout). */
const inlinePx = (el: HTMLElement | null, prop: string) => (el ? parseFloat(el.style.getPropertyValue(prop)) || 0 : 0);

/**
 * About reaches the reading position with page left below it (§4.5, the mockup's `aboutGap`, prep 35 ruling 11): the
 * page end is padded so About's landing is never the page bottom (which would claim Contact). Contact follows About
 * after the normal section gap (U80); the landing hold (`about-hold.ts`) keeps Contact from starting there. From the
 * current layout, less the pad the engine itself added, so a refresh after the write measures the same value.
 */
function aboutPad(m: Model, padEl: HTMLElement | null, phone: boolean): number {
  const { about } = m.secs;
  if (!padEl || !about) return 0;
  const off = phone ? OFF.phone : OFF.desktop;
  const maxScroll = document.documentElement.scrollHeight - innerHeight - inlinePx(padEl, 'height');
  const landing = about.ruleTop - off;
  return Math.max(0, Math.ceil(landing + ABOUT_ROOM - maxScroll));
}

function writePad(padEl: HTMLElement | null, pad: number) {
  if (padEl && pad !== inlinePx(padEl, 'height')) setEngStyle(padEl, 'height', `${pad}px`);
}

/**
 * Pads About now: `main.ts` calls it before a deep link lands (§4.5), before the modules mount. Afterwards the mounted
 * module refits on every layout refresh (resize, `fonts.ready`, the composer's morph).
 */
export function padAbout(): void {
  const padEl = document.querySelector<HTMLElement>('[data-about-pad]');
  if (!padEl || !atHome()) return;
  const layout = use('layout');
  writePad(padEl, aboutPad(layout.model(), padEl, matchMedia(DRAWER).matches));
  layout.invalidate();
}

/** Home's parts: jumps, the active item, the hash, the About fit, the sticky header and the announcer. */
function mountHome(doc: Document): () => void {
  const layout = use('layout');
  const phoneMq = matchMedia(DRAWER);
  const padEl = doc.querySelector<HTMLElement>('[data-about-pad]');
  const order = [...doc.querySelectorAll<HTMLElement>('[data-sec]')].map((el) => el.dataset.sec as SectionId);
  const isSection = (s: string): s is SectionId => (order as string[]).includes(s);
  /** Home's index links, in the sidebar and the drawer: the engine moves `aria-current` as the reader scrolls. */
  const links = [...doc.querySelectorAll<HTMLAnchorElement>('.idx a[data-for]')];
  /** The sticky header (§4.6): one entry per section with a heading (the Intro's bare heading has none). */
  const bar = doc.querySelector<HTMLElement>('[data-testid=secbar]');
  const barSpans = new Map([...(bar?.querySelectorAll<HTMLElement>(':scope > span[data-for]') ?? [])].map((el) => [el.dataset.for, el]));
  const heads = new Map(
    order.flatMap((s) => {
      const h = doc.querySelector<HTMLElement>(`[data-sec="${s}"] .sech:not(.bare)`);
      return h && barSpans.has(s) ? [[s, h] as const] : [];
    }),
  );
  /** The visually hidden live region (§3.3) and each section's name: the sidebar item's label, read from the page. */
  const announcer = doc.querySelector<HTMLElement>('[data-announce]');
  const nameOf = (s: SectionId) => {
    const a = doc.querySelector(`[data-testid=index] a[data-for="${s}"]`);
    return a
      ? [...a.childNodes]
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent)
          .join('')
          .trim()
      : '';
  };

  // ---- state ----
  /** The jump in flight (its generation), and the section a jump pins active (y null until its glide ends). */
  let gen = 0;
  let jumping = false;
  let pin: { sec: SectionId; y: number | null } | null = null;
  /** This frame's reads. */
  let active: SectionId | null = null;
  /**
   * The active rule's slide (polish U8): on a jump's change, each new item's offset from the item it replaces in the
   * same list (read here, written as `--b-from`), so its rule travels from there; a scroll's change jumps (no offset).
   */
  let slide: Map<HTMLAnchorElement, number> | null = null;
  /** The links last given a `--b-from`, cleared at the next change. */
  let slid: HTMLAnchorElement[] = [];
  let gliding = false;
  /** What was last written: the active item, the hash's section ('' = no hash), the pad. */
  let shown: SectionId | null | undefined;
  let hashed: SectionId | null | undefined;
  let fit: number | null = null;
  let measured: Model | null = null;
  let maxScroll = 0;
  /**
   * The scrollY at which the page end last made Contact active, or null. The end holds while the visitor has not scrolled
   * up from there: the page growing under a still reader (FORM's padding tween at the end, which the composer's pin
   * follows a frame late in WebKit) is not the reader leaving the end (Pass 9 fix round 2: #contact → #about → #contact).
   */
  let endAt: number | null = null;
  /** The band's bottom with the plate at rest (BAR or PLATE), last seen, as its distance up from the window's bottom
   *  (0: none yet): the index line's measure while FORM is open. A distance, so a phone's toolbar or keyboard changing the
   *  window's height (rnext review I-2) does not void it. */
  let restGap = 0;
  /** The window's width last frame: a new width is a new layout, not the reader holding still, so it releases the end
   *  (NI1). Only the width: a phone's toolbar and keyboard change the height on every scroll (I-2, R3-1). */
  let endSize = 0;
  /** The window's height last frame, and until when a height change's scroll clamp is not the reader scrolling up. */
  let endH = 0;
  let heightUntil = 0;
  /** The lowest scroll the hold follows to in that window: where it stood at the change, less the change (the most a
   *  clamp moves the scroll), or null when it was not holding. */
  let heightFloor: number | null = null;
  /** Until when the hold may not arm after a resize: the page re-flows and About's pad refits under the reader then. */
  let resizeUntil = 0;
  /** The sticky header: per layout generation, each heading's document top and bottom and the bar's height. */
  const headBox = new Map<SectionId, { top: number; bottom: number }>();
  let barH = 0;
  let barOn: SectionId | null = null;
  let barPush = 0;
  let barShown: SectionId | null = null;
  let barPushed = 0;
  /** The announcer: the section last announced, when, and a timer for the trailing announcement. */
  let announced: SectionId | null | undefined;
  let announcedAt = -1e9;
  let annTimer = 0;

  const off = () => (phoneMq.matches ? OFF.phone : OFF.desktop);
  /**
   * A jump's target, read at each glide step: the section's rule 32 / 72 px under the top (`toSection` lands the rule,
   * whose margin sits inside the section); the Intro at least where the hero ends (prep 35 ruling 2).
   */
  const target = (sec: SectionId) => () => {
    const y = (layout.model().secs[sec]?.ruleTop ?? 0) - off();
    return sec === 'intro' ? Math.max(heroEndY(), y) : y;
  };

  async function jump(sec: SectionId, opts: { focus?: boolean }) {
    const g = ++gen;
    // A jump to About holds its landing (U80); any other jump lets a held one go.
    holdAbout(sec === 'about');
    // Open panels collapse first, so the geometry under the glide is stable (§4.6).
    collapseAll();
    landAt(sec);
    // The landing band's panels open at their final size before the page moves (S5): the glide lands on them finished,
    // with no hold and no second motion after it. Read live: the layout model is stale until the collapse's refresh.
    const secEl = doc.querySelector<HTMLElement>(`[data-sec="${sec}"]`);
    const rule = secEl?.querySelector<HTMLElement>('[data-rule]') ?? secEl;
    if (rule && sec !== 'intro') openInBand(() => rule.getBoundingClientRect().top + scrollY - off());
    replaceHash(`#${sec}`);
    hashed = sec;
    pin = { sec, y: null };
    jumping = true;
    request();
    const glided = glide(target(sec), JUMP_GLIDE);
    // A jump away from Contact leaves its zone at once, and the zone stays shut until this glide resolves (§7.6.5).
    if (sec !== 'contact') leaveZone(glided);
    await glided;
    endPre();
    if (g !== gen) return; // a newer jump took over
    jumping = false;
    // About's landing is held by state, not by distance (U80): there is too little page below it for PIN to release.
    pin = sec === 'about' ? null : { sec, y: scrollY };
    if (opts.focus && sec === 'intro') doc.getElementById('intro-first')?.focus({ preventScroll: true });
    request();
  }

  // ---- the frame ----
  function read() {
    const m = layout.model();
    const y = scrollY;
    if (m !== measured) {
      measured = m;
      fit = aboutPad(m, padEl, phoneMq.matches);
      maxScroll = document.documentElement.scrollHeight - innerHeight;
      for (const [s, h] of heads) {
        const top = unitTop(h);
        headBox.set(s, { top, bottom: top + h.offsetHeight });
      }
      barH = bar?.offsetHeight ?? 0;
    }
    gliding = jumping || isGliding();
    const heroUp = hp() < 1;
    let act: SectionId | null = null;
    if (!heroUp) {
      // The last section whose rule has passed the index line (§4.6, prep 35 ruling 8); the page end is Contact. The line
      // is read on the plate at rest: FORM's taller plate raises the band's bottom, and with it the line, so FORM opening
      // or closing under a reader handed the item back and forth (U80: About ↔ Contact at 768 going down, Writing ↔
      // About at 390 going up as the zone's FORM closed).
      const band = viewBand();
      // A rest seen at another width measured another layout: forget it (FORM then reads its own band, as before).
      if (innerWidth !== endSize) restGap = 0;
      if (!has('machine') || machine().state() !== 'form') restGap = innerHeight - band.bot;
      const restBot = innerHeight - restGap;
      const bot = has('machine') && machine().state() === 'form' && restGap > 0 && restBot > band.top ? restBot : band.bot;
      const line = band.top + ((band.index - band.top) * (bot - band.top)) / Math.max(1, band.bot - band.top);
      act = order[0] ?? null;
      for (const s of order) if (m.secs[s] && m.secs[s].ruleTop - y <= line) act = s;
      // A change of the window's width releases the hold, and it may not arm again for RESIZE_SETTLE ms: the page re-flows
      // and About's pad refits after the resize, growing the page under a reader the browser had clamped to its end
      // (NI1). Not on every layout refresh: the composer's morph is one, and it is what the hold is for. Not on a height
      // change: a phone's toolbar or keyboard (I-2, R3-1).
      const size = innerWidth;
      const t = performance.now();
      if (size !== endSize) {
        if (endSize) resizeUntil = t + RESIZE_SETTLE;
        endSize = size;
        endAt = null;
      }
      // A height change (a phone's toolbar hiding) moves the page's end under a still reader, and the browser clamps the
      // scroll to it: for RESIZE_SETTLE ms the hold follows that clamp down instead of reading it as the reader leaving
      // (R3-1: #contact → #about → #contact in WebKit at 390). Only the clamp: the hold follows y down no further than
      // the height changed (WebKit's clamp lands up to that far under the end: 34 px for a 56 px toolbar), so a reader's
      // own swipe up, which is what brings a toolbar back, still leaves the end (rbatchb review I-1).
      if (innerHeight !== endH) {
        if (endH) {
          heightUntil = t + RESIZE_SETTLE;
          // Measured from where the hold stood when the height changed, not from where it has followed since: step by
          // step, a swipe would otherwise drag it down with it.
          heightFloor = endAt === null ? null : endAt - Math.abs(innerHeight - endH) - END;
        }
        endH = innerHeight;
      }
      const clamped = t < heightUntil && heightFloor !== null && y >= heightFloor;
      if (y >= maxScroll - END || (endAt !== null && (y >= endAt || clamped))) {
        act = order.at(-1) ?? act;
        endAt = t < resizeUntil ? null : endAt === null ? y : Math.min(endAt, y);
      } else endAt = null;
    }
    // About's landing hold (U80, `about-hold.ts`): About stays active until the page end (the end rule above made it
    // Contact) or until Contact's rule is back under the zone line, where the index line no longer answers Contact.
    if (aboutHeld() && !jumping && !heroUp) {
      const c = m.secs.contact;
      if (y >= maxScroll - END || !c || c.ruleTop - y >= ZONE_ENTER * m.H) holdAbout(false);
      else act = 'about';
    }
    // A jump's item stays active from the press until the visitor's scroll moves on from its landing.
    if (pin && (pin.y === null || Math.abs(y - pin.y) < PIN)) act = pin.sec;
    else pin = null;
    slide = null;
    if (act !== shown && jumping && shown && act) {
      slide = new Map();
      for (const a of links) {
        if (a.dataset.for !== act) continue;
        const old = a.closest('.idx')?.querySelector<HTMLAnchorElement>(`a[data-for="${shown}"]`);
        if (old && a.offsetParent) slide.set(a, old.offsetTop - a.offsetTop);
      }
    }
    active = act;
    // The sticky header (§4.6, the mockup's secBar): the active section's entry once its heading has gone under the top
    // chrome; the next section's heading pushes it off. Not while the hero is up or a takeover is open.
    barOn = null;
    barPush = 0;
    const box = act ? headBox.get(act) : undefined;
    if (box && !heroUp && !doc.querySelector('[data-testid=takeover][data-layer]') && box.bottom - y < m.top + barH) {
      barOn = act;
      const next = order.slice(order.indexOf(act!) + 1).find((s) => headBox.has(s));
      if (next) barPush = Math.min(0, Math.round(headBox.get(next)!.top - y - (m.top + barH)));
    }
  }

  function write() {
    if (fit !== null) {
      const shrinks = fit < inlinePx(padEl, 'height');
      writePad(padEl, fit);
      // A pad that shrinks under a reader at the end (FORM's growth taking its place) clamps the scroll: that is the
      // page's move, never the visitor's, so it cancels no glide (FORM's ride to the end) and reads as no scroll up.
      if (shrinks) adoptScroll();
    }
    fit = null;
    if (active !== shown) {
      shown = active;
      for (const a of slid) setEngStyle(a, '--b-from', null);
      slid = [];
      for (const [a, dy] of slide ?? []) {
        setEngStyle(a, '--b-from', `${dy}px`);
        slid.push(a);
      }
      for (const a of links) {
        if (a.dataset.for === active) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      }
    }
    // The hash follows the active section, only when it changes and never during a glide (§4.2); back on the hero it
    // goes, so a reload at the top never deep-links a section the visitor has left (prep 35 ruling 10). The first frame
    // keeps the landing's hash as it is (a deep link `#a-<art>` stays).
    if (hashed === undefined) hashed = active;
    if (!gliding && active !== hashed) {
      hashed = active;
      replaceHash(active ? `#${active}` : '');
    }
    if (bar && barOn !== barShown) {
      barSpans.get(barShown ?? '')?.removeAttribute('data-on');
      if (barOn) barSpans.get(barOn)?.setAttribute('data-on', '');
      barShown = barOn;
    }
    if (bar && barPush !== barPushed) {
      barPushed = barPush;
      setEngStyle(bar, 'transform', barPush ? `translateY(${barPush}px)` : null);
    }
    announce();
  }

  /**
   * The section's name, when the active section changes (§3.3): at most once a second (the latest name wins), never
   * during a glide, and never for the landing.
   */
  function announce() {
    if (announced === undefined) announced = active;
    // Never before hydration (CP8 M3): text in React's empty live region before React hydrates it made React 19
    // re-render the whole document (#418), dropping every engine attribute on <html>. A change meanwhile is announced
    // once hydration lands (the frame after `data-hydrated`).
    if (doc.documentElement.getAttribute('data-hydrated') !== '1') return;
    if (!announcer || gliding || !active || active === announced) return;
    const wait = announcedAt + ANNOUNCE_MS - performance.now();
    if (wait > 0) {
      if (!annTimer) annTimer = window.setTimeout(() => ((annTimer = 0), request()), wait);
      return;
    }
    announcer.textContent = nameOf(active);
    announced = active;
    announcedAt = performance.now();
  }

  /** Home's in-page jumps: an index item, a hero jump link, the brand (§4.6, §7.4.6, prep 35 ruling 5). */
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a');
    if (!a) return;
    const isJump = a.matches('a[data-for], a.brand') || !!a.closest('[data-testid=jump-links]');
    const sec = a.dataset.for ?? a.getAttribute('href')?.replace(/^#/, '') ?? '';
    if (!isJump || !isSection(sec)) return;
    e.preventDefault();
    void jump(sec, {});
  };
  /** Back or Forward to a Home hash is a jump (prep 35 ruling 6); replaceState never fires hashchange. */
  const onHash = () => {
    const sec = location.hash.slice(1);
    if (!isSection(sec)) return;
    // The browser has already moved the page (its fragment scroll or the entry's restored position): the page's own
    // scroll, never the visitor's, so it releases no hold.
    adoptScroll();
    void jump(sec, {});
  };

  // A landing at About (a deep link, a reload, a cross-route link) is held as a jump's is (U80).
  holdAbout(landing() === 'about');
  const unregister = register({ name: 'index', read, write });
  // A layout refresh with no scroll (fonts.ready, a resize, the composer's morph) still refits About and the header.
  const offLayout = layout.subscribe(() => request());
  const offRestore = afterRestore(() => {
    // restoreReadableState dropped the pad and the header's push: fit them again.
    measured = null;
    barPushed = 0;
    request();
  });
  doc.addEventListener('click', onClick, true);
  addEventListener('hashchange', onHash);
  live = { jump };

  return () => {
    gen++;
    holdAbout(false);
    unregister();
    offLayout();
    offRestore();
    clearTimeout(annTimer);
    doc.removeEventListener('click', onClick, true);
    removeEventListener('hashchange', onHash);
    live = null;
  };
}

/**
 * The phone drawer (§4.6, §3.3, §7.6.1), on every route: "Index" (`aria-expanded`), a scrim tap and Escape open and close
 * it; it traps focus and returns it to "Index"; it closes when the window widens past bp-drawer; it is a layer; while
 * it is open the composer is HIDDEN. Its state is written with plain attributes (prep 36 ruling 1), cleared on dispose.
 * An item in it closes it: on Home the jump runs (mountHome's click), elsewhere the plain link to `/#<sec>` loads.
 */
function mountDrawer(doc: Document): () => void {
  const drawer = doc.querySelector<HTMLElement>('[data-testid=drawer]');
  const scrim = doc.querySelector<HTMLElement>('[data-testid=drawer-scrim]');
  const btn = doc.querySelector<HTMLElement>('[data-testid=index-button]');
  if (!drawer || !btn) return () => {};
  const mq = matchMedia(DRAWER);
  const isOpen = () => drawer.hasAttribute('data-open');
  const focusables = () => [...drawer.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
  const hide = (h: boolean) => {
    if (has('machine')) machine().dispatch({ t: h ? 'hide' : 'unhide', by: 'drawer' });
  };

  function open() {
    if (isOpen() || !mq.matches) return;
    drawer!.setAttribute('data-open', '');
    scrim?.setAttribute('data-open', '');
    btn!.setAttribute('aria-expanded', 'true');
    openLayer(drawer!);
    hide(true);
    focusables()[0]?.focus();
  }
  /** Closes it; focus goes to `to` (Escape and the scrim give "Index"), else stays where the press left it. */
  function close(to: HTMLElement | null) {
    if (!isOpen()) return;
    drawer!.removeAttribute('data-open');
    scrim?.removeAttribute('data-open');
    btn!.setAttribute('aria-expanded', 'false');
    closeLayer(drawer!);
    hide(false);
    to?.focus({ preventScroll: true });
  }

  const onClick = (e: MouseEvent) => {
    const t = e.target as Element | null;
    if (!t?.closest) return;
    if (t.closest('[data-testid=index-button]')) return isOpen() ? close(btn) : open();
    if (!isOpen()) return;
    if (t.closest('[data-testid=drawer-scrim]')) return close(btn);
    // Any link in it closes it, synchronously and with no preventDefault: off Home the link loads (prep 36 ruling 5).
    if (t.closest('[data-testid=drawer] a')) close(null);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!isOpen()) return;
    if (e.key === 'Escape' && isTopLayer(drawer)) {
      e.preventDefault();
      return close(btn);
    }
    if (e.key !== 'Tab') return;
    // The trap (prep 36 ruling 2): Tab and Shift+Tab wrap inside the drawer.
    const f = focusables();
    if (!f.length) return;
    const a = doc.activeElement;
    const inside = !!a && drawer.contains(a);
    if (e.shiftKey && (!inside || a === f[0])) {
      e.preventDefault();
      f[f.length - 1].focus();
    } else if (!e.shiftKey && (!inside || a === f[f.length - 1])) {
      e.preventDefault();
      f[0].focus();
    }
  };
  /** A focus that escapes the open drawer (a click, a screen reader's move) comes back to its first item. */
  const onFocus = (e: FocusEvent) => {
    if (isOpen() && e.target instanceof Node && !drawer.contains(e.target)) focusables()[0]?.focus();
  };
  const onWide = () => {
    if (!mq.matches) close(null);
  };
  doc.addEventListener('click', onClick, true);
  doc.addEventListener('keydown', onKey, true);
  doc.addEventListener('focusin', onFocus);
  mq.addEventListener('change', onWide);
  return () => {
    doc.removeEventListener('click', onClick, true);
    doc.removeEventListener('keydown', onKey, true);
    doc.removeEventListener('focusin', onFocus);
    mq.removeEventListener('change', onWide);
    close(null);
  };
}

/** The index on every route (module `index`): the drawer everywhere, and Home's parts on Home only. */
export const mount: Mount = (doc) => {
  const offDrawer = mountDrawer(doc);
  const offHome = atHome() ? mountHome(doc) : () => {};
  return () => {
    offHome();
    offDrawer();
  };
};
