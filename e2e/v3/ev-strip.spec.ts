import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { anchorTop, engineOn, hydrated, needRef, press, REF, scrollToBand, sec, settled } from './lib';
import { atRest, expectState } from './scenarios/composer';

/**
 * The filmstrip (§7.7, §5.3): a ~40 px rail above the composer, ≥ bp-list only, shown in PLATE while an artifact is on
 * screen, never in FORM. A thumbnail glides to its panel; hovering one floats a ~96 px preview above the rail without
 * moving anything. Release build, real input (the FORM case opens FORM through the test build's machine hook).
 */

const strip = (page: Page) => page.getByTestId('strip');
const thumb = (page: Page, art: string) => page.getByTestId(`strip-th-${art}`);
const panelTop = (page: Page, art: string) => page.getByTestId(`panel-${art}`).evaluate((el) => el.getBoundingClientRect().top);
/** The room under the transcript's last line: its bottom padding and margin (the strip's 48 px is the margin). */
const padBottom = (page: Page) =>
  page.getByTestId('transcript').evaluate((el) => {
    const cs = getComputedStyle(el);
    return parseFloat(cs.paddingBottom) + parseFloat(cs.marginBottom);
  });
/** Any Home panel with a box in the viewport. */
const artOnScreen = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid=transcript] [data-u=panel]')].some((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.bottom > 0 && r.top < innerHeight;
    }),
  );

/** Lands on Projects (a panel on screen), hydrated and still, then opens PLATE with the ASK knob. */
async function plateAtProjects(page: Page, base = '') {
  await page.goto(`${base}/#projects`);
  await engineOn(page);
  await hydrated(page);
  await settled(page);
  await expectState(page, 'bar');
  await scrollToBand(page, page.getByTestId('panel-handoff'));
  await settled(page);
  await expect(strip(page), 'BAR carries its label inside: no strip').toBeHidden();
  await press(page.getByTestId('knob'));
  await expectState(page, 'plate');
  await atRest(page);
}

test('the strip shows only while an artifact is on screen @d1440', async ({ page }) => {
  await plateAtProjects(page);
  expect(await artOnScreen(page)).toBe(true);
  await expect(strip(page)).toBeVisible();
  const box = (await strip(page).boundingBox())!;
  const a = await anchorTop(page);
  expect(box.height, 'a slim rail, ~40 px').toBeGreaterThanOrEqual(32);
  expect(box.height).toBeLessThanOrEqual(42);
  expect(a - box.y, 'rail plus gap ≤ 48 px above the plate').toBeLessThanOrEqual(48);
  expect(box.y + box.height, 'the rail sits above the plate').toBeLessThanOrEqual(a);
  const padShown = await padBottom(page);

  // Writing has no artifact: the strip goes, and neither the plate nor the reading band moves with it.
  await scrollToBand(page, sec(page, 'writing').getByRole('heading').first());
  await settled(page);
  expect(await artOnScreen(page)).toBe(false);
  await expect(strip(page)).toBeHidden();
  await atRest(page);
  expect(Math.abs((await anchorTop(page)) - a), 'A stays put').toBeLessThan(1);
  // §5.3: the bottom padding carries the strip only while it shows.
  expect(padShown - (await padBottom(page))).toBeCloseTo(48, 0);
  await expect(thumb(page, 'handoff'), 'a hidden strip takes no focus').not.toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-testid=strip] :focus')).toHaveCount(0);
});

test('a thumbnail click and Enter glide to its panel @d1440', async ({ page }) => {
  await plateAtProjects(page);
  // Forge sits in Experience, not yet played: the click is a landing there, written, then the glide.
  await expect(page.getByTestId('panel-forge')).toHaveAttribute('data-b', 'pending');
  await thumb(page, 'forge').click();
  await expect.poll(() => panelTop(page, 'forge'), { message: 'the forge panel lands ~32 px under the top' }).toBeLessThan(40);
  await settled(page);
  const t = await panelTop(page, 'forge');
  expect(t).toBeGreaterThan(24);
  expect(t).toBeLessThan(40);
  await expect(page.getByTestId('panel-forge')).toHaveAttribute('data-b', 'written');
  await expect(sec(page, 'experience').getByRole('heading').first()).toBeVisible();
  // Enter on a thumbnail (a native button) glides back up to Handoff Graph.
  await expect(strip(page)).toBeVisible();
  await thumb(page, 'handoff').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => panelTop(page, 'handoff')).toBeLessThan(40);
  await settled(page);
  const h = await panelTop(page, 'handoff');
  expect(h).toBeGreaterThan(24);
  expect(h).toBeLessThan(40);
});

test('hover shows the preview; the rail height is unchanged @d1440', async ({ page }) => {
  await plateAtProjects(page);
  await expect(strip(page)).toBeVisible();
  const before = (await strip(page).boundingBox())!;
  const a = await anchorTop(page);
  const preview = page.getByTestId('strip-preview');
  await expect(preview).toBeHidden();
  await thumb(page, 'crewmate').hover();
  await expect(preview).toBeVisible();
  await expect(preview.locator('[data-shown] .n')).toHaveText('crewmate');
  const pv = (await preview.boundingBox())!;
  expect(pv.y + pv.height, 'it floats above the rail').toBeLessThanOrEqual(before.y + 1);
  const img = (await preview.locator('[data-shown] .pi').boundingBox())!;
  expect(Math.abs(img.height - 96), 'a ~96 px preview').toBeLessThan(6);
  const after = (await strip(page).boundingBox())!;
  expect(after.height).toBe(before.height);
  expect(after.y).toBe(before.y);
  expect(await anchorTop(page)).toBe(a);
  await thumb(page, 'spark').hover();
  await expect(preview.locator('[data-shown] .n')).toHaveText('spark-lakehouse-etl');
  await page.mouse.move(720, 200);
  await expect(preview).toBeHidden();
});

test('no strip below bp-list @t390', async ({ page }) => {
  await plateAtProjects(page);
  expect(await artOnScreen(page)).toBe(true);
  await expect(strip(page)).toBeHidden();
  expect(await strip(page).evaluate((el) => getComputedStyle(el).display)).toBe('none');
});

test('hidden in FORM @d1440', async ({ page }) => {
  needRef();
  await plateAtProjects(page, REF);
  await expect(strip(page)).toBeVisible();
  await page.evaluate(() =>
    (window as unknown as { __v3: { composerDispatch(e: object): void } }).__v3.composerDispatch({ t: 'route-form', q: 'hello there' }),
  );
  await expectState(page, 'form');
  expect(await artOnScreen(page)).toBe(true);
  await expect(strip(page)).toBeHidden();
});
