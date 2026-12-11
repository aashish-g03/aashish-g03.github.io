// The forms of a word the common-English list accepts (owner, Dec 10): the word itself, its British spelling read as the
// American one, and its inflections taken off (-s/-es/-ies, -ed/-ied, -ing, -er/-ier, -est/-iest, with a doubled
// consonant or a dropped "e"). Inflections only: never -ly, -ness, -ful or a prefix, so an unknown name never reaches
// a listed word by losing a piece. Shared by the router (english.ts) and the build's list reduction (build-engine.mjs),
// so a word the build drops as an inflection of another is always accepted at run time.

/** British spellings, read as the American (favourite → favorite, realise → realize, centre → center). */
function american(w: string): string[] {
  const out = [w];
  const sub = (re: RegExp, to: string) => {
    const v = w.replace(re, to);
    if (v !== w) out.push(v);
  };
  sub(/(?<=[a-z]{2})our(?=(s|ed|ing|ite|ites|er|ers|able)?$)/, 'or');
  sub(/(?<=[a-z]{3})is(?=(e|es|ed|ing|ation|ations)$)/, 'iz');
  sub(/(?<=[a-z]{2})tre(?=s?$)/, 'ter');
  sub(/(?<=[a-z]{2})ence(?=s?$)/, 'ense');
  sub(/(?<=[a-z]{2})ogue(?=s?$)/, 'og');
  sub(/(?<=[a-z]{2})ll(?=(ed|ing|er|ers)$)/, 'l');
  return out;
}

const Y = /(ies|ied|ier|iers|iest)$/;

/** Every base the word may be an inflection of, the word first. */
export function bases(w: string): string[] {
  const out = new Set<string>();
  for (const v of american(w)) {
    out.add(v);
    const y = v.match(Y);
    if (y && v.length - y[0].length >= 2) out.add(v.slice(0, -y[0].length) + 'y');
    for (const suf of ['s', 'es', 'ed', 'ing', 'ings', 'er', 'ers', 'est']) {
      if (!v.endsWith(suf)) continue;
      const b = v.slice(0, -suf.length);
      if (b.length < 2) continue;
      out.add(b);
      if (suf !== 's') out.add(b + 'e');
      if (b.length >= 3 && b[b.length - 1] === b[b.length - 2] && !/[aeiou]/.test(b[b.length - 1])) out.add(b.slice(0, -1));
    }
  }
  return [...out];
}
