import { test, expect } from './fixtures';
import { hydrated } from './lib';

/**
 * U112 / U111d (owner point 3): Resume Forge's page. Failure modes:
 * 1. the media is a grey-bar skeleton (an SVG of bars) instead of the real scoring test as text;
 * 2. the test's text is cut by its box, or its box runs past the band (a 16:10 slide box shrinking with the screen);
 * 3. the title at tier A's poster size (81 px at 1440 × 900) instead of tier B's 47–64 px;
 * 4. at 390 the long source lines push the page sideways.
 */
const PAGE = '/projects/resume-forge/';

const probe = () => {
  const first = document.querySelector<HTMLElement>('[data-slug=resume-forge] .dsc-first')!;
  const fig = first.querySelector<HTMLElement>('.dtest');
  const box = fig?.parentElement?.getBoundingClientRect();
  const f = fig?.getBoundingClientRect();
  const t = first.querySelector<HTMLElement>('.dsc-t')!;
  return {
    svgFace: !!first.querySelector('svg.fv'),
    text: fig?.innerText ?? '',
    clippedY: fig ? fig.scrollHeight - fig.clientHeight : null,
    clippedX: fig ? fig.scrollWidth - fig.clientWidth : null,
    pastBand: f && box ? Math.round(f.bottom - box.bottom) : null,
    fontPx: fig ? parseFloat(getComputedStyle(fig).fontSize) : null,
    title: parseFloat(getComputedStyle(t).fontSize),
    pageX: document.documentElement.scrollWidth - innerWidth,
  };
};

for (const [w, h] of [
  [1440, 900],
  [1190, 800],
  [1024, 768],
] as const)
  test.describe(`at ${w} × ${h}`, () => {
    test.use({ viewport: { width: w, height: h } });
    test(`the real scoring test as text, whole inside its band; the title at tier B's size @d1440`, async ({ page }) => {
      await page.goto(PAGE);
      await hydrated(page);
      await page.waitForTimeout(500);
      const r = await page.evaluate(probe);
      expect(r.svgFace, 'no grey-bar skeleton face').toBe(false);
      for (const s of ["mustHave: ['JavaScript']", "niceToHave: ['Rust', 'Go']", 'computeMatch(sampleResume, jdWeightTest)', 'expect(result.overallScore).toBe(70)', '"overallScore":70', '1 passed'])
        expect(r.text, `shows ${s}`).toContain(s);
      for (const s of ['John Doe', '@', 'Stanford', 'AWS-', 'Tech Corp']) expect(r.text, `no fixture detail ${s}`).not.toContain(s);
      expect(r.clippedY, 'no line cut at its foot').toBeLessThanOrEqual(1);
      expect(r.clippedX, 'no line cut at its side').toBeLessThanOrEqual(1);
      expect(r.pastBand, 'its box stays inside the band').toBeLessThanOrEqual(0);
      expect(r.fontPx!).toBeGreaterThanOrEqual(10);
      expect(r.title).toBeGreaterThanOrEqual(47);
      expect(r.title).toBeLessThanOrEqual(64);
    });
  });

test('at 390 the test wraps in the column: nothing sideways @t390 @wk390', async ({ page }) => {
  await page.goto(PAGE);
  await hydrated(page);
  const r = await page.evaluate(probe);
  expect(r.svgFace).toBe(false);
  expect(r.text).toContain('1 passed');
  expect(r.clippedX, 'no line cut at its side').toBeLessThanOrEqual(1);
  expect(r.pageX, 'no sideways scroll').toBeLessThanOrEqual(0);
});
