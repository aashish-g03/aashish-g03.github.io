import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { DEFERRED_PAGES, deferredAt } from './deferred';
import { toTop } from './media';

/**
 * Deferred images (§3.2, §11.3 R4; Task 26b). The project strip slides and every Experience slide but the page's LCP
 * image carry no `src` in the HTML; the head script swaps them in on `load`, on every route, with or without the engine.
 * Lantern counts every request started before the observed LCP, so none may start before it. Above bp-drawer a strip's
 * first image is the detail's LCP image: a `<picture>` source loads it at once there, so it is deferred only on phones.
 */

const PAGES = DEFERRED_PAGES;
/** Two routes with deferred images: a project page and one with a GIF strip. /experience/ has none since Task 44d (its
 * slides after the launch still are inline SVG). */
const TWO = ['/projects/handoff-graph/', '/projects/crewmate/'];
const ENGINE = '**/_v3/engine.*.js';

type Seen = {
  lcp: { t: number; deferred: boolean; first: boolean; el: string } | null;
  load: number;
  reqs: { name: string; t: number }[];
};

/** Keeps every LCP candidate with its element, from before the document exists. */
const watchLcp = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __lcp: { t: number; el: Element | null }[] };
    w.__lcp = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { element: Element | null })[])
        w.__lcp.push({ t: e.startTime, el: e.element });
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });

/** The last LCP entry, the load event's start, and every deferred file's request start (resource timing). */
const seen = (page: Page): Promise<Seen> =>
  page.evaluate((src) => {
    const re = new RegExp(src);
    const all = (window as unknown as { __lcp: { t: number; el: Element | null }[] }).__lcp;
    const last = all[all.length - 1];
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return {
      lcp: last
        ? {
            t: last.t,
            // Deferred here: a deferred image with no <picture> source that matches this viewport.
            deferred:
              !!last.el?.hasAttribute('data-defer-src') &&
              ![...(last.el.parentElement?.tagName === 'PICTURE' ? last.el.parentElement.querySelectorAll('source') : [])].some(
                (x) => matchMedia(x.getAttribute('media') ?? 'all').matches,
              ),
            first: !!last.el && last.el === document.querySelector(':is(.dsc-strip, .dsc-sbox > .exp-strip) figure:not(.sc) img'),
            el: last.el
              ? `${last.el.tagName.toLowerCase()} ${last.el.getAttribute('src') ?? (last.el.textContent ?? '').trim().slice(0, 40)}`
              : 'null',
          }
        : null,
      load: nav.loadEventStart,
      reqs: (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
        .filter((r) => re.test(new URL(r.name).pathname))
        .map((r) => ({ name: new URL(r.name).pathname, t: r.startTime })),
    };
  }, deferredAt(page.viewportSize()!.width).source);

/** After `load`: every deferred image has its swapped attributes, and each one in a rendered slot finishes loading. */
async function expectSwappedAndLoaded(page: Page, where: string) {
  await page.waitForFunction(() => document.readyState === 'complete');
  const imgs = page.locator('img[data-defer-src]');
  const n = await imgs.count();
  expect(n, `${where}: deferred images on the page`).toBeGreaterThan(0);
  let shown = 0;
  for (let i = 0; i < n; i++) {
    const img = imgs.nth(i);
    // A <picture> source that matches this viewport already loads the file: the swap leaves that image alone.
    const now = await img.evaluate((el) =>
      [...(el.parentElement?.tagName === 'PICTURE' ? el.parentElement.querySelectorAll('source') : [])].some(
        (x) => matchMedia(x.getAttribute('media') ?? 'all').matches,
      ),
    );
    if (now) {
      expect(await img.getAttribute('src'), `${where}: image ${i} (its source matches) is not swapped`).toBeNull();
      await img.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
      await expect
        .poll(() => img.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0), {
          message: `${where}: image ${i} loaded from its source`,
        })
        .toBe(true);
      expect(await img.evaluate((el) => getComputedStyle(el).visibility), `${where}: image ${i} (from its source) shows`).toBe('visible');
      continue;
    }
    await expect
      // A GIF in focus may show its trimmed copy (the GIF swap, Task 44b), which never touches data-defer-*.
      .poll(() => img.evaluate((el) => [el.getAttribute('data-defer-src'), el.getAttribute('data-src')].includes(el.getAttribute('src'))), {
        message: `${where}: image ${i} swapped`,
      })
      .toBe(true);
    const a = await img.evaluate((el) => ({
      srcset: el.getAttribute('srcset'),
      want: el.getAttribute('data-defer-srcset'),
      sizes: el.getAttribute('sizes'),
      wantSizes: el.getAttribute('data-defer-sizes'),
      rendered: el.getClientRects().length > 0,
    }));
    expect(a.srcset, `${where}: image ${i} srcset`).toBe(a.want);
    expect(a.sizes, `${where}: image ${i} sizes`).toBe(a.wantSizes);
    if (!a.rendered) continue;
    shown++;
    // A deck card behind the top one is met on top (its face is blank, the one gone by hidden).
    await toTop(page, img);
    await img.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
    await expect
      .poll(() => img.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0), {
        message: `${where}: image ${i} loaded`,
        timeout: 10_000,
      })
      .toBe(true);
    expect(await img.evaluate((el) => getComputedStyle(el).visibility), `${where}: image ${i} shows`).toBe('visible');
  }
  expect(shown, `${where}: deferred images in a rendered slot`).toBeGreaterThan(0);
  // One request per file: the swap never fetches a file twice (a <picture> source keeps its pick), and the <noscript>
  // copy is never fetched with JS on.
  const twice = await page.evaluate(() => {
    const names = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      .map((r) => new URL(r.name).pathname)
      .filter((n) => n.startsWith('/media/'));
    return names.filter((n, i) => names.indexOf(n) !== i);
  });
  expect(twice, `${where}: files requested twice`).toEqual([]);
}

/** No deferred file starts before the LCP, and none is ever the LCP element (it paints after load). */
async function lcpCase(page: Page) {
  await watchLcp(page);
  for (const url of PAGES) {
    await page.goto(url);
    await page.waitForFunction(() => document.readyState === 'complete');
    // Let every swapped request start, and any later LCP candidate (a deferred image that paints larger) be recorded.
    await page.waitForTimeout(1500);
    const s = await seen(page);
    expect(s.lcp, `${url}: an LCP entry`).not.toBeNull();
    expect(s.lcp!.deferred, `${url}: the LCP element (${s.lcp!.el}) is not a deferred image`).toBe(false);
    // Above bp-drawer a detail's LCP element is its strip's first image, which loads at once there.
    if (url.startsWith('/projects/') && page.viewportSize()!.width > 860)
      expect(s.lcp!.first, `${url}: the LCP element (${s.lcp!.el}) is the strip's first image`).toBe(true);
    expect(s.reqs.length, `${url}: deferred files were requested after load`).toBeGreaterThan(0);
    for (const r of s.reqs) {
      expect(r.t, `${url}: ${r.name} starts after the LCP (${s.lcp!.el}, ${s.lcp!.t.toFixed(0)} ms; load ${s.load.toFixed(0)} ms)`).toBeGreaterThanOrEqual(s.lcp!.t);
      expect(r.t, `${url}: ${r.name} starts after load (${s.load.toFixed(0)} ms)`).toBeGreaterThanOrEqual(s.load);
    }
  }
}

test('no deferred file is requested before the LCP, and none is the LCP element @d1440 @t390', async ({ page }) => {
  await lcpCase(page);
});

test.describe("at Lighthouse's phone (412 × 823, DPR 1.75)", () => {
  test.use({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75 });
  test('no deferred file is requested before the LCP, and none is the LCP element @t390', async ({ page }) => {
    await lcpCase(page);
  });
});

test('every deferred image loads after load @d1440 @t390', async ({ page }) => {
  for (const url of PAGES) {
    await page.goto(url);
    await expectSwappedAndLoaded(page, url);
  }
});

test('engine 404 off Home: every deferred image still loads @d1440 @t390', async ({ page }) => {
  await page.route(ENGINE, (route) => route.fulfill({ status: 404, body: 'not found' }));
  for (const url of TWO) {
    await page.goto(url);
    await expectSwappedAndLoaded(page, `${url} (engine 404)`);
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-engine'))).toBeNull();
  }
});

test('a desktop window narrowed below bp-drawer swaps the strip image its source no longer serves @d1440', async ({ page }) => {
  await page.goto('/projects/handoff-graph/');
  await expectSwappedAndLoaded(page, 'wide');
  const first = page.locator('picture > img[data-defer-src]').first();
  expect(await first.getAttribute('src'), 'wide: served by its source').toBeNull();
  await page.setViewportSize({ width: 800, height: 900 });
  await expect.poll(() => first.evaluate((el) => el.getAttribute('src') === el.getAttribute('data-defer-src'))).toBe(true);
  await first.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
  await expect
    .poll(() => first.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0))
    .toBe(true);
});

test('the image keeps its src after Back @d1440 @bfcache', async ({ page }) => {
  const url = '/projects/handoff-graph/';
  await page.goto(url);
  await expectSwappedAndLoaded(page, url);
  await page.goto('/contact/');
  await page.goBack({ waitUntil: 'commit' });
  await expectSwappedAndLoaded(page, `${url} after Back`);
});

test('a GIF still is never inside a <picture>, so the GIF swap can set its src (Task 44b) @d1440 @t390', async ({ page }) => {
  for (const url of DEFERRED_PAGES) {
    await page.goto(url);
    const gifs = await page.locator('img[data-src]').evaluateAll((els) => els.map((el) => !!el.closest('picture')));
    expect(gifs, `${url}: GIF stills inside a <picture>`).not.toContain(true);
  }
});

test.describe('no JS', () => {
  test.use({ javaScriptEnabled: false });
  test('exactly one visible image per slot, and it loads @d1440 @t390', async ({ page }) => {
    for (const url of TWO) {
      await page.goto(url);
      const slots = page.locator('figure.dsl:has(img)');
      const n = await slots.count();
      expect(n, `${url}: image slots`).toBeGreaterThan(1);
      let deferredSlots = 0;
      for (let i = 0; i < n; i++) {
        const slot = slots.nth(i);
        const s = await slot.evaluate((f) => {
          const imgs = [...f.querySelectorAll('img')];
          const visible = imgs.filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible');
          return { visible: visible.length, deferred: !!f.querySelector('img[data-defer-src]'), rendered: f.getClientRects().length > 0 };
        });
        if (s.deferred) deferredSlots++;
        if (!s.rendered) continue;
        expect(s.visible, `${url}: slot ${i} shows one image`).toBe(1);
        const img = slot.locator('img:not([data-defer-src])');
        await img.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
        await expect
          .poll(() => img.evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0), {
            message: `${url}: slot ${i} loaded`,
          })
          .toBe(true);
      }
      expect(deferredSlots, `${url}: deferred slots`).toBeGreaterThan(0);
    }
  });
});
