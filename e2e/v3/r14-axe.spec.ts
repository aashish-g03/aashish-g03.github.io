import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { axe, drive, engineOn, press, ROUTES, scrollToBand, settled, SLUGS } from './lib';
import { atRest, expectState } from './scenarios/composer';
import { site } from '@/content/site';

/** R14 (§11.3): zero serious or critical axe violations, at load on every route and in each interactive state. */

/**
 * While the reveal is live the hero text (name, role, proof, links, cue) is drawn with `mix-blend-mode: difference` in
 * inverted tokens, and §3.3 (LR-R2) defines its contrast as rendered under the blend. axe reads the declared colour and
 * can't evaluate a blend, so only its `color-contrast` rule skips this subtree there; every other rule still runs on it.
 * The rendered contrast is checked from pixels in r06-first-screen.spec.ts ("the hero text renders at 4.5:1 or more on
 * the ground"). On the flat mark the text is solid ink and axe checks it in full (below).
 */
const HERO_TEXT = { contrastExempt: '[data-testid=hero-copy]' };

// The flat mark (reduced motion here; also no hardware WebGL2, as on PSI's Lighthouse): solid ink, no blend, so axe's
// colour-contrast reads the hero as it paints, with no exemption (PSI A11y 96 on Dec 6 was the old blended tokens).
test('axe on the flat-mark hero, colour contrast included @d1440 @t390', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await engineOn(page);
  await expect(page.locator('[data-canvas-host] canvas')).toHaveCount(0);
  expect(await axe(page)).toEqual([]);
  expect(await page.getByTestId('hero-copy').evaluate((e) => getComputedStyle(e).mixBlendMode)).toBe('normal');
});

/**
 * A state is read at rest: every finite animation and transition has ended (an entrance's fade reads as low contrast
 * mid-way: the detail's copy and the reading frame's caption rise from near the ground's colour). Loops never end.
 */
const atRestAll = (page: Page) =>
  page.waitForFunction(
    () =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running' && Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).length === 0,
    undefined,
    { timeout: 10_000 },
  );

for (const r of ROUTES)
  test(`axe at load: ${r} @d1440 @t390`, async ({ page }) => {
    await page.goto(r);
    expect(await axe(page, HERO_TEXT)).toEqual([]);
  });

test('axe on Home in BAR and PLATE @d1440 @t390', async ({ page }) => {
  await page.goto('/#awards');
  await engineOn(page);
  const composer = page.getByTestId('composer');
  await expectState(page, 'bar');
  expect(await axe(page, HERO_TEXT), 'BAR').toEqual([]);
  await press(page.getByTestId('knob'));
  await expectState(page, 'plate');
  await expect(composer).toHaveAttribute('data-state', 'plate');
  await atRest(page);
  expect(await axe(page, HERO_TEXT), 'PLATE').toEqual([]);
});

// FORM on /contact/ after its controls have run: TOPIC, Close form (PLATE), Write a message (FORM again).
test('axe on /contact/ in FORM, PLATE and FORM again @d1440 @t390', async ({ page }) => {
  await page.goto('/contact/');
  await engineOn(page);
  await expectState(page, 'form');
  await page.getByTestId('key-left').click();
  await atRest(page);
  expect(await axe(page, HERO_TEXT), 'FORM').toEqual([]);
  await page.getByTestId('minimise').click();
  await expectState(page, 'plate');
  await atRest(page);
  expect(await axe(page, HERO_TEXT), 'PLATE').toEqual([]);
  await page.getByRole('button', { name: site.contactUnit.writeMessage, exact: true }).click();
  await expectState(page, 'form');
  await atRest(page);
  expect(await axe(page, HERO_TEXT), 'FORM again').toEqual([]);
});

test('axe on Home in FORM @d1440 @t390', async ({ page }) => {
  await page.goto('/#awards');
  const composer = page.getByTestId('composer');
  // FORM opens in the Contact zone: scroll there with real input.
  const d = drive(page);
  for (let i = 0; i < 200 && (await composer.getAttribute('data-state')) !== 'form'; i++) {
    await d.scroll(400);
    await page.waitForTimeout(40);
  }
  await expect(composer).toHaveAttribute('data-state', 'form');
  // Read FORM at rest: the morph's fades (and the FORM glide) end first, as the /contact/ case does.
  await atRest(page);
  await settled(page);
  expect(await axe(page, HERO_TEXT), 'FORM').toEqual([]);
});

test('axe with a panel open, the takeover open, a board detail open @d1440 @t390', async ({ page }, testInfo) => {
  const phone = testInfo.project.name === 't390';
  await page.goto('/#projects');
  const panel = page.getByTestId('panel-handoff');
  await scrollToBand(page, panel);
  await expect(panel).toHaveAttribute('data-p', 'open');
  expect(await axe(page, HERO_TEXT), 'panel open').toEqual([]);
  await page.getByTestId('panel-open-handoff').click();
  // One sheet per panel, in place; up while it carries data-open (at rest it is display: contents).
  const take = page.locator('[data-testid=takeover][data-art=handoff]');
  await expect(take).toHaveAttribute('data-open');
  expect(await axe(page, HERO_TEXT), 'takeover open').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(take).not.toHaveAttribute('data-open');
  await page.goto('/projects/');
  const opener = page.getByTestId(phone ? `list-row-${SLUGS[1]}` : `board-card-${SLUGS[1]}`);
  if (phone) await opener.tap();
  else await opener.click();
  await expect(page.getByTestId('detail')).toBeVisible();
  await atRestAll(page);
  expect(await axe(page, HERO_TEXT), 'board detail open').toEqual([]);
});

test('axe on /experience/ with an item open @d1440 @t390', async ({ page }) => {
  await page.goto('/experience/');
  await page.getByTestId('exp-item-evals').click();
  await expect(page.locator('article#evals')).toBeVisible();
  await atRestAll(page);
  expect(await axe(page, HERO_TEXT)).toEqual([]);
});
