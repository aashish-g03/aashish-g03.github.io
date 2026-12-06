// The hero's handwritten "scroll" cue as an outline (Task 26b, D2): the word from `site.hero.cue`, laid out in Mr Dafoe
// (src/app/fonts/mr-dafoe-latin.woff2) with the font's own shaping, written as one SVG path in a 1 em line box
// (line-height 1, the baseline where the browser puts it), so the page needs no web font for it.
// Run: node scripts/cue-glyphs.mjs  →  src/components/home/cue-glyphs.json
import fs from 'node:fs';
import * as fontkit from 'fontkit';

const site = fs.readFileSync('src/content/site.ts', 'utf8');
const word = /\bcue: '([^']+)'/.exec(site)?.[1];
if (!word) throw new Error('cue-glyphs: no `cue:` in src/content/site.ts');

const font = fontkit.openSync('src/app/fonts/mr-dafoe-latin.woff2');
const upm = font.unitsPerEm;
// The content area the browser uses (hhea, or OS/2 typo metrics when USE_TYPO_METRICS is set), centred in the 1 em line.
const os2 = font['OS/2'];
const typo = os2 && os2.fsSelection && os2.fsSelection.useTypoMetrics;
const asc = typo ? os2.typoAscender : font.ascent;
const desc = typo ? os2.typoDescender : font.descent; // negative
const base = (upm - (asc - desc)) / 2 + asc;

const run = font.layout(word);
const r = (n) => Math.round(n * 10) / 10;
let x = 0;
let d = '';
run.glyphs.forEach((g, i) => {
  const pos = run.positions[i];
  const ox = x + pos.xOffset;
  const oy = pos.yOffset;
  const P = (px, py) => `${r(ox + px)} ${r(base - (oy + py))}`;
  for (const c of g.path.commands) {
    const a = c.args;
    if (c.command === 'moveTo') d += `M${P(a[0], a[1])}`;
    else if (c.command === 'lineTo') d += `L${P(a[0], a[1])}`;
    else if (c.command === 'quadraticCurveTo') d += `Q${P(a[0], a[1])} ${P(a[2], a[3])}`;
    else if (c.command === 'bezierCurveTo') d += `C${P(a[0], a[1])} ${P(a[2], a[3])} ${P(a[4], a[5])}`;
    else if (c.command === 'closePath') d += 'Z';
  }
  x += pos.xAdvance;
});

const out = { word, upm, width: Math.round(x), d };
fs.writeFileSync('src/components/home/cue-glyphs.json', JSON.stringify(out) + '\n');
console.log(`cue-glyphs: "${word}" ${out.width}/${upm} em wide, ${d.length} chars of path (typo metrics: ${!!typo})`);
