import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, hydrated, touch } from './lib';

/**
 * The remaining links (§7.10, §7.16, plan "Every user event stays tested"): the source markers' popover and link,
 * "View all experience ›" and the 404's "Back home".
 */

const REPLAY = { name: 'replay, source: GitHub · handoff-graph results', href: 'https://github.com/aashish-g03/handoff-graph/blob/main/docs/RESULTS.md' };

/** The input rows: click on d1440, tap on t390, Enter on d1440. */
const VIAS = ['click', 'tap', 'Enter'] as const;
type Via = (typeof VIAS)[number];
const skipVia = (via: Via) => {
  test.skip(via !== 'tap' && touch(), 'click and Enter are the d1440 rows');
  test.skip(via === 'tap' && !touch(), 'tap is the touch row (t390)');
};
async function activate(page: Page, name: string, via: Via) {
  const link = page.getByRole('link', { name, exact: true });
  await link.scrollIntoViewIfNeeded();
  if (via === 'click') await link.click();
  else if (via === 'tap') await link.tap();
  else {
    await link.focus();
    await page.keyboard.press('Enter');
  }
}

/** Lands on Projects (written through it), hydrated; returns the "replay" marker on the Handoff panel's caveat. */
async function replayMarker(page: Page) {
  await page.goto('/#projects');
  await engineOn(page);
  await hydrated(page);
  const marker = page.locator('[data-sec=projects] [data-art=handoff]').getByRole('link', { name: REPLAY.name, exact: true });
  await marker.scrollIntoViewIfNeeded();
  return marker;
}

test('a source marker shows its popover on hover and on focus; its link has an aria-label naming the source @d1440', async ({ page }) => {
  const marker = await replayMarker(page);
  await expect(marker).toHaveAttribute('href', REPLAY.href);
  await expect(marker).toHaveAttribute('target', '_blank');
  // A bare marker on the caveat's own word (repetition cuts, owner 2026-12-04): no cited figure before it.
  await expect(marker.locator('xpath=preceding-sibling::b[1]')).toHaveCount(0);
  await expect(marker.locator('.cm')).toHaveText('replay ↗');
  const pop = marker.locator('.pop');
  await expect(pop).toBeHidden();

  await marker.hover();
  await expect(pop).toBeVisible();
  await expect(pop).toContainText('GitHub · handoff-graph results');
  await expect(pop).toContainText('github.com');
  await page.mouse.move(4, 4);
  await expect(pop).toBeHidden();

  // Keyboard focus (a key press first, so the focus counts as keyboard focus for :focus-visible).
  await page.keyboard.press('Shift');
  await marker.focus();
  await expect(marker).toBeFocused();
  await expect(pop).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(pop).toBeHidden();
});

test('a source marker tap opens its link @t390', async ({ page, context }) => {
  await context.route(`${REPLAY.href}*`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>source</title>' }));
  const marker = await replayMarker(page);
  const popup = page.waitForEvent('popup');
  await marker.tap();
  const opened = await popup;
  expect(opened.url()).toBe(REPLAY.href);
  // The page itself stays where it was.
  expect(new URL(page.url()).pathname).toBe('/');
});

for (const via of VIAS)
  test(`"View all experience ›" goes to /experience/ (${via}) @d1440 @t390`, async ({ page }) => {
    skipVia(via);
    await page.goto('/#before');
    await engineOn(page);
    await hydrated(page);
    await activate(page, 'View all experience ›', via);
    await expect(page).toHaveURL(/\/experience\/$/);
    await expect(page.locator('main h1').first()).toBeVisible();
  });

for (const via of VIAS)
  test(`404 "Back home" goes to / (${via}) @d1440 @t390`, async ({ page }) => {
    skipVia(via);
    await page.goto('/404.html');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText("This page doesn't exist.");
    await activate(page, 'Back home', via);
    await expect(page).toHaveURL(/:4173\/$/);
    await engineOn(page);
  });
