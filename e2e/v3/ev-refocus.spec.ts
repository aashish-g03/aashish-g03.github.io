import { test, expect } from './fixtures';
import { engineOn } from './lib';
import { hp } from './pixels';

/**
 * Owner bug (Dec 4, iscroll): with main focused (a transcript click) and the hero back up, an app switch and return
 * re-fires focusin on main. That is a refocus, not a focus entering main (§3.3), so nothing scrolls. Real window focus
 * needs a headed browser (headless keeps every page focused): CDP focus emulation off, another window to the front and
 * back.
 */
// One headed window per run: parallel headed windows take focus from each other (--repeat-each with workers > 1).
test.use({ headless: false, launchOptions: { args: ['--window-position=2000,2000'] } });
// A headed browser needs a display: none on a Linux runner without X (the deploy workflow runs `npm run e2e` on
// ubuntu-latest). Skipped there by name, before any launch; ev-refocus-events.spec.ts guards the logic headless.
test.skip(process.platform === 'linux' && !process.env.DISPLAY, 'headed: no display (Linux without X); ev-refocus-events covers the logic');
// Owner (Dec 6): a headed window steals his focus, so this runs only when asked for (V3_HEADED=1), in a final pass
// while he is away; ev-refocus-events.spec.ts guards the logic headless in every run.
test.skip(!process.env.V3_HEADED, 'headed: opt-in only (V3_HEADED=1); ev-refocus-events covers the logic');

type W = { __writes: string[] };

test('a window refocus of the focused main is not a jump: nothing scrolls on return @d1440', async ({ page, browser }) => {
  await page.addInitScript(() => {
    const w = window as unknown as W;
    w.__writes = [];
    for (const f of ['scrollTo', 'scrollBy', 'scroll'] as const) {
      const o = window[f] as (...a: unknown[]) => void;
      (window as unknown as Record<string, unknown>)[f] = function (this: Window, ...a: unknown[]) {
        w.__writes.push(f + JSON.stringify(a));
        return o.apply(this, a);
      };
    }
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  await page.goto('/');
  await engineOn(page);
  // Again after the navigation, as the repro does: Playwright turns emulation back on for the new document.
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  await cdp.send('Page.bringToFront');
  await page.mouse.move(800, 400);
  for (let k = 0; k < 12; k++) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(1500);
  // A click on the transcript, past the hero, focuses main (tabIndex -1): no jump.
  await page.mouse.click(1300, 450);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('content');
  for (let k = 0; k < 30; k++) {
    await page.mouse.wheel(0, -200);
    await page.waitForTimeout(80);
  }
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await page.waitForTimeout(1000);
  const hash = await page.evaluate(() => location.hash);
  await page.evaluate(() => ((window as unknown as W).__writes.length = 0));
  const ctx2 = await browser.newContext();
  const other = await ctx2.newPage();
  const cdp2 = await ctx2.newCDPSession(other);
  await other.goto('about:blank');
  await cdp2.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  await other.bringToFront();
  await cdp2.send('Page.bringToFront');
  // The precondition, not the behaviour: the OS must hand window focus between the two browser windows. While another
  // app is frontmost (someone at the machine) macOS keeps it there, and nothing here can be checked: skip, saying so,
  // rather than fail or pass.
  const lost = await expect
    .poll(() => page.evaluate(() => document.hasFocus()), { timeout: 5000 })
    .toBe(false)
    .then(
      () => true,
      () => false,
    );
  if (!lost) {
    await ctx2.close();
    // Loud: the run's output names it, besides the skip's reason, so a summary never reads it as covered.
    const why = 'NOT CHECKED: the OS did not move window focus (another app frontmost): the real-window refocus could not be produced';
    console.warn(`[ev-refocus] ${why}`);
    test.info().annotations.push({ type: 'not-checked', description: why });
    test.skip(true, why);
  }
  await other.waitForTimeout(1500);
  await cdp.send('Page.bringToFront');
  await expect.poll(() => page.evaluate(() => document.hasFocus()), 'the page has window focus again').toBe(true);
  await page.waitForTimeout(2500);
  await ctx2.close();
  expect(await page.evaluate(() => (window as unknown as W).__writes), 'scroll writes after the return').toEqual([]);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await page.evaluate(() => location.hash)).toBe(hash);
  expect(await hp(page)).toBe(0);
});
