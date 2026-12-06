import { ABOUT_PLACE, PLACES, STOP, SYN } from '@/content/router-index';

const stop = new Set(STOP);
const places = new Set(PLACES);

/**
 * Lowercased, accents folded (résumé → resume), a possessive 's dropped (crewmate's → crewmate), apostrophes removed,
 * non-alphanumerics to single spaces, trimmed (so a trailing "?" is dropped).
 */
export function normalise(q: string): string {
  return q
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** The raw words of a normalised question, in order. */
export const words = (n: string): string[] => (n ? n.split(' ') : []);

/**
 * Content tokens: stop words removed, then SYN folds a visitor's words onto the descriptions' words. Place words
 * (delhi, ncr, gurugram) fold to `aashish` only in a question about where he is based; otherwise they are dropped.
 */
export function tokens(q: string): string[] {
  const n = normalise(q);
  const aboutPlace = ABOUT_PLACE.test(n);
  // "where are you based?" is a question about him even with no place word in it.
  const out: string[] = aboutPlace ? ['aashish'] : [];
  for (const w of words(n)) {
    if (stop.has(w)) continue;
    if (places.has(w)) {
      if (aboutPlace) out.push('aashish');
      continue;
    }
    out.push(SYN[w] ?? w);
  }
  return out;
}

/** A light stem so "decides" meets "decide" and "issues" meets "issue". */
export const stem = (w: string): string => (w.length > 4 ? w.replace(/(ies|es|s|ed|ing|e)$/, '') : w);
