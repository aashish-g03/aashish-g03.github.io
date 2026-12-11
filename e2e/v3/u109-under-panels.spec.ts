import { test, expect } from './fixtures';
import { engineOn, hydrated } from './lib';

/**
 * U109 (owner point 5): under the lead panels the stack read card → chips → card → chips. Failure modes:
 * 1. the board and the work log close to a second full card (132 px, its own thumbnail tile) instead of a footer row;
 * 2. the lead panel above each (spark, Forge) draws its own action row, so two chip rows sit in one section;
 * 3. the board's Full view cuts its second row of cards at the sheet's foot (1190 × 800: spark and Resume Forge showed
 *    only their tops).
 */
test('the board and the work log close to one footer row; spark and Forge keep their own action row, in the bar above bp-drawer (B2) @d1440 @t390 @wk390', async ({ page }) => {
  await page.goto('/');
  await engineOn(page);
  await hydrated(page);
  const got = await page.evaluate(() =>
    ['spark', 'board', 'forge', 'worklog'].map((art) => {
      const sec = document.querySelector<HTMLElement>(`[data-art=${art}]`)!;
      const pv = sec.querySelector<HTMLElement>('.pv')!;
      const shown = (el: Element | null) => !!el && getComputedStyle(el).display !== 'none';
      return {
        art,
        under: [...sec.querySelectorAll(':scope > .acts')].filter(shown).length,
        inBar: shown(sec.querySelector('.bar .acts')),
        cardH: pv.offsetHeight,
        tile: !!pv.querySelector('.thumb'),
      };
    }),
  );
  const by = Object.fromEntries(got.map((g) => [g.art, g]));
  const wide = page.viewportSize()!.width > 860;
  for (const art of ['spark', 'forge']) {
    // B2 (owner): the lead panel keeps "copy link · ask about this": in its bar beside Full view, or under it where the bar has no room.
    expect(by[art].inBar, `${art}'s row in its bar`).toBe(wide);
    expect(by[art].under, `${art}'s row under its frame`).toBe(wide ? 0 : 1);
  }
  expect(by.board.under).toBe(1);
  expect(by.worklog.under).toBe(1);
  for (const art of ['board', 'worklog']) {
    expect(by[art].cardH, `${art} at rest is a slim footer row, not a 132 px card`).toBeLessThanOrEqual(88);
    expect(by[art].tile, `${art}'s footer has no second thumbnail tile`).toBe(false);
  }
});

test.describe('the board Full view', () => {
  test.use({ viewport: { width: 1190, height: 800 } });
  test('fits both rows of cards inside the sheet at 1190 × 800 @d1440', async ({ page }) => {
    await page.goto('/#a-board');
    await engineOn(page);
    await hydrated(page);
    await page.locator('[data-testid=board][data-ready="1"]').waitFor({ state: 'attached' });
    await expect(page.getByTestId('panel-board')).toHaveAttribute('data-p', 'open', { timeout: 15_000 });
    await page.getByTestId('panel-open-board').click();
    await expect(page.locator('[data-art=board] .take[data-open]')).toHaveCount(1);
    await page.waitForTimeout(1200);
    const over = await page.evaluate(() => {
      const sheet = document.querySelector('[data-art=board] .sheet')!.getBoundingClientRect();
      // A card's foot plus its 8 px shadow, against the sheet's visible foot.
      return [...document.querySelectorAll('[data-art=board] .pc')].map((c) => Math.round(c.getBoundingClientRect().bottom + 8 - sheet.bottom));
    });
    for (const o of over) expect(o, `a card runs ${o} px past the sheet's foot`).toBeLessThanOrEqual(0);
  });
});

for (const w of [320, 768, 1024] as const)
  test.describe(`the footer rows at ${w}`, () => {
    test.use({ viewport: { width: w, height: 800 } });
    test('hold their text inside the row @d1440', async ({ page }) => {
      await page.goto('/');
      await engineOn(page);
      const over = await page.evaluate(() =>
        ['board', 'worklog'].map((a) => {
          const pv = document.querySelector<HTMLElement>(`[data-art=${a}] .pv`)!;
          return [a, pv.scrollHeight - pv.clientHeight] as const;
        }),
      );
      for (const [a, o] of over) expect(o, `${a}'s footer text runs ${o} px past its row`).toBeLessThanOrEqual(0);
    });
  });
