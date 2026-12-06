import { topics } from '@/content/router-index';
import type { Topic } from '@/content/types';
import { tokens } from './tokens';

// TF-IDF over the authored topic descriptions, cosine against the question (§7.11.1).
const docs = topics.map((t) => tokens(t.description));
const df = new Map<string, number>();
for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) ?? 0) + 1);
const idf = (w: string) => Math.log((1 + topics.length) / (1 + (df.get(w) ?? 0))) + 1;

function vec(ws: string[]): Map<string, number> {
  const v = new Map<string, number>();
  for (const w of ws) if (df.has(w)) v.set(w, (v.get(w) ?? 0) + idf(w));
  return v;
}
const norm = (v: Map<string, number>) => Math.sqrt([...v.values()].reduce((s, x) => s + x * x, 0)) || 1;
const dvecs = docs.map(vec);

export type TopicScore = { topic: Topic['id']; score: number };

/** Every topic's cosine against the question's tokens, best first. */
export function scoreTopics(ts: string[]): TopicScore[] {
  const qv = vec(ts);
  const qn = norm(qv);
  return topics
    .map((t, i) => {
      let dot = 0;
      qv.forEach((x, w) => (dot += x * (dvecs[i].get(w) ?? 0)));
      return { topic: t.id, score: qv.size ? dot / (qn * norm(dvecs[i])) : 0 };
    })
    .sort((a, b) => b.score - a.score);
}
