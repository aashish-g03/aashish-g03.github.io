// The module contract (§9.1 rule 7) and the hard-failure path (plan "Writers and the failure state").
import { restoreReadableState } from '@/lib/boot/restore';
import { clearQueued } from '@/lib/v3-events';
import { resetServices } from './services';

export type Dispose = () => void;
export type Mount = (root: Document) => Dispose;

/** The engine's module names (the plan's), one live instance each. A task that adds a module adds its name here. */
export type ModuleName =
  | 'frame'
  | 'land'
  | 'history'
  | 'hero'
  | 'beats'
  | 'panels'
  | 'acts'
  | 'reading'
  | 'scenes'
  | 'composer'
  | 'takeover'
  | 'index'
  | 'strip'
  | 'ask'
  | 'drum'
  | 'mail';

type Live = { name: ModuleName; dispose: Dispose };

/** The live instances, in mount order: one per module name. */
let live: Live[] = [];
let stopped = false;
let onPageHide: ((e: PageTransitionEvent) => void) | null = null;

function disposeAll(): void {
  const mods = live;
  live = [];
  for (const m of mods.reverse()) {
    try {
      m.dispose();
    } catch {
      /* one failing dispose never stops the others */
    }
  }
}

function unlisten(): void {
  if (onPageHide) removeEventListener('pagehide', onPageHide);
  onPageHide = null;
}

/** Runs one step of a failure path; a step that throws never stops the steps after it. */
export function step(fn: () => void): void {
  try {
    fn();
  } catch {
    /* the remaining steps still run */
  }
}

/** True once the hard-failure path has run: nothing of the engine runs afterwards. */
export function failed(): boolean {
  return stopped;
}

/**
 * The hard-failure path: dispose every mounted module (reverse order), drop the services and every queued command, show
 * the page in full, and hand the board back to itself (no `data-engine`). Runs once; one console error.
 */
function hardFail(name: string, err: unknown): void {
  if (stopped) return;
  stopped = true;
  step(unlisten);
  step(disposeAll);
  step(resetServices);
  step(clearQueued);
  step(() => restoreReadableState());
  step(() => document.documentElement.removeAttribute('data-engine'));
  console.error('[v3] engine stopped:', name, err);
}

/** Runs `fn`; on a throw, takes the hard-failure path and returns null. After a failure it runs nothing. */
export function guard<T>(name: string, fn: () => T): T | null {
  if (stopped) return null;
  try {
    return fn();
  } catch (err) {
    hardFail(name, err);
    return null;
  }
}

/** Listeners that re-apply a kept module's state after the soft-failure path's restore (see `afterRestore`). */
let restoreListeners: (() => void)[] = [];

/**
 * Registers `fn` to run after the soft-failure path has restored the page and dropped the writers. A kept module
 * (composer machine, takeover, index, ask) re-applies its current state there, since `restoreReadableState()` strips
 * engine-set attributes from every element. Returns the unregister; call it from the module's dispose.
 */
export function afterRestore(fn: () => void): () => void {
  restoreListeners.push(fn);
  return () => {
    restoreListeners = restoreListeners.filter((f) => f !== fn);
  };
}

/** Runs every `afterRestore` listener, each guarded: one that throws never stops the rest. */
export function runAfterRestore(): void {
  for (const fn of [...restoreListeners]) step(fn);
}

/** Disposes the named live modules only (the soft-failure path drops the writers and keeps the rest). */
export function disposeModules(names: readonly ModuleName[]): void {
  const drop = live.filter((m) => names.includes(m.name));
  live = live.filter((m) => !names.includes(m.name));
  for (const m of drop.reverse()) step(m.dispose);
}

/**
 * Mounts each module in order, each in its own try/catch. Mounting again disposes every live instance first, so there is
 * one live instance per name. Everything is disposed on `pagehide` unless the page goes into the bfcache.
 */
export function mountAll(mods: Partial<Record<ModuleName, Mount>>): { dispose: Dispose; failed: ModuleName | 'engine' | null } {
  const dispose: Dispose = () => {
    unlisten();
    disposeAll();
  };
  if (stopped) return { dispose, failed: 'engine' };
  disposeAll();
  for (const [name, mount] of Object.entries(mods) as [ModuleName, Mount][]) {
    let d: Dispose | undefined;
    try {
      d = mount(document);
    } catch (err) {
      hardFail(name, err);
      return { dispose, failed: name };
    }
    live.push({ name, dispose: d });
  }
  if (!onPageHide) {
    onPageHide = (e) => {
      if (!e.persisted) dispose();
    };
    addEventListener('pagehide', onPageHide);
  }
  return { dispose, failed: null };
}
