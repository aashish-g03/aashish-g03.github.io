// The v3:* window events (plan "Events"). React and the engine are separate bundles, so the channel is the window.
import type { ArtId, ProjectSlug } from '@/content/types';

export type ComposerState = 'hidden' | 'bar' | 'plate' | 'form';
export type V3State = { kind: 'take'; art: ArtId } | { kind: 'detail'; slug: ProjectSlug; take?: ArtId };
export type ComposerGeom = { top: number; left: number; width: number; height: number; state: ComposerState };

export interface V3Events {
  'v3:composer': ComposerGeom;
  'v3:composer-request': Record<string, never>;
  'v3:history': { op: 'push' | 'replace' | 'back'; state?: V3State; url?: string; id?: number };
  'v3:history-done': { id: number };
  'v3:pop': { state: V3State | null };
  'v3:route': { path: string };
  'v3:detail': { slug: ProjectSlug | null };
  'v3:open': { slug: ProjectSlug | null };
  'v3:board-ready': Record<string, never>;
}

type Name = keyof V3Events;
type Queued = 'v3:open' | 'v3:route';
type Queue = { live: Partial<Record<Queued, number>> } & { [K in Queued]?: V3Events[K][] };

export function emit<K extends Name>(name: K, detail: V3Events[K]): void {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

export function on<K extends Name>(name: K, fn: (d: V3Events[K]) => void): () => void {
  const h = (e: Event) => fn((e as CustomEvent<V3Events[K]>).detail);
  window.addEventListener(name, h);
  return () => window.removeEventListener(name, h);
}

function queue(): Queue {
  const w = window as unknown as { __v3q?: Queue };
  return (w.__v3q ??= { live: {} });
}

/** Emits; while no drainer is live for `name`, also queues the command so a later drainer replays it. */
export function post<K extends Queued>(name: K, detail: V3Events[K]): void {
  const q = queue();
  if (!q.live[name]) ((q[name] ??= []) as V3Events[K][]).push(detail);
  emit(name, detail);
}

/**
 * Marks `name` live (a count, so overlapping drainers stay live until the last one goes), listens, then replays and
 * empties the queue in order. A throw in `fn` while replaying loses no later command. The unsubscribe releases the mark.
 */
export function drain<K extends Queued>(name: K, fn: (d: V3Events[K]) => void): () => void {
  const q = queue();
  q.live[name] = (q.live[name] ?? 0) + 1;
  const off = on(name, fn);
  const pending = (q[name] ?? []) as V3Events[K][];
  q[name] = [];
  for (const d of pending) {
    try {
      fn(d);
    } catch (err) {
      console.error(`[v3] ${name} replay failed`, err);
    }
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    off();
    q.live[name] = Math.max(0, (q.live[name] ?? 1) - 1);
  };
}

/** Drops every queued command (the hard-failure path, Task 20): nothing stale replays into a board working locally. */
export function clearQueued(): void {
  const q = queue();
  delete q['v3:open'];
  delete q['v3:route'];
}
