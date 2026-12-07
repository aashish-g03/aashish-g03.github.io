// The beat player (§7.4; the mockup's run, play, playAsk, playAgent, stream and cardPass, chat-mockup.html:1191–1545).
// One module, 'beats', a writer: the soft-failure path disposes it. Home only; off Home it sets no `data-b` and hides
// nothing. Per section: the question types into the composer's overlay line (`beat-line`) as the visitor scrolls
// (section p, §7.4.2), then SEND, the flight to its bubble, the agent line's phases, the heading's words, and the answer
// streaming by position or at the timed pace. One-way: a played unit never replays. It runs inside the frame
// coordinator: reads (geometry, from the cached layout model and `scrollY`) before writes; a timed beat asks for each
// next frame. It never rewrites React text: it toggles `data-b` on units, `data-on` on word spans, `data-phase` on the
// agent line and `data-beat` on sections, and writes only its own overlay line's text.
// Quick versus slow (V3, §7.4.3–§7.4.5): each frame, before the queue, writing passes run that never start a beat and
// no hold stops: the plate's owner (everything above the last section with p > 0 is written), too little room, a big
// move (everything on screen), and while the visitor scrolls quick the snap line and the quick head. A skip (a click or
// key outside the controls) writes what is on screen and holds the queue for 40 px of the visitor's scroll.
// The hero (§7.2): the intro is written scroll-linked over hp .30 → .85 on its own path (the queue never takes it), and
// the queue runs from hp .5, where the first question types into the bar with the hero exit's p, (hp − .5) / .5.
import type { SectionId } from '@/content/types';
import { bezier } from '@/lib/bezier';
import { liquidOpen } from '@/lib/motion/liquid';
import { HOME_PATHS } from '@/lib/home';
import { on } from '@/lib/v3-events';
import { beatTyping } from './composer';
import { refocusWatch, removeEngAttr, setEngAttr, setEngStyle, written } from './dom';
import { fastNow, isGliding, quick, register, request, touchDown, type FrameIn } from './frame';
import { hp } from './hero';
import { landing } from './landing';
import type { Band, Model } from './layout-types';
import { unitTop, viewBand } from './layout';
import {
  CATCH,
  FLOW_EDGE,
  FLOW_TAU,
  IN_VIEW,
  PANEL_QUEUE,
  FLIGHT,
  FLIGHT_BELOW,
  HEAD,
  IDLE,
  MIN_SPAN,
  NO_ROOM,
  ROUTE,
  SEND,
  SKIP_REARM,
  STREAM_MS,
  STREAM_WORDS,
  TYPE_MS,
  WORK,
} from './lines';
import type { Mount } from './module';
import { pacing } from './pacing';
import { opening, waitingOpen } from './panels';
import { has, use } from './services';

type Kind = 'q' | 'agent' | 'h' | 'p' | 'card' | 'panel';
type Unit = {
  el: HTMLElement;
  kind: Kind;
  sec: SectionId;
  /** Document top and height, from the cached layout model's generation (`measure`). */
  top: number;
  h: number;
};
type Beat = 'idle' | 'typing' | 'send' | 'flight' | 'agent' | 'heading' | 'stream' | 'done';

/** `--ease2` (§6.3): the flight. */
const EASE2 = bezier(0.625, 0.05, 0, 1);
/** The panel rule of the mockup's tick (F1): a panel 24 px inside the band for 100 ms is written. */
const IN_BAND = 24;
const PANEL_SEEN = 100;
/** A panel's grow-in through the liquid edge (§6.3, §7.4.1 item 7). */
const GROW_MS = 560;
/** The agent line's final phase holds this long before the heading (the mockup's `sleep(140)` after `read`). */
const AGENT_POST = 140;
/** The intro's window in hero progress (§7.2): written scroll-linked from .30, complete at .85. */
const INTRO = [0.3, 0.85] as const;
/** The first question's window in hero progress (§7.2): it types from hp .5, the bar fully in, to hp 1. */
const FIRST_Q = 0.5;
/** The intro's timed finish: a unit with no words takes this long (the mockup's introFinish). */
const INTRO_BARE = 120;
/** The stream's caret stays this long after the last word (the mockup's `sleep(60)`). */
const STREAM_POST = 60;
/** The typing overlay's font size (globals.css): the flight scales from it to the bubble's. */
const LINE_PX = 20;
/** The plate's lift while a question types (globals.css, `.composer[data-typing] .m`). */
/** PB6 U37: the room kept after the typed line's end, its 8 px caret and a little air. */
const QX_END = 16;
const TYPING_LIFT = 4;
/** The flight's lift when its bubble is below the fold. */
const LIFT = 40;
/**
 * What a click or key never skips (§7.4.5): interactive controls, the composer, the board, media strips, pause controls,
 * and the drawer, scrim and takeover layers. `#intro-first` (tabindex −1) and `body` are not controls.
 */
const CONTROLS =
  'a, button, input, textarea, select, summary, label, [role=button], [contenteditable], [tabindex]:not([tabindex="-1"]), ' +
  '[data-testid=composer], [data-testid=board], [data-testid=strip], [data-testid^=pause-], .drawer, .scrim, [data-testid=takeover]';
/** Keys that never skip: Tab moves focus; the modifiers alone are no input. */
const NO_SKIP_KEYS = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const jit = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a);
const now = () => performance.now();
const atHome = () => HOME_PATHS.includes(location.pathname);

// ---- the stateless writers (the landing runs them before the module mounts) ----

const sectionEls = () => [...document.querySelectorAll<HTMLElement>('[data-sec]')];
const state = (el: Element) => el.getAttribute('data-b');

function setBeat(sec: HTMLElement, v: Beat) {
  if (sec.getAttribute('data-beat') !== v) setEngAttr(sec, 'data-beat', v);
}

/** A unit final now: no caret left on it. Its words need no `data-on`: a written unit shows them all. */
function writeEl(el: Element) {
  if (state(el) === 'written') return;
  setEngAttr(el, 'data-b', 'written');
  el.querySelectorAll('[data-b-cur]').forEach((w) => removeEngAttr(w, 'data-b-cur'));
  if (el.hasAttribute('data-b-flow')) removeEngAttr(el, 'data-b-flow');
}

/** A section whose units are all written is done. */
function settle(sec: HTMLElement | null) {
  if (sec && ![...sec.querySelectorAll('[data-u]')].some((u) => state(u) !== 'written')) setBeat(sec, 'done');
}

/** The live player, while the module is mounted: told when units are written from outside, so it drops their job. */
let live: {
  written(): void;
  land(sec: SectionId | 'top'): void;
  skip(): void;
  finish(): void;
  parked(): boolean;
  completeInBand(sec: SectionId): void;
} | null = null;

/** One unit written now, from outside (a panel opened at once, `panels.openNow`). */
export function writeOne(el: Element): void {
  if (written()) return;
  writeEl(el);
  settle(el.closest<HTMLElement>('[data-sec]'));
  live?.written();
}

/** Every unit from the top through the end of `sec` written (§7.4.6). Home only; on a written page, nothing. */
export function writeThrough(sec: SectionId): void {
  if (written() || !atHome()) return;
  const secs = sectionEls();
  const end = secs.findIndex((s) => s.dataset.sec === sec);
  for (const s of end < 0 ? [] : secs.slice(0, end + 1)) {
    s.querySelectorAll('[data-u]').forEach(writeEl);
    setBeat(s, 'done');
  }
  live?.written();
}

/** Every unit written. */
export function writeAll(): void {
  const last = sectionEls().at(-1)?.dataset.sec as SectionId | undefined;
  if (last) writeThrough(last);
}

/**
 * A landing (§7.4.6, §9.1 rule 3): written through the landing section, and the beats hold until the visitor's own
 * scroll. At the top nothing is written: the intro follows the hero's progress (§7.2).
 */
export function landAt(sec: SectionId | 'top'): void {
  if (sec !== 'top') writeThrough(sec);
  live?.land(sec);
}

/**
 * A skip (§7.4.5): the beat on screen and everything else pending on screen are written at once, and the beats then wait
 * until the visitor has scrolled 40 px. With nothing playing and nothing pending on screen it does nothing.
 */
export function skip(): void {
  live?.skip();
}

/**
 * After the page's glide to a visitor's own question has landed (§7.11.2 item 4, F9c-A; the mockup's landBeats): when
 * `sec`'s rule landed in the reading band, its beat completes as the 600 ms idle would have let it: its question, agent
 * line, heading and text on screen are written at once. Its panels are left to the queue (they reveal and open as
 * usual), so none is caught mid-open by the landing.
 */
export function completeInBand(sec: SectionId): void {
  live?.completeInBand(sec);
}

/** The section whose beat is playing now, or null. */
export function playing(): SectionId | null {
  return job?.u.sec ?? null;
}

/** The unit playing now, or null (the panel hold, §7.4.4.5: a panel never starts to open while a beat below it plays). */
export function playingEl(): HTMLElement | null {
  return job?.u.el ?? null;
}

/**
 * A section whose beat's head is under way, from its question to its heading (`data-beat`). Not `stream`: a section
 * stays there while its answer waits below the band for the reader, and a hold read from it held panels above for good
 * (r12's Home detail close).
 */
const IN_PLAY = ['typing', 'send', 'flight', 'agent', 'heading'].map((b) => `[data-sec][data-beat=${b}]`).join(',');

/**
 * The beat in play (invariant 5, the panel hold): the playing unit, or, between two of a beat's units (no job for a
 * frame or more), the section whose beat is under way. A hold read from the unit alone let go in that gap, and a panel
 * above opened mid-beat (polish batch 3). The label is kept true at its source: a head job written from outside moves
 * its section on to `stream` (`headTaken`).
 */
export function beatEl(): HTMLElement | null {
  if (job) return job.u.el;
  if (!live || !inPlay) return null;
  // Read again only after a change to an attribute the query depends on, delivered or still pending (`takeRecords`): the
  // query's answer at every call, without a document-wide query on every frame of a gap (U103).
  if (inPlay.mo.takeRecords().length) inPlay.stale = true;
  if (inPlay.stale) {
    inPlay.stale = false;
    inPlay.el = document.querySelector<HTMLElement>(IN_PLAY);
  }
  return inPlay.el;
}

/** `beatEl`'s gap answer as last read, and the watch on `data-beat` (and `data-sec`) that marks it stale; while mounted. */
let inPlay: { el: HTMLElement | null; stale: boolean; mo: MutationObserver } | null = null;

/**
 * The job is a head unit waiting under S3 until its box is in view (§7.4.4 invariant 6): it plays nothing and asks for
 * no frame until the reader's next scroll, so the panel close-hold does not spin a frame loop for it (CP44c I2).
 */
export function beatParked(): boolean {
  return !!live?.parked();
}

/** The playing unit written at once (a beat wholly below the screen while a panel in view is held: it goes first). */
export function finishPlaying(): void {
  live?.finish();
}

// ---- the player ----

type Job =
  | {
      kind: 'q';
      u: Unit;
      text: string;
      n: number;
      timed: boolean;
      at: number;
      phase: 'typing' | 'send' | 'flight';
      t0: number;
      away: boolean;
      /** The short chain (§7.4.1, `?chain`): the heading rising during the flight, once it has started. */
      head: { u: Unit; words: HTMLElement[]; i: number; t0: number } | null;
    }
  /** `go`: started (S3, `?s3`: a head unit waits, not yet playing, until its box is in view). */
  | { kind: 'agent'; u: Unit; t0: number; work: number; phase: 'route' | 'work' | 'final'; go: boolean }
  | { kind: 'h'; u: Unit; t0: number; words: HTMLElement[]; i: number; go: boolean }
  | {
      kind: 'p';
      u: Unit;
      words: HTMLElement[];
      i: number;
      timed: boolean;
      q0: number;
      end: number;
      fast: boolean;
      /** S6: characters shown (fractional), the last frame's time, each word's first character. */
      c: number;
      last: number;
      starts: number[];
      /** S6: the laid-out words and lines, measured in a read phase per layout generation. */
      geo: Geo | null;
      geoM: Model | null;
    }
  /** A panel growing in through the liquid edge (§7.4.1 item 7), until its animation ends or anything writes it. */
  | { kind: 'panel'; u: Unit; anim: Animation };

/** A streamed paragraph's layout for the moving edge (S6): offsets relative to each word's own `<p>`. */
/** `xs`, `ls`: each letter's right and left edge, from the laid-out glyphs (a Range per letter, once per layout). */
type GeoWord = { p: HTMLElement; x: number; w: number; line: number; c0: number; len: number; xs: number[]; ls: number[] };
type GeoLine = { p: HTMLElement; top: number; lh: number; c0: number; c1: number; x1: number; ch: number; cy: number };
type Geo = { words: GeoWord[]; lines: GeoLine[]; ps: HTMLElement[]; cw: number; ox: Map<HTMLElement, [number, number]> };

/** Each word's first character in the paragraph's text (words joined by one space). */
function charStarts(words: HTMLElement[]): number[] {
  let c = 0;
  return words.map((w) => {
    const at = c;
    c += (w.textContent ?? '').length + 1;
    return at;
  });
}
const charLen = (words: HTMLElement[], starts: number[]) =>
  words.length ? starts[starts.length - 1] + (words[words.length - 1].textContent ?? '').length : 0;

/** A word's letter edges, relative to `left`; evenly spread across its box when a letter cannot be measured. */
function glyphEdges(word: HTMLElement, left: number, box: DOMRect): { xs: number[]; ls: number[] } {
  const xs: number[] = [];
  const ls: number[] = [];
  const range = document.createRange();
  const walk = document.createTreeWalker(word, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode())
    for (let k = 0; k < (n.textContent ?? '').length; k++) {
      range.setStart(n, k);
      range.setEnd(n, k + 1);
      const r = range.getBoundingClientRect();
      xs.push(r.width ? r.right - left : NaN);
      ls.push(r.width ? r.left - left : NaN);
    }
  const len = xs.length;
  const even = (k: number) => box.left - left + (k / len) * box.width;
  return { xs: xs.map((x, k) => (Number.isFinite(x) ? x : even(k + 1))), ls: ls.map((x, k) => (Number.isFinite(x) ? x : even(k))) };
}

/** Measures a streamed paragraph's words and lines (a read: layout is clean). */
function measureGeo(unit: HTMLElement, words: HTMLElement[], starts: number[]): Geo {
  const ur = unit.getBoundingClientRect();
  const ps: HTMLElement[] = [];
  const ox = new Map<HTMLElement, [number, number]>();
  const pr = new Map<HTMLElement, DOMRect>();
  const lhOf = new Map<HTMLElement, number>();
  const gw: GeoWord[] = [];
  const lines: GeoLine[] = [];
  let width = 0;
  let chars = 0;
  words.forEach((w, i) => {
    const p = w.closest<HTMLElement>('p') ?? unit;
    if (!pr.has(p)) {
      const r = p.getBoundingClientRect();
      pr.set(p, r);
      ps.push(p);
      ox.set(p, [r.left - ur.left, r.top - ur.top]);
      lhOf.set(p, parseFloat(getComputedStyle(p).lineHeight) || 0);
    }
    const r = w.getBoundingClientRect();
    const b = pr.get(p)!;
    const len = (w.textContent ?? '').length;
    const lh = lhOf.get(p) || r.height * 1.5;
    const top = r.top - b.top + r.height / 2 - lh / 2;
    let L = lines[lines.length - 1];
    // One line per row: a word in a link or another face sits a few px off its neighbours' centre.
    if (!L || L.p !== p || Math.abs(L.top - top) > lh / 2) {
      L = { p, top, lh, c0: starts[i], c1: starts[i] + len, x1: r.right - b.left, ch: r.height, cy: r.top - b.top };
      lines.push(L);
    }
    L.c1 = starts[i] + len;
    L.x1 = r.right - b.left;
    gw.push({ p, x: r.left - b.left, w: r.width, line: lines.length - 1, c0: starts[i], len, ...glyphEdges(w, b.left, r) });
    width += r.width;
    chars += len;
  });
  return { words: gw, lines, ps, cw: chars ? width / chars : 8, ox };
}

let job: Job | null = null;

export const mount: Mount = (doc) => {
  if (!atHome() || written()) return () => {};
  const root = doc.querySelector<HTMLElement>('[data-testid=composer]');
  const line = doc.querySelector<HTMLElement>('[data-testid=beat-line]');
  const input = doc.querySelector<HTMLInputElement>('[data-testid=ask-field]');
  const knob = doc.querySelector<HTMLElement>('[data-testid=knob]');
  const motion = use('motion');
  const layout = use('layout');
  /** U101: a phone or tablet (no helper elsewhere in the engine; hero-load and composer read it the same way). */
  const coarse = matchMedia('(pointer: coarse)');
  /** The wow-pacing switches (§7.4.8), read once per mount from the URL. */
  const P = pacing();
  // S6: the stream as a flow and its soft edge (globals.css, `html[data-flow]`, `html[data-edge]`).
  setEngAttr(doc.documentElement, 'data-flow', 'char');
  if (P.edge) setEngAttr(doc.documentElement, 'data-edge', '');

  const units: Unit[] = [];
  for (const s of sectionEls()) {
    const sec = s.dataset.sec as SectionId;
    for (const el of s.querySelectorAll<HTMLElement>('[data-u]')) {
      const u = el.dataset.u;
      const kind: Kind =
        u === 'q' || u === 'agent' || u === 'h' || u === 'panel' ? u : u === 'p' && el.querySelector('[data-w]') ? 'p' : 'card'; // rows, awards and link rows: written at once (cardPass)
      units.push({ el, kind, sec, top: 0, h: 0 });
    }
    if (!s.hasAttribute('data-beat')) setBeat(s, 'idle');
    settle(s);
  }
  const secEl = (sec: SectionId) => doc.querySelector<HTMLElement>(`[data-sec="${sec}"]`);
  const qOf = new Map(units.filter((u) => u.kind === 'q').map((u) => [u.sec, u]));
  const agentOf = new Map(units.filter((u) => u.kind === 'agent').map((u) => [u.sec, u]));
  const hOf = new Map(units.filter((u) => u.kind === 'h').map((u) => [u.sec, u]));
  /** The sections in page order, and each one's units in page order. */
  const order = [...new Set(units.map((u) => u.sec))];
  const bySec = new Map(order.map((sec) => [sec, units.filter((u) => u.sec === sec)]));
  /** The first question (§7.4.3): its p is the hero exit's. */
  const fqSec = units.find((u) => u.kind === 'q')?.sec;
  /**
   * The intro (§7.2): the sections before the first question (the bare heading and its answer). Its own path writes
   * it; the queue never starts it. Its steps: each unit with no words counts one, each answer word one.
   */
  const introSecs = new Set(order.slice(0, Math.max(0, order.indexOf(fqSec!))));
  const intro = units
    .filter((u) => introSecs.has(u.sec))
    .map((u) => ({ u, words: u.kind === 'p' ? [...u.el.querySelectorAll<HTMLElement>('[data-w]')] : [], from: 0 }));
  let introLen = 0;
  for (const s of intro) {
    s.from = introLen;
    introLen += s.words.length || 1;
  }
  /** Steps shown so far (one-way), whether the 600 ms stop has started the timed finish, and its next step's time. */
  let introN = 0;
  let introTimed = false;
  let introAt = 0;

  // ---- holds and inputs ----
  let reduced = motion.reduced();
  /** The board's detail (§9.4): its event when one has come, else `html[data-detail]` (the board sets both together). */
  let detailEv: boolean | null = null;
  const detailNow = () => detailEv ?? doc.documentElement.hasAttribute('data-detail');
  let detail = detailNow();
  /** A landing holds the beats until the visitor's own scroll (§7.4.6). */
  let hold = landing() !== 'top';
  /** A skip holds the beats until the visitor's own scroll totals SKIP_REARM px (§7.4.5); separate from the landing hold. */
  let skipHold = false;
  let skipMoved = 0;
  let lastVS = -1e9;
  const seen = new Map<HTMLElement, number>();

  // ---- this frame's reads ----
  let m: Model | null = null;
  let band: Band | null = null;
  let measured: Model | null = null;
  let y = 0;
  let t = 0;
  let scrubbing = false;
  /** The visitor scrolls quick (§7.4.3), or a big move is on (§7.4.4.2): this frame's reads. */
  let quickNow = false;
  let fast = false;
  /**
   * The snap stays armed from a quick frame until the visitor's scroll (momentum included) has stopped for IDLE: the
   * speed window goes dark in a gesture's first 120 ms and 400 ms after the finger lifts (CP7 I2, §7.4.4 invariant 1).
   */
  let snapArmed = false;
  let on1 = false;
  /** Hero progress, this frame's read. */
  let hpNow = 1;
  /** The flight's ends, read in the read phase: the overlay line's box at SEND, the bubble's text box per frame. */
  let from: DOMRect | null = null;
  let to: DOMRect | null = null;
  /** PB6 U37: the typed line's shift left so its end stays in its screen (read phase), and the one written. */
  let qShift = 0;
  let qShiftNow = 0;
  let qx = 23;
  let fs = 16;
  /** The page cannot scroll further down (this frame's read): a held head unit plays anyway (S3). */
  let endNow = false;

  const active = () => !written() && !reduced && !detail && hpNow >= FIRST_Q;

  function read(f: FrameIn) {
    hpNow = hp();
    on1 = active();
    t = now();
    y = f.y;
    // The visitor's own scroll (never a glide or a page scroll): it releases a landing's hold and feeds idle (§7.4.4.6).
    if (f.dy && !f.own) {
      // A scroll after a stop of IDLE or more is a new one: the snap armed by the last one ends (frames may not have run
      // through the stop, so the gap is read here, before lastVS moves).
      if (t - lastVS >= IDLE) snapArmed = false;
      lastVS = t;
      hold = false;
      if (skipHold && (skipMoved += Math.abs(f.dy)) >= SKIP_REARM) skipHold = false;
    }
    // A glide's frames release every hold (§7.4.4.8); a panel's compensation, also the page's own scroll, does not.
    if (f.dy && f.own && isGliding()) releaseHolds();
    scrubbing = t - lastVS < IDLE;
    fast = fastNow();
    quickNow = quick() || fast;
    if (quickNow) snapArmed = true;
    else if (!scrubbing) snapArmed = false;
    detail = detailNow();
    if (!on1) return;
    endNow = y >= doc.documentElement.scrollHeight - innerHeight - 2;
    m = layout.model();
    band = viewBand();
    // Unit geometry once per layout generation: positions per frame come from these offsets and scrollY.
    if (m !== measured) {
      measured = m;
      for (const u of units) {
        u.h = u.el.offsetHeight;
        u.top = u.h ? unitTop(u.el) : 0;
      }
      if (input) qx = input.offsetLeft;
    }
    // S6: the streamed paragraph's words and lines, once per layout generation.
    if (job?.kind === 'p' && job.geoM !== m) {
      job.geo = measureGeo(job.u.el, job.words, job.starts);
      job.geoM = m;
    }
    if (job?.kind === 'q') {
      const p = job.u.el.querySelector('p');
      if (job.phase !== 'flight' && line) {
        // The flight starts as the plate drops its 4 px typing lift: aim from where the line rests without it.
        const r = line.getBoundingClientRect();
        from = root?.hasAttribute('data-typing') ? new DOMRect(r.left, r.top + TYPING_LIFT, r.width, r.height) : r;
        // PB6 U37: the typed line's end stays in view, as a real input scrolls: a line longer than its screen moves left
        // by the overflow (its start clipped by the screen), measured here and written in the write phase. Also while it
        // waits to SEND: a line typed whole in one frame (p already 1) is measured on the next, before it is sent.
        if (job.phase === 'typing' || job.phase === 'send') {
          const scr = line.closest<HTMLElement>('.scr');
          qShift = scr ? Math.max(0, Math.ceil(line.scrollWidth + qx + QX_END - scr.clientWidth)) : 0;
        }
      }
      if (p) {
        to = p.getBoundingClientRect();
        fs = parseFloat(getComputedStyle(p).fontSize) || 16;
      }
    }
  }

  // ---- geometry from the cached model ----
  const bandTop = () => band!.top;
  const bandBot = () => band!.bot;
  const vTop = (u: Unit) => u.top - y;
  const secP = (sec: SectionId) => {
    const s = m!.secs[sec];
    if (!s) return 1;
    return clamp((m!.A - (s.ruleTop - y)) / Math.max(1, m!.A - band!.E));
  };
  /** A section's p (§7.4.2), but the first question's is the hero exit's (§7.4.3, §7.2: hp .5 → 1). */
  const pOf = (sec: SectionId) => (sec === fqSec ? clamp((hpNow - FIRST_Q) / (1 - FIRST_Q)) : secP(sec));
  const streamQ = (u: Unit) => clamp((m!.A - vTop(u)) / Math.max(1, m!.A - band!.Ep));
  const inBand = (u: Unit) => vTop(u) < bandBot() - IN_BAND && vTop(u) + u.h > bandTop() + IN_BAND;
  /** The short chain (§7.4.1, `?chain`): every scripted section after the first; the first keeps the full chain. */
  const short = (sec: SectionId) => P.chain && sec !== fqSec;
  /**
   * S3 (`?s3`, §7.4.4 invariant 6): a head unit (the question's SEND, the agent line's route, the heading's rise) waits
   * while it is wholly under the band, its top at or below A − IN_VIEW (the band's bottom); one that shows at all plays,
   * so a stopped reader never sees a part of it left pending (R7). Never for the first section (the hero's exit plays
   * it), a quick visitor (written at p = 1 anyway), or at the page's end (no scroll can bring it into view).
   */
  const waits = (u: Unit) => P.s3 && u.sec !== fqSec && !quickNow && !endNow && !!u.h && vTop(u) >= m!.A - IN_VIEW;
  /** A head unit waits this frame (S3): no next frame is asked for; the visitor's next scroll brings one. */
  let parked = false;
  /**
   * U101 (owner, Dec 7; §7.4.4 invariant 6): on a coarse pointer, a unit whose turn has come with under half of it above
   * the composer's top A (half the band's span, for one taller than the band, so a tall one can still play). While the
   * visitor scrolls it waits (`defer`): the scroll is bringing it into view, and it plays once half shows. Stopped (600 ms,
   * as idle completion), or at the page's end, it is written at once; so a stopped reader never sees part of it left
   * pending (R7), and nothing waits for good. A head wholly under the band still waits under S3 first (`waits`).
   */
  const hidden = (u: Unit) => {
    if (!coarse.matches || !u.h) return false;
    const top = vTop(u);
    const shown = Math.max(0, Math.min(top + u.h, m!.A) - Math.max(top, 0));
    return shown < 0.5 * Math.min(u.h, m!.A - m!.top);
  };
  const defer = (u: Unit) => scrubbing && !endNow && hidden(u);

  // ---- the composer's overlay line and knob ----
  function resetPlate() {
    if (root) {
      removeEngAttr(root, 'data-typing');
      removeEngAttr(root, 'data-fly');
    }
    if (line) {
      line.textContent = '';
      for (const p of ['transform', 'opacity', 'color', '--b-qx', '--b-qs']) setEngStyle(line, p, null);
      qShiftNow = 0;
    }
    knob?.classList.remove('lit', 'press');
  }
  /**
   * A question is not typed over a draft, a form, a focused field or a hidden composer (§7.6.2), nor before React has
   * hydrated: a text node in React's empty overlay line before hydration made React 19 re-render the whole document
   * (#418), dropping every engine attribute on <html> (Task 37 fix round, a reload at Contact).
   */
  const noTyping = () => {
    if (!root || !line || !has('machine') || doc.documentElement.getAttribute('data-hydrated') !== '1') return true;
    const mc = use('machine');
    const s = mc.state();
    return s === 'form' || s === 'hidden' || !!mc.draft().trim() || doc.activeElement === input;
  };

  // ---- writing ----
  function write(u: Unit) {
    writeEl(u.el);
    seen.delete(u.el);
    settle(secEl(u.sec));
  }
  /**
   * A head unit written while it played (a writing pass, a landing, a skip, the panel hold's finishPlaying): its section
   * no longer reads as typing, its agent line or its heading; the answer streams next, or the section is done (CP7 M7).
   * An agent line's or a heading's too (wow-pacing merge): a heading the panel hold finished below the screen left its
   * section reading `heading` with nothing to play, and beatEl's gap fallback then held the panel above for good.
   */
  function headTaken(j: Job) {
    const sec = secEl(j.u.sec);
    if ((j.kind === 'q' || j.kind === 'agent' || j.kind === 'h') && sec && sec.getAttribute('data-beat') !== 'done')
      setBeat(sec, 'stream');
  }
  /** A job whose unit was written from outside (a landing, a jump, a skip) ends here, its plate cleared, a grow-in cut. */
  function drop() {
    if (job?.kind === 'q') resetPlate();
    // A reveal cut short never leaves the card clipped (the mockup's `_cut`, :1346).
    if (job?.kind === 'panel') job.anim.cancel();
    if (job?.kind === 'p') clearEdge(job);
    job = null;
  }
  /**
   * The short chain (§7.4.1, `?chain`): the heading rises during the question's flight (80 ms, then its words 45 ms
   * apart, then 140 ms), once its box is in view (S3). Written when its rise ends; one still rising when the flight lands
   * is resumed by the queue's heading job from its next word.
   */
  function flyHead(j: Extract<Job, { kind: 'q' }>) {
    const h = hOf.get(j.u.sec);
    if (!h || state(h.el) === 'written') return;
    if (!j.head) {
      // U101: one mostly behind the composer does not rise here; the queue's heading job writes it.
      if (waits(h) || hidden(h)) return;
      setEngAttr(h.el, 'data-b', 'playing');
      j.head = { u: h, words: [...h.el.querySelectorAll<HTMLElement>('h2 [data-w]')], i: 0, t0: t };
    }
    const hd = j.head;
    const dt = t - hd.t0 - HEAD.pre;
    while (hd.i < hd.words.length && dt >= hd.i * HEAD.per) setEngAttr(hd.words[hd.i++], 'data-on', '');
    if (dt >= (hd.words.length - 1) * HEAD.per + HEAD.post) write(h);
  }
  /**
   * U101: a typed question whose bubble is mostly behind the composer lands written: the bar cleared, its bubble written,
   * and, in the short chain, its agent line final (as at SEND). The queue goes on to the agent line and the heading.
   */
  function qAtOnce(j: Extract<Job, { kind: 'q' }>): boolean {
    resetPlate();
    from = to = null;
    const a = agentOf.get(j.u.sec);
    if (short(j.u.sec) && a && state(a.el) !== 'written') {
      setEngAttr(a.el, 'data-phase', 'final');
      write(a);
    }
    write(j.u);
    headTaken(j);
    return true;
  }
  /** The question's head (bubble, agent line, heading) written at once (§7.6.2). */
  function writeHead(q: Unit) {
    for (const u of units) if (u.sec === q.sec && (u.kind === 'q' || u.kind === 'agent' || u.kind === 'h')) write(u);
  }
  /** Every unit of `sec` written. */
  function writeSec(sec: SectionId) {
    for (const u of bySec.get(sec) ?? []) if (state(u.el) !== 'written') write(u);
  }
  /**
   * Between beats the queue waits up to 900 ms for a panel growing open (§7.4.4.5): when the wait began, or null. Invariant
   * 8 (a snap, a skip, a glide or reduced motion) releases it; the panel hold itself is computed fresh each frame by the
   * panels module, so it needs no release. The landing, jump and skip holds keep their own release rules.
   */
  let queueWait: number | null = null;
  /**
   * The unit the wait is for (U99): a wait begun for one unit and never spent (it was written from outside, or the queue
   * returned before the gate) is not the next unit's, which would otherwise start at once under an open still growing.
   * Null after a release, which the next unit at the gate keeps.
   */
  let queueFor: Unit | null = null;
  function releaseHolds() {
    if (queueWait !== null) {
      queueWait = -1e9;
      queueFor = null;
    }
  }
  /** Everything of the playing beat written at once (a board detail opened, §9.4). */
  function writeBeat() {
    if (!job) return;
    const sec = job.u.sec;
    drop();
    for (const u of units) if (u.sec === sec) write(u);
  }

  // ---- starting a unit ----
  function start(u: Unit): Job | null {
    const sec = secEl(u.sec)!;
    switch (u.kind) {
      case 'q': {
        if (noTyping()) {
          writeHead(u);
          return null;
        }
        setBeat(sec, 'typing');
        beatTyping();
        setEngAttr(root!, 'data-typing', '');
        setEngStyle(line!, '--b-qx', `${qx}px`);
        line!.textContent = '';
        return {
          kind: 'q',
          u,
          text: u.el.textContent?.trim() ?? '',
          n: 0,
          timed: false,
          at: t,
          phase: 'typing',
          t0: t,
          away: false,
          head: null,
        };
      }
      case 'agent': {
        // The short chain shows it final at SEND (step 'q'); one reached here (its question written from outside) is too.
        if (short(u.sec)) {
          setEngAttr(u.el, 'data-phase', 'final');
          write(u);
          return null;
        }
        setBeat(sec, 'agent');
        const items = Number(u.el.dataset.items) || 1;
        return { kind: 'agent', u, t0: t, work: Math.min(WORK.base + WORK.per * items, WORK.max), phase: 'route', go: false };
      }
      case 'h': {
        setBeat(sec, 'heading');
        const words = [...u.el.querySelectorAll<HTMLElement>('h2 [data-w]')];
        // A heading whose rise began in a flight that was cut (a writing pass took the question) resumes from its next word.
        const i = words.filter((w) => w.hasAttribute('data-on')).length;
        return { kind: 'h', u, t0: i ? t - HEAD.pre - (i - 1) * HEAD.per : t, words, i, go: i > 0 };
      }
      case 'p': {
        setBeat(sec, 'stream');
        setEngAttr(u.el, 'data-b', 'playing');
        // The letter flow's CSS (the mask until the first edge, the edge caret) is this job's alone: the intro's paragraphs
        // play too (introFrame) and must show their words as they write (CP44c C1).
        setEngAttr(u.el, 'data-b-flow', '');
        // By position while the visitor scrolls; at the timed pace when stopped, or when the unit is already past E′
        // (no position is left to follow).
        const q0 = streamQ(u);
        // A quick visitor's answer always follows its position (§7.4.3): already past E′, that is all of it at once.
        const timed = !quickNow && (!scrubbing || q0 >= 1);
        const words = [...u.el.querySelectorAll<HTMLElement>('[data-w]')];
        return {
          kind: 'p',
          u,
          words,
          i: 0,
          timed,
          q0,
          end: 0,
          fast: false,
          c: 0,
          last: t,
          starts: charStarts(words),
          geo: null,
          geoM: null,
        };
      }
      case 'panel': {
        // It grows in through the liquid edge from the card's own left side (560 ms).
        const frame = u.el.querySelector<HTMLElement>(':scope > .frame');
        const pv = frame?.querySelector<HTMLElement>('.pv');
        if (!frame || !pv) {
          write(u);
          return null;
        }
        setEngAttr(u.el, 'data-b', 'playing');
        const anim = liquidOpen(frame, { x: pv.offsetLeft + 40, y: frame.offsetHeight / 2 }, GROW_MS);
        anim.finished.then(request, () => {});
        return { kind: 'panel', u, anim };
      }
      default:
        // Cards (rows, awards, link rows): written when reached.
        write(u);
        return null;
    }
  }

  // ---- one step of the playing job; true once it is over ----
  function step(j: Job): boolean {
    if (state(j.u.el) === 'written' && !(j.kind === 'agent' && j.phase === 'final')) {
      headTaken(j);
      drop();
      return true;
    }
    const sec = secEl(j.u.sec)!;
    switch (j.kind) {
      case 'q': {
        if (j.phase === 'typing') {
          if (noTyping()) {
            resetPlate();
            writeHead(j.u);
            headTaken(j);
            return true;
          }
          const p = pOf(j.u.sec);
          const len = j.text.length;
          // Scroll-linked to p = 1; at p = 1, or 600 ms stopped, the rest types at the timed pace (one-way: a maximum).
          if (!j.timed && (p >= 1 || !scrubbing)) {
            j.timed = true;
            j.at = t;
          }
          if (!j.timed) j.n = Math.max(j.n, Math.round(p * len));
          else
            while (t >= j.at && j.n < len) {
              j.n = Math.max(j.n + 1, scrubbing ? Math.round(p * len) : 0);
              j.at += jit(TYPE_MS);
            }
          j.n = Math.min(j.n, len);
          const text = j.text.slice(0, j.n);
          if (line!.textContent !== text) line!.textContent = text;
          if (qShift !== qShiftNow) {
            qShiftNow = qShift;
            setEngStyle(line!, '--b-qs', qShift ? `${qShift}px` : null);
          }
          if (j.n >= len) {
            // S3: typed, it waits in the bar (caret blinking) while its bubble is behind the composer.
            if (waits(j.u)) {
              parked = true;
              return false;
            }
            // U101: its bubble mostly behind the composer: it waits typed while the visitor scrolls it up, else it lands
            // written, with no SEND or flight.
            if (defer(j.u)) return false;
            if (hidden(j.u)) return qAtOnce(j);
            j.phase = 'send';
            j.t0 = t;
            setBeat(sec, 'send');
            knob?.classList.add('lit');
            // The short chain: the agent line is final at SEND, no route or work phase.
            const a = agentOf.get(j.u.sec);
            if (short(j.u.sec) && a && state(a.el) !== 'written') {
              setEngAttr(a.el, 'data-phase', 'final');
              write(a);
            }
          }
          return false;
        }
        if (j.phase === 'send') {
          if (qShift !== qShiftNow) {
            qShiftNow = qShift;
            setEngStyle(line!, '--b-qs', qShift ? `${qShift}px` : null);
          }
          const dt = t - j.t0;
          if (dt >= SEND.dash) knob?.classList.add('press');
          if (dt < SEND.dash + SEND.after) return false;
          if (hidden(j.u)) return qAtOnce(j);
          // The flight: the overlay line itself travels to its bubble (no node is made).
          j.phase = 'flight';
          j.t0 = t;
          j.away = !to || to.top > bandBot();
          setBeat(sec, 'flight');
          removeEngAttr(root!, 'data-typing');
          setEngAttr(root!, 'data-fly', '');
          setEngAttr(j.u.el, 'data-b', 'playing');
          return false;
        }
        // flight
        if (short(j.u.sec)) flyHead(j);
        const dt = t - j.t0;
        // The knob's press lasts 160 ms from its start, 110 ms of which came before the flight.
        if (dt >= SEND.press - SEND.after) knob?.classList.remove('press', 'lit');
        const k = clamp(dt / (j.away ? FLIGHT_BELOW : FLIGHT));
        const e = EASE2(k);
        if (j.away || !from || !to) {
          setEngStyle(line!, 'transform', `translateY(${(-LIFT * e).toFixed(1)}px)`);
          setEngStyle(line!, 'opacity', (1 - k).toFixed(3));
        } else {
          const s = 1 + (fs / LINE_PX - 1) * e;
          setEngStyle(
            line!,
            'transform',
            `translate(${((to.left - from.left) * e).toFixed(1)}px,${((to.top - from.top) * e).toFixed(1)}px) scale(${s.toFixed(4)})`,
          );
          setEngStyle(line!, 'color', k > 0.5 ? 'var(--ink)' : null);
        }
        if (k < 1) return false;
        resetPlate();
        from = to = null;
        j.u.el.querySelectorAll('[data-w]').forEach((w) => setEngAttr(w, 'data-on', ''));
        write(j.u);
        return true;
      }
      case 'agent': {
        if (!j.go) {
          if (waits(j.u)) {
            parked = true;
            return false;
          }
          // U101: mostly behind the composer, it waits while the visitor scrolls it up, else it shows final.
          if (defer(j.u)) return false;
          if (hidden(j.u)) {
            setEngAttr(j.u.el, 'data-phase', 'final');
            write(j.u);
            headTaken(j);
            return true;
          }
          j.go = true;
          j.t0 = t;
          setEngAttr(j.u.el, 'data-b', 'playing');
          setEngAttr(j.u.el, 'data-phase', 'route');
        }
        const dt = t - j.t0;
        // Home's authored sections always have an owner, so the route phase is ROUTE; ROUTE_NO_OWNER (650 ms) is a typed
        // question's, with no owner (Task 47's ask).
        if (j.phase === 'route' && dt >= ROUTE) {
          j.phase = 'work';
          setEngAttr(j.u.el, 'data-phase', 'work');
        }
        if (j.phase === 'work' && dt >= ROUTE + j.work) {
          j.phase = 'final';
          setEngAttr(j.u.el, 'data-phase', 'final');
          write(j.u);
        }
        return j.phase === 'final' && dt >= ROUTE + j.work + AGENT_POST;
      }
      case 'h': {
        if (!j.go) {
          if (waits(j.u)) {
            parked = true;
            return false;
          }
          // U101: mostly behind the composer, it waits while the visitor scrolls it up, else it shows written.
          if (defer(j.u)) return false;
          if (hidden(j.u)) {
            write(j.u);
            headTaken(j);
            return true;
          }
          j.go = true;
          j.t0 = t;
        }
        if (state(j.u.el) !== 'playing') setEngAttr(j.u.el, 'data-b', 'playing');
        const dt = t - j.t0 - HEAD.pre;
        while (j.i < j.words.length && dt >= j.i * HEAD.per) setEngAttr(j.words[j.i++], 'data-on', '');
        if (dt < (j.words.length - 1) * HEAD.per + HEAD.post) return false;
        write(j.u);
        return true;
      }
      case 'panel': {
        if (j.anim.playState !== 'finished') return false;
        write(j.u);
        return true;
      }
      case 'p':
        return flowStep(j);
    }
  }

  /**
   * A visitor's own question holds the beats (U24): from its turn's start (its agent line's phase) until it is done,
   * and while FORM is open. Read from the DOM and the machine, so the lazy ask chunk needs no hook here.
   */
  /**
   * The composer and the ask slots, found once (static server HTML) and found again only if one has left the document: a
   * document-wide query for each on every frame of a stream was most of this hold's cost (U103).
   */
  let composerEl: Element | null = null;
  let slots: Element[] = [];
  function askHolds(): boolean {
    // FORM outside the Contact zone (an ask's, or a key's): the zone's own FORM is Contact's flow, never a hold.
    if (has('machine') && use('machine').state() === 'form') {
      if (!composerEl?.isConnected) composerEl = doc.querySelector('[data-testid=composer]');
      if (!composerEl?.hasAttribute('data-inc')) return true;
    }
    if (!slots.length || slots.some((s) => !s.isConnected)) slots = [...doc.querySelectorAll('[data-ask-slot]')];
    return slots.some((s) => !!s.querySelector('details.agent[data-phase]'));
  }

  /**
   * S6, the answer's stream as a flow: the characters shown advance every frame. Timed, at a constant rate (450 chars/s,
   * `?rate`) with no jitter. While the visitor scrolls, toward the position's target (§7.4.2's q, relative from where the
   * stream started, absolute for a quick visitor), closing on it with a 120 ms time constant, so a wheel's staircase of
   * positions becomes an even sweep. The text is revealed in place behind a moving edge, a mask on its `<p>` (no node is
   * added or split), the last ~8 letters fading 0 → 1 (`?edge=0`: a hard edge), and the caret rides the edge. Words
   * still get `data-on` as the edge reaches them, as before.
   */
  function flowStep(j: Extract<Job, { kind: 'p' }>): boolean {
    const n = j.words.length;
    const N = charLen(j.words, j.starts);
    const tail = P.edge ? FLOW_EDGE : 0;
    const end = N + tail;
    const dt = Math.min(50, Math.max(0, t - j.last));
    j.last = t;
    if (j.c < end) {
      if (!j.timed && !scrubbing) j.timed = true;
      const floor = (P.rate * dt) / 1000;
      if (j.timed) j.c = Math.min(end, j.c + floor);
      else {
        const q = streamQ(j.u);
        let f: number;
        if (quickNow) {
          f = q;
          j.fast = true;
        } else {
          // Quick, then slow (CP7 M2): re-base so the relative stream continues from what is shown.
          if (j.fast) {
            const g = j.c / end;
            if (g < 1) j.q0 = (q - g) / (1 - g);
            j.fast = false;
          }
          f = clamp((q - j.q0) / Math.max(0.05, 1 - j.q0));
        }
        const gap = f * end - j.c;
        // Smoothed, not stepped: a wheel's staircase of targets becomes a near-constant sweep (the time constant spans the
        // gap between wheel events); the last hundredth of a letter is closed at once.
        // Once the position owes the whole answer, the rest goes at the rate, so the smoothing's tail never holds the end.
        if (gap > 0) j.c = Math.min(end, j.c + Math.max(gap * (1 - Math.exp(-dt / FLOW_TAU)), Math.min(gap, f >= 1 ? floor : 0.01)));
      }
      // Words the edge has reached.
      let k = j.i;
      while (k < n && j.starts[k] < j.c) k++;
      if (k > j.i) {
        for (; j.i < k; j.i++) setEngAttr(j.words[j.i], 'data-on', '');
      }
      paintEdge(j, tail);
      if (j.c >= end) j.end = t;
      return false;
    }
    if (t - j.end < STREAM_POST) return false;
    clearEdge(j);
    write(j.u);
    return true;
  }

  /** S6: the mask on each `<p>` and the caret's place, for the characters shown now. */
  function paintEdge(j: Extract<Job, { kind: 'p' }>, tail: number) {
    const g = j.geo;
    if (!g || !g.lines.length) return;
    const c = j.c;
    const edge = tail * g.cw;
    // The line the edge is on: the last that starts at or before it.
    let L = 0;
    while (L + 1 < g.lines.length && g.lines[L + 1].c0 <= c) L++;
    const line = g.lines[L];
    // The edge's x on its line: inside a word across the glyph it has reached, past the line's end in letter widths.
    let x = line.x1 + Math.max(0, c - line.c1) * g.cw;
    // The caret: at the right edge of the last letter wholly left of the fade (x − edge), so it never sits on a glyph
    // that is partly faded or cut; at the line's start before any letter of the line is whole.
    let cx = g.words.find((w) => w.line === L)?.x ?? 0;
    for (const w of g.words) {
      if (w.line !== L) continue;
      if (c < w.c0 + w.len + 1) {
        const k = Math.min(w.len, Math.max(0, c - w.c0));
        const i = Math.floor(k);
        const l = i ? w.xs[i - 1] : w.x;
        x = i >= w.len ? w.xs[w.len - 1] : l + (k - i) * (w.xs[i] - l);
        break;
      }
    }
    const solid = x - edge;
    // Kerned glyphs overlap: the caret also stops at the left edge of the first letter that is not whole.
    let next = Infinity;
    for (const w of g.words) {
      if (w.line !== L) continue;
      w.xs.forEach((r, k) => {
        if (r <= solid + 0.01) cx = Math.max(cx, r);
        else next = Math.min(next, w.ls[k]);
      });
    }
    cx = Math.min(cx, next);
    for (const p of g.ps) {
      const layers: string[] = [];
      // Lines above, shown whole; the line before keeps its edge running on past its end, so a wrap never pops.
      const prev = L > 0 && g.lines[L - 1].p === p ? g.lines[L - 1] : null;
      const full = g.lines.filter((x2, i) => x2.p === p && (i < L - 1 || (i === L - 1 && !edge)));
      const fullBot = full.length ? full[full.length - 1].top + full[full.length - 1].lh : 0;
      if (fullBot > 0) layers.push(`linear-gradient(#000,#000) 0 0/100% ${fullBot.toFixed(1)}px no-repeat`);
      if (prev && edge) {
        const xv = prev.x1 + (c - prev.c1) * g.cw;
        layers.push(grad(xv, edge, prev.top, prev.lh));
      }
      if (line.p === p) layers.push(grad(x, edge, line.top, line.lh));
      const mask = layers.length ? layers.join(',') : 'linear-gradient(transparent,transparent)';
      setEngStyle(p, 'mask', mask);
      setEngStyle(p, '-webkit-mask', mask);
    }
    const [ox, oy] = g.ox.get(line.p) ?? [0, 0];
    setEngStyle(j.u.el, '--f-cx', `${(ox + cx).toFixed(1)}px`);
    setEngStyle(j.u.el, '--f-cy', `${(oy + line.cy).toFixed(1)}px`);
    setEngStyle(j.u.el, '--f-ch', `${line.ch.toFixed(1)}px`);
    setEngStyle(j.u.el, '--f-c', c.toFixed(1));
  }
  const grad = (x: number, edge: number, top: number, lh: number) =>
    `linear-gradient(90deg,#000 ${(x - edge).toFixed(1)}px,transparent ${x.toFixed(1)}px) 0 ${top.toFixed(1)}px/100% ${lh.toFixed(1)}px no-repeat`;
  /** The edge's inline styles off (a written unit shows whole). */
  function clearEdge(j: Extract<Job, { kind: 'p' }>) {
    for (const p of j.geo?.ps ?? []) {
      setEngStyle(p, 'mask', null);
      setEngStyle(p, '-webkit-mask', null);
    }
    for (const k of ['--f-cx', '--f-cy', '--f-ch', '--f-c']) setEngStyle(j.u.el, k, null);
    removeEngAttr(j.u.el, 'data-b-flow');
  }

  // ---- the queue (the mockup's run loop): one unit at a time, in page order ----
  function advance() {
    for (let guard = 0; guard < units.length * 2; guard++) {
      if (job) {
        if (!step(job)) return;
        job = null;
        continue;
      }
      // The intro is its own path's (introFrame), never the queue's.
      const u = units.find((x) => !introSecs.has(x.sec) && state(x.el) !== 'written');
      if (!u) return;
      // A variant hidden at this width, or a unit already above the band (scrolled past): written now.
      if (!u.h || vTop(u) + u.h < bandTop()) {
        write(u);
        continue;
      }
      if (hold || skipHold) return;
      const asking = askHolds();
      if (u.kind === 'q') {
        // A section's beat starts as its rule passes the plate's top edge (p > 0), never during a visitor's own question
        // or under its FORM (U24, §7.11.2 human: nothing is covered by the plate).
        if (pOf(u.sec) <= 0 || asking) return;
      } else if (u.kind === 'agent' || u.kind === 'h') {
        // The head follows its question; a bare head (the intro) waits for the band, as every head does under FORM.
        const q = qOf.get(u.sec);
        if ((!(q && state(q.el) === 'written') || asking) && vTop(u) > bandBot()) return;
      } else if (vTop(u) > bandBot()) return;
      // A panel growing open: the next unit waits, at most 900 ms (never a question the visitor is scrolling through). A
      // panel waiting out the touch or fast window holds a question too: it opens first, so its open never lands mid-beat
      // once its own hold has run out (polish batch 3).
      // Not while a finger drags at reading speed (R7): the visitor reads as they scroll, so the question follows the scroll.
      const pw = waitingOpen() && !(scrubbing && !quickNow && touchDown());
      // A quick visitor is not held by an open below it, but is by one above it (U99): that growth pushes the unit down, and
      // a phone's next swipe pauses the tween in its touch window and resumes it after, so a unit started there played
      // and was written ~550–1,300 px below the screen.
      const above = opening(u.el);
      if ((opening() || pw) && !(quickNow && !pw && !above) && !(u.kind === 'q' && scrubbing && !pw)) {
        if (queueFor && queueFor !== u) queueWait = null;
        queueWait ??= t;
        queueFor = u;
        if (t - queueWait < PANEL_QUEUE) {
          request();
          return;
        }
      }
      queueWait = null;
      queueFor = null;
      // U101: an answer or a panel's grow-in whose turn comes mostly behind the composer waits while the visitor scrolls
      // it up (a frame each frame, so the stop is seen), else it is written at once. Its section then reads `stream`, as
      // after a head taken from outside, so no hold reads a head phase left behind.
      if ((u.kind === 'p' || u.kind === 'panel') && defer(u)) {
        request();
        return;
      }
      if ((u.kind === 'p' || u.kind === 'panel') && hidden(u)) {
        const sec = secEl(u.sec);
        if (sec && sec.getAttribute('data-beat') !== 'done') setBeat(sec, 'stream');
        write(u);
        continue;
      }
      job = start(u);
    }
  }

  // ---- the writing passes: they write, never start a beat, so no hold stops them ----

  /** The plate's owner (§7.4.4.3, `claimPlate`): the last section with p > 0 owns it; every section above it is written. */
  function claimPlate() {
    let owner = -1;
    order.forEach((sec, i) => {
      if (pOf(sec) > 0) owner = i;
    });
    // The intro is never claimed: its own path completes it by hp .85.
    for (let i = 0; i < owner; i++) if (!introSecs.has(order[i])) writeSec(order[i]);
  }

  /** Not enough room (§7.4.2): with A − 160 above the top chrome + 120, a section completes as its rule crosses A. */
  function roomPass() {
    if (m!.A - MIN_SPAN >= m!.top + NO_ROOM) return;
    for (const sec of order) if (!introSecs.has(sec) && pOf(sec) > 0) writeSec(sec);
  }

  /**
   * The catch-up line (§7.4.4 invariant 1, `?catch`): at any speed, a unit still pending (or playing) whose top has
   * crossed min(.5 H, E) is written at once, with every unit of its section above it, so nothing shows before its own
   * heading. The first section is left alone while its head plays (the hero's exit times it, §7.2); the intro is its
   * own path's. With `?catchflight=0` a section whose question is sending or flying waits until it lands. It rests
   * while a visitor's own question holds the beats (U24): a question it wrote would let that section's head and answer
   * start under the ask, and the ask's landing writes what is in view, as before.
   */
  function catchUp() {
    if (askHolds()) return;
    const line = Math.min(CATCH * m!.H, band!.E);
    for (const sec of order) {
      if (introSecs.has(sec)) continue;
      // `?catchflight=0`: a question sending or in flight lands first; its section is caught up from the next frame on.
      if (!P.catchflight && job?.kind === 'q' && job.u.sec === sec && job.phase !== 'typing') continue;
      const us = bySec.get(sec) ?? [];
      if (sec === fqSec && us.some((u) => (u.kind === 'q' || u.kind === 'agent' || u.kind === 'h') && state(u.el) !== 'written')) continue;
      let last = -1;
      us.forEach((u, i) => {
        if (u.h && state(u.el) !== 'written' && vTop(u) < line) last = i;
      });
      for (let i = 0; i <= last; i++) if (state(us[i].el) !== 'written') write(us[i]);
    }
  }

  /** A big move (§7.4.4.2): every unit on screen written at once (panels too, until Task 38 adds their wait). */
  function bigMove() {
    for (const u of units) if (state(u.el) !== 'written' && u.h && vTop(u) < m!.H) write(u);
  }

  /**
   * The snap line (§7.4.4.1, `snapPast`), while the visitor scrolls quick: no unit above .30 H is pending, and a section
   * whose rule is above it is written through to the next rule.
   */
  function snap() {
    const line = band!.snap;
    let wrote = false;
    for (const sec of order) {
      const s = m!.secs[sec];
      if (s && s.ruleTop - y < line && (bySec.get(sec) ?? []).some((u) => state(u.el) !== 'written')) {
        writeSec(sec);
        wrote = true;
      }
    }
    for (const u of units)
      if (state(u.el) !== 'written' && u.h && vTop(u) < line) {
        write(u);
        wrote = true;
      }
    if (wrote) releaseHolds();
  }

  /** The quick head (§7.4.3, `headPass`): at p = 1, a quick visitor gets the question, agent line and heading at once. */
  function headPass() {
    for (const [sec, q] of qOf) if (state(q.el) !== 'written' && pOf(sec) >= 1) writeHead(q);
  }

  /** A card's own head (its section's question, agent line and heading above it) is written: it may show now. */
  const headDone = (u: Unit) => {
    for (const x of bySec.get(u.sec) ?? []) {
      if (x === u) return true;
      if ((x.kind === 'q' || x.kind === 'agent' || x.kind === 'h') && state(x.el) !== 'written') return false;
    }
    return true;
  };

  /**
   * Rows, awards and link rows never wait for the stream: one entering the band is written now (cardPass), once its own
   * head is written (polish 2: never before its heading); a panel there for 100 ms is written whatever its beat does.
   */
  function cardPass() {
    for (const u of units) {
      if ((u.kind !== 'card' && u.kind !== 'panel') || state(u.el) === 'written' || !u.h) continue;
      if (!inBand(u)) {
        seen.delete(u.el);
        continue;
      }
      if (u.kind === 'card') {
        if (headDone(u)) write(u);
        continue;
      }
      // A quick visitor's panel is written as it enters the band; a slow visitor's after 100 ms there (F1).
      const s = seen.get(u.el) ?? (seen.set(u.el, t), t);
      if (quickNow || t - s >= PANEL_SEEN) write(u);
    }
  }

  /**
   * The intro (§7.2): steps written = round(p × steps) for p = (hp − .3) / .55, one-way. A partly shown answer plays,
   * its caret on its last shown word. 600 ms without the visitor's scroll inside the window, the rest writes at the
   * stream's pace (1–3 words per 18–35 ms; 120 ms for a unit with no words). A unit written from outside (the skip link,
   * a landing, a big move, a skip) is left as it is.
   */
  function introFrame() {
    if (introN >= introLen || written() || reduced) return;
    if (intro.every((s) => state(s.u.el) === 'written')) {
      introN = introLen;
      return;
    }
    let n = Math.max(introN, Math.round(clamp((hpNow - INTRO[0]) / (INTRO[1] - INTRO[0])) * introLen));
    if (!introTimed && hpNow >= INTRO[0] && !scrubbing) {
      introTimed = true;
      introAt = t;
    }
    if (introTimed)
      while (t >= introAt && n < introLen) {
        const s = intro.find((x) => n < x.from + (x.words.length || 1))!;
        const bare = !s.words.length;
        n = Math.min(introLen, n + 1 + (bare ? 0 : Math.floor(Math.random() * STREAM_WORDS[1])));
        introAt += bare ? INTRO_BARE : jit(STREAM_MS);
      }
    if (n > introN) {
      introN = n;
      for (const s of intro) {
        if (state(s.u.el) === 'written' || s.from >= n) continue;
        const k = n - s.from;
        if (!s.words.length || k >= s.words.length) {
          write(s.u);
          continue;
        }
        if (state(s.u.el) !== 'playing') setEngAttr(s.u.el, 'data-b', 'playing');
        for (let i = 0; i < k; i++) if (!s.words[i].hasAttribute('data-on')) setEngAttr(s.words[i], 'data-on', '');
        s.words.forEach((w, i) => {
          if (i === k - 1) setEngAttr(w, 'data-b-cur', '');
          else if (w.hasAttribute('data-b-cur')) removeEngAttr(w, 'data-b-cur');
        });
      }
    }
    // Frames while it is unfinished inside the window: a stopped visitor's 600 ms, then the timed steps.
    if (introN < introLen && hpNow >= INTRO[0]) request();
  }

  function writeFrame() {
    introFrame();
    if (!on1) {
      // Never a frozen beat: one playing when the player stops (back into the hero, a detail open, reduced motion) is
      // written at once, its plate cleared. A detail hold keeps asking for frames, so the beats resume as it closes.
      if (job) {
        if (written()) drop();
        else writeBeat();
      }
      if (detail && !written()) request();
      return;
    }
    if (!m) return;
    parked = false;
    claimPlate();
    roomPass();
    if (P.catch) catchUp();
    if (fast) bigMove();
    if (quickNow || snapArmed) snap();
    if (quickNow) headPass();
    cardPass();
    advance();
    if ((job && !parked) || seen.size) request();
  }

  // ---- outside events ----
  /**
   * A focus landing in an unplayed section is a jump: everything through that section is written and the beats hold
   * (§3.3, §7.4.6). No glide: the browser has already scrolled the focused element into view (prep 35 ruling 4).
   */
  const watch = refocusWatch(doc);
  const onFocus = (e: FocusEvent) => {
    // A window refocus of the element that held focus lands nowhere (§3.3).
    if (watch.refocus(e)) return;
    // Focus inside an open takeover is the sheet's, not a landing on the page behind it (Task 39).
    if ((e.target as Element | null)?.closest?.('[data-testid=takeover]:is([data-open], [data-closing])')) return;
    const sec = (e.target as Element | null)?.closest?.<HTMLElement>('[data-sec]');
    if (sec && [...sec.querySelectorAll('[data-u]')].some((u) => state(u) !== 'written')) landAt(sec.dataset.sec as SectionId);
  };
  doc.addEventListener('focusin', onFocus);
  /** A skip (§7.4.5), from the last frame's geometry. */
  function doSkip() {
    if (!on1 || !m || !band) return;
    const shown = units.filter((u) => state(u.el) !== 'written' && u.h && vTop(u) < bandBot());
    if (!job && !shown.length) return;
    writeBeat();
    for (const u of shown) if (state(u.el) !== 'written') write(u);
    // A skip while the hold is already set keeps the scroll counted toward its 40 px (the mockup's `if (!queueHold)`).
    if (!skipHold) skipMoved = 0;
    skipHold = true;
    releaseHolds();
    request();
  }
  /** A click or tap on the page outside the composer and every control (§7.4.5). */
  const onClick = (e: MouseEvent) => {
    if (!(e.target as Element | null)?.closest?.(CONTROLS)) doSkip();
  };
  /** Any key but Tab (and the modifiers), with focus not in a field or on a control (§7.4.5). */
  const onKey = (e: KeyboardEvent) => {
    // A held key's auto-repeat is not another skip (CP7 M3).
    if (e.repeat || NO_SKIP_KEYS.has(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
    const a = doc.activeElement;
    if (a && a !== doc.body && a.closest(CONTROLS)) return;
    doSkip();
  };
  doc.addEventListener('click', onClick, true);
  doc.addEventListener('keydown', onKey, true);
  /**
   * The visitor's own wheel or touch at the page end releases a landing's hold (§7.4.6) though nothing scrolls: a reload
   * restored to the end of the page (Contact pending under a landing on About) would otherwise hold for good, since no
   * visitor scroll can happen there (fix round 1).
   */
  const atEnd = () => scrollY >= doc.documentElement.scrollHeight - innerHeight - 2;
  const onEndInput = (e: Event) => {
    if (!hold || !atEnd() || (e instanceof WheelEvent && e.deltaY <= 0)) return;
    hold = false;
    request();
  };
  const inputOpts = { passive: true, capture: true } as const;
  addEventListener('wheel', onEndInput, inputOpts);
  addEventListener('touchmove', onEndInput, inputOpts);
  const offDetail = on('v3:detail', ({ slug }) => {
    detail = detailEv = !!slug;
    if (detail) writeBeat();
    else request();
  });
  const offMotion = motion.subscribe((r) => {
    reduced = r;
    // Reduced motion, live (§3.3, §3.4): everything playing, and everything else, is written at once; nothing types after.
    if (r) {
      releaseHolds();
      writeAll();
    }
  });
  live = {
    written() {
      if (job && state(job.u.el) === 'written') {
        headTaken(job);
        drop();
      }
    },
    land(sec) {
      hold = sec !== 'top';
      // No beat plays under a jump's glide or at its landing (§7.4.6): one playing now is written at once.
      if (hold && job) writeBeat();
    },
    skip: doSkip,
    parked: () => !!job && parked,
    finish() {
      if (!job) return;
      const u = job.u;
      headTaken(job);
      drop();
      write(u);
    },
    completeInBand(sec) {
      if (!active()) return;
      const b = viewBand();
      const top = secEl(sec)?.getBoundingClientRect().top;
      if (top === undefined || top < b.top || top >= b.bot) return;
      let n = 0;
      for (const u of bySec.get(sec) ?? []) {
        if (u.kind === 'panel' || u.el.getBoundingClientRect().top >= b.bot) break;
        if (state(u.el) !== 'written') {
          if (job?.u === u) drop();
          write(u);
          n++;
        }
      }
      if (n) {
        if (job && state(job.u.el) === 'written') drop();
        request();
      }
    },
  };
  // Reduced motion at load (§3.4): every unit is written up front, so each is final when reached (R8).
  if (reduced) writeAll();

  const unregister = register({ name: 'beats', read, write: writeFrame });
  const watchBeat = new MutationObserver(() => {
    if (inPlay) inPlay.stale = true;
  });
  watchBeat.observe(doc.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-beat', 'data-sec'] });
  inPlay = { el: null, stale: true, mo: watchBeat };

  return () => {
    unregister();
    watchBeat.disconnect();
    if (inPlay?.mo === watchBeat) inPlay = null;
    doc.removeEventListener('focusin', onFocus);
    watch.dispose();
    doc.removeEventListener('click', onClick, true);
    doc.removeEventListener('keydown', onKey, true);
    removeEventListener('wheel', onEndInput, inputOpts);
    removeEventListener('touchmove', onEndInput, inputOpts);
    offDetail();
    offMotion();
    drop();
    seen.clear();
    removeEngAttr(doc.documentElement, 'data-flow');
    removeEngAttr(doc.documentElement, 'data-edge');
    live = null;
  };
};
