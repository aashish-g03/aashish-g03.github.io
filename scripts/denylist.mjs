// Fails the build if any built page contains wording the site must never ship (spec §7).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { wholeWord } from './word-boundary.mjs';

/** Substring terms (case-insensitive). */
export const DENY = ['open to work', 'hire me', 'available for', 'iceberg-python', 'pyiceberg', 'flutter', 'years of experience', '[now'];

/** Whole-word terms (§11.2), matched through wholeWord so short words never hit inside others. */
export const DENY_WORDS = [
  'kimi', 'acp', 'mailbox', 'rename', 'ronak', 'digisigns.in', '9 tools', 'new/ → cur/', 'mail app',
  '85% accuracy', 'halved', '25% smoother', 'APIs 40% faster', 'SCD Type 2 merge',
];
const WORD_RES = DENY_WORDS.map((t) => [t, wholeWord(t)]);

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Page text as a reader gets it: scripts and styles out, <template> text kept, entities decoded, tags as spaces. */
export function pageText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, n) => NAMED[n])
    .replace(/\s+/g, ' ')
    .trim();
}

export function scanForbidden(html) {
  const text = pageText(html);
  const lower = text.toLowerCase();
  return [...DENY.filter((d) => lower.includes(d)), ...WORD_RES.filter(([, re]) => re.test(text)).map(([t]) => t)];
}

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') ? [p] : [];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const hits = walk(process.argv[2] ?? 'out').flatMap((f) => scanForbidden(readFileSync(f, 'utf8')).map((t) => `${f}: ${t}`));
  if (hits.length) {
    console.error(hits.join('\n'));
    process.exit(1);
  }
  console.log('denylist: clean');
}
