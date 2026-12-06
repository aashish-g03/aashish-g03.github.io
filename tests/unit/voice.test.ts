import { site } from '@/content/site';
import { VOICE_EXEMPT, VOICE_FIELDS } from '@/content/voice';
import { contentUnits } from '@/content/text';
import { engineStrings } from '@/content/engine-strings';

/**
 * Items in a list: comma segments of three words or fewer (clauses are longer), plus one when the last
 * such segment is itself joined with "and" ("a, b, c and d" → 4).
 */
export function items(sentence: string) {
  const short = sentence.replace(/[.?!]$/, '').split(', ').filter((seg) => seg.trim().split(/\s+/).length <= 3);
  if (short.length < 2) return short.length;
  const last = short[short.length - 1];
  return short.length + (/ and /.test(last) && !last.startsWith('and ') ? 1 : 0);
}
const sentences = (s: string) => s.split(/(?<=[.?!])\s+/);

describe('list counting', () => {
  it('counts a four-item list', () => expect(items('We use a, b, c and d.')).toBe(4));
  it('counts a three-item list', () => expect(items('We use a, b and c.')).toBe(3));
  it('ignores clause commas', () => expect(items('In 2023 I co-founded Digisigns, a platform running on Android TV, Tizen and custom hardware.')).toBeLessThanOrEqual(3));
});

const exempt = new Set(VOICE_EXEMPT.map((e) => e.text));
const checked = VOICE_FIELDS.filter((f) => !exempt.has(f));

describe('voice rules (design-system note §10)', () => {
  it('has voice fields to check', () => expect(VOICE_FIELDS.length).toBeGreaterThan(100));
  it.each(checked)('"%s" has no colon followed by a list', (f) => {
    expect(f).not.toMatch(/:\s*[^.]*,[^.]*,/);
  });
  it.each(checked)('"%s" lists at most three things per sentence', (f) => {
    for (const s of sentences(f)) expect(items(s), s).toBeLessThanOrEqual(3);
  });
  it('keeps projects out of the hero and About', () => {
    const general = [site.hero.role, site.hero.proof, site.about].join(' ');
    expect(general).not.toMatch(/handoff|crewmate|spark|resume forge/i);
  });
  it('the list rules skip exactly the VOICE_EXEMPT texts', () => {
    for (const e of VOICE_EXEMPT) expect(VOICE_FIELDS, e.text).toContain(e.text);
  });
  it('every exemption still occurs verbatim in content', () => {
    const all = [...contentUnits().flatMap((u) => (u.kind === 'sentence' ? [u.text] : [])), ...engineStrings()].join('\n');
    for (const e of VOICE_EXEMPT) {
      expect(e.cite, e.text).not.toBe('');
      expect(all, e.text).toContain(e.text);
    }
  });
});
