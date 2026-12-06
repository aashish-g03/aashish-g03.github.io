// The lazy engine chunks. URLs come from the engine script's data-v3-chunks (never currentScript: null in a module).

export type ChunkName = 'router' | 'hero-three' | 'glyphs';

let onFailure: (name: string) => void = () => {};

/** main.ts passes `degrade` here (Task 21), so this module imports nothing from main.ts. */
export function setChunkFailure(fn: (name: string) => void): void {
  onFailure = fn;
}

export function chunks(): Record<ChunkName, string> {
  const el = document.querySelector<HTMLScriptElement>('script[data-v3-chunks]')!;
  return JSON.parse(el.dataset.v3Chunks!) as Record<ChunkName, string>;
}

/** Resolves at `load` (at once if it has passed): when the engine's own lazy code may be asked for, after the paint. */
export const loaded = (signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (document.readyState === 'complete') resolve();
    else addEventListener('load', () => resolve(), { once: true, signal });
  });

/** Imports a chunk; a rejection takes the soft-failure path, then rethrows. */
export async function loadChunk<T>(name: ChunkName): Promise<T> {
  try {
    return (await import(/* webpackIgnore: true */ chunks()[name])) as T;
  } catch (err) {
    onFailure(name);
    throw err;
  }
}
