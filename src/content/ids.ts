/**
 * The id lists every layer shares (plan "Ids and types"). Imports nothing, so it never joins an import cycle;
 * `types.ts` derives its unions from these, and the e2e harness imports them directly.
 */
export const SECTIONS = ['intro', 'projects', 'experience', 'awards', 'before', 'writing', 'about', 'contact'] as const;

/** Home panel order: k of "k / 6" is `ARTS.indexOf(art) + 1`. */
export const ARTS = ['handoff', 'crewmate', 'spark', 'board', 'forge', 'worklog'] as const;

/** Board order. */
export const SLUGS = ['handoff-graph', 'crewmate', 'spark-lakehouse-etl', 'resume-forge'] as const;

/** The Experience list order (§7.14). */
export const EXP_IDS = ['forge', 'streaming', 'voice', 'evals', 'matching', 'backend', 'debugging', 'forms', 'digisigns'] as const;

/** The mockup's scenes (`scene-svg.ts`): the ones that move (the scene runtimes, `src/lib/scenes`). */
export const MOCKUP_SCENE_IDS = ['handoff', 'spark', 'streaming', 'voice', 'evals', 'matching', 'backend', 'crew-run'] as const;

/** The site's own Experience stills (Task 44d, `own-svg.ts`): drawn at their designed scale, replacing the Leena docs crops. */
export const OWN_SCENE_IDS = ['forge-plate', 'forge-gate', 'forge-code', 'stream-stop', 'voice-recover', 'evals-runs', 'forms-build'] as const;

export const SCENE_IDS = [...MOCKUP_SCENE_IDS, ...OWN_SCENE_IDS] as const;

export const GIF_IDS = ['crewmate-critique', 'crewmate-ask'] as const;

/**
 * The `pause-<id>` testids: what moves on its own (§7.9). The site's own stills (`OWN_SCENE_IDS`) are finished frames that never
 * move, so they have no runtime and no pause control (Task 44a ruling).
 */
export const PAUSE_IDS = [...MOCKUP_SCENE_IDS, ...GIF_IDS] as const;

export const ART_SECTION: Record<(typeof ARTS)[number], (typeof SECTIONS)[number]> = {
  handoff: 'projects',
  crewmate: 'projects',
  spark: 'projects',
  board: 'projects',
  forge: 'experience',
  worklog: 'experience',
};

export const ROUTES = [
  '/',
  '/projects/',
  '/projects/handoff-graph/',
  '/projects/crewmate/',
  '/projects/spark-lakehouse-etl/',
  '/projects/resume-forge/',
  '/experience/',
  '/contact/',
  '/404.html',
] as const;
