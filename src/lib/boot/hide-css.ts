import type { SectionId } from '@/content/types';

const PRE = 'html.beats:not([data-engine=on])';
const HIDE = '{opacity:0;clip-path:inset(0 0 100% 0)}';

/**
 * The landing CSS (§9.1 rule 2). Until the engine is on, it hides the units of every section after the landing section
 * (opacity and clip only, never display, visibility, inert or aria-hidden; §3.3). The landing section and everything
 * above it render written. `data-land=top` hides the intro and everything after it. Sections are siblings in the
 * transcript (each followed by its ask slot), so `~` reaches every later section.
 */
export function hideCss(order: readonly SectionId[]): string {
  const first = order[0];
  const sel = order.map((l) => `${PRE}[data-land=${l}] [data-sec=${l}] ~ [data-sec] [data-u]`);
  sel.push(`${PRE}[data-land=top] [data-sec=${first}] [data-u]`, `${PRE}[data-land=top] [data-sec=${first}] ~ [data-sec] [data-u]`);
  return `${sel.join(',')}${HIDE}`;
}
