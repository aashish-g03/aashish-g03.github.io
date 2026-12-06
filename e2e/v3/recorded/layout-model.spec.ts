import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { REF, SECTIONS, anchorTop, engineOn, needRef, record } from '../lib';

/**
 * Task 31, the cached layout model (§9.3): `__v3.layout()` (the test build's view of `use('layout').model()`) must match
 * the DOM after each event that refreshes it: the load, `document.fonts.ready`, a viewport resize, and a composer state
 * change. The model is never refreshed per frame, so a stale cache shows here as a section top that has moved.
 */

type Row = { sec: string; model: number; dom: number };
type Snap = { rows: Row[]; A: number; H: number; top: number };

/** Each section's cached document top beside its live one (`getBoundingClientRect().top + scrollY`), read in one task. */
const snap = (page: Page): Promise<Snap> =>
  page.evaluate(() => {
    const m = (window as unknown as { __v3: { layout(): import('@/engine/layout-types').Model } }).__v3.layout();
    const rows = Object.entries(m.secs).map(([sec, s]) => ({ sec, model: s.top, dom: s.el.getBoundingClientRect().top + scrollY }));
    return { rows, A: m.A, H: m.H, top: m.top };
  });

/** The largest gap between the cached and the live tops, once the page has had two frames to settle. */
async function drift(page: Page): Promise<{ worst: number; s: Snap }> {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const s = await snap(page);
  return { worst: Math.max(...s.rows.map((r) => Math.abs(r.model - r.dom))), s };
}

async function expectMatch(page: Page, when: string) {
  await expect.poll(async () => (await drift(page)).worst, { message: `section tops ${when}`, timeout: 3000 }).toBeLessThanOrEqual(1);
  const { s } = await drift(page);
  expect(
    s.rows.map((r) => r.sec),
    `every section ${when}`,
  ).toEqual([...SECTIONS]);
  const vp = page.viewportSize()!;
  expect(s.H, `H ${when}`).toBe(vp.height);
  return s;
}

test('the cached model matches the DOM after load, fonts and a resize @rec', async ({ page }, testInfo) => {
  needRef();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(REF + '/#projects');
  await engineOn(page);
  const load = await expectMatch(page, 'after load');
  expect(load.top, 'desktop: no top chrome').toBe(0);

  await page.evaluate(() => document.fonts.ready);
  await expectMatch(page, 'after document.fonts.ready');

  await page.setViewportSize({ width: 1024, height: 768 });
  const resized = await expectMatch(page, 'after a resize to 1024×768');
  // The anchor follows the resize: A is the plate's top edge, where the DOM puts it.
  await expect.poll(async () => Math.abs((await snap(page)).A - (await anchorTop(page))), { timeout: 3000 }).toBeLessThanOrEqual(1);

  // A composer state change: BAR → PLATE moves A; the model hears it through the machine's subscribe.
  const before = (await snap(page)).A;
  await page.getByTestId('knob').click();
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'plate');
  await expect.poll(async () => (await snap(page)).A, { timeout: 3000 }).toBeLessThan(before);
  const plate = await expectMatch(page, 'after BAR → PLATE');
  await expect.poll(async () => Math.abs((await snap(page)).A - (await anchorTop(page))), { timeout: 3000 }).toBeLessThanOrEqual(1);

  record(testInfo, 'layout-model', { load: load.A, resized: resized.A, barA: before, plateA: plate.A });
});
