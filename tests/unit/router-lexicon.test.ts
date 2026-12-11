import fs from 'node:fs';
import path from 'node:path';
import { brand, english } from '@/lib/router/english';
import { deflects } from '@/lib/router';
import BRANDS from '@/lib/router/lexicon-brands.json';
import LEXICON from '@/lib/router/lexicon.json';
import { packLexicon } from '@/lib/router/lexicon-pack';
import { ORG_WORDS } from '@/content/router-index';

// The closed-world rule's common-English list (owner, Dec 10). lexicon.json is packed from scripts/lexicon-source.txt by
// scripts/build-engine.mjs; these catch a stale pack, a pack that drops a word the router then refuses, and a company
// name that reaches the list.
const source = fs.readFileSync(path.join(__dirname, '../../scripts/lexicon-source.txt'), 'utf8').split('\n').filter(Boolean);

it('lexicon.json is the packed source list (run node scripts/build-engine.mjs to refresh)', () => {
  expect((LEXICON as { words: string }).words).toBe(packLexicon(source));
});

it('every word of the source list is English to the router (the pack drops only what the morphology recovers)', () => {
  expect(source.filter((w) => !english(w) && !brand(w))).toEqual([]);
});

it('no company name is English, in any inflection, and a question naming one is the human’s', () => {
  for (const w of [...(BRANDS as string[]), 'zomato', 'razorpay', 'sarvam', 'intercom', 'swiggy', 'zoho'])
    for (const f of [w, `${w}s`, `${w}ed`, `${w}ing`]) expect(english(f), f).toBe(false);
  // ORG_WORDS stay the company rule's (an English one, "apple", is English); his profiles' hosts stay slot-only.
  for (const w of [...(BRANDS as string[]), ...ORG_WORDS.filter((x) => !['github', 'linkedin', 'youtube', 'twitter'].includes(x))]) {
    if (ORG_WORDS.includes(w)) {
      expect(deflects(`what do you think about ${w} at forge`), w).toBe(true);
      continue;
    }
    expect(brand(w)).toBe(true);
    expect(deflects(`what do you think about ${w} at forge`), w).toBe(true);
  }
});

it('takes inflections and British spellings of a listed word, never a piece of an unknown one', () => {
  for (const w of ['hardest', 'newest', 'programming', 'evaluating', 'retries', 'stopped', 'favourite', 'realised', 'centre', 'travelled'])
    expect(english(w), w).toBe(true);
  for (const w of ['zomatoing', 'razorpays', 'freshworks', 'moveworks']) expect(english(w), w).toBe(false);
});
