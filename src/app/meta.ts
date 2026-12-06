import type { Metadata } from 'next';
import { site } from '@/content/site';

/** Per-route metadata (§4.1): unique title, description, canonical and og:url; one shared og.jpg (plan call P1). */
export function pageMeta(path: string, title: string | { absolute: string }, description: string): Metadata {
  const ogTitle = typeof title === 'string' ? `${title} · ${site.name}` : title.absolute;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: 'website', siteName: site.name, url: path, title: ogTitle, description, images: [site.ogImage] },
    twitter: { card: 'summary_large_image', title: ogTitle, description, images: ['/og.jpg'] },
  };
}
