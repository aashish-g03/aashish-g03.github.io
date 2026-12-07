import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { drive, engineOn } from './lib';
import { capture, decode, hp } from './pixels';

/**
 * U106 (§7.2: the mark travels to the logo; the conversation is never covered). During the hand-off the travelling
 * canvas must paint only the mark: no ground over the intro heading. The canvas host gets a magenta backing, so a
 * transparent canvas shows magenta and anything it paints (an opaque ground) does not; the mark's own projected box is
 * left out. Independent of the intro's typing, which a shown-vs-hidden diff would race.
 */
test.describe.configure({ timeout: 180_000 });

const MARK = '[data-testid=hero-mark]';
const CANVAS = `${MARK} canvas`;
const MAGENTA = [255, 0, 255];

async function revealIn(page: Page) {
  await engineOn(page);
  if (test.info().project.use.hasTouch && page.context().browser()?.browserType().name() === 'chromium') await drive(page).scroll(1);
  else {
    const m = (await page.locator(MARK).boundingBox())!;
    await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
    await page.mouse.move(m.x + m.width / 2 + 8, m.y + m.height / 2 + 4);
  }
  await page.locator(`${CANVAS}.in`).waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForTimeout(1000);
}

/** Scrolls (programmatically, in rAF steps) until hp is within .01 of `to`, then lets the trail and the frame settle. */
async function scrollToHp(page: Page, to: number) {
  for (let i = 0; i < 8; i++) {
    const now = await hp(page);
    if (Math.abs(now - to) < 0.01) break;
    const y = await page.evaluate(() => scrollY);
    const per = now > 0 && y > 0 ? y / now : 500;
    await page.evaluate(
      (t) =>
        new Promise<void>((r) => {
          const y0 = scrollY;
          let k = 0;
          const f = () => {
            scrollTo(0, y0 + (t - y0) * (++k / 6));
            if (k < 6) requestAnimationFrame(f);
            else requestAnimationFrame(() => r());
          };
          requestAnimationFrame(f);
        }),
      Math.max(1, Math.round(to * per)),
    );
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(900); // a cut trail dissolves in ~250 ms
}

test('during the hand-off the canvas paints nothing over the intro heading but the mark @d1440 @t390 @wk1440 @wk390', async ({ page }) => {
  await page.goto('/');
  await revealIn(page);
  await page.addStyleTag({ content: `${MARK} [data-canvas-host]{background:rgb(${MAGENTA})}` });
  const covered: Record<string, number> = {},
    over: Record<string, number> = {};
  for (const at of [0.3, 0.5, 0.78, 0.9]) {
    await scrollToHp(page, at);
    const real = await hp(page);
    const boxes = await page.evaluate((MARK) => {
      const h = document.getElementById('intro-first')!.getBoundingClientRect();
      const m = document.querySelector(MARK)!.getBoundingClientRect();
      const c = document.querySelector(`${MARK} canvas`)!.getBoundingClientRect();
      return {
        h: { x: h.left, y: h.top, width: h.width, height: h.height },
        m: { l: m.left, t: m.top, r: m.right, b: m.bottom },
        c: { l: c.left, t: c.top, r: c.right, b: c.bottom },
      };
    }, MARK);
    const clip = {
      x: Math.max(0, Math.floor(boxes.h.x)),
      y: Math.max(0, Math.floor(boxes.h.y)),
      width: Math.floor(boxes.h.width),
      height: Math.floor(boxes.h.height),
    };
    expect(clip.width * clip.height, `heading box at hp ${real}`).toBeGreaterThan(100);
    const px = decode(await capture(page, clip));
    const sx = px.width / clip.width,
      pad = 6;
    let n = 0,
      painted = 0;
    for (let y = 0; y < px.height; y++)
      for (let x = 0; x < px.width; x++) {
        const cx = clip.x + x / sx,
          cy = clip.y + y / sx;
        // only where the (scaled) canvas lies over the heading
        if (cx < boxes.c.l + 1 || cx > boxes.c.r - 1 || cy < boxes.c.t + 1 || cy > boxes.c.b - 1) continue;
        if (cx > boxes.m.l - pad && cx < boxes.m.r + pad && cy > boxes.m.t - pad && cy < boxes.m.b + pad) continue;
        n++;
        const i = (y * px.width + x) * 4;
        const d = Math.max(...[0, 1, 2].map((c) => Math.abs(px.data[i + c] - MAGENTA[c])));
        // the magenta host backs the canvas inside the art layer (which sits above the transcript): where the canvas is
        // transparent the crop is magenta; a faint fading residue stays near it; a painted ground is far from it
        if (d > 48) painted++;
      }
    covered[real.toFixed(2)] = n ? painted / n : 0;
    over[real.toFixed(2)] = n;
  }
  test.info().annotations.push({ type: 'covered', description: JSON.stringify({ covered, over }) });
  console.log(test.info().project.name, JSON.stringify({ covered, over }));
  // the canvas does lie over the heading for part of the flight, so the check below can fail
  expect(Math.max(...Object.values(over)), 'pixels of the heading under the canvas').toBeGreaterThan(500);
  for (const [at, share] of Object.entries(covered)) expect(share, `share of the heading box the canvas paints at hp ${at}`).toBeLessThan(0.01);
});

/**
 * U107 (owner, Dec 7): with the canvas clear in flight (U106) the sliding sidebar shows; its words, cut at the screen's
 * edge mid-slide and crossed by the shrinking mark, fade in only as the mark lands (with the logo, hp .88 → 1). The panel
 * still slides as specified; the logo is not one of its words.
 */
test('the sidebar\'s words stay hidden until the mark lands, then show @d1440 @wk1440', async ({ page }) => {
  await page.goto('/');
  await engineOn(page);
  const words = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.side > :not(.brand)')].map((el) => Math.round(Number(getComputedStyle(el).opacity) * 100) / 100),
    );
  expect((await words()).length, 'the sidebar has words besides the logo').toBeGreaterThan(0);
  for (const at of [0.3, 0.5, 0.78, 0.85]) {
    await scrollToHp(page, at);
    const p = await hp(page);
    const slide = await page.locator('.side').evaluate((el) => getComputedStyle(el).transform);
    expect(slide, `hp ${p.toFixed(2)}: the panel is still sliding`).not.toBe('none');
    expect(Math.max(...(await words())), `hp ${p.toFixed(2)}: no sidebar word shows`).toBe(0);
  }
  await scrollToHp(page, 1);
  await expect.poll(async () => Math.min(...(await words())), { message: 'landed: every word shows' }).toBe(1);
});
