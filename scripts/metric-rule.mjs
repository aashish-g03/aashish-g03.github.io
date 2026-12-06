// The metric rule (§8.5 "For R18"): a sentence that carries a metric's trigger must carry its canonical wording, and a
// figure or tile is checked whole, as {value, label}, never by its value alone.
import { wholeWord } from './word-boundary.mjs';

/** @typedef {{kind: 'sentence'; text: string} | {kind: 'tile'; value: string; label: string}} TextUnit */

export const METRICS = [
  { name: 'Matching', canonical: "85% agreement with recruiters' own picks, on a labelled set from the last 30 days of history", triggers: ['85%'] },
  { name: 'Screening time', canonical: 'recruiters reported spending about half the time screening by hand', triggers: ['half the time', '~½'] },
  { name: 'APIs', canonical: 'the key employee-sync endpoints got about 40% faster', triggers: ['40%'] },
  { name: 'Memory', canonical: "job servers' memory down about a quarter", triggers: ['a quarter', '~¼'] },
  { name: 'Infra cost', canonical: "about 15% off that service's infra cost (it served customer traffic and the sync jobs)", triggers: ['15%'] },
  { name: 'Form builder', canonical: "about 60% fewer setup errors, from solution consultants' feedback and fewer setup tickets", triggers: ['60%'] },
  { name: 'Digisigns', canonical: 'about 25% fewer dropped frames on low-spec devices', triggers: ['25%'] },
];

/** §8.5's five metric tiles, plus the two Experience figures mocked in XS (forms, digisigns) whose labels mirror §8.5. */
export const TILES = [
  { value: '85%', label: "agreement with recruiters' own picks, on a labelled set from the last 30 days of history" },
  { value: '~½', label: 'the time screening by hand, as recruiters reported it' },
  { value: '~40%', label: 'faster, on the key employee-sync endpoints' },
  { value: '~¼', label: 'less job-server memory, on queue workers' },
  { value: '~15%', label: "off that service's infra cost, on Lambda" },
  { value: '~60%', label: "fewer setup errors, from solution consultants' feedback and fewer setup tickets" },
  { value: '~25%', label: 'fewer dropped frames on low-spec devices' },
];

const TRIGGERS = METRICS.map((m) => ({ ...m, res: m.triggers.map((t) => wholeWord(t)) }));
const bare = (s) => s.toLowerCase().replace(/\.\s*$/, '').trim();

/** @param {TextUnit[]} units @returns {string[]} one line per violation */
export function metricViolations(units) {
  const out = [];
  for (const u of units) {
    if (u.kind === 'tile') {
      const whole = `${u.value} ${u.label}`;
      if (TRIGGERS.some((m) => m.res.some((re) => re.test(whole))) && !TILES.some((t) => t.value === u.value && t.label === u.label)) {
        out.push(`tile ${u.value} · ${u.label}: not one of the §8.5 tiles`);
      }
      continue;
    }
    const s = bare(u.text);
    for (const m of TRIGGERS) {
      if (m.res.some((re) => re.test(u.text)) && !s.includes(bare(m.canonical))) out.push(`${m.name}: "${u.text}"`);
    }
  }
  return out;
}
