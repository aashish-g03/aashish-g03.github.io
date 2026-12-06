import type { ArtId, ItemId } from './types';

// A leaf module (types only): the engine's ask module reads it without pulling in the content set.

/** "ask about this": each panel's agent and item (§7.8). */
export const ABOUT_THIS: Record<ArtId, { agent: 'projects' | 'experience'; item: ItemId; name: string }> = {
  handoff: { agent: 'projects', item: 'handoff-graph', name: 'Handoff Graph' },
  crewmate: { agent: 'projects', item: 'crewmate', name: 'crewmate' },
  spark: { agent: 'projects', item: 'spark-lakehouse-etl', name: 'spark-lakehouse-etl' },
  board: { agent: 'projects', item: 'board', name: 'the projects board' },
  forge: { agent: 'experience', item: 'forge', name: 'Leena AI Forge' },
  worklog: { agent: 'experience', item: 'worklog', name: 'my Leena work log' },
};
