import { test, expect } from './fixtures';
import { engineOn, settled } from './lib';
import { register } from './scenarios';
import { jumpScenarios, nothingTyping } from './scenarios/jumps';

/**
 * R3 (§11.3, §7.4.6): every index item, each hero jump link, the skip link and the deep links land written with nothing
 * typing 2.5 s later, and the hash follows the section. The cross-route asks are Task 47's. Every clause is a scenario
 * (scenarios/jumps.ts), so R20 runs the same bodies on WebKit.
 */
register(jumpScenarios, 'chromium');

/**
 * §4.5's About padding (prep 35 ruling 11) and landing hold (U80): About reaches the reading position without starting
 * Contact, by a jump or a deep link. The Contact zone stays shut and the item stays About (Contact's rule may be above
 * the zone line: the hold, not the gap, keeps it out), the landing is not the page end, and nothing types.
 */
for (const via of ['jump', 'deep link'] as const)
  test(`About lands at the reading position without starting Contact (${via}) @d1440 @t390`, async ({ page }) => {
    if (via === 'jump') {
      await page.goto('/#intro');
      await engineOn(page);
      await page.evaluate(() => (location.hash = '#about'));
    } else {
      await page.goto('/#about');
      await engineOn(page);
    }
    await settled(page);
    const g = await page.evaluate(() => ({
      about: document.querySelector('[data-sec=about]')!.getBoundingClientRect().top,
      inc: document.querySelector('[data-testid=composer]')!.hasAttribute('data-inc'),
      current: document.querySelector('.idx a[aria-current]')?.getAttribute('data-for') ?? null,
      fromEnd: document.documentElement.scrollHeight - innerHeight - scrollY,
    }));
    expect(g.about, 'About near the top').toBeLessThan(160);
    expect(g.inc, 'the Contact zone is not entered').toBe(false);
    expect(g.current, 'the index item stays About').toBe('about');
    expect(g.fromEnd, 'not the page end').toBeGreaterThan(6);
    await nothingTyping(page);
    await expect(page.locator('[data-sec=contact]')).toHaveAttribute('data-beat', 'idle');
    expect(await page.evaluate(() => location.hash)).toBe('#about');
  });
