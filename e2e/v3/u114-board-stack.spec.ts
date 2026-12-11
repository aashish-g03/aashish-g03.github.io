import { test, expect } from './fixtures';
import { hydrated } from './lib';

/**
 * U114: a board card's stack line was cut with an ellipsis ("Next.js · Fastify · Postgr…" on Resume Forge at 1440).
 * Failure modes: the line is clipped or ellipsised; once it wraps, the card's text runs out of its card.
 */
for (const [w, h] of [
  [1440, 900],
  [1190, 800],
  [1680, 1000],
] as const)
  test.describe(`/projects/ at ${w}`, () => {
    test.use({ viewport: { width: w, height: h } });
    test('every card shows its whole stack line, inside its card @d1440 @wk1440', async ({ page }) => {
      await page.goto('/projects/');
      await hydrated(page);
      await page.locator('[data-testid=board][data-ready="1"]').waitFor({ state: 'attached' });
      await page.waitForTimeout(400);
      const cards = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-testid=board] .pc')].map((c) => {
          const sm = c.querySelector<HTMLElement>('.pl-t small')!;
          const last = c.querySelector<HTMLElement>('.pl-t > span:last-child')!;
          return {
            slug: c.dataset.slug,
            cut: sm.scrollWidth - sm.clientWidth,
            ellipsis: getComputedStyle(sm).textOverflow === 'ellipsis' && sm.scrollWidth > sm.clientWidth,
            spill: Math.round(last.offsetTop + last.offsetHeight - c.clientHeight),
          };
        }),
      );
      expect(cards.length).toBe(4);
      for (const c of cards) {
        expect(c.cut, `${c.slug}: stack line cut`).toBeLessThanOrEqual(1);
        expect(c.ellipsis, `${c.slug}: stack line ellipsised`).toBe(false);
        expect(c.spill, `${c.slug}: text runs past its card`).toBeLessThanOrEqual(0);
      }
    });
  });
