import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures';
import { ROUTES, delayRoute } from './lib';

/** §9.1 rules 1 and 3: the engine is a module the head script injects (async), never a rendered script tag. */

const htmlOf = (route: string) => path.join('out', route.endsWith('/') ? `${route}index.html` : route);

test('the engine loads as an injected async module on every route @d1440', async ({ page }) => {
  for (const r of ROUTES.filter((r) => r !== '/404.html')) {
    await page.goto(r);
    await page.waitForSelector('html[data-engine=on]', { state: 'attached', timeout: 5000 });
    // A rendered module script would be deferred, and a deferred script delays DOMContentLoaded.
    const html = fs.readFileSync(htmlOf(r), 'utf8');
    expect(html, r).not.toMatch(/<script[^>]*\ssrc="\/_v3\/engine\./);
    const s = await page.evaluate(() => {
      const el = document.querySelector<HTMLScriptElement>('script[data-v3-chunks]');
      return el && { type: el.type, async: el.async, src: el.getAttribute('src'), chunks: JSON.parse(el.dataset.v3Chunks!) };
    });
    expect(s, r).not.toBeNull();
    expect(s!.type, r).toBe('module');
    expect(s!.async, r).toBe(true);
    expect(s!.src, r).toMatch(/^\/_v3\/engine\.[A-Z0-9]+\.js$/i);
    expect(Object.keys(s!.chunks).sort(), r).toEqual(['glyphs', 'hero-three', 'router']);
  }
});

test('a slow engine never delays DOMContentLoaded @d1440', async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => ((window as unknown as { dclAt: number }).dclAt = performance.now()));
  });
  await delayRoute(page, '**/_v3/engine.*.js', 4000);
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForFunction(() => typeof (window as unknown as { dclAt?: number }).dclAt === 'number', null, { timeout: 3500 });
  const gap = await page.evaluate(
    () => (window as unknown as { dclAt: number }).dclAt - performance.getEntriesByName('v3-head')[0].startTime,
  );
  expect(gap).toBeLessThan(1000);
  // The engine had not arrived when the document was ready.
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-engine'))).toBeNull();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
