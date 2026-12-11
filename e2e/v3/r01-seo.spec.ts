import fs from 'node:fs';
import { test, expect } from './fixtures';
import { projects } from '@/content/work';
import { site } from '@/content/site';

/** R1 (§4.1): titles, descriptions, canonicals and og:url unique per route; og.jpg shared but for the pages with their own (T12). */

const PAGES = ['/', '/projects/', '/projects/handoff-graph/', '/projects/crewmate/', '/projects/spark-lakehouse-etl/', '/projects/resume-forge/', '/experience/', '/contact/'];

/**
 * SEO T12: the pages with their own share image (public/og/, from scripts/make-og-pages.mjs); the rest share og.jpg
 * (spark-lakehouse-etl and resume-forge have their own since update 8).
 */
const OWN_OG: Record<string, string> = {
  '/projects/handoff-graph/': '/og/handoff-graph.jpg',
  '/projects/crewmate/': '/og/crewmate.jpg',
  '/projects/spark-lakehouse-etl/': '/og/spark-lakehouse-etl.jpg',
  '/projects/resume-forge/': '/og/resume-forge.jpg',
  '/experience/': '/og/experience.jpg',
};

/** A JPEG's [width, height], from its first SOF0–SOF2 frame header. */
function jpegSize(b: Buffer): [number, number] {
  expect(b.subarray(0, 3).toString('hex')).toBe('ffd8ff');
  for (let i = 2; i < b.length; ) {
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error('no SOF marker');
}

test('every page has a unique title, description, canonical and og:url; share images as T12 sets them @d1440', async ({ page }) => {
  const seen = { title: new Set<string>(), description: new Set<string>(), canonical: new Set<string>() };
  for (const p of PAGES) {
    await page.goto(p);
    const title = await page.title();
    const description = (await page.locator('meta[name="description"]').getAttribute('content')) ?? '';
    const canonical = (await page.locator('link[rel="canonical"]').getAttribute('href')) ?? '';
    expect(description, p).toMatch(/.{20,}/);
    expect(canonical, p).toBe(`https://www.aashishgupta.tech${p}`);
    for (const [k, v] of [['title', title], ['description', description], ['canonical', canonical]] as const) {
      expect(seen[k].has(v), `${p} ${k} duplicates another page`).toBe(false);
      seen[k].add(v);
    }
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
    const img = `https://www.aashishgupta.tech${OWN_OG[p] ?? '/og.jpg'}`;
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', img);
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', img);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /\S/);
  }
  expect(fs.existsSync('out/og.jpg')).toBe(true);
});

test('the pages with their own share image each have a distinct 1200×630 JPEG in the export @d1440', () => {
  const files = Object.values(OWN_OG);
  expect(new Set(files).size).toBe(files.length);
  for (const f of files) {
    const b = fs.readFileSync(`out${f}`);
    expect(jpegSize(b), f).toEqual([1200, 630]);
    expect(b.length, f).toBeLessThan(200_000);
  }
  expect(jpegSize(fs.readFileSync('out/og.jpg'))).toEqual([1200, 630]);
  // Not hashed, so never immutable: a day, then revalidated in the background (Dec 9).
  expect(fs.readFileSync('out/_headers', 'utf8')).toMatch(/^\/og\/\*\n {2}Cache-Control: public, max-age=86400, stale-while-revalidate=604800$/m);
  // No candidate folder ships (the owner picked Handoff Graph's figure card, Dec 9).
  expect(fs.existsSync('out/og/alt'), 'no /og/alt/ in the export').toBe(false);
});

// SEO T5a: one <h1> per page as served (the export's HTML, what a crawler reads); a project page's is the project's name.
test('every exported page has one h1; a project page names its project there @d1440', () => {
  for (const p of PAGES) {
    const html = fs.readFileSync(`out${p}index.html`, 'utf8');
    const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'));
    expect(h1s, p).toHaveLength(1);
    const proj = projects.find((x) => p === `/projects/${x.slug}/`);
    if (proj) expect(h1s[0], p).toBe(proj.title);
  }
});

// SEO T6: a board's link to a project is its name (the title, stretched over the card), never the face's demo text.
test('the board links to each project with its name as the anchor text @d1440', () => {
  for (const p of ['/', '/projects/']) {
    const html = fs.readFileSync(`out${p}index.html`, 'utf8');
    const list = html.match(/<ul class="plist">([\s\S]*?)<\/ul>/)![1];
    const links = [...list.matchAll(/<a\b[^>]*href="(\/projects\/[^"]+\/)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1], m[2].replace(/<[^>]+>/g, '')]);
    expect(links, p).toEqual(projects.map((x) => [`/projects/${x.slug}/`, x.title]));
  }
});

// SEO T7: _headers marks the RSC payloads noindex by name (/index.txt, /*/index.txt); a new kind of .txt from Next would
// escape it and be indexed. Only llms.txt and robots.txt are meant for crawlers.
test('every exported .txt is an RSC index.txt that _headers marks noindex, or llms.txt / robots.txt @d1440', () => {
  const txt = (fs.readdirSync('out', { recursive: true }) as string[]).filter((f) => f.endsWith('.txt') && !f.startsWith('_next'));
  for (const f of txt) expect(f, f).toMatch(/^(llms\.txt|robots\.txt|(.+\/)?index\.txt)$/);
  const headers = fs.readFileSync('out/_headers', 'utf8');
  expect(headers).toMatch(/^\/index\.txt\n {2}X-Robots-Tag: noindex$/m);
  expect(headers).toMatch(/^\/\*\/index\.txt\n {2}X-Robots-Tag: noindex$/m);
});

test('the share image is a JPEG under 120KB @d1440', () => {
  expect(fs.existsSync('out/og.png')).toBe(false);
  expect(fs.statSync('out/og.jpg').size).toBeLessThan(120_000);
  expect(fs.readFileSync('out/og.jpg').subarray(0, 3).toString('hex')).toBe('ffd8ff');
});

// SEO T8: Google fetches the favicon by URL (a data: URI is no file it can crawl): every icon link names a file the
// export holds, at the size it claims.
test('the favicons are files at stable URLs: ico 48, svg, png 192, apple-touch 180 @d1440', async ({ page }) => {
  await page.goto('/');
  const links = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((ls) =>
    ls.map((l) => ({ rel: l.getAttribute('rel'), href: l.getAttribute('href') ?? '', sizes: l.getAttribute('sizes') })),
  );
  expect(links.map((l) => l.href).sort()).toEqual(['/apple-touch-icon.png', '/favicon.ico', '/favicon.svg', '/icon.png']);
  const png = (f: string) => fs.readFileSync(f);
  const dims = (b: Buffer) => [b.readUInt32BE(16), b.readUInt32BE(20)];
  expect(dims(png('out/icon.png'))).toEqual([192, 192]);
  expect(dims(png('out/apple-touch-icon.png'))).toEqual([180, 180]);
  const ico = png('out/favicon.ico');
  expect([ico.readUInt16LE(2), ico[6], ico[7]]).toEqual([1, 48, 48]);
  expect(fs.readFileSync('out/favicon.svg', 'utf8')).toMatch(/^<svg/);
  for (const l of links) expect((await page.request.get(l.href)).status(), l.href).toBe(200);
});

test('404 is a quiet page: its line, Back home, no canvas, no composer, no hash redirect @d1440', async ({ page }) => {
  await page.goto('/404.html');
  await expect(page.getByText("This page doesn't exist.")).toBeVisible();
  const back = page.getByRole('link', { name: 'Back home' });
  await expect(back).toBeVisible();
  await expect(back).toHaveAttribute('href', '/');
  // PB6 U55: the site's pages in a row beside it, under their index labels.
  for (const [name, href] of [
    ['Projects', '/projects/'],
    ['Experience', '/experience/'],
    ['Contact', '/contact/'],
  ])
    await expect(page.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
  expect(await page.locator('canvas').count()).toBe(0);
  expect(await page.getByTestId('composer').count()).toBe(0);
  const html = fs.readFileSync('out/404.html', 'utf8');
  expect(html).not.toMatch(/location\.replace/);
  expect(html).not.toMatch(/rel="canonical"/);
});

test('home is a ProfilePage about the Person (sameAs links, Delhi NCR); project pages describe their code @d1440', async ({ page }) => {
  await page.goto('/');
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(ld['@type']).toBe('ProfilePage');
  const person = ld.mainEntity;
  expect(person['@type']).toBe('Person');
  expect(person.address.addressLocality).toBe('Delhi NCR');
  expect(person.sameAs).toEqual(expect.arrayContaining(['https://github.com/aashish-g03', 'https://www.linkedin.com/in/aashish03', 'https://dev.to/aashish_g']));
  // Existing facts only: no email, no phone (owner). No image and no dates until the owner supplies them (SEO T4).
  expect(JSON.stringify(ld)).not.toMatch(/telephone|"email"|gmail|"image"|"dateCreated"|"dateModified"/i);
  expect(person.description).toBe(site.description);
  expect(person.worksFor.url).toMatch(/^https:\/\//);
  expect(person.alumniOf.url).toMatch(/^https:\/\//);
  // Every knowsAbout term is the site's own words: it shows in some exported page's text (JSON-LD aside).
  const text = ['', 'projects/', 'experience/', ...projects.map((x) => `projects/${x.slug}/`)]
    .map((p) => fs.readFileSync(`out/${p}index.html`, 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, ''))
    .join('\n');
  expect(person.knowsAbout.length).toBeGreaterThan(0);
  for (const t of person.knowsAbout) expect(text, t).toContain(t);
  await page.goto('/projects/crewmate/');
  const code = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
  expect(code).toMatchObject({ '@type': 'SoftwareSourceCode', codeRepository: 'https://github.com/aashish-g03/crewmate' });
});

test('llms.txt is Markdown with an H1 and links every page and project @d1440', () => {
  const md = fs.readFileSync('out/llms.txt', 'utf8');
  expect(md.split('\n')[0]).toBe('# Aashish Gupta');
  for (const p of PAGES) expect(md).toContain(`(https://www.aashishgupta.tech${p})`);
});

test('the sitemap lists home, projects, each project, experience and contact @d1440', () => {
  const xml = fs.readFileSync('out/sitemap.xml', 'utf8');
  for (const p of PAGES) expect(xml).toContain(`<loc>https://www.aashishgupta.tech${p}</loc>`);
  // SEO T9: no changefreq or priority (Google ignores them), and no lastmod unless it is a real content date (none is).
  expect(xml).not.toMatch(/<changefreq>|<priority>|<lastmod>/);
});

const LEGACY: [string, string][] = [
  ['#/works', '/projects/'],
  ['#/experience', '/experience/'],
  ['#/resume', '/experience/'],
  ['#/contact', '/contact/'],
  ['#/message-me', '/contact/'],
  ['#/getintouch', '/contact/'],
];
for (const [hash, to] of LEGACY)
  test(`legacy ${hash} lands on ${to} @d1440`, async ({ page }) => {
    await page.goto(`/${hash}`);
    await page.waitForURL(`**${to}`);
    expect(new URL(page.url()).pathname).toBe(to);
  });

test('legacy #/about lands on the About section @d1440', async ({ page }) => {
  await page.goto('/#/about');
  await page.waitForURL(/\/#about$/);
  await page.waitForTimeout(800);
  await expect(page.locator('[data-sec="about"]')).toBeInViewport();
});

test('a hash-only change to a legacy route still redirects @d1440', async ({ page }) => {
  await page.goto('/#about');
  await page.evaluate(() => (location.hash = '#/contact'));
  await page.waitForURL('**/contact/');
  expect(new URL(page.url()).pathname).toBe('/contact/');
});

test('analytics never loads off the production hosts @d1440', async ({ page }) => {
  const hits: string[] = [];
  page.on('request', (r) => {
    if (/googletagmanager|google-analytics/.test(r.url())) hits.push(r.url());
  });
  await page.goto('/');
  await page.waitForTimeout(1500);
  expect(hits).toEqual([]);
});
