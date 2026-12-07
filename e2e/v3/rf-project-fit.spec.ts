import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, hydrated, SLUGS } from './lib';

/**
 * U102: a project page fits the phone's width on WebKit. /projects/crewmate/ (the only page with GIF slides) laid out
 * 428–434 px wide on every iPhone: the first band's grid let its strip box keep `min-width: auto`, so the column grew to
 * the GIF's width and the slide, caption and Next key ran off the right edge. Chromium fit, so this runs on WebKit only.
 */

/** The page's width against the screen's, and the strip's Next key's right edge (null where the page has none). */
const fit = (page: Page) =>
  page.evaluate(() => {
    const next = document.querySelector('[data-testid=strip-next]');
    const r = next?.getBoundingClientRect();
    return {
      scroll: document.documentElement.scrollWidth,
      inner: innerWidth,
      nextRight: r && r.width > 0 ? r.right : null,
    };
  });

for (const w of [390, 320]) {
  test(`every project page and /experience/ fit ${w} px on WebKit @wk390`, async ({ page }) => {
    if (w !== 390) await page.setViewportSize({ width: w, height: 568 });
    for (const path of [...SLUGS.map((s) => `/projects/${s}/`), '/experience/']) {
      await page.goto(path);
      await engineOn(page);
      await hydrated(page);
      // The GIF slides' images decode after load: their natural width is what pushed the column wide.
      await page.waitForLoadState('load');
      await page.waitForTimeout(300);
      const f = await fit(page);
      expect(f.scroll, `${path} at ${w}: the document is no wider than the screen`).toBe(f.inner);
      if (f.nextRight !== null) expect(f.nextRight, `${path} at ${w}: the Next key is on screen`).toBeLessThanOrEqual(f.inner);
    }
  });
}

test('crewmate has a Next key on screen at 390 px on WebKit @wk390', async ({ page }) => {
  await page.goto('/projects/crewmate/');
  await engineOn(page);
  await hydrated(page);
  const f = await fit(page);
  expect(f.nextRight, 'the strip shows its keys').not.toBeNull();
});

/**
 * Owner, Dec 7 (U102 follow-up): on a phone a slide's caption shows in full, never clamped (at 320 the two-line clamp cut
 * crewmate's "Gemini in 75 s."), and the strip keeps one height as its slides change, so the keys under it never move.
 */
for (const w of [320, 360, 390]) {
  test(`every strip caption shows in full at ${w} px and the keys stay put across slides on WebKit @wk390`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 740 });
    for (const s of SLUGS) {
      await page.goto(`/projects/${s}/`);
      await engineOn(page);
      await hydrated(page);
      await page.waitForLoadState('load');
      const cut = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.dcap')]
          .filter((e) => e.getClientRects().length > 0 && e.scrollHeight > e.clientHeight + 1)
          .map((e) => e.textContent?.trim().slice(0, 50)),
      );
      expect(cut, `/projects/${s}/ at ${w}: no caption is cut`).toEqual([]);
      const next = page.locator('[data-testid=strip-next]');
      if (!(await next.isVisible())) continue;
      const keyTop = () => page.evaluate(() => document.querySelector('[data-testid=strip-next]')!.getBoundingClientRect().top + scrollY);
      const t0 = await keyTop();
      for (let i = 0; i < 4 && (await next.isEnabled()); i++) {
        await next.click();
        await page.waitForTimeout(500);
        expect(Math.abs((await keyTop()) - t0), `/projects/${s}/ at ${w}: slide ${i + 2} keeps the strip's height`).toBeLessThan(1);
      }
    }
  });
}

/**
 * U104: Spark's data-model diagram is wider than a phone and pans in its own box; iOS shows no scrollbar until a swipe,
 * so while more of it lies to the right its right edge fades (`data-more`), and the fade goes once it reaches the end.
 */
test('the data-model diagram fades its right edge while it can pan further on WebKit @wk390', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/projects/spark-lakehouse-etl/');
  await engineOn(page);
  await hydrated(page);
  const er = page.locator('.dsc-er').first();
  await er.scrollIntoViewIfNeeded();
  await expect(er, 'more to the right: the edge fades').toHaveAttribute('data-more', '');
  await er.evaluate((e) => e.scrollTo({ left: e.scrollWidth }));
  await expect(er, 'at the end: no fade').not.toHaveAttribute('data-more');
  await er.evaluate((e) => e.scrollTo({ left: 0 }));
  await expect(er, 'back at the start: the fade returns').toHaveAttribute('data-more', '');
});
