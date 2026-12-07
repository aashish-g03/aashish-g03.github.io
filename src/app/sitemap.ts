import type { MetadataRoute } from 'next';
import { SLUGS } from '@/content/ids';
import { site } from '@/content/site';

export const dynamic = 'force-static';

/**
 * §4.1: Home, Projects, each project, Experience and Contact. URLs only (SEO T9): Google ignores changefreq and priority,
 * and uses lastmod only when it is verifiably the last content change. The build (Workers Builds) can't promise the git
 * history that date would come from, and the build time is no content date, so no lastmod.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/projects/', ...SLUGS.map((s) => `/projects/${s}/`), '/experience/', '/contact/'].map((p) => ({ url: `${site.url}${p}` }));
}
