// An asked question's turn on Home (§7.11.2, §7.5, §7.8 "ask about this", §7.3; the mockup's ask, insertInline, preopen,
// landBeats and removeQa, chat-mockup.html:1657–1745). Lazy, like the router: `ask.ts` (eager, small) loads it with the
// router chunk on the field's first focus or idle past the hero. It imports no engine module and no content module the
// eager engine imports (chunk check, checkpoint 6 E): every engine service and the composer's copy come in `deps`, so
// this chunk shares nothing with the engine entry. It clones the prerendered answer <template> into the ask slot after
// the section in view (§9.2: React renders the slot empty and never fills it) and fills only the clone's empty nodes,
// with `textContent`: the question, the first sentence, the agent-line text and the disclosure's lines, every string
// from `src/content` (TEMPLATES, ABOUT_THIS; the traces from `deps.cu`).
import { ABOUT_THIS } from '@/content/about-this';
import { answers } from '@/content/answers';
import { PERSONAL } from '@/content/router-index';
import type { contactUnit } from '@/content/contact-unit';
import { TEMPLATES } from '@/content/templates';
import type { AgentId, ArtId, ProjectSlug, SectionId } from '@/content/types';
import type { Machine } from '@/lib/composer/types';
import type { RouteResult } from '@/lib/router';
import type { FrameIn } from './frame';
import type { Band, Model } from './layout-types';
import type { Dispose } from './module';

/** A FORM turn's hold between the question landing and FORM opening (S8). */
const FORM_AFTER = 150;

/** What a turn shows and does. */
type Answer = {
  /** The prerendered template (`<template data-answer=key>`). */
  key: string;
  /** The agent line's text (§7.5) and its final glyph's agent ('router': the no-owner line keeps the router's). */
  line: string;
  glyph: AgentId | 'router';
  /** The first sentence by kind (§7.11.1), or none. */
  first: string | null;
  /** The disclosure's line and the top three topic scores. */
  why: string;
  scores: { topic: string; score: number }[];
  /** The completed answer's trace (§7.11.2 item 7): "› last: <agent> · <what>", or null for the no-owner trace. */
  trace: { agent: string; what: string } | null;
  /** A personal answer (why-leena, drive): no "› last:" trace, the idle trace instead (batch F item 6, owner). */
  quiet?: boolean;
  /** Contact or no owner: FORM opens with the question in the message (§7.6.2). */
  form: boolean;
};

/** The human path (§7.11.2 `human`): no agent owns it, or the router could not load. */
const human = (scores: Answer['scores']): Answer => ({
  key: 'human',
  line: TEMPLATES.noOwner,
  glyph: 'router',
  first: null,
  why: TEMPLATES.noOwner,
  scores,
  trace: null,
  form: true,
});

/**
 * The personal answers' keys (§7.11.1 personal phrases): their turn writes no "› last:" trace (batch F item 6). From the
 * router's own list, so a personal phrase added there is quiet here too (bffix item 2).
 */
const PERSONAL_KEYS = new Set<string>(PERSONAL.map((p) => p.key));

/** A route result as a turn; none (the router failed): the human path. */
export function fromRoute(r: RouteResult | null): Answer {
  // A deflection (the availability rule, `deflects()`: the router's only human route by alias) folds out to its line
  // alone: no topic scores, so nothing in it hints at what the question was near (go-live item 1, owner).
  if (!r || r.kind === 'human' || r.agent === 'human') return human(r && r.how !== 'alias' ? r.scores : []);
  const [a, b] = r.scores;
  const lead = ((a?.score ?? 0) - (b?.score ?? 0)).toFixed(2);
  const personal = PERSONAL_KEYS.has(r.answerKey);
  return {
    key: r.answerKey,
    line: r.item ? TEMPLATES.agentItem(r.agent, r.item) : TEMPLATES.agent(r.agent),
    glyph: r.agent,
    first: r.first,
    // As the mockup's route line (:1217): an item → "names …"; otherwise the owner and its lead. A personal phrase says
    // its agent line: its key is never text (owner, bffix item 9), and it matched by phrase, so no score lead is true of
    // it ("why leena" scores experience 0.50, "what drives you" nothing).
    why: r.item ? TEMPLATES.names(r.item, r.agent) : personal ? TEMPLATES.agent(r.agent) : TEMPLATES.leads(r.agent, lead),
    scores: r.scores,
    trace: { agent: r.agent, what: r.item ? (r.name ?? r.item) : `leads by ${lead}` },
    quiet: personal,
    form: r.topic === 'contact' && !r.item,
  };
}

/** "ask about this" (§7.8): deterministic, through ABOUT_THIS; the item's long answer with no opener. */
function fromAbout(art: ArtId, scores: Answer['scores']): Answer {
  const t = ABOUT_THIS[art];
  return {
    key: t.item,
    line: TEMPLATES.agentItem(t.agent, t.item),
    glyph: t.agent,
    first: null,
    why: TEMPLATES.askThis(`${t.agent} · ${t.item}`),
    scores,
    trace: { agent: t.agent, what: t.name },
    form: false,
  };
}

/** Everything the turn needs from the engine, handed in by `ask.ts` (no engine module is imported here). */
export type Deps = {
  doc: Document;
  cu: typeof contactUnit;
  reduced(): boolean;
  ease2(x: number): number;
  lines: { glide: number; head: number; flight: number; route: number; routeNoOwner: number; work: number };
  model(): Model;
  invalidate(): void;
  viewBand(): Band;
  register(m: { name?: string; read?(f: FrameIn): void; write?(): void }): Dispose;
  request(): void;
  glide(y: () => number, ms: number): Promise<void>;
  setEngAttr(el: Element, name: string, value: string): void;
  removeEngAttr(el: Element, name: string): void;
  setEngStyle(el: HTMLElement, prop: string, value: string | null): void;
  openNow(art: ArtId): void;
  endPre(): void;
  completeInBand(sec: SectionId): void;
  machine(): Machine;
  /** `quiet`: not announced (bffix item 1). */
  setTrace(text: string, quiet?: boolean): void;
  /** The page's polite region (composer.ts): what FORM's hidden trace can't say ("asking a human"). */
  announce(text: string): void;
  holdZone(): void;
  formAnswer(el: HTMLElement | null): void;
};

/** A panel opens ahead of the glide when its card centre will sit inside this span of the band (§7.8: 6%–90%). */
const IN_TOP = 0.06;
const IN_BOT = 0.1;
/** The flight's bubble fades in over this share of it, as it rises out of the plate. */
const FADE_IN = 0.2;

/**
 * A turn while its flight and phases run: `finish` stops them (the line at its final glyph); `complete` finishes it and
 * does what its answer does (the trace, FORM), at once if it has not happened yet.
 */
type Turn = {
  el: HTMLElement;
  timers: Set<ReturnType<typeof setTimeout>>;
  offFlight: (() => void) | null;
  done: boolean;
  finish(): void;
  complete(): void;
};

/** The disclosure (§7.5): the router's line, then the top three topic scores with small bars. */
function disclose(doc: Document, why: Element, a: Answer, setEngStyle: Deps['setEngStyle']) {
  const p = doc.createElement('p');
  p.className = 'why';
  p.textContent = a.why;
  why.append(p);
  if (!a.scores.length) return;
  const ol = doc.createElement('ol');
  ol.className = 'scores';
  for (const s of a.scores.slice(0, 3)) {
    const li = doc.createElement('li');
    const n = doc.createElement('span');
    n.textContent = s.topic;
    const v = doc.createElement('span');
    v.textContent = s.score.toFixed(2);
    const bar = doc.createElement('s');
    bar.setAttribute('aria-hidden', 'true');
    setEngStyle(bar, '--v', Math.max(0, Math.min(1, s.score)).toFixed(3));
    li.append(n, v, bar);
    ol.append(li);
  }
  why.append(ol);
}

/**
 * A typed question's line as a plain line (a personal phrase, owner option c): a `<p class="agent">` holding the
 * summary's glyph and text nodes (not its caret), in the details' place, as an authored section's line is.
 */
function plainLine(doc: Document, details: HTMLElement): HTMLElement {
  const p = doc.createElement('p');
  p.className = 'agent';
  p.setAttribute('data-testid', 'agent-line');
  p.setAttribute('data-plain', '');
  const sum = details.querySelector('summary');
  for (const n of [...(sum?.childNodes ?? [])]) if (!(n instanceof Element && n.classList.contains('car'))) p.append(n);
  details.replaceWith(p);
  return p;
}

/** Focus never stays in the ask field FORM hides (§3.3): it moves to the first field still to fill, else the message. */
function focusForm(doc: Document, field: HTMLElement | null) {
  if (!field || doc.activeElement !== field) return;
  const all = ['form-name', 'form-email', 'form-message'].map((id) =>
    doc.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-testid=${id}]`),
  );
  (all.find((f) => f && !f.value.trim()) ?? all[2])?.focus({ preventScroll: true });
}

/**
 * The completed answer's trace (§7.11.2 item 7): "› last: <agent> · <what>", or the no-owner line. A personal answer
 * shows none: the idle trace stands (an earlier answer's "› last:" goes), written quietly, and the answer is announced
 * as its agent line through the polite region instead (batch F item 6, bffix item 1).
 */
const traceOf = (cu: typeof contactUnit, a: Answer) =>
  a.quiet ? cu.trace.nextIdle : a.trace ? cu.trace.routed(a.trace.agent, a.trace.what) : cu.trace.noOwner;

/**
 * Off Home (§4.4 rule 3, §7.11.3): the lead slot's items, the visitor's bubble, the agent line (its disclosure) and the
 * answer's `short` line (`shortPhone` below bp-list), cloned from `<template data-answer=lead>` and filled with
 * `textContent`; a new ask replaces what the slot held. The agent line has no glyph here: the glyphs are cloned from
 * Home's transcript, which no other page has. Returns the filled turn, or null when the page has no slot or template.
 */
export function fillLead(
  doc: Document,
  q: string,
  r: RouteResult | null,
  phone: boolean,
  setEngStyle: Deps['setEngStyle'],
): HTMLElement | null {
  const slot = doc.querySelector<HTMLElement>('[data-lead-slot]');
  const tpl = doc.querySelector<HTMLTemplateElement>('template[data-answer="lead"]');
  const el = tpl?.content.firstElementChild?.cloneNode(true) as HTMLElement | undefined;
  if (!slot || !el) return null;
  const a = fromRoute(r);
  const text = el.querySelector('[data-q-text]');
  if (text) text.textContent = q;
  const line = el.querySelector('[data-agent-text]');
  if (line) line.textContent = a.line;
  const why = el.querySelector('[data-why]');
  if (why) disclose(doc, why, a, setEngStyle);
  const ans = r ? answers[r.answerKey] : undefined;
  const short = el.querySelector('[data-short]');
  const said = (phone ? ans?.shortPhone : undefined) ?? ans?.short;
  if (short) {
    if (said) short.textContent = said;
    else short.remove();
  }
  slot.replaceChildren(el);
  return el;
}

/** What an off-Home answer needs from the engine, handed in by `ask.ts` (no engine module is imported here). */
export type OffDeps = Pick<Deps, 'doc' | 'cu' | 'setEngStyle' | 'machine' | 'setTrace' | 'announce'> & {
  field: HTMLElement | null;
  /** Below bp-list: the lead slot says `shortPhone`. */
  phone: boolean;
  /** A newer ask (or a dispose) has taken over. */
  stale(): boolean;
  /** The board's close-then-open first half (ask.ts). */
  detailClosed(): Promise<void>;
  /** `v3:open {slug}`, queued for a board that has not mounted yet. */
  open(slug: ProjectSlug): void;
  /** The reading frame's select (/experience/). */
  select(id: string): void;
};

/**
 * An off-Home question answered in place (§4.4 rules 1 and 3), once hydrated: on /contact/ the question in the message as
 * an untouched pre-fill (§7.6.5), with focus out of the hidden field and the no-owner step announced; on /projects/ any
 * open detail closes first, then the lead slot fills, then a project's scan plays; on /experience/ the lead slot fills
 * and the frame selects `dest`'s item (null: a carried question, whose hash has already selected it).
 */
export async function runOff(
  d: OffDeps,
  page: 'projects' | 'experience' | 'contact',
  q: string,
  r: RouteResult | null,
  dest: string | null,
) {
  const a = fromRoute(r);
  if (page === 'contact') {
    d.machine().dispatch({ t: 'route-form', q });
    focusForm(d.doc, d.field);
    d.setTrace(traceOf(d.cu, a));
    // FORM hides the trace: the no-owner step is heard once, through the polite region (CP10 I5).
    if (!a.trace) d.announce(d.cu.trace.noOwner);
    return;
  }
  if (page === 'projects') await d.detailClosed();
  if (d.stale()) return;
  const el = fillLead(d.doc, q, r, d.phone, d.setEngStyle);
  el?.querySelector('[data-act=remove]')?.addEventListener('click', () => {
    // × empties the slot (§4.4 rule 4; Experience's CSS keys on :empty); focus back to the field.
    el.remove();
    d.field?.focus({ preventScroll: true });
    d.setTrace(TEMPLATES.removed);
  });
  if (a.trace) d.setTrace(traceOf(d.cu, a));
  if (page === 'projects' && r?.agent === 'projects' && r.item && r.item !== 'board') d.open(r.item as ProjectSlug);
  if (page === 'experience' && dest) d.select(dest.split('#')[1] ?? 'forge');
}

/** The asker: `run` answers one question in its slot; `completeAll` (after a restore) and `dispose` end every turn. */
export function createAsker(d: Deps) {
  const { doc } = d;
  const field = doc.querySelector<HTMLInputElement>('[data-testid=ask-field]');
  const message = doc.querySelector<HTMLTextAreaElement>('[data-testid=form-message]');
  const secbar = doc.querySelector<HTMLElement>('[data-testid=secbar]');
  const turns = new Set<Turn>();

  // ---- the glyphs: cloned from an authored agent line on the page (React's, never moved) ----
  /** The router's glyph for the route phase (`.gr`), or, as a final glyph (the no-owner line), without that class. */
  const routerGlyph = (final: boolean): SVGElement | null => {
    const g = doc.querySelector<SVGElement>('[data-testid=transcript] .agent[data-u=agent] .gr')?.cloneNode(true) as
      | SVGElement
      | undefined;
    if (final) g?.classList.remove('gr');
    return g ?? null;
  };
  const glyphOf = (agent: AgentId | 'router'): SVGElement | null => {
    if (agent === 'router') return routerGlyph(true);
    const src = doc.querySelector<HTMLElement>(`[data-testid=transcript] .agent[data-u=agent][data-agent="${agent}"]`);
    return (src?.querySelector<SVGElement>('.gl:not(.gr)')?.cloneNode(true) as SVGElement | undefined) ?? null;
  };

  /** Opens every panel the glide will bring into the band, before it starts (§7.11.2 item 4; the mockup's preopen). */
  function preopen(target: () => number) {
    const panels = [...doc.querySelectorAll<HTMLElement>('[data-testid=transcript] [data-u=panel][data-art]')];
    for (let k = 0; k < 4; k++) {
      let changed = false;
      const y = Math.min(Math.max(0, doc.documentElement.scrollHeight - innerHeight), Math.max(0, target()));
      const b = d.viewBand();
      const span = b.bot - b.top;
      for (const el of panels) {
        const p = el.getAttribute('data-p');
        if (p === 'open' || p === 'opening') continue;
        const r = el.getBoundingClientRect();
        const card = el.querySelector<HTMLElement>('.pv')?.offsetHeight || r.height;
        const c = r.top + scrollY - y + Math.min(r.height, card) / 2;
        if (c <= b.top + IN_TOP * span || c >= b.bot - IN_BOT * span) continue;
        d.openNow(el.dataset.art as ArtId);
        changed = changed || el.getAttribute('data-p') === 'open';
      }
      if (!changed) break;
    }
  }

  /** The question rises out of the plate to its bubble (§7.11.2 item 4), aimed every frame as the page glides. */
  function fly(t: Turn, bubble: HTMLElement, from: DOMRect | null, done: () => void) {
    if (!from || from.width <= 0 || d.reduced()) return done();
    const r0 = bubble.getBoundingClientRect();
    const docTop = r0.top + scrollY;
    // The question's text starts where the field's text did, centred on its line; the plate covers its first frames.
    const dx = from.left - (r0.left + 14);
    const fromTop = from.top + from.height / 2 - r0.height / 2;
    const t0 = performance.now();
    let k = 0;
    const clear = () => {
      d.setEngStyle(bubble, 'transform', null);
      d.setEngStyle(bubble, 'opacity', null);
      d.removeEngAttr(bubble, 'data-b-fly');
    };
    // `data-b-fly`: "you asked" and its × wait for the bubble to land (CSS), as the mockup's `.ya` waits for its line.
    d.setEngAttr(bubble, 'data-b-fly', '');
    d.setEngStyle(bubble, 'opacity', '0');
    const off = d.register({
      name: 'ask-flight',
      read() {
        k = Math.min(1, (performance.now() - t0) / d.lines.flight);
      },
      write() {
        if (t.done) return;
        if (k >= 1 || d.reduced()) {
          clear();
          off();
          t.offFlight = null;
          return done();
        }
        const e = d.ease2(k);
        const dy = fromTop - (docTop - scrollY);
        const at = `translate(${(dx * (1 - e)).toFixed(1)}px,${(dy * (1 - e)).toFixed(1)}px)`;
        d.setEngStyle(bubble, 'transform', `${at} scale(${(0.94 + 0.06 * e).toFixed(4)})`);
        d.setEngStyle(bubble, 'opacity', Math.min(1, k / FADE_IN).toFixed(3));
        d.request();
      },
    });
    t.offFlight = () => {
      off();
      clear();
    };
    d.request();
  }

  function remove(t: Turn) {
    t.finish();
    turns.delete(t);
    t.el.remove();
    // Focus goes back to the composer's field (§7.11.2 item 5): the ask field, or the message while FORM shows.
    (d.machine().state() === 'form' ? message : field)?.focus({ preventScroll: true });
    d.setTrace(TEMPLATES.removed);
    d.invalidate();
  }


  /**
   * Answers `q` after the end of `sec` (§7.11.2): its template cloned into `sec`'s slot and filled, every panel the glide
   * will bring into the band opened, then the glide (620 ms) to the bubble ~120 px under the sticky header while the
   * question flies from the plate and the agent line runs its phases; at landing, a next-section beat in the band
   * completes. Contact and no owner open FORM with the question in the message once the line ends.
   */
  function run(
    q: string,
    sec: SectionId,
    next: SectionId | undefined,
    about: ArtId | undefined,
    r: RouteResult | null,
    from: DOMRect | null,
  ) {
    const a = about ? fromAbout(about, r?.scores ?? []) : fromRoute(r);
    const slot = doc.querySelector<HTMLElement>(`[data-ask-slot][data-after="${sec}"]`);
    const tpl = doc.querySelector<HTMLTemplateElement>(`template[data-answer="${a.key}"]`);
    const el = tpl?.content.firstElementChild?.cloneNode(true) as HTMLElement | undefined;
    if (!slot || !el) return;

    // ---- fill the clone's empty nodes (§9.2) ----
    const $ = <T extends Element>(sel: string) => el.querySelector<T>(sel);
    const details = $<HTMLElement>('details.agent');
    const bubble = $<HTMLElement>('[data-q]');
    const text = $('[data-q-text]');
    if (!details || !bubble || !text) return;
    // A personal phrase's line is plain, like an authored section's (owner option c, Dec 6): its disclosure could only
    // repeat "router → aashish" (it matched by phrase, so there is no score lead to show, §7.5). The details' summary
    // contents move into a plain line, with nothing to open and nothing focusable.
    const agentEl = a.quiet ? plainLine(doc, details) : details;
    text.textContent = q;
    const first = $('[data-first]');
    if (first) {
      if (a.first) first.textContent = a.first;
      else first.remove();
    }
    const line = $('[data-agent-text]');
    if (line) line.textContent = a.line;
    const glyphs = $('[data-glyph]');
    for (const g of [routerGlyph(false), glyphOf(a.glyph)]) if (g && glyphs) glyphs.append(g);
    const why = a.quiet ? null : $('[data-why]');
    if (why) disclose(doc, why, a, d.setEngStyle);
    // The phases (§7.5): route (the router's glyph) → work → final (the agent's). Only the icon changes.
    d.setEngAttr(agentEl, 'data-phase', 'route');

    const t: Turn = {
      el,
      timers: new Set(),
      offFlight: null,
      done: false,
      finish() {
        if (t.done) return;
        t.done = true;
        for (const id of t.timers) clearTimeout(id);
        t.timers.clear();
        t.offFlight?.();
        t.offFlight = null;
        d.removeEngAttr(agentEl, 'data-phase');
      },
      complete() {
        if (t.done) return;
        t.finish();
        if (a.form) {
          // The question pre-fills the message; the FORM glide (strip.ts) keeps this turn clear of the plate. The machine
          // writes FORM's own trace as it opens: the no-owner line goes after it.
          d.formAnswer(el);
          d.machine().dispatch({ t: 'route-form', q });
          focusForm(doc, field);
        }
        d.setTrace(traceOf(d.cu, a), a.quiet);
        // FORM hides the trace: the no-owner step is heard once, through the polite region (CP10 I5).
        if (a.form && !a.trace && d.machine().state() === 'form') d.announce(d.cu.trace.noOwner);
        // A personal answer's trace says nothing new: its landing is heard as its agent line (bffix item 1).
        if (a.quiet) d.announce(a.line);
      },
    };
    turns.add(t);
    $('[data-act=remove]')?.addEventListener('click', () => remove(t));

    // ---- render before moving (§7.11.2 item 4) ----
    // The zone stays closed while the page moves to the answer (the mockup's holdContact); then into the slot.
    d.holdZone();
    slot.append(el);
    d.invalidate();
    const qOff = bubble.getBoundingClientRect().top - el.getBoundingClientRect().top;
    const head = () => d.model().top + (secbar?.offsetHeight ?? 0);
    const target = () => el.getBoundingClientRect().top + scrollY + qOff - head() - d.lines.head;
    preopen(target);

    const later = (fn: () => void, ms: number) => {
      const id = setTimeout(() => {
        t.timers.delete(id);
        if (!t.done) fn();
      }, ms);
      t.timers.add(id);
    };
    const route = a.glyph === 'router' ? d.lines.routeNoOwner : d.lines.route;
    fly(t, bubble, from, () => {
      if (d.reduced()) return t.complete();
      // A turn that opens FORM (the human path) has its answer written as the question lands: FORM follows 150 ms on
      // (S8), not after the route and work phases (~900 ms of nothing moving). Its agent line is final from there.
      if (a.form) return later(() => t.complete(), FORM_AFTER);
      later(() => d.setEngAttr(agentEl, 'data-phase', 'work'), route);
      later(() => t.complete(), route + d.lines.work);
    });

    // The glide, after the answer and its panels are in place; at landing (not cut short) a next-section beat whose rule
    // landed in the band completes (F9c-A). Either way, panels opened ahead close again by the usual rule.
    void d.glide(target, d.lines.glide).then(() => {
      d.endPre();
      if (!el.isConnected) return;
      const want = Math.min(Math.max(0, doc.documentElement.scrollHeight - innerHeight), Math.max(0, target()));
      if (next && Math.abs(scrollY - want) < 2) d.completeInBand(next);
      d.request();
    });
  }

  return {
    run,
    completeAll() {
      for (const t of turns) t.complete();
    },
    dispose() {
      for (const t of turns) t.finish();
      turns.clear();
    },
  };
}
