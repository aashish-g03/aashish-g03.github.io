import { home } from '@/content/conversation';
import { AgentGlyph } from '../glyphs';

const headings = home.flatMap((it, i) => {
  if (it.kind !== 'heading') return [];
  const rule = home
    .slice(0, i)
    .reverse()
    .find((x) => x.kind === 'rule');
  return rule && rule.kind === 'rule' ? [{ sec: rule.sec, agent: it.agent, title: it.text }] : [];
});

/** The sticky section header (§4.6): one entry per section, hidden by CSS until the engine sets data-on. */
export function SecBar() {
  return (
    <div className="secbar" data-testid="secbar" aria-hidden="true" suppressHydrationWarning>
      {headings.map((h) => (
        <span key={h.sec} data-for={h.sec} suppressHydrationWarning>
          <AgentGlyph agent={h.agent} />
          <span className="who">{h.agent}</span>
          <span>·</span>
          <b>{h.title}</b>
        </span>
      ))}
    </div>
  );
}
