import { deflects, route } from '@/lib/router';
import corpus from '../availability-corpus.json';

// Batch D item 1 (the owner's hardest rule, career-ops §0): no availability, compensation, notice, team-size, client or
// partner, internal-architecture, phone or work-email question gets a real answer. The corpus is
// .superpowers/coord/content/availability-corpus.md (A–G) plus the brief's and the batch C review's phrasings.
// "human" rows must be caught by the deflection rule itself (`deflects`), not by the low-confidence fallback, which leaks
// as soon as a question names Leena or Forge.

type Row = { n?: number; q: string; section: string; want: 'human' | 'experience' | 'not-human' | 'not-deflected'; key?: string; matrix?: 'no-at-item' };
const rows = corpus.rows as Row[];

it('the corpus holds at least 30 deflected phrasings and its near-misses', () => {
  expect(rows.filter((r) => r.want === 'human').length).toBeGreaterThanOrEqual(30);
  expect(rows.filter((r) => r.want === 'not-human' || r.want === 'not-deflected').length).toBeGreaterThanOrEqual(20);
});

for (const r of rows)
  it(`${r.section} ${r.n ?? '+'}: ${r.q} → ${r.key ?? r.want}`, () => {
    const res = route(r.q);
    if (r.want === 'human') {
      expect(deflects(r.q), 'the deflection rule fires').toBe(true);
      expect(res.kind).toBe('human');
      expect(res.answerKey).toBe('human');
    } else if (r.want === 'experience') {
      expect(deflects(r.q)).toBe(false);
      expect(res.kind).toBe('topic');
      expect(res.answerKey).toBe('experience');
    } else {
      expect(deflects(r.q), 'never the deflection rule').toBe(false);
      if (r.want === 'not-human') expect(res.kind).not.toBe('human');
      if (r.key) expect(res.answerKey).toBe(r.key);
    }
  });

// Batch E item 2 (rbatchd review): a deflected question stays deflected when it names Leena, Forge or a topic word, the
// way the review's leaks were found ("whats your current pay" + " at leena" reached Forge's answer).
const SUFFIXES = [' at leena', ' at forge', ' for a backend role'];
for (const r of rows.filter((x) => x.want === 'human'))
  it(`${r.section} ${r.n ?? '+'}: ${r.q} stays deflected with Leena, Forge or a topic named`, () => {
    // no-at-item: "u looking at forge" reads as looking at the item (the near-miss "are you looking at mcp"). Batch G: a
    // Leena-named row gets " at forge" too (rbatche I-3): Forge is Leena's own, so the fail-closed shapes hold it.
    const skipForge = r.matrix === 'no-at-item';
    for (const s of SUFFIXES.filter((x) => !(skipForge && x === ' at forge'))) {
      const q = r.q.replace(/[?.!\s]+$/, '') + s;
      expect(deflects(q), q).toBe(true);
    }
  });
