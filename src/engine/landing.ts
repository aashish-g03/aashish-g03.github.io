// Where a load lands (§9.1 rule 1) and the section under the index line: a leaf module (it imports no engine module),
// so the beat player and the landing memory share it without an import cycle.
import { HOME_PATHS } from '@/lib/home';
import type { SectionId } from '@/content/types';

/**
 * Home's sections in page order, read from the page (`[data-sec]`, rendered from `ids.ts`'s SECTIONS): the engine
 * imports no content module, so it loads no chunk it would share with the router (checkpoint 6, E).
 */
const sectionEls = () => [...document.querySelectorAll<HTMLElement>('[data-sec]')];
const isSection = (s: string) => sectionEls().some((el) => el.dataset.sec === s);

/** Home: `/`, or `/index.html` when a static host serves the file directly (HOME_PATHS, the head script's list too). */
export const atHome = (): boolean => HOME_PATHS.includes(location.pathname);

/**
 * The section under the index line (.40 of the reading band: from the viewport top to A − 8 px). A plain DOM read
 * until the layout model (Task 31) exists. Null when no section is there (not Home, or above the transcript).
 */
export function sectionAtIndexLine(): SectionId | null {
  const anchor = document.querySelector('[data-testid=plate-anchor]')?.getBoundingClientRect();
  const bottom = anchor && anchor.height > 0 && anchor.top > 0 && anchor.top <= innerHeight ? anchor.top - 8 : innerHeight;
  const line = 0.4 * bottom;
  let at: SectionId | null = null;
  for (const el of sectionEls()) if (el.getBoundingClientRect().top <= line) at = el.dataset.sec as SectionId;
  return at;
}

/**
 * Where this load lands (§9.1 rule 1), the one answer every engine module uses. `data-land` when the head script set it
 * (Home, motion allowed). Without it (reduced motion), the same rules the head script applies (`head.ts`, inline, so
 * kept separate, its logic matching): a known section hash, or `a-<art>` through ART_SECTION; else a restored scroll's
 * section under the index line; else the top.
 */
export function landing(): SectionId | 'top' {
  const l = document.documentElement.getAttribute('data-land');
  if (l) return isSection(l) ? (l as SectionId) : 'top';
  const h = location.hash.slice(1);
  if (h && isSection(h)) return h as SectionId;
  // `a-<art>`: the art's panel (`id="a-<art>"`) sits in its section, so the panel's section is ART_SECTION's answer.
  const sec = h.startsWith('a-') ? document.getElementById(h)?.closest<HTMLElement>('[data-sec]')?.dataset.sec : undefined;
  if (sec) return sec as SectionId;
  return (scrollY > 0 && sectionAtIndexLine()) || 'top';
}
