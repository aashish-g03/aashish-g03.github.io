// The `glyphs` chunk (§9.1.3): the signature glyph data and the reveal's code lines, as one lazily loaded module.
import data from '@/content/signature-glyphs.json';

/** One path command of a glyph outline, in y-up font units: ['M', x, y], ['L', x, y], ['Q', cx, cy, x, y], ['Z']. */
export type GlyphCmd = (string | number)[];

export type Glyphs = {
  /** One outline per glyph (§7.1; the placeholder "Aashish" in Mr Dafoe until the owner's signature replaces it, Q1). */
  glyphs: GlyphCmd[][];
  /** The reveal layer's code, verbatim (§7.1). */
  code: readonly string[];
  /** The index of the first line of the second snippet: on desktop the reveal leaves one empty row before it. */
  codeBreak?: number;
};

/**
 * Real lines, verbatim (`chat-reveal.js:7`; the sources are in `docs/superpowers/mockup-v3/code-lines.json`):
 * crewmate `plugins/crewmate/lib/lock.mjs:36,39` (the lock claim: the link fails with EEXIST if held) and handoff-graph
 * `src/handoff_graph/router.py` AREAS_AT (the "as of $t" filter). A long line is broken at a clause, never reworded.
 */
export const CODE: readonly string[] = [
  'fs.linkSync(tmp, p);',
  "if (err.code === 'EEXIST')",
  '  return false;',
  'WHERE l.added_at <= $t',
  '  AND l.removed_at > $t',
];

/** crewmate's lines first, then handoff-graph's from `CODE[3]`. */
const glyphs: Glyphs = { glyphs: data.glyphs as GlyphCmd[][], code: CODE, codeBreak: 3 };

export default glyphs;
export { glyphs };
