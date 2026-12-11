// Exports the media the v3 pages use (§8.10) from the frozen mockup's media/ to public/media/: each image as WebP at
// 1× (≤ 800 px wide) and @2x (≤ 1600 px wide); the crewmate GIFs copied as they are, with their poster stills and a
// last-frame still taken from the trimmed copy (the pause control's frame). Tools: sips and cwebp (Homebrew), ffmpeg for the last frames.
// No whole-page screenshots; never debugging-console.png.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const SRC = 'docs/superpowers/mockup-v3/media';
const OUT = 'public/media';

const IMAGES = [
  // U108 (Dec 9): the Handoff demo's result, uncut. Captured from the live demo's own recorded answer (2026-10-18), its
  // result card reflowed by the browser at a narrower width instead of cropping the 1192 px screenshot: the list at a
  // 392 px viewport (from "Route to @connor4312" to the @hediet row), the 16:10 one at 640 px (to the @mrleemurray row,
  // padded to exactly 16:10 with its own ground colour). Every % and issue number shows; rows render ~16 px.
  'handoff-route-list.png',
  'handoff-route-16x10.png',
  'handoff-route.jpg',
  'handoff-video-16x10.webp',
  'handoff-cover.webp',
  'crewmate-architecture.png',
  'crewmate-lock-race.png',
  'crewmate-ask-poster.webp',
  'crewmate-critique-brief-poster.webp',
  'forge-launch-16x10.webp',
  'forge-launch.jpg',
  'hackerrank-orchestrate-cert.webp',
  'award-football-thumb.webp',
  'award-football-trophy.webp',
  // Straightened from the desk photo by scripts/warp-award.py (award-photo-brief.md); was a tilted crop, -cert.webp.
  'award-customer-obsessed-straight.png',
];
/** The projects list's face thumbnails (§7.13.2): shown at 96–120 px, exported at 240 px (2× the widest) as `<name>-thumb.webp`. */
const THUMBS = ['crewmate-critique-brief-poster.webp'];
const THUMB_W = 240;
const GIFS = ['crewmate-critique-brief', 'crewmate-ask'];
const COPY = ['plate-sand-fine.png']; // the composer's grain tile: kept as PNG (multiply blend, 64 px)
/**
 * Crops of a source picture, exported at the source's own pixels as the 1× and @2x pair (U73 k). [x, y, width, height]
 * in source pixels. (Home's handoff panel crop of the demo screenshot, "norm636", was replaced in U108 by the uncut
 * capture in IMAGES.)
 */
const CROPS = [
  // The football award's phone thumbnail (A2b, uiux; F1, coord, batch D): the final's words, from the original photo, so
  // its cover fit keeps "Leena United", "AISensy United", "1 0" and "FULL TIME" whole (only the crests are clipped). It
  // starts just under the monitor's black bezel (the crowd's top row), so none of the bezel shows. One size (batch D,
  // rbatchc M-4): the crop is already the source's own pixels (498 px for a 128 px slot, ~3.9×), so an @2x would be the
  // same file twice.
  { src: 'award-cand/fc5.jpg', out: 'award-football-phone', rect: [357, 402, 498, 1018], one: true },
];

/**
 * Width variants for images shown far smaller than their 1× file (PageSpeed, Dec 6): `<name>-<w>w.webp`, resampled from
 * the exported file in public/media (the largest of the pair), never upscaled. `Img` adds every variant the widths map
 * lists to a width-descriptor srcset, so with `sizes` a slot takes the smallest file that covers it. Widths are the
 * slot's 2× and 3× (DPR 1.75 picks the 2×): the award cards' 232 px desktop and 128 px phone slots, the phone crop's
 * 128 px column, and the crewmate poster's 112 × 63 card thumbnail (object-fit cover: 134 px of the 2.13:1 poster).
 */
const SIZED = [
  { file: 'award-football-phone.webp', widths: [256, 384] },
  { file: 'hackerrank-orchestrate-cert.webp', widths: [256, 384, 464] },
  { file: 'award-football-thumb.webp', widths: [256, 384, 464] },
  { file: 'award-customer-obsessed-straight.webp', widths: [256, 384, 464] },
  { file: 'crewmate-critique-brief-poster.webp', widths: [268, 402] },
];

/** The true pixel width of every exported WebP, for `Img`'s width-descriptor srcset (§3.2). Keys are /media/ paths. */
const WIDTHS = 'src/components/media/widths.json';

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
const width = (file) => Number(/pixelWidth: (\d+)/.exec(execFileSync('sips', ['-g', 'pixelWidth', file]).toString())[1]);

function writeWidths() {
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
  const map = Object.fromEntries(
    walk(OUT)
      .filter((f) => f.endsWith('.webp'))
      .sort()
      .map((f) => ['/media/' + f.slice(OUT.length + 1), width(f)]),
  );
  writeFileSync(WIDTHS, JSON.stringify(map, null, 2) + '\n');
  console.log(`media: widths for ${Object.keys(map).length} WebP files in ${WIDTHS}`);
}

// `--widths`: only rewrite the widths map from public/media (no re-export).
if (process.argv.includes('--widths')) {
  writeWidths();
  process.exit(0);
}

const tmp = mkdtempSync(join(tmpdir(), 'v3-media-'));
const thumbs = () => {
  for (const f of THUMBS) webp(join(SRC, f), join(OUT, f.replace(/\.(webp|png|jpe?g)$/i, '-thumb.webp')), THUMB_W);
};

/** Each crop as `<out>.webp` and `<out>@2x.webp` (only the 1× when `one`) at the source's pixels (sips crops from the centre, so offset first). */
const crops = () => {
  for (const c of CROPS) {
    const [x, y, w, h] = c.rect;
    const png = join(tmp, 'crop.png');
    run('sips', ['-s', 'format', 'png', join(SRC, c.src), '--out', png]);
    run('sips', ['--cropOffset', String(y), String(x), '--cropToHeightWidth', String(h), String(w), png]);
    mkdirSync(OUT, { recursive: true });
    for (const f of c.one ? [`${c.out}.webp`] : [`${c.out}.webp`, `${c.out}@2x.webp`]) run('cwebp', ['-quiet', '-q', '86', '-m', '6', png, '-o', join(OUT, f)]);
  }
};

/** Each SIZED file's width variants, from its own exported pixels (dwebp → PNG → sips → cwebp, as the rest). */
const sized = () => {
  for (const { file, widths } of SIZED) {
    const src = join(OUT, file);
    const x2 = src.replace(/\.webp$/, '@2x.webp');
    const from = existsSync(x2) && width(x2) > width(src) ? x2 : src;
    const png = join(tmp, 'sized.png');
    for (const w of widths) {
      run('dwebp', ['-quiet', from, '-o', png]);
      if (width(png) <= w) continue;
      run('sips', ['--resampleWidth', String(w), png]);
      run('cwebp', ['-quiet', '-q', '80', '-m', '6', png, '-o', src.replace(/\.webp$/, `-${w}w.webp`)]);
    }
  }
};

// `--crops`: only the crops and their width variants, then the widths map.
if (process.argv.includes('--crops')) {
  crops();
  sized();
  rmSync(tmp, { recursive: true, force: true });
  writeWidths();
  process.exit(0);
}

// `--sizes`: only the width variants, then the widths map.
if (process.argv.includes('--sizes')) {
  sized();
  rmSync(tmp, { recursive: true, force: true });
  writeWidths();
  process.exit(0);
}

// `--thumbs`: only the list thumbnails, then the widths map.
if (process.argv.includes('--thumbs')) {
  thumbs();
  rmSync(tmp, { recursive: true, force: true });
  writeWidths();
  process.exit(0);
}

/** One WebP at a capped width, through a PNG so sips can resize any source format. */
function webp(src, out, maxW) {
  const png = join(tmp, 'x.png');
  run('sips', ['-s', 'format', 'png', src, '--out', png]);
  if (width(png) > maxW) run('sips', ['--resampleWidth', String(maxW), png]);
  mkdirSync(dirname(out), { recursive: true });
  run('cwebp', ['-quiet', '-q', '80', '-m', '6', png, '-o', out]);
}

// `--only=<file>`: one of IMAGES, then the widths map (the rest are left as they are).
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
for (const f of only ? IMAGES.filter((x) => x === only) : IMAGES) {
  const src = join(SRC, f);
  const base = join(OUT, f.replace(/\.(webp|png|jpe?g)$/i, ''));
  webp(src, `${base}.webp`, 800);
  webp(src, `${base}@2x.webp`, 1600);
}

if (only) {
  sized();
  rmSync(tmp, { recursive: true, force: true });
  writeWidths();
  process.exit(0);
}
thumbs();
crops();
sized();

for (const g of GIFS) {
  mkdirSync(OUT, { recursive: true });
  copyFileSync(join(SRC, `${g}.gif`), join(OUT, `${g}.gif`));
  copyFileSync(join(SRC, `${g}-trim.gif`), join(OUT, `${g}-trim.gif`));
  const last = join(tmp, `${g}-last.png`);
  // The trimmed copy ends on the finished run; the full GIF's last frame is an empty terminal (§7.9 forbids showing one).
  run('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(SRC, `${g}-trim.gif`), '-vf', 'reverse', '-frames:v', '1', last]);
  run('cwebp', ['-quiet', '-q', '80', '-m', '6', last, '-o', join(OUT, `${g}-last.webp`)]);
}

for (const f of COPY) copyFileSync(join(SRC, f), join(OUT, f));

rmSync(tmp, { recursive: true, force: true });
writeWidths();
console.log(`media: ${IMAGES.length} images at 1x and 2x, ${GIFS.length} GIFs with last frames, ${COPY.length} copied`);
