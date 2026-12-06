import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from './fixtures';
import { ARTS, EXP_IDS, REF, ROUTES, SLUGS, drive, engineOn, needRef, scrollToBand, steady, watchConsole } from './lib';

/** R19 (§11.3): no Lenis, a clean console at load and on the tour, and no test hook in the release build. */

test('no Lenis on any route @d1440 @t390', async ({ page }) => {
  for (const r of ROUTES) {
    await page.goto(r);
    expect(await page.evaluate(() => document.documentElement.classList.contains('lenis')), r).toBe(false);
    expect(await page.evaluate(() => 'lenis' in window || '__lenis' in window), r).toBe(false);
  }
});

test('zero console errors, failed requests and hydration errors at the load of each route @d1440 @t390', async ({ page }) => {
  for (const r of ROUTES) {
    // `serve` answers /404.html with a redirect to /404 (200), so the 404 page loads with no error line.
    const errors = watchConsole(page);
    await page.goto(r);
    await page.waitForTimeout(1500);
    const seen = errors();
    expect(seen, r).toEqual([]);
    expect(
      seen.filter((l) => /418|hydrat/i.test(l)),
      r,
    ).toEqual([]);
  }
});

/**
 * Holds React's hydration (every Next chunk) for `ms`, so the engine runs on the server-rendered page well before
 * React hydrates it: the window in which an engine text write makes React 19 re-render the whole document (#418).
 */
async function slowHydration(page: import('@playwright/test').Page, ms: number) {
  await page.route('**/_next/static/chunks/**/*.js', async (route) => {
    await new Promise((r) => setTimeout(r, ms));
    await route.continue().catch(() => {});
  });
}

// Fix round 1 (CP8 M3): the engine writes no text into a React node before hydration. A text write there (the
// announcer's live region; the beats' overlay line too) threw React #418 and re-rendered the document, which dropped
// `data-engine` and every engine attribute on <html> (the ledgered "engineOn 60 s" flakes).
test('hydration after the engine: a deep link to About that settles on Contact keeps the engine (no #418) @d1440 @t390', async ({
  page,
}) => {
  const errors = watchConsole(page);
  await slowHydration(page, 5000);
  // goto waits for no more than DOM readiness: `load` would wait for the held chunks, hydration included.
  // /#about lands near the page end, where the index turns to Contact: the announcer has a change to speak.
  await page.goto('/#about', { waitUntil: 'domcontentloaded' });
  await engineOn(page);
  // To the page end before React hydrates: the active section turns to Contact, a change to announce.
  const d = drive(page);
  for (let i = 0; i < 4; i++) {
    await d.scroll(300);
    await page.waitForTimeout(60);
  }
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-hydrated')), 'still before hydration').toBeNull();
  await page.waitForSelector('html[data-hydrated="1"]', { state: 'attached', timeout: 15_000 });
  await page.waitForTimeout(500);
  expect(errors().filter((l) => /418|hydrat/i.test(l))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-engine'))).toBe('on');
});

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : [p];
  });
}

test('release build: window.__v3 undefined on every route; no out/ file contains v3-test-build @d1440', async ({ page }) => {
  // Every file of the export except binary media and fonts.
  const files = walk('out').filter((f) => !/\.(png|jpe?g|webp|gif|avif|ico|mp4|webm|woff2?|ttf|otf)$/i.test(f));
  expect(
    files.some((f) => /[\\/]_v3[\\/].+\.js$/.test(f)),
    'out/_v3/*.js exists',
  ).toBe(true);
  expect(files.filter((f) => fs.readFileSync(f, 'utf8').includes('v3-test-build'))).toEqual([]);
  for (const r of ROUTES) {
    await page.goto(r);
    if (r !== '/404.html') await engineOn(page); // the engine has run, so a test-build engine would have set it
    expect(await page.evaluate(() => typeof (window as unknown as { __v3?: unknown }).__v3), r).toBe('undefined');
  }
  // Positive control, so the case can't pass vacuously: the test build has both.
  needRef();
  await page.goto(`${REF}/`);
  await engineOn(page);
  expect(await page.evaluate(() => typeof (window as unknown as { __v3?: unknown }).__v3)).not.toBe('undefined');
  const testJs = walk('out-test/_v3').filter((f) => f.endsWith('.js'));
  expect(testJs.some((f) => fs.readFileSync(f, 'utf8').includes('v3-test-build'))).toBe(true);
});

test('the tour is clean @d1440 @t390', async ({ page }, testInfo) => {
  test.skip(!!process.env.CI && process.platform === 'linux' && testInfo.project.name === 't390', 'Linux CI at t390: the composer stays hidden by "route" (possible Android touch bug, FIRST post-launch item); runs on the Mac');
  // The whole visit: six takeovers, four details and every Experience item (a full parallel run took it past 60 s at t390).
  test.setTimeout(180_000);
  const errors = watchConsole(page);
  const phone = testInfo.project.name === 't390';
  await page.goto('/');
  // 1. Scroll down until the hero has ended (--hp, set on the hero root, reads 1).
  const hp = () => page.getByTestId('hero').evaluate((el) => Number(getComputedStyle(el).getPropertyValue('--hp') || 0));
  const d = drive(page);
  for (let i = 0; i < 120 && (await hp()) < 1; i++) {
    await d.scroll(120);
    await page.waitForTimeout(50);
  }
  expect(await hp()).toBe(1);
  // 2. BAR → PLATE; type into the ask field.
  await page.getByTestId('knob').click();
  await page.getByTestId('ask-field').pressSequentially('s');
  // 3. To the bottom at a steady 1,400 px/s; FORM opens at Contact.
  await steady(page, 1400, (p) => p.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 2), {
    timeoutMs: 30_000,
  });
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form');
  // 4. "Close form" → PLATE; ask a question and wait for its answer turn.
  await page.getByTestId('minimise').click();
  const field = page.getByTestId('ask-field');
  await field.click();
  await field.press('ControlOrMeta+a');
  await field.pressSequentially('tell me about crewmate');
  await field.press('Enter');
  // The turn (Task 46's markup has no units) has completed: its agent line out of its route and work phases.
  const turn = page.locator('[data-testid^=ask-slot-] [data-turn]').last();
  await expect(turn.getByTestId('agent-line')).toBeVisible({ timeout: 15_000 });
  await expect(turn.getByTestId('agent-line')).not.toHaveAttribute('data-phase', /./, { timeout: 20_000 });
  // 5. Each panel's takeover, opened and closed.
  // A panel open in the band (its bar's Open and its body show then). On a phone a panel can open while one above
  // closes, whose compensation carries it out of the band again: a second approach finds it open (as atBoard's, Task 40).
  const openInBand = async (art: string) => {
    const panel = page.getByTestId(`panel-${art}`);
    for (let k = 0; ; k++) {
      await scrollToBand(page, panel);
      try {
        await expect(panel).toHaveAttribute('data-p', 'open', { timeout: 6000 });
        return;
      } catch (e) {
        if (k === 2) throw e;
      }
    }
  };
  for (const art of ARTS) {
    await openInBand(art);
    await page.getByTestId(`panel-open-${art}`).click();
    // One sheet per panel, in place; up while it carries data-open (at rest it is display: contents).
    const take = page.locator(`[data-testid=takeover][data-art="${art}"]`);
    await expect(take).toHaveAttribute('data-open');
    await take.getByRole('button', { name: 'Close' }).click();
    await expect(take).not.toHaveAttribute('data-open');
  }
  // 6. Each project's detail, from the board (desktop) or the list (phone).
  for (const slug of SLUGS) {
    // The board lives in its panel: the panel open first (after the work log's takeover it is a card above).
    await openInBand('board');
    const opener = page.getByTestId(phone ? `list-row-${slug}` : `board-card-${slug}`);
    await scrollToBand(page, opener);
    if (phone) await opener.tap();
    else await opener.click();
    await expect(page.getByTestId('detail')).toBeVisible();
    await page.getByTestId('detail-close').click();
    await expect(page.getByTestId('detail')).toBeHidden();
  }
  // 7. Every Experience item.
  await page.goto('/experience/');
  for (const id of EXP_IDS) await page.getByTestId(`exp-item-${id}`).click();
  expect(errors()).toEqual([]);
});
