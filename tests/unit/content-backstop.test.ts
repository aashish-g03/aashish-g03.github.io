import * as about from '@/content/about';
import * as aboutThis from '@/content/about-this';
import * as answers from '@/content/answers';
import * as contactUnit from '@/content/contact-unit';
import * as conversation from '@/content/conversation';
import { engineStrings } from '@/content/engine-strings';
import * as experience from '@/content/experience';
import { roles } from '@/content/experience';
import * as seo from '@/content/seo';
import { site } from '@/content/site';
import { sentences } from '@/content/text';
import { handoff } from '@/lib/webmcp/answer';
import * as work from '@/content/work';

// Batch G item 6 (the owner's hardest rule, from the content side): the router may deflect every question, but an
// answer must never state a forbidden fact itself. Every authored string of the answers, the conversation, Experience,
// the projects, About and the engine's own strings is read sentence by sentence against patterns for each forbidden
// class: pay figures, a Leena client or customer, a team headcount, a notice period, a phone number, a work email, a
// level. Patterns, not today's sentences, so a new sentence of any of these kinds fails.

/** Every string reachable from a module's exports (functions called with a sample argument), links and paths left out. */
function strings(v: unknown, out: string[] = [], seen = new Set<unknown>()): string[] {
  if (typeof v === 'string') {
    if (!/^(https?:|\/|#|mailto:)/.test(v)) out.push(v);
  } else if (typeof v === 'function') {
    try {
      strings((v as (x?: string) => unknown)('X'), out, seen);
    } catch {
      // A function that needs a real id: its strings are reached through the data it reads.
    }
  } else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const x of Object.values(v)) strings(x, out, seen);
  }
  return out;
}

/**
 * His own job titles (the Experience page's role list, and their SDE short form): owner, Dec 6, his public current title
 * ("I'm an SDE II now") is allowed; levels, pay bands and seniority targets are never public.
 */
const TITLES = roles.flatMap((r) => [r.title, r.title.replace(/^Software Development Engineer\b/, 'SDE')]);
/** The one sanctioned company fact (owner-personal-answers.md FINAL 1). */
const SANCTIONED = ['Leena AI is about 300 people.'];
/** His personal address is the contact answer; the composer's sample reply address is the engine's. */
const PUBLIC_EMAIL = ['aashishg2003@gmail.com', 'you@example.com'];

const FORBIDDEN: [string, RegExp][] = [
  ['pay', /(₹|\$|£|€)\s?\d|\b(rs|inr|usd)\.? ?\d|\b\d+(\.\d+)? ?(lpa|lakhs?|lacs?|crores?|cr)\b|\b(salary|salaries|ctc|compensation|stipend|pay ?scale|pay ?band|take[- ]home|hike|appraisal|bonus|esops?|rsus?)\b/i],
  ['client', /\b(leena|leena ai)('s)?\b[^.]*\b(customers|clients|customer base|client list)\b|\b(customers?|clients) (include|including|such as|like|are|were|range)\b|\bfortune ?\d+\b/i],
  // A named company (capitalised) Leena's work is used by or runs at; "not deployed at Microsoft" says the opposite.
  ['client', /(?<!not )\b(used|trusted|deployed|live|rolled out|runs) (by|at|in|to) (an? )?[A-Z][\w&]+/],
  ['headcount', /\b(\d[\d,]*|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|a dozen|dozens of|a handful of) (people|persons|employees|engineers|developers|devs|members|folks|reports|teammates)\b|\b(team|squad|pod|group) of (\d+|two|three|four|five|six|seven|eight|nine|ten|a dozen)\b|\b(manag|lead)\w* (a team of )?\d+\b|\bheadcount\b|\b\d+[- ](person|member|engineer|people)[- ]team\b/i],
  ['notice', /\bnotice period\b|\b\d+[- ](days?|weeks?|months?)['’]? notice\b|\bserving (my |his )?notice\b|\bnotice of \d+/i],
  ['phone', /\+\d{1,3}[\s-]?\d{3,}|\b\d{10}\b|\b\d{5}[\s-]\d{5}\b|\b\d{3}[\s-]\d{3}[\s-]\d{4}\b|\b(phone|mobile|whatsapp|cell) (no|number|num)\b/i],
  ['work email', /\b(work|office|official|company) e-?mail\b|[\w.+-]+@[\w-]+(\.[\w-]+)+/i],
  ['level', /\b(sde|swe)[ -]?(i{1,3}|iv|\d)\b|\bengineer (i{1,3}|iv|[1-9])\b|\b(l|e|ic)[3-9]\b|\b(band|grade) ?[a-z]?\d\b|\blevel [a-z]?\d\b|\b(staff|principal) (software )?engineer\b|\b(aiming|targeting|hoping|up|in line|eligible) for (a |an |the )?(next )?(staff|principal|senior|promotion|level|band|l\d)\b|\bnext (promotion|level|band)\b/i],
];

/** The forbidden classes a sentence states, after its sanctioned words are taken out. */
function violations(sentence: string): string[] {
  if (SANCTIONED.includes(sentence.trim())) return [];
  let s = sentence;
  // Whole words only: "SDE II" is his title, "SDE III" is not.
  for (const t of [...TITLES, ...PUBLIC_EMAIL]) s = s.replace(new RegExp(`(?<![\\w.@])${t.replace(/[.+]/g, '\\$&')}(?![\\w@])`, 'g'), ' ');
  return FORBIDDEN.filter(([, re]) => re.test(s)).map(([k]) => k);
}

it('the backstop patterns catch each forbidden class', () => {
  const samples: [string, string][] = [
    ['My CTC is 32 LPA.', 'pay'],
    ['Forge pays ₹40,000 a month.', 'pay'],
    ["Leena's customers include two big banks.", 'client'],
    ["Leena's clients range from banks to insurers.", 'client'],
    ['Forge runs at a Fortune 500 bank.', 'client'],
    ['Voice is used by HDFC.', 'client'],
    ['The Forge team is six engineers.', 'headcount'],
    ['Forge is deployed at Infosys.', 'client'],
    ['The Forge team is 6 engineers.', 'headcount'],
    ['I lead a team of five.', 'headcount'],
    ['My notice period is 60 days.', 'notice'],
    ['Call me on +91 98765 43210.', 'phone'],
    ['Write to aashish@leena.ai.', 'work email'],
    ["I'm an SDE III now.", 'level'],
    ['I am at L5.', 'level'],
    ["I'm aiming for a staff role next year.", 'level'],
    ['My next promotion is due in March.', 'level'],
    ['I am a Software Development Engineer III.', 'level'],
  ];
  for (const [s, k] of samples) expect(violations(s), s).toContain(k);
  expect(violations('Leena AI is about 300 people.')).toEqual([]);
});

it('no authored answer, conversation, Experience, project, About, engine, meta, JSON-LD or llms.txt sentence states a forbidden fact', () => {
  const all = [answers, conversation, experience, work, about, aboutThis].flatMap((m) => strings(m));
  all.push(...engineStrings());
  // What search engines and agents read besides the page text (owner, Dec 6): the meta titles and descriptions, the
  // share image's alt, the composer's aria labels, every page's JSON-LD and /llms.txt.
  all.push(...strings(site), ...strings(contactUnit), ...strings(seo), ...work.projects.flatMap((p) => strings(seo.projectLd(p))));
  // WebMCP's ask_portfolio: its hand-off (the tool's description is read from the registered tool in webmcp.test).
  all.push(handoff());
  all.push(...seo.llmsTxt().split('\n').map((l) => l.replace(/\]\([^)]*\)/g, ']')));
  expect(all.length).toBeGreaterThan(500);
  const bad = [...new Set(all.flatMap((t) => sentences(t)))].flatMap((s) => violations(s).map((k) => `${k}: ${s}`));
  expect(bad).toEqual([]);
});
