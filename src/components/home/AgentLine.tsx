import { TEMPLATES } from '@/content/answers';
import { awards } from '@/content/awards';
import { experience } from '@/content/experience';
import type { AgentId } from '@/content/types';
import { projects } from '@/content/work';
import { posts } from '@/content/writing';
import { AgentGlyph } from '../glyphs';

/**
 * How many items the agent reads for this line (the mockup's `AGENTS[o].read(k).length`, chat-mockup.html:1201–1206):
 * the beat's work phase lasts 230 + 18 × items ms, at most 460 (§7.4.1).
 */
function items(agent: AgentId, read?: string): number {
  if (read === 'awards') return awards.length;
  if (agent === 'projects') return projects.length;
  if (agent === 'experience') return experience.some((x) => x.id === read) ? 1 : experience.length;
  if (agent === 'writing') return posts.length;
  return 1; // aashish: about, contact
}

/**
 * The agent line (§7.5) of an authored Home section: a plain line, a glyph and "router → <agent>", with nothing to open
 * (batch F item 2, owner option a: its disclosure only repeated the line; a typed question's line keeps its disclosure,
 * `answer-html.ts`). The router's glyph is rendered too, for the beat's route phase: CSS shows it only while
 * `data-phase=route` (only the icon changes). `data-agent`: where a typed question's line (ask.ts) clones its agent's
 * glyph from.
 */
export function AgentLine({ agent, read }: { agent: AgentId; read?: string }) {
  const line = TEMPLATES.agent(agent);
  return (
    <p className="agent" data-u="agent" data-agent={agent} data-items={items(agent, read)} suppressHydrationWarning data-testid="agent-line">
      <AgentGlyph agent="router" route />
      <AgentGlyph agent={agent} />
      <span className="al">{line}</span>
    </p>
  );
}
