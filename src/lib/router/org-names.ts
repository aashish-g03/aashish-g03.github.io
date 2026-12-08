// The site's own names (owner, Dec 9: the company rule's allow-set is derived from the content, never hand-written).
// Build-time only, with vocab-source.ts: scripts/build-engine.mjs writes the result into vocab.json.
import * as about from '@/content/about';
import * as aboutThis from '@/content/about-this';
import * as answers from '@/content/answers';
import * as awards from '@/content/awards';
import * as conversation from '@/content/conversation';
import { engineStrings } from '@/content/engine-strings';
import * as experience from '@/content/experience';
import * as panelActs from '@/content/panel-acts';
import { ORG_WORDS } from '@/content/router-index';
import * as seo from '@/content/seo';
import * as site from '@/content/site';
import * as voice from '@/content/voice';
import * as work from '@/content/work';
import * as writing from '@/content/writing';
import { normalise, words } from './tokens';

/** Every string the content modules export, however deep (functions and regexes are not content). */
export function contentStrings(): string[] {
  const out: string[] = [...engineStrings()];
  const seen = new Set<unknown>();
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v);
    else if (v && typeof v === 'object' && !(v instanceof RegExp) && !seen.has(v)) {
      seen.add(v);
      for (const x of Object.values(v)) walk(x);
    }
  };
  for (const m of [about, aboutThis, answers, awards, conversation, experience, panelActs, seo, site, work, writing, voice]) walk(m);
  // The content seo.ts builds (llms.txt, each project's structured data).
  walk([seo.llmsTxt(), work.projects.map((p) => seo.projectLd(p))]);
  return out;
}

/** A name's token: capitalised, mixed case or with a digit ("Leena", "FalkorDB", "A2A"). */
const NAME = /^([A-Z]|[a-z]+[A-Z]|[A-Za-z]*\d)/;

/**
 * The names in a string: each run of name tokens, where a lowercase token between two names counts ("IBM watsonx
 * Orchestrate"), with a possessive dropped ("Google's Antigravity CLI" is "Google Antigravity CLI").
 */
export function nameRuns(s: string): string[][] {
  const ms = [...s.replace(/['’]s\b/g, '').matchAll(/[A-Za-z0-9](?:[A-Za-z0-9-]|\.(?=[A-Za-z0-9]))*/g)];
  const runs: string[][] = [];
  let run: string[] = [];
  const close = () => {
    if (run.length) runs.push(run);
    run = [];
  };
  ms.forEach((m, i) => {
    const t = m[0];
    const prev = ms[i - 1];
    // A run is names one space apart: a comma, a full stop or a dash between two words ends it.
    if (prev && s.replace(/['’]s\b/g, '').slice(prev.index! + prev[0].length, m.index) !== ' ') close();
    const next = ms[i + 1];
    const between = run.length > 0 && /^[a-z]+$/.test(t) && !!next && NAME.test(next[0]);
    if (NAME.test(t) || between) run.push(t);
    else close();
  });
  close();
  return runs;
}

/**
 * `names`: every word of every name the content uses, except ORG_WORDS (companies it names only as a vendor or a data
 * source). `phrases`: each run of names that opens with one of ORG_WORDS, two words or more of it, as the site names
 * it ("microsoft copilot studio", "sap joule", "aws lambda"), so a question naming the platform is not naming the company.
 */
export function orgNames(): { names: string[]; phrases: string[] } {
  const names = new Set<string>();
  const phrases = new Set<string>();
  for (const s of contentStrings())
    for (const run of nameRuns(s)) {
      const ws = run.flatMap((t) => words(normalise(t)));
      for (const w of ws) if (!ORG_WORDS.includes(w)) names.add(w);
      if (ORG_WORDS.includes(ws[0])) for (let k = 2; k <= ws.length; k++) phrases.add(ws.slice(0, k).join(' '));
    }
  return { names: [...names].sort(), phrases: [...phrases].sort() };
}
