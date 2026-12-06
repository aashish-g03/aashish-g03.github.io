import { test, expect } from './fixtures';

/**
 * Sized images (§3.2; PageSpeed, Dec 6): the award cards, the football phone crop and the crewmate card's poster are
 * shown far smaller than their 1× files, so each carries width variants (`scripts/export-media.mjs` SIZED) and a `sizes`.
 * Two ways this breaks: a slot takes a file too narrow for its box at the device's DPR (a soft image), or a slot falls
 * back to the big file (the bytes come back). Read on the real page, from the file's own decoded pixels.
 */
const TARGETS = /hackerrank-orchestrate-cert|award-football|award-customer-obsessed|crewmate-critique-brief-poster/;

test('each sized image loads a file that covers its box at this DPR, and not the full-size one @d1440 @t390', async ({ page }) => {
  await page.goto('/?loop=0');
  await page.waitForLoadState('load');
  // Walk the page so every lazy image in it loads.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 50));
    }
  });
  const rows = await page.evaluate(async (re) => {
    const imgs = [...document.querySelectorAll<HTMLImageElement>('.aw-m img, .pv .thumb img, .pv .minis img')].filter((i) =>
      new RegExp(re).test(i.currentSrc || i.getAttribute('src') || ''),
    );
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => i.addEventListener('load', r, { once: true })))));
    return Promise.all(
      imgs.map(async (i) => {
        const file = new Image();
        file.src = i.currentSrc;
        await file.decode();
        const b = i.getBoundingClientRect();
        const fit = getComputedStyle(i).objectFit;
        // The width of the file that shows: under cover, the box's height can set it.
        const shown = fit === 'cover' ? Math.max(b.width, (b.height * file.naturalWidth) / file.naturalHeight) : b.width;
        return { src: i.currentSrc.replace(location.origin, ''), px: file.naturalWidth, need: Math.ceil(shown * devicePixelRatio) };
      }),
    );
  }, TARGETS.source);
  expect(rows.length, 'sized images on Home').toBeGreaterThanOrEqual(5);
  for (const r of rows) {
    // 2% slack for rounding in the box; every variant sits at the 2× or 3× of its slot.
    expect(r.px, `${r.src} covers its box`).toBeGreaterThanOrEqual(Math.floor(r.need * 0.98));
    expect(r.src, 'a width variant, not the full-size file').toMatch(/-\d+w\.webp$/);
  }
});
