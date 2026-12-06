import WIDTHS from './widths.json';

const widthOf = (src: string): number | undefined => (WIDTHS as Record<string, number>)[src];

/**
 * The srcset. With `sizes`, width descriptors from the files' true widths (`scripts/export-media.mjs` writes them), so a
 * phone picks the smallest file that covers its slot (§3.2); a pair of equal width is one entry. Without, 1x/2x density.
 */
function srcSetOf(src: string, x2: string, two: boolean, sizes?: string): { srcSet?: string; sizes?: string } {
  if (!two || x2 === src) return {};
  const w1 = widthOf(src);
  const w2 = widthOf(x2);
  // A file exported at one size only (no @2x in the widths map, batch D): its own width alone.
  if (sizes && w1 && !w2) return { srcSet: `${src} ${w1}w`, sizes };
  if (!sizes || !w1 || !w2) return { srcSet: `${src} 1x, ${x2} 2x` };
  return { srcSet: w2 > w1 ? `${src} ${w1}w, ${x2} ${w2}w` : `${src} ${w1}w`, sizes };
}

/** The file an `Img` of `src` would use, for warming it before it mounts (the detail's strip during the scan, U18). */
export function imgSources(src: string, two = true, sizes?: string): { src: string; srcSet?: string; sizes?: string } {
  return { src, ...srcSetOf(src, src.replace(/\.webp$/, '@2x.webp'), two, sizes) };
}

/**
 * How an image loads (§3.2, Task 26b):
 * - `lcp`: the page's LCP image, eager at high fetch priority
 * - `eager`: eager, default priority
 * - `lazy`: the browser's lazy loading (the default)
 * - `deferred`: no `src` in the HTML. The head script copies `data-defer-src`, `-srcset` and `-sizes` in on `load`, on
 *   every route and with or without the engine, so the file is never requested before the LCP. The image stays
 *   `loading="lazy"` after the swap. A `<noscript>` copy is the no-JS image; CSS hides the src-less one there, so each
 *   slot shows one image. Never `data-src`, which is the GIF swap's (Task 44b).
 *   With `now` (a media query), the image sits in a `<picture>` whose `<source media={now}>` carries the file, so where
 *   the query matches it loads at once (a desktop LCP image) and is deferred only elsewhere; after the swap the source
 *   still wins there, so nothing is fetched twice. It stays lazy: the preload scanner tests the query against the
 *   default 980 px layout viewport on a phone, so an eager one would be fetched there before the LCP.
 */
export type Load = 'lcp' | 'eager' | 'lazy' | 'deferred';

/** An exported image (Task 11): the 1× WebP with its @2x pair (`two={false}` for files exported at one size). */
export function Img({
  src,
  alt,
  className,
  load = 'lazy',
  now,
  sizes,
  two = true,
  width,
  height,
  ...data
}: {
  src: string;
  alt: string;
  className?: string;
  load?: Load;
  /** `deferred` only: a media query where the image loads at once instead (see `Load`). */
  now?: string;
  two?: boolean;
  /** The slot's rendered width (a `sizes` value): switches the srcset to width descriptors. */
  sizes?: string;
  /** The intrinsic size: reserves the box before a lazy image loads (CSS keeps height:auto). */
  width?: number;
  height?: number;
  [k: `data-${string}`]: string | undefined;
}) {
  const x2 = src.replace(/\.webp$/, '@2x.webp');
  const set = srcSetOf(src, x2, two, sizes);
  const common = {
    className,
    alt,
    width,
    height,
    decoding: 'async' as const,
    draggable: false,
    ...data,
  };
  const deferredImg = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...common}
      loading="lazy"
      data-defer-src={src}
      data-defer-srcset={set.srcSet}
      data-defer-sizes={set.sizes}
      suppressHydrationWarning
    />
  );
  if (load === 'deferred')
    return (
      <>
        {now ? (
          <picture>
            <source media={now} srcSet={set.srcSet ?? src} sizes={set.sizes} />
            {deferredImg}
          </picture>
        ) : (
          deferredImg
        )}
        <noscript>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img {...common} src={src} {...set} loading="lazy" />
        </noscript>
      </>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...common} src={src} {...set} loading={load === 'lazy' ? 'lazy' : 'eager'} fetchPriority={load === 'lcp' ? 'high' : undefined} />
  );
}
