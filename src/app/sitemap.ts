import type { MetadataRoute } from 'next';
import { SLUGS } from '@/content/ids';
import { site } from '@/content/site';

export const dynamic = 'force-static';

/** §4.1: Home, Projects, each project, Experience and Contact. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/projects/', ...SLUGS.map((s) => `/projects/${s}/`), '/experience/', '/contact/'].map((p) => ({
    url: `${site.url}${p}`,
    changeFrequency: 'monthly',
    priority: p === '/' ? 1 : 0.7,
  }));
}
