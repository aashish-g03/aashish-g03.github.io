// The panel action row's copy and the card's label (§7.8), in a leaf module: the engine imports it directly (§9.2: engine
// strings come from src/content) without loading the rest of the content. React renders the labels; the engine writes
// only the field value ("tell me more about …") and the trace line when a copy fails.
import type { ArtId, SceneId } from './types';

export const panelActs = {
  copy: 'copy link',
  copied: 'link copied',
  ask: 'ask about this',
  /** The card's accessible name (the mockup's `aria-label="Open <name>"`, chat-mockup.html:1185). */
  open: (name: string) => `Open ${name}`,
  /** The bar's button that shows the panel full screen (U73, owner approved: a label naming what it does). */
  fullView: 'Full view',
  /** The takeover's Close (the mockup's, chat-mockup.html:1581). */
  close: 'Close',
  /** What "ask about this" puts in the field (§7.8). */
  tellMore: (name: string) => `tell me more about ${name}`,
  /** The trace on a copy (the mockup's, :1633): the polite region says what the label shows. */
  copiedTrace: '› copied a link to this panel',
  /** The trace when no copy works (the mockup's `trace('› ' + url)`, :1633). */
  failed: (url: string) => `› ${url}`,
  /** A filmstrip thumbnail's accessible name (§7.7; the mockup's `aria-label="Jump to <name>"`, :1853). */
  jump: (name: string) => `Jump to ${name}`,
} as const;

/**
 * Each panel's filmstrip tile (§7.7; the mockup's THUMB, chat-mockup.html:865): a 16:10 still, the scene's finished frame,
 * or a tiny ink tile with one word. `one`: a file exported at one size (no @2x pair).
 */
export const stripTiles: Record<ArtId, { img: string; one?: boolean } | { scene: SceneId } | { word: string }> = {
  handoff: { img: '/media/handoff-route-16x10.webp' },
  crewmate: { img: '/media/crewmate-critique-brief-poster-thumb.webp', one: true },
  spark: { scene: 'spark' },
  board: { word: 'board' },
  forge: { scene: 'forge-plate' },
  worklog: { word: 'log' },
};
