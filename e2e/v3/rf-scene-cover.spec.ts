import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, hydrated, pointAtPage, scrollToBand, settled } from './lib';

/**
 * U100 (§7.9 "on screen (≥ 30% of it)"): on a phone the fixed composer covers the viewport's bottom, so a moving item under
 * it is not seen. One parked with 15% of it above the composer (but ≥ 30% of it inside the viewport) must not play;
 * scrolled into the band above the composer, it plays. Release build, real wheel input; the item's pause control says
 * which one moves (II, unpressed, only on the moving item).
 */

// Home's crewmate card: the terminal recording (a GIF, through the same eligibility as a scene), the one moving item in its
// panel; nothing above it on Home moves, and spark's panel below is off screen while this one sits at the composer.
const ART = 'crewmate';
const ID = 'crewmate-critique';
const panel = (page: Page) => page.locator(`[data-u=panel][data-art=${ART}]`);
const playing = (page: Page) => page.getByTestId(`pause-${ID}`).evaluate((b) => b.getAttribute('aria-pressed') === 'false');

/** The item's box, the composer plate's top (A), and the other shown moving items ≥ 30% inside the viewport. */
const geo = (page: Page) =>
  page.evaluate(([art, id]) => {
    const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
    const el = document.querySelector(`[data-u=panel][data-art=${art}] [data-gif-id=${id}]`)!;
    const r = el.getBoundingClientRect();
    const share = (q: DOMRect, lim: number) => Math.max(0, Math.min(q.bottom, lim) - Math.max(q.top, 0)) / Math.max(1, q.height);
    const others = [...document.querySelectorAll('.scn[data-scene]:not([data-still]):not([data-own]), [data-gif-id]')]
      // Another one that could take the turn: shown (no panel, or its panel open) and with a box.
      .filter((e) => e !== el && e.getBoundingClientRect().width > 0 && ['open', undefined].includes(e.closest('[data-u=panel]')?.getAttribute('data-p') ?? undefined))
      .filter((e) => share(e.getBoundingClientRect(), innerHeight) >= 0.3)
      .map((e) => `${(e as HTMLElement).dataset.scene ?? (e as HTMLElement).dataset.gifId} in ${e.closest('[data-u=panel]')?.getAttribute('data-art') ?? 'page'}`);
    return { top: r.top, h: r.height, A, view: share(r, innerHeight), above: share(r, A), others };
  }, [ART, ID]);

/** Wheels until the item's top sits at `at(A, h)` (within 6 px): a panel's compensation can move it, so measure and correct. */
async function park(page: Page, at: (A: number, h: number) => number) {
  for (let i = 0; i < 12; i++) {
    const g = await geo(page);
    const err = g.top - at(g.A, g.h);
    if (Math.abs(err) <= 6) return;
    await pointAtPage(page);
    await page.mouse.wheel(0, Math.round(err));
    await page.waitForTimeout(500);
  }
  throw new Error('park: the item never settled where it was put');
}

test('a moving item mostly under the composer does not play; above it, it does (U100) @wk390', async ({ page }) => {
  await page.goto('/#projects');
  await engineOn(page);
  await hydrated(page);
  await settled(page);
  await scrollToBand(page, panel(page));
  await expect(panel(page)).toHaveAttribute('data-p', 'open');

  // 15% of it above the composer: under the 30% the spec counts as seen, while ≥ 30% of it is inside the viewport.
  await park(page, (A, h) => A - 0.15 * h);
  await settled(page);
  const g = await geo(page);
  expect(g.above, 'parked: under 30% of it above the composer').toBeLessThan(0.3);
  expect(g.view, 'parked: at least 30% of it inside the viewport (what the old count saw)').toBeGreaterThanOrEqual(0.3);
  expect(g.others, 'parked: no other shown moving item on screen').toEqual([]);
  await expect(panel(page)).toHaveAttribute('data-p', 'open');
  // Past the controller's settle (2 s) and a frame or two: sampled, never the moving one.
  for (let i = 0; i < 12; i++) {
    expect(await playing(page), `under the composer it does not play (sample ${i})`).toBe(false);
    await page.waitForTimeout(250);
  }

  // Whole in the band above the composer: it plays.
  await park(page, (A, h) => A - h - 40);
  const g2 = await geo(page);
  expect(g2.above, 'in the band: all of it above the composer').toBe(1);
  await expect(panel(page)).toHaveAttribute('data-p', 'open');
  await expect.poll(() => playing(page), { timeout: 8000 }).toBe(true);
});
