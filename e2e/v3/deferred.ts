import { experience } from '@/content/experience';
import type { Media } from '@/content/types';
import { projects } from '@/content/work';

/**
 * The deferred images (§3.2, Task 26b), from the content, at a viewport width:
 * - every project strip slide with an image, except the first one above bp-drawer (width > 860), the detail's
 *   desktop LCP image, which loads at once there; a GIF still in that place is never deferred
 * - every Experience slide but the first article's first (the page's LCP image)
 */
const still = (m: Media): string | null =>
  m.kind === 'img' ? m.src : m.kind === 'video' ? m.poster : m.kind === 'gif' ? m.lastFrame : null;

const files = (slides: Media[], keep: number) =>
  slides
    .filter((_, i) => i !== keep)
    .map(still)
    .filter((s): s is string => !!s);

/** The strip slide never deferred at this width: the first with an image, above bp-drawer, or always if it is a GIF
 * still (a <picture> source would override the GIF swap's src, Task 44b). */
const firstKept = (slides: Media[], width: number) => {
  const i = slides.findIndex((m) => m.kind !== 'scene');
  return i >= 0 && (width > 860 || slides[i].kind === 'gif') ? i : -1;
};

const pagesAt = (width: number) => [
  ...projects.map((p) => ({
    url: `/projects/${p.slug}/`,
    files: files(p.slides, firstKept(p.slides, width)),
  })),
  { url: '/experience/', files: experience.flatMap((x, k) => files(x.slides, k === 0 ? 0 : -1)) },
];

/** The routes that carry a deferred image (at any width). */
export const DEFERRED_PAGES: string[] = pagesAt(0)
  .filter((p) => p.files.length)
  .map((p) => p.url);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches the URL of a file deferred at this viewport width, at 1× or @2x. */
export const deferredAt = (width: number) =>
  new RegExp(
    `(${[...new Set(pagesAt(width).flatMap((p) => p.files))].map((f) => esc(f).replace(/\\\.webp$/, '(@2x)?\\.webp')).join('|')})(\\?|$)`,
  );
