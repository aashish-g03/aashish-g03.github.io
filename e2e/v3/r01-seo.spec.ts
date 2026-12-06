import fs from 'node:fs';
import { test, expect } from './fixtures';

/** R1 (§4.1): titles, descriptions, canonicals and og:url unique per route; one shared og.jpg (plan call P1). */

const PAGES = ['/', '/projects/', '/projects/handoff-graph/', '/projects/crewmate/', '/projects/spark-lakehouse-etl/', '/projects/resume-forge/', '/experience/', '/contact/'];

test('every page has a unique title, description, canonical and og:url; one shared og.jpg @d1440', async ({ page }) => {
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
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/og\.jpg$/);
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', /\/og\.jpg$/);
  }
  expect(fs.existsSync('out/og.jpg')).toBe(true);
});

test('the share image is a JPEG under 120KB @d1440', () => {
  expect(fs.existsSync('out/og.png')).toBe(false);
  expect(fs.statSync('out/og.jpg').size).toBeLessThan(120_000);
  expect(fs.readFileSync('out/og.jpg').subarray(0, 3).toString('hex')).toBe('ffd8ff');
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
  // Existing facts only: no email, no phone (owner).
  expect(JSON.stringify(ld)).not.toMatch(/telephone|"email"|gmail/i);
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
