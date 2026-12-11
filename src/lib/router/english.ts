// The common-English list (owner, Dec 10: the compact-lexicon closed-world rule). A question with a word that is neither
// the site's own, a stop or question word, a number, nor common English is the human's: that is how a company the site
// never names is caught wherever it stands ("what do you think about Sarvam AI", "have u applied to razorpay").
// lexicon.json is generated (scripts/lexicon-source.py → scripts/lexicon-source.txt → scripts/build-engine.mjs);
// lexicon-brands.json lists the company names that are also English words, which are never English here.
import { bases } from './english-morph';
import BRANDS from './lexicon-brands.json';
import LEXICON from './lexicon.json';
import { unpackLexicon } from './lexicon-pack';

/**
 * Words a visitor types that the dictionary lacks: Hinglish function words (owner, Dec 10), spoken contractions without
 * their apostrophe, irregular forms and the everyday words of today a 1934 dictionary never had.
 */
export const ENGLISH_EXTRA = [
  // Hinglish.
  'hai', 'hain', 'kya', 'kaise', 'kitna', 'kitne', 'mein', 'ke', 'ka', 'ki', 'saath', 'se', 'ko', 'tum', 'aap', 'kiya', 'kaha', 'tumne', 'aapne',
  'tumhara', 'aapka', 'banaya',
  // Contractions, apostrophe dropped.
  'im', 'ive', 'youre', 'youve', 'youd', 'youll', 'hes', 'shes', 'theyre', 'theyve', 'weve', 'isnt', 'arent', 'wasnt', 'werent', 'hasnt',
  'havent', 'hadnt', 'doesnt', 'didnt', 'dont', 'wont', 'cant', 'couldnt', 'wouldnt', 'shouldnt', 'whats', 'thats', 'theres', 'heres',
  'wheres', 'whos', 'hows', 'lets',
  // Irregular forms and today's words.
  'has', 'became', 'began', 'held', 'paid', 'feet', 'ok', 'okay', 'gonna', 'wanna', 'gotta', 'etc', 'vs', 'online', 'website', 'internet',
  'email', 'app', 'apps', 'blog', 'download', 'database', 'dataset', 'codebase', 'retry', 'latency', 'flaky', 'diff', 'npm', 'laptop',
  'startup', 'timeline', 'podcast', 'demo', 'intro', 'offline', 'screenshot', 'workflow', 'cofound', 'cofounded', 'cofounder', 'headcount',
  'buffer', 'gapless', 'lang', 'langs',
];

let lexicon: Set<string> | null = null;
let brands: Set<string> | null = null;

/** A company or product name that is also an English word ("notion", "slack", "yellow"), in any inflection. */
export function brand(w: string): boolean {
  if (!brands) brands = new Set(BRANDS as string[]);
  const deny = brands;
  return bases(w).some((b) => deny.has(b));
}

/** A common English word, in any inflection the morphology takes off; never a brand word. */
export function english(w: string): boolean {
  if (!lexicon) lexicon = new Set([...unpackLexicon((LEXICON as { words: string }).words), ...ENGLISH_EXTRA]);
  const lex = lexicon;
  return !brand(w) && bases(w).some((b) => lex.has(b));
}
