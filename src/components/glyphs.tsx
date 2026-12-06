import type { AgentId } from '@/content/types';
import { SigGlyph } from './home/FlatMark';

// The agent glyphs (§7.5): lucide paths at 16 px, 1.5 stroke, muted; aashish is his signature's first letter (polish U6).
const PATHS: Record<Exclude<AgentId, 'aashish'>, React.ReactNode> = {
  router: (
    <>
      <path d="M6 3v12" />
      <circle cx="18" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M18 9a9 9 0 0 1-9 9" />
    </>
  ),
  projects: (
    <>
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
      <path d="m3.3 7 8.7 5 8.7-5" />
      <path d="M12 22V12" />
    </>
  ),
  experience: (
    <>
      <path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
      <rect width="20" height="14" x="2" y="6" rx="2" />
    </>
  ),
  writing: (
    <>
      <path d="M12 20h9" />
      <path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z" />
    </>
  ),
};

/** `route`: the router's glyph an agent line shows while it routes (§7.5); CSS swaps it in on `data-phase=route`. */
export function AgentGlyph({ agent, route }: { agent: AgentId; route?: boolean }) {
  if (agent === 'aashish') return <SigGlyph className="gl sig" />;
  return (
    <svg className={route ? 'gl gr' : 'gl'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {PATHS[agent]}
    </svg>
  );
}
