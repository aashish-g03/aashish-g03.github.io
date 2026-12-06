import type { Metadata } from 'next';
import { FlatMark } from '@/components/home/FlatMark';
import { site } from '@/content/site';

export const metadata: Metadata = { title: 'Not found', alternates: { canonical: null } };

/** The site's own pages under the 404's line (§7.16, polish batch 6 U55): the index's labels, verbatim. */
const PAGES = [
  { id: 'projects', href: '/projects/' },
  { id: 'experience', href: '/experience/' },
  { id: 'contact', href: '/contact/' },
] as const;

/** The 404 (§7.16): the logo, one line, Back home and the site's pages. No canvas, no composer, no hash-redirect script. */
export default function NotFound() {
  return (
    <main id="content" tabIndex={-1} className="quiet">
      <FlatMark className="logo" />
      <h1 className="text-[20px] font-medium">This page doesn&apos;t exist.</h1>
      <nav className="quiet-nav">
        <a href="/">Back home</a>
        {PAGES.map((p) => (
          <a key={p.id} href={p.href}>
            {site.nav.find((n) => n.id === p.id)!.label}
          </a>
        ))}
      </nav>
    </main>
  );
}
