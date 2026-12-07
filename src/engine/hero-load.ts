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
 * the pre-approved fallback), never without WebGL2 (a software renderer counts as none, `webgl2()`). Cheap checks only: no context is created before the waits.
 */
function allowed(reduced: () => boolean): boolean {
  if (reduced()) return false;
  if (PHONE_FLAT && (coarse() || innerWidth <= PHONE_MAX)) return false;
  return typeof WebGL2RenderingContext !== 'undefined';
}

/** A software rasteriser's renderer string (Chromium's SwiftShader, Mesa's llvmpipe, lavapipe and softpipe, Windows' Basic Render Driver). */
const SOFTWARE = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render/i;
/** The longest wait for the worker's answer; no answer leaves the flat mark. */
const PROBE_CEILING = 3000;

type Probe = 'hardware' | 'software' | 'none';

/**
 * The probe itself, written to run in a worker or on the page. Chromium marks its fallback rasteriser as a major
 * performance caveat (no context with `failIfMajorPerformanceCaveat`); a forced one (`--use-angle=swiftshader`) only shows
 * in the renderer string. `tell` (the worker) tells a caveat from no context at all with a second, plain context, so
 * "none" (a worker that can't make WebGL2 on an OffscreenCanvas, as Safari 16) can be asked again on the page; the page
 * never makes that second context, which on SwiftShader would block it. Self-contained: it is stringified into the worker.
 */
function probe(make: () => HTMLCanvasElement | OffscreenCanvas, software: string, tell: boolean): Probe {
  try {
    const gl = make().getContext('webgl2', { failIfMajorPerformanceCaveat: true }) as WebGL2RenderingContext | null;
    if (!gl) {
      const plain = tell ? (make().getContext('webgl2') as WebGL2RenderingContext | null) : null;
      plain?.getExtension('WEBGL_lose_context')?.loseContext();
      return plain ? 'software' : 'none';
    }
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return new RegExp(software, 'i').test(renderer) ? 'software' : 'hardware';
  } catch {
    return 'none';
  }
}

/** The probe on the page: a hardware context or nothing. */
const onPage = () => probe(() => document.createElement('canvas'), SOFTWARE.source, false) === 'hardware';

/**
 * A real, hardware WebGL2 context can be made (a blocklisted GPU has the global and no context). A software renderer
 * counts as none (§3.2): it draws the reveal on the CPU, on the main thread, for seconds (PageSpeed's GPU-less servers,
 * a visitor without a GPU driver), so the flat mark stays. The probe runs in a worker on an OffscreenCanvas: the first
 * context on SwiftShader blocks its thread for 0.5–2 s while the rasteriser starts. Where the worker can't answer (no
 * OffscreenCanvas or Worker, a worker the page's CSP refuses, no WebGL2 in a worker) it runs on the page; a worker that
 * never answers leaves the flat mark. Run only after the waits.
 */
function webgl2(): Promise<boolean> {
  if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return Promise.resolve(onPage());
  return new Promise((resolve) => {
    let url = '',
      w: Worker | null = null,
      timer = 0,
      over = false;
    const done = (ok: () => boolean) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      w?.terminate();
      if (url) URL.revokeObjectURL(url);
      resolve(ok());
    };
    try {
      const src = `const probe=${probe.toString()};postMessage(probe(()=>new OffscreenCanvas(1,1),${JSON.stringify(SOFTWARE.source)},true))`;
      url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      w = new Worker(url);
      w.onmessage = (e: MessageEvent<Probe>) => done(() => (e.data === 'none' ? onPage() : e.data === 'hardware'));
      w.onerror = () => done(onPage);
      timer = window.setTimeout(() => done(() => false), PROBE_CEILING);
    } catch {
      done(onPage);
    }
  });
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

/** The code texture's face (§6.2: JetBrains Mono 700, only inside the reveal's canvas): no @font-face or preload on the page. */
const CODE_FONT = { family: 'v3 code', url: '/fonts/JetBrainsMono-700.woff2', weight: '700' };

/**
 * Loads the code face with the FontFace API, started beside the reveal's chunks once the probe has passed, so its fetch
 * runs in parallel with theirs (never on the flat path). If it fails, the site's mono (IBM Plex Mono 500, the family
 * next/font registered) draws the code instead, silently. Never rejects. Resolves to the canvas font.
 */
async function codeFont(): Promise<string> {
  try {
    const face = new FontFace(CODE_FONT.family, `url(${CODE_FONT.url}) format('woff2')`, { weight: CODE_FONT.weight, display: 'swap' });
    document.fonts.add(await face.load());
    return `${CODE_FONT.weight} 160px "${CODE_FONT.family}"`;
  } catch {
    const plex = getComputedStyle(document.body).getPropertyValue('--font-mono').trim() || 'ui-monospace, monospace';
    await document.fonts?.load(`500 160px ${plex}`).catch(() => {});
    return `500 160px ${plex}`;
  }
}

const INTENT = ['pointermove', 'pointerdown', 'wheel', 'touchstart', 'scroll'] as const;

/** An idle callback or the first pointer or scroll intent, whichever is first (§3.2). */
const idleOrIntent = (signal?: AbortSignal) =>
  until(signal, (done) => {
    const ric = typeof requestIdleCallback === 'function';
    // No idle callback (WebKit): the next frame, then a macrotask after it, so `load`'s own work and the first paint
    // after it are done; the 200 ms timer only for a hidden tab, where frames never come.
    let raf = 0,
      next: ReturnType<typeof setTimeout> | undefined;
    const id = ric ? requestIdleCallback(done, { timeout: IDLE_CEILING }) : setTimeout(done, 200);
    if (!ric) raf = requestAnimationFrame(() => (next = setTimeout(done, 0)));
    for (const t of INTENT) addEventListener(t, done, { once: true, passive: true, capture: true });
    return () => {
      if (ric) cancelIdleCallback(id as number);
      else {
        clearTimeout(id as ReturnType<typeof setTimeout>);
        cancelAnimationFrame(raf);
        clearTimeout(next);
      }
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
 * without hardware WebGL2, in the phone flat mode, when a chunk is rejected (the soft-failure path has then run), when the
 * reveal throws as it starts (its canvas removed), or when `signal` aborts first. On the reveal's first frame its canvas fades in over the flat mark, in the same box.
 */
export async function loadHero(host: HTMLElement, { signal, reduced, loadChunk, ease, onLost }: HeroLoadDeps): Promise<Reveal | null> {
  if (!allowed(reduced)) return null;
  await loaded(signal);
  await idleOrIntent(signal);
  await hydrated(signal);
  if (signal?.aborted || !(await webgl2()) || signal?.aborted) return null;
  // The code face starts with the chunks, not after them: three fetches in parallel instead of in series.
  const font = codeFont();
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
    const r = start(host, { ghost: GHOST, glyphs, ease, font, ...renderSettings() });
    host.querySelector('canvas')?.addEventListener('webglcontextlost', onLost, { once: true, signal });
    return r;
  } catch {
    host.querySelectorAll('canvas').forEach((c) => had.has(c) || c.remove());
    return null;
  }
}
