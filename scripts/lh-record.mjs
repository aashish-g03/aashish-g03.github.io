// R4's record (§3.2, §11.7; owner ruling C, 2026-11-15), run after `npm run gate:lh`. Per URL it writes:
// - the default simulation's LCP, low and high over every mobile run (recorded, not asserted; Lantern is bimodal);
// - the LCP under applied throttling (`throttlingMethod: 'devtools'`), the median over every applied run;
// - the engine's blocked-vs-open delta under applied throttling: one extra applied collect (3 runs) with the engine
//   blocked (`blockedUrlPatterns: ['*/_v3/engine.*']`), its median against the open median;
// - a flag on any URL whose simulated low, simulated high or applied LCP moved more than 150 ms against the last
//   recorded checkpoint.
// The table is appended to docs/superpowers/mockup-v3/spike-lighthouse.txt.
//
// Usage: node scripts/lh-record.mjs [--out <file>] <evidence dir> [<evidence dir> ...]
// Each dir holds a gate:lh run (lh-mobile/, lh-mobile-applied/). Several dirs (consecutive windows) are pooled; the
// blocked collect runs once, into the last dir's lh-mobile-applied-blocked/.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const at = args.indexOf('--out');
// `--out`: another file to read the last record from and append to (a dry run); the spike sheet by default.
const SPIKE = at >= 0 ? path.resolve(args.splice(at, 2)[1]) : path.join(root, 'docs/superpowers/mockup-v3/spike-lighthouse.txt');
const FLAG_MS = 150;
const BLOCK = '*/_v3/engine.*';
const dirs = args.map((d) => path.resolve(root, d));
if (!dirs.length) throw new Error('usage: node scripts/lh-record.mjs <evidence dir> [...]');

const base = JSON.parse(fs.readFileSync(path.join(root, 'lighthouserc.json'), 'utf8')).ci.collect;
const applied = JSON.parse(fs.readFileSync(path.join(root, 'lighthouserc.applied.json'), 'utf8')).ci.collect;
const URLS = base.url.map((u) => new URL(u).pathname);

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN;
};
const r = (x) => Math.round(x);

/** One lhr's numbers: its path, LCP, LCP element and whether the engine was blocked. */
function read(file) {
  const l = JSON.parse(fs.readFileSync(file, 'utf8'));
  const item = l.audits['largest-contentful-paint-element']?.details?.items?.[0]?.items?.[0]?.node;
  const eng = (l.audits['network-requests']?.details?.items ?? []).filter((i) => /\/_v3\/engine\./.test(i.url));
  return {
    path: new URL(l.finalDisplayedUrl ?? l.finalUrl).pathname,
    lcp: l.audits['largest-contentful-paint'].numericValue,
    el: item ? item.selector.split(' > ').pop() : '?',
    method: l.configSettings.throttlingMethod,
    engineServed: eng.some((i) => i.statusCode === 200),
  };
}
/** Every lhr of an lhci filesystem upload (its manifest). */
const fromUpload = (dir) =>
  fs.existsSync(path.join(dir, 'manifest.json'))
    ? JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')).map((e) => read(e.jsonPath))
    : [];

const sim = dirs.flatMap((d) => fromUpload(path.join(d, 'lh-mobile')));
const app = dirs.flatMap((d) => fromUpload(path.join(d, 'lh-mobile-applied')));
if (!sim.length || !app.length) throw new Error(`no lh-mobile or lh-mobile-applied runs under ${dirs.join(', ')}`);
for (const x of sim) if (x.method !== 'simulate') throw new Error(`lh-mobile run is ${x.method}, not simulate`);
for (const x of app) if (x.method !== 'devtools') throw new Error(`lh-mobile-applied run is ${x.method}, not devtools`);

// ---- the blocked collect: the applied settings, the engine blocked, 3 runs, in the last evidence dir ----
const bdir = path.join(dirs.at(-1), 'lh-mobile-applied-blocked');
fs.rmSync(bdir, { recursive: true, force: true });
fs.mkdirSync(bdir, { recursive: true });
const cfg = {
  ci: {
    collect: {
      ...applied,
      staticDistDir: path.resolve(root, applied.staticDistDir),
      numberOfRuns: 3,
      settings: { ...applied.settings, blockedUrlPatterns: [BLOCK] },
    },
  },
};
fs.writeFileSync(path.join(bdir, 'lighthouserc.json'), JSON.stringify(cfg, null, 2));
console.log(`[lh-record] blocked collect (${BLOCK}), 3 runs per URL, into ${path.relative(root, bdir)}`);
execFileSync(path.join(root, 'node_modules/.bin/lhci'), ['collect', '--config=./lighthouserc.json'], { cwd: bdir, stdio: 'inherit' });
const lci = path.join(bdir, '.lighthouseci');
const blocked = fs
  .readdirSync(lci)
  .filter((f) => /^lhr-.*\.json$/.test(f))
  .map((f) => read(path.join(lci, f)));
for (const x of blocked) if (x.engineServed) throw new Error(`the engine was served in a blocked run of ${x.path}`);

// ---- the last recorded checkpoint ----
const ROW = /^rec (\S+)\s+sim (\d+)\/(\d+)\s+applied (\d+)/;
const prev = {};
if (fs.existsSync(SPIKE)) {
  const lines = fs.readFileSync(SPIKE, 'utf8').split('\n');
  const start = lines.findLastIndex((l) => l.startsWith('== R4 record'));
  if (start >= 0)
    for (const l of lines.slice(start + 1)) {
      if (l.startsWith('==')) break;
      const m = ROW.exec(l);
      if (m) prev[m[1]] = { low: +m[2], high: +m[3], applied: +m[4] };
    }
}

// ---- the table ----
const head = (() => {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return '?';
  }
})();
const els = (xs) => [...new Set(xs.map((x) => x.el))].join(',');
const out = [];
out.push('');
out.push(`== R4 record ${new Date().toISOString()} (HEAD ${head}) ==`);
out.push(`Evidence: ${dirs.map((d) => path.relative(root, d)).join(', ')}; blocked: ${path.relative(root, bdir)}.`);
out.push(
  `Simulated: mobile default (Lantern), ${sim.length / URLS.length} runs per URL; applied: devtools throttling, ${app.length / URLS.length} runs per URL;`,
);
out.push(`blocked: devtools throttling with ${BLOCK} blocked, 3 runs per URL. delta = applied median - blocked median (ms).`);
out.push(`A flag marks a URL whose simulated low, simulated high or applied LCP moved > ${FLAG_MS} ms against the last record.`);
out.push('rec url                       sim low/high  applied  blocked  delta  lcp element open | blocked          vs last');
const flagged = [];
for (const u of URLS) {
  const s = sim.filter((x) => x.path === u).map((x) => x.lcp);
  const a = app.filter((x) => x.path === u);
  const b = blocked.filter((x) => x.path === u);
  if (!s.length || !a.length || !b.length) throw new Error(`missing runs for ${u}`);
  const row = { low: r(Math.min(...s)), high: r(Math.max(...s)), applied: r(median(a.map((x) => x.lcp))) };
  const bm = r(median(b.map((x) => x.lcp)));
  const delta = row.applied - bm;
  const p = prev[u];
  let vs = 'first record';
  if (p) {
    const moves = ['low', 'high', 'applied'].map((k) => [k, row[k] - p[k]]).filter(([, d]) => Math.abs(d) > FLAG_MS);
    vs = moves.length ? `FLAG ${moves.map(([k, d]) => `${k} ${d > 0 ? '+' : ''}${d}`).join(', ')}` : 'ok';
    if (moves.length) flagged.push(u);
  }
  const elNote = els(a) === els(b) ? els(a) : `${els(a)} | ${els(b)}`;
  out.push(
    `rec ${u.padEnd(25)} sim ${row.low}/${row.high}`.padEnd(44) +
      ` applied ${row.applied}  blocked ${bm}  delta ${delta >= 0 ? '+' : ''}${delta}  el ${elNote}  ${vs}`,
  );
  out.push(
    `    runs: sim ${s.map(r).join(' ')} | applied ${a.map((x) => r(x.lcp)).join(' ')} | blocked ${b.map((x) => r(x.lcp)).join(' ')}`,
  );
}
out.push(flagged.length ? `FLAGGED for the owner: ${flagged.join(', ')}` : 'No URL moved more than 150 ms against the last record.');
fs.appendFileSync(SPIKE, out.join('\n') + '\n');
console.log(out.join('\n'));
