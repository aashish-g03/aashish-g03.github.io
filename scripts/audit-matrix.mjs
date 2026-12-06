#!/usr/bin/env node
// The event-matrix audit (plan "Every user event stays tested", §11.1; Task 48b). Exits 1, listing:
//   1. every MATRIX row (e2e/v3/matrix.ts) with no listed test whose file, title and project match;
//   2. every cell (control row × route × input) of the plan's table with no MATRIX row;
//   3. every MATRIX control the table does not name.
// Prints nothing and exits 0 when all three are empty. It only lists the tests (no build, no browser).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The plan's table, one entry per row: the MATRIX controls it covers, its routes, and the inputs it names (M T K). */
const TABLE = [
  { row: 'skip link', controls: ['skip link'], routes: ['/', '/projects/', '/experience/'], inputs: 'MTK' },
  { row: 'hero links, jump links', controls: ['hero links', 'jump links'], routes: ['/'], inputs: 'MTK' },
  { row: 'hero mark', controls: ['hero mark'], routes: ['/'], inputs: 'MT' },
  {
    row: 'index items, phone "Index", drawer scrim, Escape',
    controls: ['index items', 'phone "Index"', 'drawer scrim', 'drawer Escape', 'index items (drawer)'],
    routes: ['/', '/projects/', '/experience/', '/contact/'],
    inputs: 'MTK',
  },
  {
    row: 'knob (ASK/SEND), SUGGEST/TOPIC, EMAIL, "–"/"Close form", "Write a message", screen click',
    controls: ['knob (ASK)', 'knob (SEND)', 'SUGGEST', 'TOPIC', 'EMAIL', 'EMAIL (clipboard refused)', '"–"', '"Close form" / "Write a message"', 'BAR screen'],
    routes: ['/', '/contact/'],
    inputs: 'MTK',
  },
  { row: 'form fields + SEND, Enter newline', controls: ['form fields + SEND', 'Enter newline'], routes: ['/contact/', '/'], inputs: 'MTK' },
  {
    row: 'panel card, "Open", panel body, copy link, ask about this',
    controls: ['panel card, Open, panel body', 'copy link', 'ask about this'],
    routes: ['/'],
    inputs: 'MTK',
  },
  {
    row: 'takeover ×, Escape, Back, wheel over sheet',
    controls: ['takeover ×, Escape, Back', 'takeover wheel over sheet', 'takeover swipe over sheet'],
    routes: ['/'],
    inputs: 'MTK',
  },
  {
    row: 'board card press, Enter; list row tap; ×, Escape, Back',
    controls: ['board card press', 'board card Enter', 'list row tap', 'board detail ×, Escape, Back', 'board detail ×, Back'],
    routes: ['/', '/projects/'],
    inputs: 'MTK',
  },
  {
    row: 'board card drag, drop, magnet',
    controls: ['board card drag, drop, magnet', 'board card drop on the composer', 'board card miss'],
    routes: ['/', '/projects/'],
    inputs: 'MT',
  },
  {
    row: 'detail ×, Escape, Back, "Read another", strip drag and wheel',
    controls: ['detail ×, Escape, strip drag and wheel', 'detail ×, strip swipe', 'detail "Read another"', 'detail strip drag, wheel', 'detail strip swipe'],
    routes: ['/projects/', '/projects/<slug>/'],
    inputs: 'MTK',
  },
  { row: 'experience items, reading ×, Escape', controls: ['experience items', 'reading ×, Escape'], routes: ['/experience/'], inputs: 'MTK' },
  { row: 'pause/play', controls: ['pause/play'], routes: ['/'], inputs: 'MTK' },
  { row: 'strip thumbnail, hover preview', controls: ['strip thumbnail', 'strip hover preview'], routes: ['/'], inputs: 'MK' },
  {
    row: 'agent-line disclosure, "you asked" ×, "Open <name> ›"',
    controls: ['agent-line disclosure', '"you asked" ×', '"Open <name> ›"'],
    routes: ['/', '/projects/', '/experience/'],
    inputs: 'MTK',
  },
  {
    row: 'source markers, "View all experience ›", 404 "Back home"',
    controls: ['source markers', '"View all experience ›"', '404 "Back home"'],
    routes: ['/', '/404.html'],
    inputs: 'MTK',
  },
  { row: 'skip a beat', controls: ['skip a beat'], routes: ['/'], inputs: 'MTK' },
];
const INPUT = { M: 'mouse', T: 'touch', K: 'keyboard' };

/** A MATRIX route as the table names it: a hash is its page; a project page is `/projects/<slug>/`. */
const norm = (r) => {
  const p = r.split('#')[0] || '/';
  return /^\/projects\/[^/]+\/$/.test(p) ? '/projects/<slug>/' : p;
};

/** MATRIX, read from matrix.ts (plain object literals: one key per line, single-quoted strings). */
function readMatrix() {
  const src = fs.readFileSync(path.join(ROOT, 'e2e/v3/matrix.ts'), 'utf8');
  const body = src.slice(src.indexOf('export const MATRIX'));
  const rows = [];
  for (const m of body.matchAll(/\{([^{}]*)\}/g)) {
    const row = {};
    for (const f of m[1].matchAll(/(\w+):\s*('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g)) row[f[1]] = eval(f[2]);
    if (row.control) rows.push(row);
  }
  return rows;
}

/** Every listed test: its spec file (relative to e2e/v3), its title without tags, the describe path, and its projects. */
function readTests() {
  const out = execFileSync('npx', ['playwright', 'test', '--list', '--reporter=json'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const json = JSON.parse(out.slice(out.indexOf('{')));
  const tests = [];
  const strip = (t) => t.replace(/\s@[\w-]+/g, '').trim();
  const walk = (suite, file, trail) => {
    for (const s of suite.specs ?? [])
      tests.push({ file, title: strip(s.title), path: [...trail, strip(s.title)].join(' › '), projects: new Set(s.tests.map((t) => t.projectName)) });
    for (const c of suite.suites ?? []) walk(c, file, [...trail, c.title]);
  };
  for (const top of json.suites) walk(top, path.basename(top.file), []);
  return tests;
}

const matrix = readMatrix();
const tests = readTests();
const lines = [];

for (const r of matrix) {
  const hit = tests.some(
    (t) => t.file === r.file && t.projects.has(r.viewport) && (t.title === r.title || t.title.startsWith(`${r.title} [`) || t.path.includes(r.title)),
  );
  if (!hit) lines.push(`no test: ${r.control} · ${r.route} · ${r.input} · ${r.viewport} · ${r.file} · "${r.title}"`);
}

for (const row of TABLE)
  for (const route of row.routes)
    for (const k of row.inputs) {
      const input = INPUT[k];
      if (!matrix.some((m) => row.controls.includes(m.control) && norm(m.route) === route && m.input === input))
        lines.push(`no MATRIX row: ${row.row} · ${route} · ${input}`);
    }

const known = new Set(TABLE.flatMap((r) => r.controls));
for (const c of new Set(matrix.map((m) => m.control))) if (!known.has(c)) lines.push(`control not in the table: ${c}`);

if (lines.length) {
  console.log(lines.join('\n'));
  process.exit(1);
}
