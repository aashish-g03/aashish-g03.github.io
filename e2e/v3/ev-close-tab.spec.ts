import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, settled, touch } from './lib';

/**
 * U81 (uiux Pass 12, owner approved, corrected Dec 5): the "Close form" tab is a button that reads as one: sans 13 w500
 * #C9D1DA on its dark tab, 28 px tall, top corners 6 and square where it meets the case, a fill on hover and on press;
 * the "—" stays, and its hit area stays the ≥ 44 px it already had (no new pseudo-element). The copy/ask buttons (30 px)
 * reach 44 px on touch.
 */

/** The pressable height through the box's centre: the run of rows, 1 px apart, whose topmost element is `el` (or in it). */
const hitHeight = (page: Page, sel: string) =>
  page.locator(sel).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const on = (y: number) => {
      const h = document.elementFromPoint(cx, y);
      return !!h && (h === el || el.contains(h));
    };
    let top = r.top + r.height / 2;
    let bottom = top;
    while (on(top - 1) && top > r.top - 40) top--;
    while (on(bottom + 1) && bottom < r.bottom + 40) bottom++;
    return { box: Math.round(r.height), hit: Math.round(bottom - top + 1) };
  });

test('the Close form tab: sans 13 w500 #C9D1DA, 28 px, top corners 6, a hover fill, 44 px to press @d1440 @t390', async ({ page }) => {
  await page.goto('/contact/');
  await engineOn(page);
  await settled(page);
  const tab = page.getByTestId('minimise');
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form');
  const s = await tab.evaluate((el) => {
    const c = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      family: c.fontFamily,
      size: c.fontSize,
      weight: c.fontWeight,
      color: c.color,
      height: r.height,
      radius: [c.borderTopLeftRadius, c.borderTopRightRadius, c.borderBottomRightRadius, c.borderBottomLeftRadius],
      dash: getComputedStyle(el, '::before').content,
    };
  });
  expect(s.family, 'sans, not mono').not.toMatch(/mono/i);
  expect(s.size).toBe('13px');
  expect(s.weight).toBe('500');
  expect(s.color).toBe('rgb(201, 209, 218)');
  expect(s.height).toBe(28);
  expect(s.radius).toEqual(['6px', '6px', '0px', '0px']);
  expect(s.dash, 'the "—" stays').not.toBe('none');
  // A 44 px target, from its existing ::after (none added).
  const h = await hitHeight(page, '[data-testid=minimise]');
  expect(h.hit, JSON.stringify(h)).toBeGreaterThanOrEqual(44);
  if (!touch()) {
    const before = await tab.evaluate((el) => getComputedStyle(el).backgroundColor);
    await tab.hover();
    await expect.poll(() => tab.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(29, 35, 43)');
    expect(before).not.toBe('rgb(29, 35, 43)');
    await expect.poll(() => tab.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(255, 255, 255)');
  }
});

test('the copy and ask buttons reach 44 px on touch @t390', async ({ page }) => {
  await page.goto('/#a-crewmate');
  await engineOn(page);
  await settled(page);
  await page.waitForTimeout(1500);
  const btn = page.locator('[data-testid=panel-crewmate] .acts button').first();
  await btn.scrollIntoViewIfNeeded();
  await settled(page);
  const h = await hitHeight(page, '[data-testid=panel-crewmate] .acts button');
  expect(h.box).toBeLessThan(44);
  expect(h.hit, JSON.stringify(h)).toBeGreaterThanOrEqual(44);
});
