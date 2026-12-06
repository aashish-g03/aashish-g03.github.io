// The strip module (`strip`, not a writer, so it survives `degrade`): the bar label and the filmstrip (§7.7), Home's
// Contact zone (§7.6.5) and the FORM glide (§7.6.4). The zone and the label run inside the frame
// coordinator: reads from `scrollY`, the cached layout model and per-generation reads; the machine's events and the
// label's text are written in the write phase. Every string comes from the page (the index links' `data-bar` and text,
// the panels' `aria-label`), never from a content module (§9.2; the engine imports none). The mockup's frameScroll zone,
// secLabel, stripTick and fitCounter (chat-mockup.html:1532–1541, 1860–1897).
import type { SectionId } from '@/content/types';
import type { ComposerState } from '@/lib/v3-events';
import { aboutHeld, ZONE_ENTER } from './about-hold';
import { machine } from './composer';
import { removeEngAttr, setEngAttr, setEngStyle, written } from './dom';
import { glide, inTouchWindow, isGliding, register, request, scrollOwn, type FrameIn } from './frame';
import { hp } from './hero';
import { writeThrough } from './land';
import { atHome } from './landing';
import { unitTop, viewBand } from './layout';
import type { Model } from './layout-types';
import { FORM_CLEAR, FORM_GLIDE, JUMP_GLIDE } from './lines';
import { afterRestore, type Mount } from './module';
import { has, use } from './services';

/** The Contact zone (§7.6.5): entered once Contact's rule is above .58 H (or at the page bottom), left below .78 H. */
const ENTER = ZONE_ENTER;
const LEAVE = 0.78;
/** …and only once the visitor has moved more than this far back up from where the zone was entered. */
const BACK = 160;
/** The page end within this many px counts as the bottom (the mockup's `atB`). */
const END = 6;
const LIST = '(max-width: 599px)';
const DRAWER = '(max-width: 860px)';
/** The filmstrip (§7.7): an artifact counts as on screen once this far inside the band (the mockup's stripTick). */
const FILM_IN = 24;
/** The rail plus its gap above the plate (§7.7, ≤ 48 px): the transcript's bottom padding grows by it (§5.3). */
const FILM_PAD = 48;
/** A thumbnail's glide lands its panel this far under the top chrome (the mockup's rail click: 32 px, 16 on phones). */
const FILM_OFF = { desktop: 32, phone: 16 };
/** The hover preview's width (globals.css `.pvw`), for its clamp inside the strip. */
const PREVIEW_W = 154;
/** The composer's pin holds the page end from this close (composer.ts, `offPin`). */
const PIN_END = 8;
/** A focused control keeps at least this much room under the top chrome when FORM moves the page. */
const FOCUS_ROOM = 8;
/** The stylesheet's scroll-padding-bottom (globals.css): the composer in BAR or PLATE fits under it. */
const SCROLL_PAD = 200;
/** The morph's 450 ms outlasts the 420 ms glide: the page follows the target this long after it. */
const FOLLOW_MS = 120;
/** …and only from this close: a glide the visitor cut short is not followed. */
const FOLLOW_MAX = 40;
/** A FORM glide cut short by downward input is owed again at most this many times. */
const MAX_RETRIES = 3;
/** The owed FORM glide waits this long after the visitor's last scroll. */
const VISITOR_QUIET = 150;

/** What the label names: a section (its name, PB6 B7), or nothing. */
type Label = { full: string; name: string } | null;

/** The section and panel facts the label reads, from the page, cached by the mounted module. */
type Facts = {
  order: SectionId[];
  sec: Map<string, { full: string; name: string }>;
  arts: { el: HTMLElement; name: string }[];
};

let facts: Facts | null = null;
let live: { leave(until: Promise<void>): void; hold(): void; answer(el: HTMLElement | null): void } | null = null;

/** A section's name: the index link's own text (its `<small>` sub-label excluded), as index-sync reads it. */
const linkName = (a: Element) =>
  [...a.childNodes]
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent)
    .join('')
    .trim();

function readFacts(doc: Document): Facts {
  const sec = new Map<string, { full: string; name: string }>();
  for (const a of doc.querySelectorAll<HTMLAnchorElement>('.idx a[data-for][data-bar]'))
    if (!sec.has(a.dataset.for!)) sec.set(a.dataset.for!, { full: a.dataset.bar!, name: linkName(a) });
  const home = atHome();
  return {
    order: home ? [...doc.querySelectorAll<HTMLElement>('[data-sec]')].map((el) => el.dataset.sec as SectionId) : [],
    sec,
    arts: home
      ? [...doc.querySelectorAll<HTMLElement>('[data-testid=transcript] [data-u=panel][data-art]')].map((el) => ({
          el,
          name: el.getAttribute('aria-label') ?? '',
        }))
      : [],
  };
}

/** The section under the index line (§4.6, as the index computes it); the page bottom is the last section. */
function sectionAt(m: Model, y: number, order: SectionId[]): SectionId | null {
  const line = viewBand().index;
  let at: SectionId | null = order[0] ?? null;
  for (const s of order) if (m.secs[s] && m.secs[s].ruleTop - y <= line) at = s;
  if (y >= document.documentElement.scrollHeight - innerHeight - END) at = order.at(-1) ?? at;
  return at;
}

/** The hand-off's bar starts to rise here (hero.ts HP.bar[0]): the label is written from it (U16b). */
const BAR_RISE = 0.12;

function labelAt(m: Model, y: number): Label {
  const f = facts;
  if (!f) return null;
  // PB6 B7 (approved, raters #3): the section's name only ("Projects"), at every width; no "· 4" count, no "k / 6" counter.
  const sec = (id: string | null | undefined): Label => {
    const s = id ? f.sec.get(id) : undefined;
    return s ? { full: s.name, name: s.name } : null;
  };
  // A detail open (from its read, the scan included, or a direct load): the label is the section's name, "Projects",
  // consistently (U87, coord Dec 5; was the open item's name, U26).
  if (document.documentElement.hasAttribute('data-detail')) return sec('projects');
  if (!atHome()) return sec(document.querySelector<HTMLElement>('.idx a[aria-current=page][data-for]')?.dataset.for);
  // From the bar's rise (hp .12, §7.2) the label names the section in the band, the Intro, fading in with the bar (U16b):
  // never a blank metal block mid-hand-off. Artifacts only past the hero.
  const h = hp();
  if (h < BAR_RISE) return null;
  return sec(sectionAt(m, y, f.order));
}

/**
 * The bar label at `y` with the model `m`, unfitted (§7.7): the section in the band, its name only (PB6 B7: no count, no
 * "k / 6" counter over an artifact); empty on the hero before the bar rises (hp .12), or where nothing is known; while a
 * detail is open, "Projects" (U87). Off Home, the route's section.
 */
export function labelText(m: Model, y: number): string {
  return labelAt(m, y)?.full ?? '';
}

/** The fallbacks in order (§7.7, F10-3b), never an ellipsis: a section's name, then its first word. */
function candidates(l: NonNullable<Label>): string[] {
  return [...new Set([l.full, l.name, l.name.split(' ')[0]])];
}

/** A jump away from Contact leaves the zone at once and keeps it closed until `until` (the jump's glide) resolves. */
export function leaveZone(until: Promise<void>): void {
  live?.leave(until);
}

/**
 * A visitor's own question was answered inline (§7.11.2; the mockup's holdContact): the Contact zone stays closed (and is
 * left, if open) until the visitor has scrolled more than 160 px from where the page is now, the page's own scrolls (the
 * question's glide) moving that point along. So the page's glide to an answer never opens FORM over it.
 */
export function holdZone(): void {
  live?.hold();
}

/**
 * The answer the next FORM glide keeps clear of the plate (§7.11.2 `human`, §7.6.4): a routed question's turn, in its ask
 * slot after the section, not the section's own last unit. One use; null forgets it.
 */
export function formAnswer(el: HTMLElement | null): void {
  live?.answer(el);
}

export const mount: Mount = (doc) => {
  const root = doc.querySelector<HTMLElement>('[data-testid=composer]');
  if (!root) return () => {};
  const html = doc.documentElement;
  const layout = use('layout');
  const home = atHome();
  facts = readFacts(doc);
  const labelEl = root.querySelector<HTMLElement>('[data-testid=bar-label]');
  const slot = labelEl?.parentElement ?? null;
  const plate = root.querySelector<HTMLElement>('.m');
  const secbar = doc.querySelector<HTMLElement>('[data-testid=secbar]');

  // ---- the label's fit: canvas widths with the label's computed font, against the BAR slot's resting width ----
  let ctx: CanvasRenderingContext2D | null = null;
  let font = { css: '', ls: 0, pad: 0, upper: false };
  let lastAvail = 0;
  let fitKey = '';
  let fitted = '';
  const measureFont = () => {
    if (!labelEl || !slot) return;
    const cs = getComputedStyle(labelEl);
    font = {
      css: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
      ls: parseFloat(cs.letterSpacing) || 0,
      // The readout is set in capitals (ask bar A): measured as painted.
      upper: cs.textTransform === 'uppercase',
      pad: (parseFloat(getComputedStyle(slot).paddingLeft) || 0) + (parseFloat(getComputedStyle(slot).paddingRight) || 0),
    };
  };
  const width = (t: string) => {
    ctx ??= doc.createElement('canvas').getContext('2d');
    if (!ctx) return 0;
    ctx.font = font.css;
    return ctx.measureText(font.upper ? t.toUpperCase() : t).width + font.ls * t.length;
  };
  /** The slot's width in BAR at rest: the machine's target `--a-lblw` (no layout read); PLATE and FORM keep BAR's. */
  const avail = () => {
    const w = (parseFloat(root.style.getPropertyValue('--a-lblw')) || 0) - font.pad;
    if (w > 0) lastAvail = w;
    return lastAvail;
  };
  const fit = (l: Label): string => {
    if (!l) return '';
    const cs = candidates(l);
    const a = avail();
    const key = `${cs[0]}|${a}|${font.css}|${font.ls}|${font.upper}`;
    if (key === fitKey) return fitted;
    fitKey = key;
    fitted = a > 0 ? (cs.find((c) => width(c) <= a) ?? cs[cs.length - 1]) : cs[0];
    return fitted;
  };

  // ---- the zone ----
  let inZone = false;
  /** The plate's top (A) in the last BAR or PLATE seen: where it returns when the zone's FORM closes. */
  let restA = 0;
  let zoneY = 0;
  /** A jump away from Contact holds the zone closed until its glide resolves (the mockup's leaveJump). */
  let held = 0;
  let heldGen = 0;
  /** An asked question's hold on the zone (`holdZone`): where the page was, moved by its own scrolls; null when none. */
  let askHold: number | null = null;
  /** `formAnswer`'s element, for the next FORM glide. */
  let answerEl: HTMLElement | null = null;
  let toldWritten = false;
  const answer = home ? doc.querySelector<HTMLElement>('[data-sec=contact] .msg.tw[data-u]') : null;

  // ---- the FORM glide ----
  let lastState: ComposerState | null = null;
  let glideOwed = false;
  /** When the visitor last scrolled (their own scroll, not the page's). */
  let visitorAt = -1e9;
  /**
   * The visitor scrolled up since the FORM glide started (they left the answer on purpose), and how many times a glide
   * cut short has been owed again: a smooth wheel's tail at the page end used to cancel it for good, the Contact answer
   * left under the plate (ev-composer's focused-link case, 9/10 with the equal-height Awards row).
   */
  let wentUp = false;
  let retries = 0;
  let retryTurn: HTMLElement | null = null;
  /** After the glide: the page keeps to its target while the morph finishes. */
  let follow: { to: () => number; until: number; at: number } | null = null;

  // ---- this frame's reads, for the writes ----
  let measured: Model | null = null;
  let stateSeen: ComposerState | null = null;
  let want = {
    zone: false,
    written: false,
    label: null as string | null,
    glide: null as null | (() => number),
    pad: null as string | null,
  };
  /** The page's scroll-padding-bottom as last written ('' = the stylesheet's). */
  let padShown = '';

  // ---- the filmstrip (§7.7): Home only, one thumbnail per panel in Home order ----
  const film = home ? root.querySelector<HTMLElement>('[data-testid=strip]') : null;
  const thumbs = film ? [...film.querySelectorAll<HTMLElement>('.th[data-strip-art]')] : [];
  const playhead = film?.querySelector<HTMLElement>('.ph') ?? null;
  const filmLabel = film?.querySelector<HTMLElement>('[data-testid=strip-label]') ?? null;
  const preview = film?.querySelector<HTMLElement>('.pvw') ?? null;
  const transcript = doc.querySelector<HTMLElement>('[data-testid=transcript]');
  /** What the strip shows now: `null` until the first write (and after a restore), so everything is written once. */
  type Film = { on: boolean; cur: number; x: number; label: string };
  let filmShown: Film | null = null;
  let filmWant: Film | null = null;
  let filmFont = '';
  let filmFontKey: Model | null = null;

  /** The document bottom of a section's last unit, read at each glide step. */
  const answerBottom = (sec: SectionId | null) => {
    const el = sec ? layout.model().secs[sec]?.el : null;
    const units = el?.querySelectorAll<HTMLElement>('[data-u]');
    const last = units?.[units.length - 1];
    return last ? unitTop(last) + last.offsetHeight : null;
  };

  function read({ y, H, dy, own }: FrameIn) {
    // The visitor scrolling (or touching) after FORM opened has the page: the owed glide waits until they stop
    // (VISITOR_QUIET ms, the touch window over), never queued behind a touch to pull the page back. A visitor who went
    // up meanwhile gets none (they left the answer on purpose).
    if (dy && !own) {
      visitorAt = performance.now();
      if (glideOwed && dy < 0) glideOwed = false;
      if (dy < 0) wentUp = true;
    }
    if (askHold !== null && dy) {
      if (own) askHold += dy;
      else if (Math.abs(y - askHold) > BACK) askHold = null;
    }
    if (glideOwed && machine().state() !== 'form') glideOwed = false;
    // Waiting for the visitor to stop: keep frames coming until the glide can be weighed.
    if (glideOwed && (isGliding() || inTouchWindow() || performance.now() - visitorAt < VISITOR_QUIET)) request();
    const m = layout.model();
    const s = machine().state();
    if (m !== measured || s !== stateSeen) {
      measured = m;
      stateSeen = s;
      measureFont();
      // A new layout (fonts.ready among its causes) or state: fit again, never from a fit made on the old one.
      fitKey = '';
    }
    want = { zone: inZone, written: toldWritten, label: null, glide: null, pad: null };
    // A focused control scrolls clear of the composer (§3.3, R16): the stylesheet's scroll-padding (200 px; 248 px off Home
    // below 672 px) is the value before hydration. After it, a composer that needs more (a FORM, or the 208 px phone
    // PLATE: 208 + 16 + 8 = 232 px, on Home too) sets the page's scroll-padding-bottom to its own height and offset, so a
    // Tab never lands under it (raskbar M-2, batch E).
    const g = machine().geometry();
    if (g.state === 'bar' || g.state === 'plate') restA = g.top;
    const need = g.state !== 'hidden' && g.height > 0 ? Math.round(innerHeight - g.top + FOCUS_ROOM) : 0;
    // Only after hydration: <html> is React's, and the padding matters only once a visitor can Tab.
    want.pad = html.getAttribute('data-hydrated') !== '1' ? null : need > SCROLL_PAD ? `${need}px` : '';
    if (home) {
      const c = m.secs.contact;
      if (c) {
        const top = c.ruleTop - y;
        const atEnd = y >= html.scrollHeight - innerHeight - END;
        // About's landing hold (U80) keeps the zone shut too: index-sync releases it at the end or under the zone line.
        if (held || askHold !== null || aboutHeld() || hp() < 1) want.zone = false;
        else if (!inZone) want.zone = atEnd || top < ENTER * H;
        else {
          // The zone reopens FORM on every entry (owner, 2026-11-29), so leaving must not land the page where it enters
          // again: FORM's plate shrinking back shortens the page, and a page then clamped to its end would re-enter at
          // once (a loop). Leave only above the end the page will have once the plate is back at rest.
          const shrink = g.state === 'form' && restA > 0 ? Math.max(0, restA - g.top) : 0;
          const endAfter = html.scrollHeight - innerHeight - shrink;
          want.zone = !(top >= LEAVE * H && y <= zoneY - BACK && y < endAfter - END);
        }
      }
      // The Contact beat's first answer written (or the whole page): FORM may open (the machine's rules).
      if (!toldWritten && (written() || answer?.getAttribute('data-b') === 'written')) want.written = true;
      // A FORM that opened on Home: glide so the answer above clears the plate by FORM_CLEAR, after any running glide.
      if (glideOwed && !isGliding() && !inTouchWindow() && performance.now() - visitorAt >= VISITOR_QUIET) {
        glideOwed = false;
        // The answer above the plate: Contact's in the zone (its rule may still be under the index line, at .58 H);
        // otherwise the section under the index line (a routed question's FORM, Task 46).
        const sec = inZone ? 'contact' : sectionAt(m, y, facts!.order);
        // A routed question's FORM keeps its own turn clear (`formAnswer`), not the section under the index line.
        // A retry (a glide cut short, owed again) keeps the first try's turn.
        const own = retries ? retryTurn : answerEl;
        const turn = !inZone && own?.isConnected ? own : null;
        retryTurn = turn;
        answerEl = null;
        const answerTarget = () => {
          const b = turn ? turn.getBoundingClientRect().bottom + scrollY : answerBottom(sec);
          return b === null ? scrollY : b - (machine().geometry().top - FORM_CLEAR);
        };
        // At the page end the target is the end itself, as it grows with the plate: the answer clears the plate by the
        // padding's 24 px, and the page stays at its end (where the index names Contact), not 8 px short of it.
        const atEnd = y >= html.scrollHeight - innerHeight - PIN_END;
        // A focused control in view (a keyboard pass through Contact) never goes under the top chrome (WCAG 2.4.11):
        // the page moves no further than keeps it FOCUS_ROOM under the top bar and the sticky header. Only a control in
        // the reading band when FORM opens counts (CP8 C1: a Writing link focused far above must not pull the page up
        // to it), or one focused during the glide (the browser scrolls it into view). Read at each step.
        const chromeBottom = m.top + (secbar?.offsetHeight ?? 0);
        const inTranscript = (a: Element | null) => (a instanceof HTMLElement && a.closest('[data-testid=transcript]') ? a : null);
        const first = inTranscript(doc.activeElement);
        const r0 = first?.getBoundingClientRect();
        const plateTop = plate?.getBoundingClientRect().top ?? innerHeight;
        const firstInView = !!r0 && r0.top >= chromeBottom && r0.bottom <= plateTop;
        const focused = () => {
          const a = inTranscript(doc.activeElement);
          return a && (a !== first || firstInView) ? a : null;
        };
        const cap = () => {
          const f = focused();
          return f ? f.getBoundingClientRect().top + scrollY - (chromeBottom + FOCUS_ROOM) : Infinity;
        };
        const base = atEnd ? () => html.scrollHeight - innerHeight : answerTarget;
        // Never above where the glide starts, whatever the cap says.
        const y0 = y;
        const target = () => Math.max(y0, Math.min(base(), cap()));
        if (s === 'form') {
          if (!atEnd) {
            // Only ever down: an answer that already clears the plate by more stays where it is (prep 37 ruling 5).
            if (target() - y > 0.5) want.glide = target;
          } else {
            // At the end the page rides the end as the plate grows (as the pin does; a pin set before a focus scroll
            // reached the end would miss it), never past a focused control's cap.
            const grow = Math.max(0, (plate?.getBoundingClientRect().top ?? 0) - machine().geometry().top);
            if (grow > 0.5) want.glide = target;
          }
        }
      }
    }
    if (labelEl && html.getAttribute('data-hydrated') === '1') want.label = fit(labelAt(m, y));
    filmWant = film ? filmAt(m, y, s) : null;
  }

  /**
   * The filmstrip at `y` (§7.7, the mockup's stripTick): shown in PLATE, ≥ bp-list, past the hero, no detail open, while
   * any artifact is on screen (inside the band by 24 px); the thumbnail of the artifact being read (the one covering the
   * label line, else the last whose centre has passed it, always one on screen) and the playhead between it and the next.
   */
  function filmAt(m: Model, y: number, s: ComposerState): Film {
    const off: Film = { on: false, cur: filmShown?.cur ?? -1, x: filmShown?.x ?? 0, label: filmShown?.label ?? '' };
    const f = facts;
    if (!f || !f.arts.length || s !== 'plate' || hp() < 1 || html.getAttribute('data-hydrated') !== '1') return off;
    if (html.hasAttribute('data-detail') || matchMedia(LIST).matches) return off;
    const band = viewBand();
    const boxes = f.arts.map(({ el }) => ({ top: unitTop(el) - y, h: el.offsetHeight }));
    const vis = boxes
      .map((b, i) => (b.h > 0 && b.top + b.h > band.top + FILM_IN && b.top < band.bot - FILM_IN ? i : -1))
      .filter((i) => i >= 0);
    if (!vis.length) return off;
    const line = band.label;
    const cs = boxes.map((b) => b.top + Math.min(b.h, m.H * 0.5) / 2);
    let i = 0;
    while (i < cs.length - 1 && cs[i + 1] <= line) i++;
    if (!vis.includes(i)) i = cs[i] <= line ? vis[vis.length - 1] : vis[0];
    const at = boxes.findIndex((b) => b.h > 0 && b.top <= line && b.top + b.h >= line);
    if (at >= 0) i = at;
    const frac = cs[i] <= line && i < cs.length - 1 ? Math.min(1, Math.max(0, (line - cs[i]) / (cs[i + 1] - cs[i] || 1))) : 0;
    const a = thumbs[i];
    const b = thumbs[Math.min(i + 1, thumbs.length - 1)];
    const x = !a ? 0 : cs[0] > line ? a.offsetLeft : a.offsetLeft + a.offsetWidth / 2 + (b.offsetLeft - a.offsetLeft) * frac;
    // The label at the rail's end (§7.7): the bar label's own words, fitted to the room the rail leaves.
    if (filmFontKey !== m && filmLabel) {
      filmFontKey = m;
      const cs2 = getComputedStyle(filmLabel);
      filmFont = `${cs2.fontStyle} ${cs2.fontWeight} ${cs2.fontSize} ${cs2.fontFamily}`;
    }
    const l = labelAt(m, y);
    const last = thumbs[thumbs.length - 1];
    const room = film!.clientWidth - 20 - 12 - (last ? last.offsetLeft + last.offsetWidth : 0);
    const label = !l ? '' : (candidates(l).find((c) => textWidth(filmFont, c) <= room) ?? candidates(l).at(-1)!);
    return { on: true, cur: i, x: Math.round(x * 2) / 2, label };
  }

  /** A text's width in `font` (a canvas measure: no layout). */
  function textWidth(css: string, t: string): number {
    ctx ??= doc.createElement('canvas').getContext('2d');
    if (!ctx) return 0;
    ctx.font = css;
    return ctx.measureText(t).width;
  }

  function writeFilm(w: Film) {
    const was = filmShown;
    if (!film || (was && was.on === w.on && was.cur === w.cur && was.x === w.x && was.label === w.label)) return;
    filmShown = w;
    if (!was || was.on !== w.on) {
      if (w.on) setEngAttr(film, 'data-on', '');
      else {
        removeEngAttr(film, 'data-on');
        if (preview) removeEngAttr(preview, 'data-on');
      }
      // §5.3: the transcript's bottom padding carries the strip while it shows.
      if (transcript) setEngStyle(transcript, '--strip-pad', w.on ? `${FILM_PAD}px` : null);
    }
    if (!w.on) return;
    if (!was || was.cur !== w.cur) thumbs.forEach((t, k) => (k === w.cur ? setEngAttr(t, 'data-on', '') : removeEngAttr(t, 'data-on')));
    if (playhead && (!was || was.x !== w.x)) setEngStyle(playhead, '--x', `${w.x}px`);
    if (filmLabel && filmLabel.textContent !== w.label) filmLabel.textContent = w.label;
  }

  /** A thumbnail glides to its panel (§7.7): a landing in its section (written through it, §7.4.6), then the glide. */
  const onFilmClick = (e: MouseEvent) => {
    const th = (e.target as Element | null)?.closest?.<HTMLElement>('.th[data-strip-art]');
    if (!th || !film?.contains(th)) return;
    const panel = facts?.arts.find(({ el }) => el.dataset.art === th.dataset.stripArt)?.el;
    const sec = panel?.closest<HTMLElement>('[data-sec]')?.dataset.sec as SectionId | undefined;
    if (!panel || !sec) return;
    writeThrough(sec);
    const off = matchMedia(DRAWER).matches ? FILM_OFF.phone : FILM_OFF.desktop;
    void glide(() => panel.getBoundingClientRect().top + scrollY - viewBand().top - off, JUMP_GLIDE).then(request);
  };
  /** Hover-capable pointers only: the hovered thumbnail's preview floats above the rail, clamped inside the strip. */
  const hover = matchMedia('(hover: hover)');
  const onFilmOver = (e: PointerEvent) => {
    if (!hover.matches || !preview || !film) return;
    const th = (e.target as Element | null)?.closest?.<HTMLElement>('.th[data-strip-art]');
    if (!th) return;
    const sr = film.getBoundingClientRect();
    const br = th.getBoundingClientRect();
    const x = Math.min(Math.max(0, br.left + br.width / 2 - sr.left - PREVIEW_W / 2), Math.max(0, sr.width - PREVIEW_W));
    for (const it of preview.querySelectorAll<HTMLElement>('.pvi[data-strip-art]'))
      if (it.dataset.stripArt === th.dataset.stripArt) setEngAttr(it, 'data-shown', '');
      else removeEngAttr(it, 'data-shown');
    setEngStyle(preview, '--pv-x', `${Math.round(x)}px`);
    setEngAttr(preview, 'data-on', '');
  };
  const onFilmLeave = () => {
    if (preview) removeEngAttr(preview, 'data-on');
  };
  const rail = film?.querySelector<HTMLElement>('.rail') ?? null;
  film?.addEventListener('click', onFilmClick);
  rail?.addEventListener('pointerover', onFilmOver);
  rail?.addEventListener('pointerleave', onFilmLeave);

  function write() {
    const mc = machine();
    if (want.written && !toldWritten) {
      toldWritten = true;
      mc.dispatch({ t: 'contact-written' });
    }
    if (want.zone !== inZone) {
      inZone = want.zone;
      if (inZone) zoneY = scrollY;
      mc.dispatch({ t: inZone ? 'contact-enter' : 'contact-leave' });
    }
    if (want.glide) {
      const t = want.glide;
      // The padding grows over the 450 ms morph, past the 420 ms glide, whose last steps clamp at the page end then: once
      // it resolves, the page follows the target for the rest of the morph (its own scroll), unless the visitor moved.
      wentUp = false;
      void glide(t, FORM_GLIDE).then(() => {
        // Only a glide that ran to its end leaves a few px of clamp; a visitor's wheel or touch that cut it short is never
        // followed. Cut short by input that went on down (a wheel's momentum, the visitor heading the same way), it is
        // owed again: it re-targets once the visitor has been still VISITOR_QUIET ms. Never after they went up, and never
        // when another glide took over (an index jump, the drawer, a filmstrip press: `glide` sets the new one before this
        // runs; a visitor's cancel leaves none), or the page would slide back down to the turn (CP10 I1).
        const left = t() - scrollY;
        if (!isGliding() && machine().state() === 'form' && left > FOLLOW_MAX && !wentUp && retries < MAX_RETRIES) {
          retries++;
          glideOwed = true;
          request();
          return;
        }
        if (!isGliding() && machine().state() === 'form' && left > 0.5 && left <= FOLLOW_MAX)
          follow = { to: t, until: performance.now() + FOLLOW_MS, at: scrollY };
        request();
      });
    }
    if (follow) {
      // Any scroll not ours (the visitor's) ends it, as does the end of the window, FORM closing or a new glide.
      if (
        performance.now() > follow.until ||
        machine().state() !== 'form' ||
        isGliding() ||
        inTouchWindow() ||
        Math.abs(scrollY - follow.at) > 1
      )
        follow = null;
      else {
        const to = follow.to();
        if (to - scrollY > 0.5) scrollOwn(to);
        follow.at = scrollY;
        request();
      }
    }
    if (want.pad !== null && want.pad !== padShown) {
      padShown = want.pad;
      setEngStyle(html, 'scroll-padding-bottom', want.pad || null);
    }
    if (labelEl && want.label !== null && labelEl.textContent !== want.label) {
      // PB6 B7 (U60): a new name fades in over 150 ms (globals.css); the two values restart the animation each time.
      if (labelEl.textContent) setEngAttr(labelEl, 'data-b-swap', labelEl.getAttribute('data-b-swap') === 'a' ? 'b' : 'a');
      labelEl.textContent = want.label;
    }
    if (filmWant) writeFilm(filmWant);
  }

  const unregister = register({ name: 'strip', read, write });
  // No scroll needed for a change: a layout refresh, the machine's state, a detail opening, hydration, the answer written.
  const offLayout = layout.subscribe(() => request());
  const offMachine = has('machine')
    ? machine().subscribe((s) => {
        // FORM opening on Home from BAR or PLATE glides once; never from HIDDEN (a drawer closing over a FORM), and
        // never on the first call (the state at mount).
        if (home && s === 'form' && (lastState === 'bar' || lastState === 'plate')) {
          glideOwed = true;
          retries = 0;
        }
        // A FORM that closed (or never opened) has no turn to keep clear.
        if (s !== 'form' && lastState === 'form') answerEl = null;
        lastState = s;
        request();
      })
    : () => {};
  const mo = new MutationObserver(() => request());
  mo.observe(html, { attributes: true, attributeFilter: ['data-detail', 'data-hydrated', 'data-written'] });
  if (answer) mo.observe(answer, { attributes: true, attributeFilter: ['data-b'] });
  const offRestore = afterRestore(() => {
    // The restore wrote the page: the answer is written, and the label is re-fitted on the new layout.
    fitKey = '';
    measured = null;
    padShown = ''; // the restore stripped the engine's inline styles
    filmShown = null; // …and its attributes: the strip is written again
    request();
  });
  live = {
    hold() {
      askHold = scrollY;
      request();
    },
    answer(el) {
      answerEl = el;
    },
    leave(until) {
      const g = ++heldGen;
      held = g;
      request();
      void until.then(() => {
        if (heldGen === g) held = 0;
        request();
      });
    },
  };
  request();

  return () => {
    if (padShown) setEngStyle(html, 'scroll-padding-bottom', null);
    film?.removeEventListener('click', onFilmClick);
    rail?.removeEventListener('pointerover', onFilmOver);
    rail?.removeEventListener('pointerleave', onFilmLeave);
    if (film && filmShown?.on) {
      removeEngAttr(film, 'data-on');
      if (transcript) setEngStyle(transcript, '--strip-pad', null);
    }
    if (preview) removeEngAttr(preview, 'data-on');
    unregister();
    offLayout();
    offMachine();
    offRestore();
    mo.disconnect();
    live = null;
    facts = null;
  };
};
