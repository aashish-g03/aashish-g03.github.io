import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn } from './lib';

/**
 * The streaming scene streams its item's own sentence word by word (owner, Dec 10). Its last word ("window.") showed only
 * at the reveal's exact end, so a frame sampled near the end lacked it. The finished frame (the run's end, and reduced
 * motion) shows the whole sentence, with no word left hidden.
 */
const SENTENCE_END = 'window.';

const words = (page: Page) =>
  page.locator('article#streaming .exp-slide').first().evaluate((slide) => {
    const svg = [...slide.querySelectorAll('svg')].find((s) => s.getBoundingClientRect().width > 0)!;
    const ws = [...svg.querySelectorAll<SVGTextElement>('text[data-k^="w"]')];
    const shown = ws.filter((w) => w.getAttribute('opacity') !== '0');
    return { n: ws.length, hidden: ws.length - shown.length, text: shown.map((w) => w.textContent).join(' ') };
  });

for (const [w, h] of [
  [1440, 900],
  [1190, 800],
  [390, 844],
] as const) {
  test(`streaming: the run ends on the whole sentence at ${w} px @d1440 @rm1440`, async ({ page }) => {
    const reduced = test.info().project.name === 'rm1440';
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/experience/#streaming');
    await engineOn(page);
    await page.locator('article#streaming .exp-strip').scrollIntoViewIfNeeded();
    if (reduced) await page.waitForTimeout(800);
    else {
      // The run starts from the server's finished frame (words hidden), then ends on every word, within one loop (10.7 s).
      await expect.poll(async () => (await words(page)).hidden, { timeout: 15_000, intervals: [50] }).toBeGreaterThan(0);
      await expect.poll(async () => (await words(page)).hidden, { timeout: 15_000, intervals: [50] }).toBe(0);
    }
    const r = await words(page);
    expect(r.n, 'the sentence is in words').toBeGreaterThan(20);
    expect(r.hidden, 'no word hidden').toBe(0);
    expect(r.text.endsWith(SENTENCE_END), r.text).toBe(true);
    if (!reduced) {
      // The whole sentence holds as the finished frame (not one frame at the reveal's end).
      await page.waitForTimeout(400);
      expect((await words(page)).hidden, 'still whole 400 ms on').toBe(0);
    }
  });
}
