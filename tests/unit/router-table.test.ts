import { answers } from '@/content/answers';
import { contactUnit } from '@/content/contact-unit';
import { plain } from '@/content/text';
import { projects } from '@/content/work';
import { destination, route, type RouteResult } from '@/lib/router';
import table from '../router-table.json';

// R11 (§11.3): the router table. A row's expectation changes only with the lead's written approval.

type Row = { q: string; want: string; kind?: string | string[]; first?: string; notFirst?: string[]; contains?: string; answerKey?: string };
const rows = table.rows as Row[];

const want = (r: RouteResult) => (r.kind === 'human' ? 'human' : r.item ? `${r.topic}/${r.item}` : String(r.topic));
const replyText = (r: RouteResult) => [r.first ?? '', plain(answers[r.answerKey].text)].join(' ');

for (const row of rows)
  it(`routes: ${row.q}`, () => {
    const r = route(row.q);
    expect(want(r)).toBe(row.want);
    if (row.kind) expect(([] as string[]).concat(row.kind)).toContain(r.kind);
    if (row.first) expect(r.first ?? '', 'first').toMatch(new RegExp(`^${row.first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    for (const w of row.notFirst ?? []) expect((r.first ?? '').startsWith(w), `not "${w}"`).toBe(false);
    if (row.contains) expect(replyText(r)).toContain(row.contains);
    if (row.answerKey) expect(r.answerKey).toBe(row.answerKey);
  });

it('sends at least 3 vague or off-topic rows to the human', () =>
  expect(rows.filter((r) => r.want === 'human').length).toBeGreaterThanOrEqual(3));

it('a yes/no question on a keyword alone never opens Yes', () => {
  for (const q of ['Can Gemini cook dinner?', 'Does spark have zero tests?', 'Does crewmate require a daemon?'])
    expect(route(q).first ?? '').not.toMatch(/^(Yes|No)\b/);
});

it('sends each route result to its §4.4 destination', () => {
  const cases: [string, string][] = [
    ['tell me more about crewmate', '/projects/'],
    ['What have you built?', '/projects/'],
    ['tell me more about Leena work log', '/experience/#streaming'],
    ['what was the debugging agent', '/experience/#debugging'],
    ['Where do you work?', '/experience/#forge'],
    ['Have you written about any of it?', '/#writing'],
    ["Anything you've won?", '/#awards'],
    ['Who are you, outside the work?', '/#about'],
    ['hi', '/#intro'],
    ['can I hire you?', '/contact/'],
    ["What's the weather in Delhi?", '/contact/'],
  ];
  for (const [q, d] of cases) expect(destination(route(q)), q).toBe(d);
});

// Batch F item 3 (owner, Dec 6): a starter is a question the site answers; "can I hire you?" only ever got the human
// hand-off (the no-availability rule), so it is no longer one. Typed, it still deflects (availability corpus).
it('every starter (the PLATE keys, SUGGEST) gets a real answer, never the human hand-off', () => {
  for (const q of contactUnit.starters) expect(route(q).kind, q).not.toBe('human');
});

it('names the item it routed to, for the trace line', () => {
  expect(route('tell me more about crewmate').name).toBe('crewmate');
  expect(route('Where do you work?').name).toBeNull();
});

it('a single tech word routes to the project whose own stack line names it (rating round 3)', () => {
  const r = route('python');
  expect(r.kind).not.toBe('human');
  expect(projects.find((p) => p.slug === r.item)?.stack ?? '').toMatch(/\bPython\b/);
});

it('a stack entry asked alone routes to its project; a stack word inside an everyday question does not (Task 47 I1)', () => {
  expect(route('next.js').item).toBe('resume-forge');
  expect(route('node.js').item).toBe('crewmate');
  expect(route("what's next?").kind).toBe('human');
  expect(route('your code').kind).toBe('human');
});

// The owner's personal answers (owner-personal-answers.md FINAL, Dec 4): "why Leena" and "what drives you" reach their own
// answers; availability questions and his own team's size stay with the human hand-off (the no-availability rule), and
// near-misses that merely share words never reach the new keys.
it('a why-Leena or what-drives-you question reaches its own answer, on Home (owner, Dec 4)', () => {
  const cases: [string, string][] = [
    ['why leena?', 'why-leena'],
    ['Why Leena AI?', 'why-leena'],
    ['why did you join leena?', 'why-leena'],
    ['why did you choose Leena', 'why-leena'],
    ['what brought you to leena?', 'why-leena'],
    ['what drives you?', 'drive'],
    ['what motivates you?', 'drive'],
    ['what energises you?', 'drive'],
    ['what energizes you', 'drive'],
  ];
  for (const [q, key] of cases) {
    const r = route(q);
    expect(r.answerKey, q).toBe(key);
    expect(r.kind, q).toBe('topic');
    expect(destination(r), q).toBe('/#about');
  }
});

it('availability questions and "how big is your team" stay with the human; near-misses never reach the new keys', () => {
  for (const q of ['are you open to roles?', 'are you open to new roles', "what's next?", 'what is next for you', "what's your notice period?", 'notice period', 'are you looking', 'how big is your team?'])
    expect(route(q).kind, q).toBe('human');
  for (const q of ['why are you leaving leena', 'what are you looking for', 'what drives your routing', 'what keeps you going', 'what motivates you to leave Leena?', 'what drives you to look for a new role?', 'why leena and not somewhere else, are you looking?'])
    expect(['why-leena', 'drive'], q).not.toContain(route(q).answerKey);
});

// Batch C 0(a) (coord Dec 5, the owner's career-ops rule): every availability question is the human hand-off, never the
// experience topic that "job"/"role" fold onto.
it('an availability question is the human hand-off, never the experience answer (batch C 0a)', () => {
  for (const q of [
    'Are you looking for a job?',
    'are you looking for a new job',
    'are you looking for a new role?',
    'are you looking for opportunities',
    'are you looking for new opportunities?',
    'are you job hunting?',
    'would you switch?',
    'would you switch jobs',
    'are you open to offers?',
    'what are you looking for in a role?',
  ])
    expect(route(q).kind, q).toBe('human');
  // Near-misses that only share words keep their own routes.
  expect(route('Where do you work?').topic).toBe('experience');
  expect(route('tell me about your role at Leena').topic).toBe('experience');
});

// Batch C 0(b): Leena's size reaches the experience answer that holds "Leena AI is about 300 people."; his own team's
// size stays with the human.
it("a company-size question reaches the experience answer with Leena's size (batch C 0b)", () => {
  for (const q of ['how big is Leena?', 'how big is leena ai', 'how many people at Leena?', 'how many people work at Leena', "Leena's size?", 'what is the size of Leena'])
    expect(route(q).answerKey, q).toBe('experience');
  for (const q of ['how big is your team?', 'how big is your team at leena?', 'how many people are on your team']) expect(route(q).kind, q).toBe('human');
});

// Batch C 0(c): a personal answer matched its exact phrase, so its disclosure says no score lead it did not use. Its
// answer's key is never text (owner, bffix item 9): the disclosure's line is its agent line, "router → aashish".
it("a personal answer's disclosure says its agent line, never its key nor a score lead (batch C 0c, bffix item 9)", async () => {
  const { fromRoute } = await import('@/engine/ask-turn');
  const { TEMPLATES } = await import('@/content/templates');
  for (const [q, key] of [['why leena?', 'why-leena'], ['what drives you?', 'drive']] as const) {
    const a = fromRoute(route(q));
    expect(a.key, q).toBe(key);
    expect([a.line, a.why], q).toEqual([TEMPLATES.agent('aashish'), TEMPLATES.agent('aashish')]);
  }
});

// Batch C, added after the cuts review (rcuts-review.md): more availability phrasings are the human's, and a home
// answer that is none of About's goes to the Intro (§4.4's table: only the about, why-leena and drive answers go to /#about).
it('more availability phrasings go to the human (rcuts review)', () => {
  for (const q of ['would you consider a new role?', 'would you consider a new job', 'how big is your team at leena?', 'why are you leaving leena', 'why are you leaving Leena?', 'are you leaving leena?'])
    expect(route(q).kind, q).toBe('human');
});

it("off Home, only About's answers go to /#about; any other home answer goes to the Intro (rcuts review M2)", () => {
  const hi = route('hi');
  expect(destination(hi)).toBe('/#intro');
  for (const k of ['about', 'why-leena', 'drive'] as const) expect(destination({ ...hi, answerKey: k }), k).toBe('/#about');
  expect(destination({ ...hi, answerKey: 'writing' }), 'a home answer that is not About').toBe('/#intro');
});
