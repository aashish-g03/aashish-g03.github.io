// The one whole-word rule for wording checks. `\b` is never used for a term: it fails at terms that start or end
// with "/", "%" or ".". A term matches when no letter, digit or underscore touches either end.
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** @param {string} term */
export function wholeWord(term) {
  return new RegExp('(?<![\\p{L}\\p{N}_])' + escape(term) + '(?![\\p{L}\\p{N}_])', 'iu');
}
