import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import localFont from 'next/font/local';
import { Hydrated } from '@/components/boot/Hydrated';
import { SkipLink } from '@/components/chrome/SkipLink';
import { SECTIONS } from '@/content/ids';
import { site } from '@/content/site';
import { Analytics } from '@/lib/analytics';
import { WebMcp } from '@/components/WebMcp';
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
  // Crawlable files at stable URLs (SEO T8: Google's favicon needs a file it can fetch, not a data: URI), all the one "a"
  // mark (`public/favicon.svg`; the rasters from scripts/make-icons.mjs). Task 26b inlined it to spare a favicon request
  // before a late LCP paint (Lantern); the owner chose the files (Dec 7).
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icon.png', type: 'image/png', sizes: '192x192' },
    ],
    apple: { url: '/apple-touch-icon.png', sizes: '180x180' },
  },
};

export const viewport: Viewport = { themeColor: '#EEF1F4' };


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
        <WebMcp />
        <ScrewTurner />
      </body>
    </html>
  );
}
