// The engine build (§9.1.3): one esbuild run with code splitting, so every module (services.ts above all) has one
// instance per document. Writes public/_v3/*.[hash].js and public/_v3/manifest.json, which app/layout.tsx imports.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/**
 * The test build (§9.6) only when `scripts/build-test.mjs` asks with `--test`. The environment is never read, so
 * `V3_TEST=1 npm run build` still ships a release engine.
 */
const TEST = process.argv.includes('--test');
const outdir = path.join(root, 'public/_v3');
const heroMode = JSON.parse(fs.readFileSync(path.join(root, 'scripts/hero-mode.json'), 'utf8'));
const rel = (p) => path.relative(root, p);

// 1. The router's per-item stems, precomputed so the router chunk never ships text.ts (or the content it reads).
async function writeVocab() {
  const r = await esbuild.build({
    entryPoints: [path.join(root, 'src/lib/router/vocab-source.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    tsconfig: path.join(root, 'tsconfig.json'),
    logLevel: 'warning',
  });
  const src = r.outputFiles[0].text;
  const { computeVocab } = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
  const file = path.join(root, 'src/lib/router/vocab.json');
  const next = JSON.stringify(computeVocab(), null, 2) + '\n';
  const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (next !== prev) {
    fs.writeFileSync(file, next);
    console.log('[build-engine] src/lib/router/vocab.json regenerated (commit it)');
  }
}

// 1b. The common-English list (owner, Dec 10): scripts/lexicon-source.txt (written by scripts/lexicon-source.py, by hand)
// packed by src/lib/router/lexicon-pack.ts into lexicon.json, which only the router chunk imports.
async function writeLexicon() {
  const r = await esbuild.build({
    entryPoints: [path.join(root, 'src/lib/router/lexicon-pack.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    tsconfig: path.join(root, 'tsconfig.json'),
    logLevel: 'warning',
  });
  const { packLexicon } = await import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString('base64')}`);
  const source = fs.readFileSync(path.join(root, 'scripts/lexicon-source.txt'), 'utf8').split('\n').filter(Boolean);
  const file = path.join(root, 'src/lib/router/lexicon.json');
  const next = JSON.stringify({ words: packLexicon(source) }) + '\n';
  const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (next !== prev) {
    fs.writeFileSync(file, next);
    console.log('[build-engine] src/lib/router/lexicon.json regenerated (commit it)');
  }
}

// 2. The bundle.
const ENTRIES = {
  engine: 'src/engine/main.ts',
  router: 'src/lib/router/index.ts',
  'hero-three': 'src/lib/hero/reveal.ts',
  glyphs: 'src/lib/hero/glyphs.ts',
};

async function bundle() {
  fs.rmSync(outdir, { recursive: true, force: true });
  fs.mkdirSync(outdir, { recursive: true });
  const phoneFlat = process.env.V3_PHONE_FLAT ? process.env.V3_PHONE_FLAT === '1' : heroMode.phoneFlat;
  const r = await esbuild.build({
    absWorkingDir: root,
    entryPoints: Object.fromEntries(Object.entries(ENTRIES).map(([k, v]) => [k, path.join(root, v)])),
    bundle: true,
    splitting: true,
    format: 'esm',
    minify: true,
    target: 'es2020',
    entryNames: '[name].[hash]',
    chunkNames: 'chunk.[hash]',
    outdir,
    metafile: true,
    tsconfig: path.join(root, 'tsconfig.json'),
    define: { V3_TEST: String(TEST), PHONE_FLAT: String(phoneFlat) },
    logLevel: 'warning',
  });
  return r.metafile;
}

// 3. The manifest, and the chunk checks on the metafile.
function check(meta) {
  const outputs = meta.outputs;
  const byEntry = {};
  for (const [file, o] of Object.entries(outputs)) {
    if (!o.entryPoint) continue;
    const name = Object.keys(ENTRIES).find((k) => path.resolve(root, o.entryPoint) === path.join(root, ENTRIES[k]));
    if (name) byEntry[name] = file;
  }
  for (const k of Object.keys(ENTRIES)) if (!byEntry[k]) throw new Error(`[build-engine] no output for entry ${k}`);

  /** Every output the file loads before it runs: its static imports, through any shared chunk. */
  const eager = (file) => {
    const seen = new Set([file]);
    const todo = [file];
    while (todo.length)
      for (const i of outputs[todo.pop()].imports)
        if (i.kind === 'import-statement' && !seen.has(i.path)) {
          seen.add(i.path);
          todo.push(i.path);
        }
    return [...seen];
  };
  const inputsOf = (files) => files.flatMap((f) => Object.keys(outputs[f].inputs));
  const problems = [];

  // What the engine entry loads before it runs, through any shared chunk: never the router, three.js, the hero reveal,
  // or any content module but the composer's copy (`contact-unit.ts`, a leaf: the engine reads the sections from the
  // page; `signature-glyphs.json` belongs to `glyphs`).
  const ENGINE_CONTENT = ['src/content/contact-unit.ts', 'src/content/panel-acts.ts'];
  const engineInputs = inputsOf(eager(byEntry.engine));
  for (const i of engineInputs)
    if (
      i.startsWith('src/lib/router/') ||
      i.startsWith('node_modules/three/') ||
      i === 'src/lib/hero/reveal.ts' ||
      (i.startsWith('src/content/') && !ENGINE_CONTENT.includes(i))
    )
      problems.push(`the engine entry statically loads ${i}`);
  // Code the first screen doesn't need loads on first use or after `load`, never with the engine: the composer's send
  // (EmailJS with it) and the hero reveal's loader. The composer's controls are eager (owner ruling C, 2026-11-15).
  for (const i of ['src/engine/composer-send.ts', 'src/lib/contact.ts', 'src/engine/hero-load.ts', 'src/lib/hero/glyphs.ts'])
    if (engineInputs.includes(i)) problems.push(`the engine entry statically loads ${i} (it is lazy)`);
  for (const i of engineInputs)
    if (i.startsWith('node_modules/@emailjs/')) problems.push(`the engine entry statically loads ${i} (it is lazy)`);
  // One file before the first paint: a static import of a shared chunk is one more round trip (checkpoint 6, E).
  const engineChunks = eager(byEntry.engine).filter((f) => f !== byEntry.engine);
  if (engineChunks.length) problems.push(`the engine entry statically imports ${engineChunks.map((f) => path.basename(f)).join(', ')}`);
  if (inputsOf(eager(byEntry.router)).includes('src/content/text.ts')) problems.push('the router chunk loads src/content/text.ts');
  const services = Object.keys(outputs).filter((f) => 'src/engine/services.ts' in outputs[f].inputs);
  if (services.length > 1) problems.push(`services.ts is in ${services.length} outputs (${services.join(', ')}): two registries`);

  console.log('[build-engine] outputs:');
  for (const [file, o] of Object.entries(outputs)) {
    const name = Object.keys(byEntry).find((k) => byEntry[k] === file) ?? 'shared';
    const deps = o.imports.map((i) => `${i.kind === 'import-statement' ? '' : 'lazy '}${path.basename(i.path)}`).join(', ');
    console.log(`  ${path.basename(file).padEnd(28)} ${String(o.bytes).padStart(8)} B  ${name}${deps ? `  → ${deps}` : ''}`);
  }
  // The eager size (checkpoint 6, E): the engine and its static imports, as lhci's server sends them (Express
  // `compression`: brotli quality 4 for Chrome, nothing under 1 KB) plus the response headers it measured (382 B with
  // compression, 352 B without). Lantern counts the network in whole round trips, so a few bytes can cost one more.
  const served = (file) => {
    const buf = fs.readFileSync(path.join(root, file));
    return buf.length < 1024
      ? buf.length + 352
      : zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }).length + 382;
  };
  const eagerBytes = eager(byEntry.engine).reduce((n, f) => n + served(f), 0);
  // Printed only, never enforced: a separate measured check (the real served page) replaces the byte budget.
  console.log(`[build-engine] eager engine: ${eagerBytes} B as served`);
  if (problems.length) throw new Error(`[build-engine] chunk check failed:\n  ${problems.join('\n  ')}`);

  const url = (file) => `/_v3/${path.basename(file)}`;
  const manifest = Object.fromEntries(Object.keys(ENTRIES).map((k) => [k, url(byEntry[k])]));
  fs.writeFileSync(path.join(outdir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`[build-engine] ${rel(path.join(outdir, 'manifest.json'))} (V3_TEST=${TEST})`);
}

await writeVocab();
await writeLexicon();
check(await bundle());
