import { RESUME_FIRST, STACK_FIRST } from '@/content/answers';
import { deflects, route } from '@/lib/router';
import companies from '../company-probe-dec9.json';
import table from '../ask-intents-dec8.json';

// Owner, Dec 8–9: evals, his stack and languages, résumé and education get the site's own answer; availability, pay,
// roles, Leena's internals and any other company still deflect. A row naming an answer must get it without the "I
// haven't written about that exactly" opener (a `landing` row names another item, and pins only that the new routes
// leave it there); `first` pins the owner's opening sentence; an answered row stays deflected with a job or
// availability ask on the end.

type Row = { q: string; group: string; key: string; deflect?: boolean; miss?: string; landing?: boolean; first?: 'stack' | 'python' | 'resume' };
const rows = table.rows as Row[];
const FIRST = { stack: STACK_FIRST, python: 'Handoff Graph is written in Python, with FalkorDB and MCP.', resume: RESUME_FIRST };

for (const row of rows)
  it(`${row.group}: ${row.q} → ${row.key}`, () => {
    const r = route(row.q);
    expect(r.answerKey).toBe(row.key);
    if (row.deflect) expect(deflects(row.q), 'the deflection rule fires').toBe(true);
    else expect(deflects(row.q), 'never the deflection rule').toBe(false);
    if (row.key !== 'human' && !row.landing) expect(r.kind, 'a real answer, not the related opener').not.toBe('related');
    if (row.first) expect(r.first).toBe(FIRST[row.first]);
  });

const TAILS = [', are you open to new roles?', ' for a role we are hiring for', ', what is your notice period', ' at leena, and what do they pay', ' at walmart'];
for (const row of rows.filter((x) => x.key !== 'human'))
  it(`${row.group}: ${row.q} stays deflected with an availability ask or a company on the end`, () => {
    for (const t of TAILS) expect(deflects(row.q.replace(/\?$/, '') + t), t).toBe(true);
  });

// Owner, Dec 9: another company, in any shape, typo or case, is the human's; the site's own names, tools, platforms
// and places are not.
for (const q of companies.deflect) it(`company: ${q} → the deflection rule`, () => expect(deflects(q)).toBe(true));
for (const q of companies.answer) it(`not a company: ${q} → never the deflection rule`, () => expect(deflects(q)).toBe(false));
