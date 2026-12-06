import { test, expect } from './fixtures';
import { engineOn } from './lib';
import { hp } from './pixels';

/**
 * The refocus guard, headless (rnext review I-3): ev-refocus.spec.ts plays a real window switch, which needs a headed
 * browser with the OS moving focus, so it skips on a Linux runner without X and while another app is frontmost. This one
 * runs everywhere: the browser's own sequence on a return, played as events (the window's blur while main is the active
 * element, then main's focusin again), which the engine must take as a refocus (dom.ts refocusWatch), not a jump.
 */

type W = { __writes: string[] };

test("a refocus's focusin on the focused main is not a jump; a focusin with no blur before it still is @d1440", async ({ page }) => {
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
  await page.goto('/');
  await engineOn(page);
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
  await page.evaluate(() => {
    (window as unknown as W).__writes.length = 0;
    // A key first (the reader's last input, say Cmd-Tab's own keydown): the hero's "a pointer focus of main is no jump"
    // rule is then off, so only the refocus rule stands between this focusin and a jump.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
    window.dispatchEvent(new FocusEvent('blur'));
    window.dispatchEvent(new FocusEvent('focus'));
    document.getElementById('content')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  });
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => (window as unknown as W).__writes), 'scroll writes after the refocus').toEqual([]);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await page.evaluate(() => location.hash)).toBe(hash);
  expect(await hp(page)).toBe(0);
  // The control: the same focusin with no window blur before it is a focus entering main, and it jumps (so the check
  // above can see a jump: it is not passing because focusin does nothing here).
  await page.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
    document.getElementById('content')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__writes.length), { timeout: 4000 }).toBeGreaterThan(0);
});
