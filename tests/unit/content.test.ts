import { answers, directRules } from '@/content/answers';
import { engineStrings } from '@/content/engine-strings';
import { EXP_IDS, SLUGS } from '@/content/ids';
import { experience } from '@/content/experience';
import { panels } from '@/content/conversation';
import { stripTiles } from '@/content/panel-acts';
import { aliases } from '@/content/router-index';
import { projects } from '@/content/work';
import { contentUnits, textOf } from '@/content/text';
import { destination, type RouteResult } from '@/lib/router';
import { metricViolations } from '../../scripts/metric-rule.mjs';
import { scanForbidden } from '../../scripts/denylist.mjs';

// The §8.1 consistency check (R11): one case per clause.

const FIGURE = /\d[\d,.]*\s*(%|×)?|~\S+|[½¼]/g;

it('every alias names an item that has an Answer', () => {
  for (const a of aliases) expect(answers[a.item], a.item).toBeDefined();
});

it('intent and polar come together', () => {
  for (const r of directRules) expect(!!r.intent, r.neutral).toBe(!!r.polar);
});

it('no neutral sentence opens Yes, No or Not yet', () => {
  for (const r of directRules) expect(r.neutral).not.toMatch(/^(Yes|No|Not yet)\b/);
});

it("every evidence phrase occurs in its item's rendered text", () => {
  for (const r of directRules) {
    const text = textOf(r.item).toLowerCase();
    for (const e of r.evidence) expect(text, `${r.item}: "${e}"`).toContain(e.toLowerCase());
  }
});

it('every figure in a neutral or polar sentence lies inside one evidence phrase', () => {
  for (const r of directRules)
    for (const s of [r.neutral, r.polar ?? ''])
      for (const f of s.match(FIGURE) ?? []) {
        const fig = f.trim();
        expect(r.evidence.some((e) => e.includes(fig)), `${r.item}: "${fig}" in "${s}"`).toBe(true);
      }
});

it('every Answer whose off-Home destination is /projects/* or /experience/ has a short line', () => {
  const projectItems = [...SLUGS, 'board'];
  const expItems = [...EXP_IDS, 'worklog'];
  const r = (topic: RouteResult['topic'], item: RouteResult['item']): RouteResult => ({
    agent: 'projects', topic, item, kind: 'overview', first: null, how: 'alias', scores: [], answerKey: (item ?? topic) as RouteResult['answerKey'], name: null,
  });
  const cases = [
    ...projectItems.map((i) => r('projects', i as RouteResult['item'])),
    ...expItems.map((i) => r('experience', i as RouteResult['item'])),
    r('projects', null),
    r('experience', null),
  ];
  for (const c of cases) {
    expect(destination(c)).toMatch(/^\/(projects|experience)\//);
    expect(answers[c.answerKey].short, c.answerKey).toBeTruthy();
  }
});

it('content keeps the §8.5 metric wording', () => {
  expect(metricViolations(contentUnits())).toEqual([]);
});

it('engine-written strings pass the denylist', () => {
  expect(engineStrings().flatMap((s) => scanForbidden(`<p>${s}</p>`))).toEqual([]);
});

// Owner, 2026-11-29 (Task 44d): no media lifted from the Leena docs; the Experience slides are the site's own drawings.
it('no slide or panel media points into the Leena docs crops', () => {
  const all = JSON.stringify({ experience, projects, panels, stripTiles });
  expect(all.match(/\/media\/(leena-docs\/|tiles\/leena-)[^"]*/g) ?? []).toEqual([]);
});
