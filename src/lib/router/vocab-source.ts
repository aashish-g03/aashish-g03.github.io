// The router's per-item vocabulary, computed from the content. Build-time only: scripts/build-engine.mjs runs it and
// writes vocab.json, which the router imports, so text.ts (and the content it reads) stays out of the router chunk.
import { EXP_IDS, SLUGS } from '@/content/ids';
import { aliases, SYN } from '@/content/router-index';
import { experience } from '@/content/experience';
import { textOf } from '@/content/text';
import type { ItemId } from '@/content/types';
import { projects } from '@/content/work';
import { orgNames } from './org-names';
import { normalise, stem, words } from './tokens';

export const VOCAB_ITEMS: ItemId[] = [...SLUGS, ...EXP_IDS, 'board', 'worklog'];

/**
 * An item's own vocabulary: its name, aliases and rendered content, as raw and folded stems (sorted, unique); and, as
 * `stack:<slug>`, each whole entry of the project's own stack line (normalised: "Next.js" → "next js"), so a question
 * that is one of those entries alone ("python", "next.js") routes to the project(s) that name it.
 */
export function computeVocab(): Record<ItemId | `stack:${string}` | `org:${'leena' | 'names' | 'phrases'}`, string[]> {
  const out = {} as Record<ItemId | `stack:${string}` | `org:${'leena' | 'names' | 'phrases'}`, string[]>;
  for (const item of VOCAB_ITEMS) {
    const v = new Set<string>();
    const text = [textOf(item), ...aliases.filter((a) => a.item === item).flatMap((a) => [a.name, ...a.phrases])].join(' ');
    for (const w of words(normalise(text))) {
      v.add(stem(w));
      v.add(stem(SYN[w] ?? w));
    }
    out[item] = [...v].sort();
  }
  for (const p of projects) out[`stack:${p.slug}`] = [...new Set(p.stack.split(' · ').map(normalise))].sort();
  // Leena's own items (batch G): every Experience item at Leena AI, and any item whose name says Leena (the work log).
  out['org:leena'] = VOCAB_ITEMS.filter(
    (i) => experience.some((x) => x.id === i && x.org === 'Leena AI') || aliases.some((a) => a.item === i && /\bleena\b/i.test(a.name)),
  ).sort();
  // The company rule's allow-set (owner, Dec 9): the content's own names, and its platform phrases (org-names.ts).
  const org = orgNames();
  out['org:names'] = org.names;
  out['org:phrases'] = org.phrases;
  return out;
}
