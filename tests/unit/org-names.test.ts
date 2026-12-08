import fs from 'node:fs';
import path from 'node:path';
import { ORG_WORDS } from '@/content/router-index';
import { deflects, siteWord } from '@/lib/router';
import { normalise, words } from '@/lib/router/tokens';
import VOCAB from '@/lib/router/vocab.json';

// Owner, Dec 9: the company rule's allow-set is derived from the content (org-names.ts → `org:names` in vocab.json).
// This reads the content's source files on its own, so a name added to the content that the allow-set misses (a new
// tool, a stale vocab.json) fails here rather than turning a question about the site into a deflection.

const DIR = path.resolve(__dirname, '../../src/content');
const SKIP = new Set(['router-index.ts', 'types.ts', 'ids.ts', 'contact-unit.ts']);
// String literals, read with comments and template expressions (`${…}`, code) taken out.
const literals = (src: string) => [...src
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/(^|\s)\/\/.*$/gm, '$1')
  .replace(/\$\{[^}]*\}/g, ' ')
  .matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]);

it('every name in the content is one of the site words, or one of ORG_WORDS (run npm run build to refresh)', () => {
  const missing = new Set<string>();
  for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.ts') && !SKIP.has(x)))
    for (const s of literals(fs.readFileSync(path.join(DIR, f), 'utf8')))
      for (const t of s.match(/\b[A-Z][A-Za-z0-9]*(?:\.[A-Za-z]+)?\b|\b[a-z]+[A-Z][A-Za-z0-9]*\b/g) ?? [])
        for (const w of words(normalise(t))) if (!siteWord(w) && !ORG_WORDS.includes(w)) missing.add(`${w} (${f})`);
  expect([...missing]).toEqual([]);
});

it('the names the owner named are the site’s own, and the platforms Forge names are phrases, not companies', () => {
  for (const w of ['leena', 'dtu', 'digisigns', 'codex', 'gemini', 'claude', 'falkordb', 'hackerrank', 'pyspark', 'iceberg', 'fastify', 'gurugram'])
    expect(siteWord(w), w).toBe(true);
  const phrases = (VOCAB as Record<string, string[]>)['org:phrases'];
  for (const p of ['sap joule', 'microsoft copilot studio', 'ibm watsonx orchestrate']) expect(phrases, p).toContain(p);
  for (const q of ['does forge work with sap joule', 'does forge work with ibm watsonx orchestrate', 'how does forge work with microsoft copilot studio', 'did you win the aws agentic ai football cup'])
    expect(deflects(q), q).toBe(false);
  for (const q of ['what did you build at microsoft', 'how do evals work at ibm', 'did you work for sap', 'what did you do at aws']) expect(deflects(q), q).toBe(true);
});
