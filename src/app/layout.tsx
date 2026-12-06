import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import localFont from 'next/font/local';
import { Hydrated } from '@/components/boot/Hydrated';
import { SkipLink } from '@/components/chrome/SkipLink';
import { SECTIONS } from '@/content/ids';
import { site } from '@/content/site';
import { Analytics } from '@/lib/analytics';
import { headScript } from '@/lib/boot/head';
import { hideCss } from '@/lib/boot/hide-css';
import { ScrewTurner } from '@/lib/motion/screws';
// Written by scripts/build-engine.mjs (git-ignored): run it before next build or tsc (npm run build / typecheck).
import m from '../../public/_v3/manifest.json';
import './globals.css';

// Self-hosted latin subsets (§6.2): Plex Sans is one variable file (400–700). Each is Google's latin subset plus the
// symbols the content draws (→ ↗ in both; the box-drawing set in Mono), fetched from css2 with `text=`, so no arrow
// falls back to a system face. The "scroll" cue is an outline of its Mr Dafoe glyphs (scripts/cue-glyphs.mjs), so
// that font is never loaded.
const plexSans = localFont({ src: './fonts/plex-sans-latin.woff2', weight: '400 700', variable: '--font-plex-sans', display: 'swap' });
const plexMono = localFont({
  src: [
    { path: './fonts/plex-mono-400-latin.woff2', weight: '400' },
    { path: './fonts/plex-mono-500-latin.woff2', weight: '500' },
  ],
  variable: '--font-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: `${site.name} · ${site.hero.role}`, template: `%s · ${site.name}` },
  description: site.description,
  // Inlined, so the browser makes no favicon request; one started before a late LCP paint counts in Lantern's LCP
  // (Task 26b, D1). `public/favicon.svg` stays for anything that asks for the file.
  icons: { icon: `data:image/svg+xml,${encodeURIComponent(readFileSync(path.join(process.cwd(), 'public/favicon.svg'), 'utf8').trim())}` },
};

export const viewport: Viewport = { themeColor: '#EEF1F4' };

const personLd = {
  '@context': 'https://schema.org',
  '@type': 'Person',
  name: site.name,
  url: site.url,
  jobTitle: 'Software Development Engineer II',
  worksFor: { '@type': 'Organization', name: 'Leena AI' },
  alumniOf: { '@type': 'CollegeOrUniversity', name: 'Delhi Technological University' },
  address: { '@type': 'PostalAddress', addressLocality: 'Delhi NCR', addressCountry: 'IN' },
  sameAs: [site.links.github, site.links.linkedin, site.links.devto],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: headScript({ engine: m.engine, chunks: { router: m.router, 'hero-three': m['hero-three'], glyphs: m.glyphs } }),
          }}
        />
        <style dangerouslySetInnerHTML={{ __html: hideCss(SECTIONS) }} />
      </head>
      <body className={`${plexSans.variable} ${plexMono.variable}`}>
        <SkipLink />
        {children}
        <Analytics />
        <Hydrated />
        <ScrewTurner />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(personLd) }} />
      </body>
    </html>
  );
}
