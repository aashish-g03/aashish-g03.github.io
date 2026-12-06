// The landing (§9.1 rules 1 and 3, §7.6.1): the writers live in the beat player (Task 32) and where a load lands in
// `landing.ts`; consumers always import them from '@/engine/land'.
import { landAt } from './beats';
import { atHome, sectionAtIndexLine } from './landing';
import type { Mount } from './module';

export { landAt, writeAll, writeThrough } from './beats';
export { atHome, landing, sectionAtIndexLine } from './landing';

/**
 * Home's landing memory (§7.6.1): on `pagehide` it stores `{path, y, sec}` in `sessionStorage['v3.land']` for the
 * restored-scroll landing. A bfcache restore (`pageshow` with `persisted`) is a landing at the section under the index
 * line (§9.1 rule 3).
 */
export const mount: Mount = () => {
  const onHide = () => {
    if (!atHome()) return;
    try {
      // Still in the hero (no section under the index line): store nothing, and drop an older entry, so the next
      // landing is the top, never a section the visitor has since left.
      const sec = sectionAtIndexLine();
      if (!sec) return sessionStorage.removeItem('v3.land');
      sessionStorage.setItem('v3.land', JSON.stringify({ path: location.pathname, y: Math.round(scrollY), sec }));
    } catch {
      /* storage failure means the defaults */
    }
  };
  const onShow = (e: PageTransitionEvent) => {
    if (e.persisted) landAt(sectionAtIndexLine() ?? 'top');
  };
  addEventListener('pagehide', onHide);
  addEventListener('pageshow', onShow);
  return () => {
    removeEventListener('pagehide', onHide);
    removeEventListener('pageshow', onShow);
  };
};
