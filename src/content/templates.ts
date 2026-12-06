// A leaf module (imports nothing): the engine's eager chunk imports these strings without pulling in the content set.

/** Engine-written agent-line and disclosure templates (§7.5); the denylist runs over them (Task 8). */
export const TEMPLATES = {
  agent: (a: string) => `router → ${a}`,
  agentItem: (a: string, i: string) => `router → ${a} · ${i}`,
  noOwner: 'router · no agent owns this · asking a human',
  leads: (t: string, x: string) => `router · ${t} leads by ${x}`,
  names: (i: string, a: string) => `names ${i} → ${a} · ${i}`,
  askThis: (s: string) => `ask about this → ${s}`,
  related: (name: string) => `I haven't written about that exactly. Here's what I have on ${name}:`,
  removed: '› removed your question',
} as const;
