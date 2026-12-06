// One service registry per document (plan "Shared services"). main.ts provides; modules only use().
import type { Machine, Unsubscribe } from '@/lib/composer/types';
import type { Model } from './layout-types';

export type { Unsubscribe };
export interface MotionPolicy {
  reduced(): boolean;
  subscribe(fn: (reduced: boolean) => void): Unsubscribe;
  /** Stops listening to the media query and drops every subscriber. */
  dispose(): void;
}
export interface LayoutService {
  model(): Model;
  invalidate(): void;
  subscribe(fn: (m: Model) => void): Unsubscribe;
  /** Stops observing and drops every subscriber. */
  dispose(): void;
}
export type Services = { motion: MotionPolicy; layout: LayoutService; machine: Machine };

const registry: Partial<Services> = {};

export function provide<K extends keyof Services>(k: K, v: Services[K]): void {
  if (k in registry) throw new Error(`service ${k} is already provided`);
  registry[k] = v;
}

export function use<K extends keyof Services>(k: K): Services[K] {
  const v = registry[k];
  if (!v) throw new Error(`service ${k} is not provided yet`);
  return v as Services[K];
}

export function has<K extends keyof Services>(k: K): boolean {
  return k in registry;
}

/**
 * Called by the hard-failure path and before a re-mount. Disposes every service (so nothing of the engine keeps
 * running), then drops them. One failing dispose never stops the others.
 */
export function resetServices(): void {
  for (const k of Object.keys(registry) as (keyof Services)[]) {
    try {
      registry[k]!.dispose();
    } catch {
      /* a failing dispose must not stop the reset */
    }
    delete registry[k];
  }
}
