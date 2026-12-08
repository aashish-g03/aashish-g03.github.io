import type { Metadata } from 'next';
import { site } from '@/content/site';

export type ShareImage = { url: string; width: number; height: number; alt: string };

/** A page's own share image (SEO T12): public/og/<name>.jpg, rendered by scripts/make-og-pages.mjs and committed. */
export const pageOgImage = (name: string, alt: string): ShareImage => ({ url: `/og/${name}.jpg`, width: 1200, height: 630, alt });

/**
 * Per-route metadata (§4.1): unique title, description, canonical and og:url. Each project page and /experience/ has its own
 * share image (SEO T12); every other route shares og.jpg (plan call P1).
 */
export function pageMeta(path: string, title: string | { absolute: string }, description: string, image: ShareImage = site.ogImage): Metadata {
  const ogTitle = typeof title === 'string' ? `${title} · ${site.name}` : title.absolute;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: 'website', siteName: site.name, url: path, title: ogTitle, description, images: [image] },
    twitter: { card: 'summary_large_image', title: ogTitle, description, images: [image] },
  };
}
