import type { ComposerGeom, ComposerState } from '@/lib/v3-events';

export type Unsubscribe = () => void;

/** Every input the composer machine accepts (Task 28). */
export type ComposerEvent =
  | { t: 'hide'; by: 'hero' | 'drawer' | 'takeover' }
  | { t: 'unhide'; by: 'hero' | 'drawer' | 'takeover' }
  | { t: 'focus' }
  | { t: 'input'; value: string }
  | { t: 'screen' }
  | { t: 'knob' }
  | { t: 'minimise' }
  | { t: 'scroll'; dy: number; own: boolean }
  | { t: 'contact-written' }
  | { t: 'contact-enter' }
  | { t: 'contact-leave' }
  | { t: 'route-form'; q: string }
  | { t: 'write-message' }
  | { t: 'close-form' }
  | { t: 'sent' };

export interface Machine {
  dispatch(e: ComposerEvent): void;
  state(): ComposerState;
  geometry(): ComposerGeom;
  draft(): string;
  /** Calls `fn` once at once with the current state and geometry, then on every change (never nested). */
  subscribe(fn: (s: ComposerState, g: ComposerGeom) => void): Unsubscribe;
  /** Stops its listeners and timers and drops every subscriber (the hard-failure path and a re-mount). */
  dispose(): void;
}
