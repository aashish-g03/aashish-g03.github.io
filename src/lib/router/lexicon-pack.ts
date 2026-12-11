// Build-time only (scripts/build-engine.mjs): packs scripts/lexicon-source.txt into src/lib/router/lexicon.json, the
// common-English list the router chunk ships. A word the morphology accepts from another kept word is dropped (books,
// harder), then the list is front-coded: each word is the length of the prefix it shares with the word before (0–9),
// then the rest ("0abandon3ility" is "abandon", "ability").
import { bases } from './english-morph';

export function packLexicon(source: string[]): string {
  const all = [...new Set(source)].sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
  const kept = new Set<string>();
  for (const w of all) if (!bases(w).some((b) => b !== w && kept.has(b))) kept.add(w);
  // Every source word stays accepted (a base kept for one word never hides another's).
  for (const w of all) if (!bases(w).some((b) => kept.has(b))) kept.add(w);
  let prev = '';
  let out = '';
  for (const w of [...kept].sort()) {
    let k = 0;
    while (k < 9 && k < w.length && k < prev.length && w[k] === prev[k]) k++;
    out += k + w.slice(k);
    prev = w;
  }
  return out;
}

export function unpackLexicon(packed: string): string[] {
  const out: string[] = [];
  let prev = '';
  for (const m of packed.matchAll(/(\d)([a-z]*)/g)) {
    prev = prev.slice(0, Number(m[1])) + m[2];
    out.push(prev);
  }
  return out;
}
