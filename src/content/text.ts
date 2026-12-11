// Plain text of the content modules, for the wording checks (R18, voice) and the router's evidence check.
import { answers } from './answers';
import { awards } from './awards';
import { home, panels } from './conversation';
import { experience } from './experience';
import { ARTS } from './ids';
import { site } from './site';
import type { DeepSection, Inline, ItemId, Media, PanelBlock, RichText } from './types';
import { projects } from './work';
import { posts } from './writing';

export type TextUnit = { kind: 'sentence'; text: string } | { kind: 'tile'; value: string; label: string };

const inline = (i: Inline): string =>
  typeof i === 'string'
    ? i
    : 'em' in i
      ? i.em
      : 'code' in i
        ? i.code
        : 'link' in i
          ? i.link.text
          : [i.cite.text, `↗ ${i.cite.marker}`].filter(Boolean).join(' ');

/** Marks flattened, words joined by single spaces. */
export function plain(rt: RichText): string {
  return rt.map(inline).join('').replace(/\s+/g, ' ').trim();
}

/** Paragraphs split on sentence ends (". ", "? ", "! " followed by a space). */
export const sentences = (text: string): string[] =>
  text
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

type Acc = { texts: string[]; tiles: { value: string; label: string }[] };

function media(m: Media | undefined, acc: Acc) {
  if (!m) return;
  if ('alt' in m && m.alt) acc.texts.push(m.alt);
  if (m.caption) acc.texts.push(plain(m.caption));
}

function block(b: PanelBlock | { kind: 'er'; text: string; label: string }, acc: Acc) {
  switch (b.kind) {
    case 'kicker':
    case 'lede':
      acc.texts.push(b.text);
      break;
    case 'fig':
      acc.tiles.push({ value: b.value, label: b.label });
      break;
    case 'compare':
      acc.texts.push(b.heading);
      for (const r of b.rows) acc.texts.push(`${r.label} ${r.from} → ${r.to}`);
      break;
    case 'bullets':
      for (const it of b.items) acc.texts.push(plain(it));
      break;
    case 'prose':
      acc.texts.push(plain(b.text));
      break;
    case 'shot':
    case 'gif':
    case 'video':
    case 'scene':
      media(b.media, acc);
      break;
    case 'metricTiles':
      for (const g of b.groups) {
        acc.texts.push(g.title);
        for (const t of g.tiles) acc.tiles.push(t);
      }
      break;
    case 'sceneTiles':
      for (const t of b.tiles) acc.texts.push(t.title, t.line, t.stack);
      break;
    case 'links':
      for (const l of b.links) acc.texts.push(l.text);
      break;
    case 'er':
      acc.texts.push(b.label);
      break;
    case 'board':
    case 'drawing': // a diagram's label is not answer text
    case 'expStrip': // an Experience item's own parts: its own entry already carries them
    case 'expFacts':
      break;
  }
}

const deep = (ds: DeepSection[], acc: Acc) =>
  ds.forEach((d) => {
    acc.texts.push(d.title);
    d.body.forEach((b) => block(b, acc));
  });

function panelAcc(art: (typeof ARTS)[number], acc: Acc) {
  const p = panels[art];
  acc.texts.push(p.name, p.card.kicker, p.card.line, p.bar.title);
  if (p.card.tile) acc.texts.push(p.card.tile);
  if (p.card.phoneLine) acc.texts.push(p.card.phoneLine);
  if (p.bar.instruction) acc.texts.push(p.bar.instruction);
  if (p.bar.phoneInstruction) acc.texts.push(p.bar.phoneInstruction);
  media(p.card.media, acc);
  p.body.forEach((b) => block(b, acc));
}

function projectAcc(slug: string, acc: Acc) {
  const p = projects.find((x) => x.slug === slug);
  if (!p) return;
  acc.texts.push(p.title, p.one, p.stack, p.status, p.sum, ...p.how.map(plain), ...p.pills.map((x) => x.text));
  if (p.link) acc.texts.push(p.link.text);
  p.slides.forEach((m) => media(m, acc));
  p.figs.forEach((f) => acc.tiles.push(f));
  deep(p.deep, acc);
}

function experienceAcc(id: string, acc: Acc) {
  const x = experience.find((e) => e.id === id);
  if (!x) return;
  acc.texts.push(x.title, x.org, x.roleLine, plain(x.body));
  if (x.tag) acc.texts.push(x.tag);
  if (x.stack) acc.texts.push(x.stack);
  x.pills?.forEach((p) => acc.texts.push(p.text));
  x.slides.forEach((m) => {
    media(m, acc);
    if (m.cap) acc.texts.push(typeof m.cap === 'string' ? m.cap : m.cap.text);
  });
  x.figs?.forEach((f) => acc.tiles.push(f));
  x.worked?.forEach((m) => acc.texts.push(m.what));
  x.context?.forEach((c) => acc.texts.push(c.title, plain(c.body), c.source.text));
  x.links.forEach((l) => acc.texts.push(l.text, l.kind));
  deep(x.deep, acc);
}

function answerAcc(key: string, acc: Acc) {
  const a = answers[key as keyof typeof answers];
  if (!a) return;
  acc.texts.push(plain(a.text), ...a.links.map((l) => l.text));
  if (a.open) acc.texts.push(a.open.label);
}

const toUnits = (acc: Acc): TextUnit[] => [
  ...acc.texts.flatMap(sentences).map((text) => ({ kind: 'sentence' as const, text })),
  ...acc.tiles.map((t) => ({ kind: 'tile' as const, value: t.value, label: t.label })),
];

/** Every sentence reachable from the content exports, and every figure and tile as one tile unit. */
export function contentUnits(): TextUnit[] {
  const acc: Acc = { texts: [], tiles: [] };
  acc.texts.push(site.hero.role, site.hero.proof, site.about, ...site.nav.flatMap((n) => [n.label, n.sub]));
  for (const it of home) {
    if (it.kind === 'question') acc.texts.push(it.text);
    else if (it.kind === 'heading') acc.texts.push(it.text, it.sub);
    else if (it.kind === 'prose') acc.texts.push(plain(it.text), ...(it.phoneText ? [plain(it.phoneText)] : []));
    else if (it.kind === 'rows') for (const r of it.rows) acc.texts.push(r.label, plain(r.value));
    else if (it.kind === 'linkRow') acc.texts.push(it.text);
  }
  ARTS.forEach((a) => panelAcc(a, acc));
  projects.forEach((p) => projectAcc(p.slug, acc));
  experience.forEach((x) => experienceAcc(x.id, acc));
  for (const a of awards) acc.texts.push(a.title, a.when, a.image.alt, plain(a.line), ...(a.body ? [plain(a.body)] : []), ...a.links.map((l) => l.text));
  posts.forEach((p) => acc.texts.push(p.title));
  Object.keys(answers).forEach((k) => answerAcc(k, acc));
  return toUnits(acc);
}

/** The Home panel that shows an item, if any. */
const PANEL_OF: Partial<Record<ItemId, (typeof ARTS)[number]>> = {
  'handoff-graph': 'handoff',
  crewmate: 'crewmate',
  'spark-lakehouse-etl': 'spark',
  board: 'board',
  forge: 'forge',
  worklog: 'worklog',
};

/** An item's rendered content (its panel, project detail or Experience item) plus its Answer, as plain text. */
export function textOf(item: ItemId): string {
  const acc: Acc = { texts: [], tiles: [] };
  const art = PANEL_OF[item];
  if (art) panelAcc(art, acc);
  projectAcc(item, acc);
  experienceAcc(item, acc);
  answerAcc(item, acc);
  return [...acc.texts, ...acc.tiles.map((t) => `${t.value} ${t.label}`)].join('\n');
}
