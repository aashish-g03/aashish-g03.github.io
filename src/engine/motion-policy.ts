import type { MotionPolicy } from './services';

const QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Reduced motion, live (§3.3: a change applies at once). Every animating module subscribes in its mount. One
 * subscriber that throws never stops the others from hearing the change.
 */
export function createMotionPolicy(): MotionPolicy {
  const mq = matchMedia(QUERY);
  const subs = new Set<(reduced: boolean) => void>();
  const onChange = (e: MediaQueryListEvent) => {
    for (const fn of [...subs]) {
      try {
        fn(e.matches);
      } catch (err) {
        console.error('[v3] reduced-motion subscriber failed', err);
      }
    }
  };
  mq.addEventListener('change', onChange);
  return {
    reduced: () => mq.matches,
    subscribe(fn) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
    dispose() {
      mq.removeEventListener('change', onChange);
      subs.clear();
    },
  };
}
