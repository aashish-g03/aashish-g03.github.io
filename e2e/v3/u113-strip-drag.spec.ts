import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, touchGesture } from './lib';

/**
 * U113 (owner's recording, Dec 9, a ~1470 px window): dragging /experience/'s Forge strip with the mouse left it between
 * two slides, and each slide's caption scrolled with its slide, so the second slide's caption ran under the fixed "1 / 3"
 * counter and keys ("ser1ver/↗3"). Now the captions never meet the counter and keys, mid-drag or after, and a release
 * (or a touch swipe) always lands on a whole slide with the counter and the caption for it. Since Dec 10 the Experience
 * strip is a deck of cards (deck.spec.ts has its full rules): here the same U113 promise for it, a release always resting
 * on one whole top card with its counter and caption, the caption clear of the keys. The project pages' strips became the same deck (owner, Dec 10): projects-deck.spec.ts.
 */

async function forge(page: Page) {
  await page.goto('/experience/#forge');
  await engineOn(page);
  await page.waitForSelector('article#forge[data-selected]', { state: 'attached' });
  await page.waitForTimeout(300);
}

/** The Forge deck at rest: its counter, the caption shown and the top card's own, any caption over the keys, and the
 *  top card's box against the deck's (a card resting off its place is a card between two). */
const deck = (page: Page) =>
  page.locator('article#forge .exp-strip').evaluate((box) => {
    const slides = [...box.querySelectorAll<HTMLElement>('.exp-media > .exp-slide')];
    const count = box.querySelector<HTMLElement>('[data-testid=strip-count]')!.innerText.trim();
    const k = Number(count.split('/')[0]) - 1;
    const keys = box.querySelector('.strip-keys')!.getBoundingClientRect();
    const shown = [...box.querySelectorAll<HTMLElement>('.exp-caps > .exp-cap')].filter((c) => getComputedStyle(c).visibility !== 'hidden');
    const hit = shown.filter((c) => {
      const r = c.getBoundingClientRect();
      return r.left < keys.right - 0.5 && r.right > keys.left + 0.5 && r.top < keys.bottom - 0.5 && r.bottom > keys.top + 0.5;
    });
    const m = box.querySelector('.exp-media')!.getBoundingClientRect();
    const t = slides[k].getBoundingClientRect();
    return {
      count,
      top: slides.filter((sl) => sl.dataset.d === '0').length === 1 && slides[k].dataset.d === '0',
      off: Math.max(Math.abs(t.left - m.left), Math.abs(t.top - m.top)),
      shownCaps: shown.map((c) => (c.textContent ?? '').trim()),
      want: [(slides[k].querySelector('.exp-cap')?.textContent ?? '').trim()],
      hit: hit.length,
    };
  });

async function deckRests(page: Page, label: string) {
  const end = await deck(page);
  expect(end.top, `${label}: one card on top, the one the counter names`).toBe(true);
  expect(end.off, `${label}: the top card rests on its place`).toBeLessThanOrEqual(0.5);
  expect(end.shownCaps, `${label}: the caption shown is the top card's own`).toEqual(end.want);
  expect(end.hit, `${label}: no caption under the counter and keys`).toBe(0);
  return end;
}

for (const w of [1470, 1440]) {
  test(`a mouse drag of the Forge deck at ${w} px rests on a whole card, its caption clear of the keys @d1440 @wk1440`, async ({ page }) => {
    if (w !== 1440) await page.setViewportSize({ width: w, height: 900 });
    for (const f of [0.3, 0.5, 0.7]) {
      await page.goto('about:blank');
      await forge(page);
      const b = (await page.locator('article#forge .exp-slide[data-d="0"]').boundingBox())!;
      const x0 = b.x + b.width - 40;
      const y = b.y + b.height * 0.35;
      await page.mouse.move(x0, y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(x0 - (b.width * f * i) / 12, y);
      await page.waitForTimeout(60);
      expect((await deck(page)).hit, `${w} ${f * 100}% mid-drag: no caption under the keys`).toBe(0);
      await page.mouse.up();
      await page.waitForTimeout(800);
      const end = await deckRests(page, `${w} px, ${f * 100}%`);
      expect(end.count, `${w} ${f * 100}%: past 40% it commits`).toBe(f >= 0.4 ? '2 / 3' : '1 / 3');
    }
  });
}

test('a touch swipe of the Forge deck lands on a whole card with its counter and caption @t390', async ({ page }) => {
  for (const frac of [0.35, 0.65]) {
    await page.goto('about:blank');
    await forge(page);
    await page.locator('article#forge .exp-strip').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const b = (await page.locator('article#forge .exp-slide[data-d="0"]').boundingBox())!;
    await touchGesture(page, { x: Math.round(b.x + b.width - 30), y: Math.round(b.y + b.height * 0.35), dx: Math.round(b.width * frac), dy: 0, speed: 600, fling: false });
    await page.waitForTimeout(900);
    const end = await deckRests(page, `the Forge deck ${frac}`);
    if (frac > 0.4) expect(end.count, 'past 40% it commits').toBe('2 / 3');
  }
});
