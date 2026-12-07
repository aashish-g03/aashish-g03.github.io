import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { atBoard } from './scenarios/board';
import { engineOn, scrollToBand, settled } from './lib';
import { expectConcentric, readPairs, type Corner, type Pair } from './radii';

/**
 * Concentric corners (owner, 2026-12-04, §6): a rounded layer inside another takes the outer's radius less the inset
 * between them (`radii.ts`); a layer floating with a gap ≥ its own radius starts a new chain. The redesign's nested
 * rounded layers, as the radii audit found them on Home, /projects/ and the composer (redesign-next-report.md).
 */

const card: Pair = { name: 'board card → picture', outer: '.board .bcards .plist .pc', inner: '.face', corners: ['tl', 'tr'], flat: ['.board .bcards .plist .pc'] };

for (const where of ['home', 'projects'] as const)
  test(`a board card's picture is concentric with the card, ${where} @d1440`, async ({ page }) => {
    await atBoard(page, where);
    expectConcentric(await readPairs(page, [card]));
  });

test("a list row's picture is concentric with the row @t390", async ({ page }) => {
  await page.goto('/projects/');
  await engineOn(page);
  expectConcentric(await readPairs(page, [{ name: 'list row → picture', outer: '.plist .pc', inner: '.face', corners: ['tl', 'bl'] }]));
});

test("an award card's picture shares the card's corner @d1440 @t390", async ({ page }) => {
  await page.goto('/#awards');
  await engineOn(page);
  await settled(page);
  expectConcentric(await readPairs(page, [{ name: 'award card → picture', outer: 'article.aw', inner: '.aw-m', corners: ['tl'] }]));
});

/** The composer's case → screen and → control plate: tight where the case's padding is under the screen's radius
 * (a phone's BAR), else the screen floats on the case (a chain root). */
for (const path of ['/#writing', '/contact/'])
  test(`the composer's screen and plate sit concentric in the case, or float on it (${path}) @d1440 @t390`, async ({ page }) => {
    await page.goto(path);
    await engineOn(page);
    await settled(page);
    await page.waitForTimeout(800);
    // Named, not read off the page (review: deriving the flag made every reading pass): a phone's BAR is the one tight
    // pair (case padding 9 < the screen's radius: 9 − 4 = 5); everywhere else the screen and plate float on the case.
    const floating = !(path === '/#writing' && test.info().project.name === 't390');
    const pairs: Pair[] = [
      { name: 'case → screen', outer: '[data-testid=composer] .m', inner: '.scr', corners: ['tl', 'bl'], floating },
      { name: 'case → plate', outer: '[data-testid=composer] .m', inner: '.metal', corners: ['tr', 'br'], floating },
    ];
    const rs = await readPairs(page, pairs);
    test.info().annotations.push({ type: 'radii', description: JSON.stringify(rs) });
    expect(rs.length).toBe(4);
    expectConcentric(rs);
  });

/*
 * Coverage of the audited families (coord Dec 5; redesign-next-report.md's per-surface table): every parent/child pair
 * the audit reached, tight ones exact, floating ones named as chain roots. Pills and circles (the knob, the pause
 * button, the screws) have no corner to share and are left out; so are pseudo-elements (the keys' pressed face).
 */
const all: Corner[] = ['tl', 'tr', 'br', 'bl'];

/** Home with a panel grown in the band (a panel opens in the reading band, not from its deep link alone). */
async function openPanel(page: Page, id: string) {
  await page.goto(`/#a-${id}`);
  await engineOn(page);
  await settled(page);
  const panel = page.locator(`.panel.p-${id}`);
  for (let k = 0; ; k++) {
    await scrollToBand(page, panel);
    try {
      await expect(panel).toHaveAttribute('data-p', 'open', { timeout: 4000 });
      return;
    } catch (e) {
      if (k === 2) throw e;
    }
  }
}

test("a panel's hairline box and surface are concentric; its screenshot and scene float on the surface @d1440 @t390", async ({ page }) => {
  await openPanel(page, 'handoff');
  const rs = await readPairs(page, [
    { name: 'panel hairline → surface', outer: '.panel.p-handoff .edge', inner: '.fill', corners: all, scope: 'parent' },
    { name: 'panel surface → screenshot frame', outer: '.panel.p-handoff .fill', inner: '.shot .im', corners: all, floating: true },
    // A button in a rounded container: "Full view" sits in the surface's corner, 8 px in, at 8 (16 − 8).
    { name: 'panel surface → Full view', outer: '.panel.p-handoff .fill', inner: 'button.open', corners: ['tr'] },
  ]);
  expectConcentric(rs);
  await openPanel(page, 'spark');
  expectConcentric(
    await readPairs(page, [
      { name: 'panel surface → scene frame', outer: '.panel.p-spark .fill', inner: '.shot.sc .im', corners: all, floating: true },
      { name: 'panel surface → diagram', outer: '.panel.p-spark .fill', inner: '.dfig', corners: all, floating: true },
    ]),
  );
});

test("a closed panel's card thumbnail floats on its surface @d1440 @t390", async ({ page }) => {
  await page.goto('/#writing');
  await engineOn(page);
  await settled(page);
  const rs = await readPairs(page, [{ name: 'panel card → thumbnail', outer: '.panel:not([data-p=open]) .fill', inner: '.thumb', corners: all, floating: true }]);
  expect(rs.filter((r) => Number.isFinite(r.inner)).length, 'closed panels with a thumbnail').toBeGreaterThan(0);
  expectConcentric(rs.filter((r) => Number.isFinite(r.inner)));
});

test("the takeover's sheet: the panel's surface floats in it @d1440", async ({ page }) => {
  await openPanel(page, 'handoff');
  await page.locator('.panel.p-handoff').getByRole('button', { name: 'Full view' }).click();
  await expect(page.locator('.panel.p-handoff .take[data-open]')).toBeVisible();
  await page.waitForTimeout(900);
  expectConcentric(
    await readPairs(page, [
      { name: 'takeover sheet → screenshot frame', outer: '.panel.p-handoff .take[data-open] .sheet', inner: '.shot .im', corners: all, floating: true },
      { name: 'takeover sheet → Close', outer: '.panel.p-handoff .take[data-open] .sheet', inner: 'button.close', corners: ['tr'] },
    ]),
  );
});

test("a detail screen: its slides float on it @d1440 @t390", async ({ page }) => {
  await page.goto('/projects/crewmate/');
  await engineOn(page);
  await settled(page);
  expectConcentric(
    await readPairs(page, [
      { name: 'detail screen → slide', outer: '.dsc', inner: '.dsl', corners: all, floating: true },
    ]),
  );
});

test("the Experience reading frame: its media float on it @d1440", async ({ page }) => {
  await page.goto('/experience/#forge');
  await engineOn(page);
  await settled(page);
  expectConcentric(
    await readPairs(page, [
      { name: 'reading frame → slide', outer: '.exp-frame', inner: '.exp-art:not([hidden]) .exp-slide .dsl', corners: all, floating: true },
    ]),
  );
});

test("the Contact form's fields float on the composer's screen @d1440 @t390", async ({ page }) => {
  await page.goto('/contact/');
  await engineOn(page);
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form');
  await page.waitForTimeout(800);
  expectConcentric(
    await readPairs(page, [
      { name: 'screen → name field', outer: '[data-testid=composer] .scr', inner: '.cf input', corners: ['tl', 'tr'], floating: true },
      { name: 'screen → message field', outer: '[data-testid=composer] .scr', inner: '.cf textarea', corners: ['bl', 'br'], floating: true },
    ]),
  );
});

test('the 404 has no rounded layer inside another @d1440 @t390', async ({ page }) => {
  await page.goto('/404.html');
  const nested = await page.evaluate(() => {
    const round = (e: Element) => ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].some((k) => parseFloat(getComputedStyle(e)[k as 'borderTopLeftRadius']) > 0);
    const out: string[] = [];
    for (const e of document.querySelectorAll('main *')) {
      if (!round(e) || !e.getBoundingClientRect().width) continue;
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (round(a)) out.push(`${a.tagName} > ${e.tagName}`);
    }
    return out;
  });
  expect(nested).toEqual([]);
});
