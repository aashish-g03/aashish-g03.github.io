// The loading trigger for the hero reveal (§3.2): three.js and the glyph data load lazily, after `load`, and only
// through `loadChunk`, so a rejected chunk takes the soft-failure path and the flat mark stays. Types only from the
// chunks: the engine entry must never reach three.js, the reveal or the glyph data statically (build-engine's check).
//
// This module is itself a lazy chunk (checkpoint 6, E): `hero.ts` imports it after `load`. So it is a leaf: `loadChunk`
// and the motion policy come in as arguments (an import the engine shares would split into a chunk it loads up front).
import type { Glyphs } from '@/lib/hero/glyphs';
import type { Reveal } from '@/lib/hero/reveal';
import type { ChunkName } from './chunks';

/** What the engine hands in. */
export type HeroLoadDeps = {
  signal?: AbortSignal;
  /** The motion policy's `reduced()`. */
  reduced(): boolean;
  /** `chunks.ts`'s `loadChunk`: a rejection takes the soft-failure path. */
  loadChunk<T>(name: ChunkName): Promise<T>;
  /** The reveal's canvas lost its context (once): the flat mark takes over. */
  onLost(): void;
  /** `--ease` (§6.3) for the reveal: the engine's solver (`bezier.ts` would otherwise be shared with hero-three). */
  ease(x: number): number;
};

type RevealModule = typeof import('@/lib/hero/reveal');
type GlyphsModule = { default: Glyphs };

/** The resting code's alpha behind the proof line, calmer than the engine default .38 (§7.1). */
const GHOST = 0.2;
/** bp-drawer (§0.4). */
const PHONE_MAX = 860;
/** The longest wait for an idle moment before loading anyway. */
const IDLE_CEILING = 2000;

const coarse = () => matchMedia('(pointer: coarse)').matches;

/** Renderer settings (§3.2, `chat-reveal.js:124–131`): desktop is a fine pointer at ≥ 1024 px. */
export function renderSettings(): { dpr: number; msaa: number; shadow: number } {
  const desk = matchMedia('(pointer: fine)').matches && innerWidth >= 1024;
  return { dpr: Math.min(devicePixelRatio || 1, desk ? 2 : 1.5), msaa: coarse() ? 2 : 4, shadow: coarse() ? 1024 : 2048 };
}

/**
 * Whether the reveal may run here at all: never under reduced motion, never on a phone in the flat mode (`PHONE_FLAT`,
 * the pre-approved fallback), never without WebGL2. Cheap checks only: no context is created before the waits.
 */
function allowed(reduced: () => boolean): boolean {
  if (reduced()) return false;
  if (PHONE_FLAT && (coarse() || innerWidth <= PHONE_MAX)) return false;
  return typeof WebGL2RenderingContext !== 'undefined';
}

/** A real WebGL2 context can be made (a blocklisted GPU has the global and no context). Run only after the waits. */
function webgl2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/** Resolves on `abort` too, so every wait ends when the hero is disposed. */
function until(signal: AbortSignal | undefined, arm: (done: () => void) => () => void): Promise<void> {
  return new Promise((resolve) => {
    let disarm = () => {};
    const done = () => {
      disarm();
      signal?.removeEventListener('abort', done);
      resolve();
    };
    signal?.addEventListener('abort', done, { once: true });
    disarm = arm(done);
  });
}

const loaded = (signal?: AbortSignal) =>
  until(signal, (done) => {
    if (document.readyState === 'complete') {
      done();
      return () => {};
    }
    addEventListener('load', done, { once: true });
    return () => removeEventListener('load', done);
  });

const INTENT = ['pointermove', 'pointerdown', 'wheel', 'touchstart', 'scroll'] as const;

/** An idle callback or the first pointer or scroll intent, whichever is first (§3.2). */
const idleOrIntent = (signal?: AbortSignal) =>
  until(signal, (done) => {
    const ric = typeof requestIdleCallback === 'function';
    const id = ric ? requestIdleCallback(done, { timeout: IDLE_CEILING }) : setTimeout(done, 200);
    for (const t of INTENT) addEventListener(t, done, { once: true, passive: true, capture: true });
    return () => {
      if (ric) cancelIdleCallback(id as number);
      else clearTimeout(id as ReturnType<typeof setTimeout>);
      for (const t of INTENT) removeEventListener(t, done, { capture: true });
    };
  });

/** React owns the canvas host: the engine adds the canvas only once hydration is done, so it can never mismatch. */
const hydrated = (signal?: AbortSignal) =>
  until(signal, (done) => {
    const html = document.documentElement;
    if (html.getAttribute('data-hydrated') === '1') {
      done();
      return () => {};
    }
    const mo = new MutationObserver(() => html.getAttribute('data-hydrated') === '1' && done());
    mo.observe(html, { attributes: true, attributeFilter: ['data-hydrated'] });
    return () => mo.disconnect();
  });

/**
 * Loads and starts the reveal in `host` (§3.2, §7.1). Resolves to `null`, leaving the flat mark, under reduced motion,
 * without WebGL2, in the phone flat mode, when a chunk is rejected (the soft-failure path has then run), when the
 * reveal throws as it starts (its canvas removed), or when `signal` aborts first. On the reveal's first frame its canvas fades in over the flat mark, in the same box.
 */
export async function loadHero(host: HTMLElement, { signal, reduced, loadChunk, ease, onLost }: HeroLoadDeps): Promise<Reveal | null> {
  if (!allowed(reduced)) return null;
  await loaded(signal);
  await idleOrIntent(signal);
  await hydrated(signal);
  if (signal?.aborted || !webgl2()) return null;
  let mods: [RevealModule, GlyphsModule];
  try {
    mods = await Promise.all([loadChunk<RevealModule>('hero-three'), loadChunk<GlyphsModule>('glyphs')]);
  } catch {
    return null; // loadChunk has run the soft-failure path: the flat mark stays
  }
  if (signal?.aborted) return null;
  const [{ start }, { default: glyphs }] = mods;
  // start() appends its canvas before the renderer exists, and the renderer's constructor throws when the context
  // fails (§3.2: the flat mark stays). Take the canvas back out, so nothing covers the flat mark.
  const had = new Set(host.querySelectorAll('canvas'));
  try {
    const r = start(host, { ghost: GHOST, glyphs, ease, ...renderSettings() });
    host.querySelector('canvas')?.addEventListener('webglcontextlost', onLost, { once: true, signal });
    return r;
  } catch {
    host.querySelectorAll('canvas').forEach((c) => had.has(c) || c.remove());
    return null;
  }
}
