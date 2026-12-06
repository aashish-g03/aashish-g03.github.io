import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, settled } from './lib';
import { capture, decode } from './pixels';

/**
 * U72's max-void rule (R21, §5.2, uiux Pass 9): Home's rhythm never leaves a ground-only band taller than 96 px at 1440 (72 px
 * on a phone) in a settled viewport. Five anchors per width, as the uiux pass scanned them (p9-inject.mjs): a section's
 * rule is scrolled to 160 px under the top (p9-inject's 70 cut the gap above it at the viewport's edge) and an artifact
 * to 140 px, held until the scroll and the panels are at rest, and the content
 * column between the top chrome and the composer is read. A void is a run of rows in which every pixel of the column is
 * within ±6 of the ground (the page's background colour).
 *
 * About → Contact is scanned like every other gap (U80: Contact follows About after the normal section gap; the
 * About-fit margin and its exemption are gone).
 */

const ANCHORS = ['#projects', '#a-crewmate', '#experience', '#awards', '#about'];
const TOL = 6;

type Scan = { anchor: string; maxVoid: number; at: number };

async function scanAt(page: Page, anchor: string): Promise<Scan> {
  // As p9-inject.mjs: several scrolls, since a panel opening in the band moves what follows it.
  for (let k = 0; k < 4; k++) {
    await page.evaluate((s) => {
      const e = document.querySelector(s)!;
      scrollTo(0, e.getBoundingClientRect().top + scrollY - (s.startsWith('#a-') ? 140 : 160));
    }, anchor);
    await settled(page);
    await page.waitForTimeout(700);
  }
  const g = await page.evaluate(() => {
    const col = document.querySelector('[data-testid=transcript]')!.getBoundingClientRect();
    const tops = ['.secbar', 'header.top', '.top']
      .map((s) => document.querySelector(s))
      .filter((e): e is Element => !!e && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none')
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.height > 0 && r.top < 1)
      .map((r) => r.bottom);
    const comp = document.querySelector('[data-testid=composer]')?.getBoundingClientRect();
    const bg = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g)!.map(Number);
    return {
      x: Math.max(0, Math.round(col.left)),
      w: Math.round(Math.min(col.width, innerWidth - col.left)),
      y: Math.ceil(Math.max(0, ...tops)),
      bottom: Math.floor(comp ? comp.top : innerHeight),
      bg,
      rules: [...document.querySelectorAll('.secrule')].map((e) => {
        const r = e.getBoundingClientRect();
        return [r.top, r.bottom] as [number, number];
      }),
    };
  });
  const clip = { x: g.x, y: g.y, width: g.w, height: g.bottom - g.y };
  const px = decode(await capture(page, clip));
  const scale = px.width / clip.width;
  // Each row: ground when every pixel is within ±TOL of the page's background. A section rule (the 1 px hairline) divides
  // nothing visually: the band it crosses is still empty, so its rows count as ground (U72 sizes the section gap as
  // margin + rule + 24).
  const ground: boolean[] = [];
  for (let r = 0; r < px.height; r++) {
    const y = g.y + (r + 0.5) / scale;
    if (g.rules.some(([t, b]) => y >= t - 0.5 && y <= b + 0.5)) {
      ground.push(true);
      continue;
    }
    const o = r * px.width * 4;
    let flat = true;
    for (let c = 0; c < px.width && flat; c++) {
      const i = o + c * 4;
      for (let k = 0; k < 3; k++) if (Math.abs(px.data[i + k] - g.bg[k]) > TOL) flat = false;
    }
    ground.push(flat);
  }
  let run = 0;
  let best = 0;
  let at = 0;
  for (let r = 0; r < px.height; r++) {
    const y = g.y + r / scale;
    run = ground[r] ? run + 1 : 0;
    if (run > best) {
      best = run;
      at = Math.round(y - (run - 1) / scale);
    }
  }
  return { anchor, maxVoid: Math.round(best / scale), at };
}

test('no ground-only band taller than 96 px (72 on a phone) at five anchors at rest @d1440 @t390', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await engineOn(page);
  await settled(page);
  const phone = page.viewportSize()!.width <= 860;
  const limit = phone ? 72 : 96;
  const scans: Scan[] = [];
  for (const a of ANCHORS) scans.push(await scanAt(page, a));
  test.info().annotations.push({ type: 'voids', description: JSON.stringify(scans) });
  console.log(`voids ${page.viewportSize()!.width}: ${JSON.stringify(scans)}`);
  for (const s of scans) expect(s.maxVoid, `${s.anchor}: the largest ground-only band (at y ${s.at})`).toBeLessThanOrEqual(limit);
});

// uiux Pass 16 (U72 residual): inside crewmate's open panel at 1440 the bullets follow the lede on the answer gap (16 px,
// within 24), never level with the terminal's foot (they sat 190 px under the lede before).
test("crewmate's bullets follow its lede, with no hole under the lede @d1440", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#a-crewmate');
  await engineOn(page);
  await settled(page);
  const p = page.locator('[data-u=panel][data-art=crewmate]');
  await p.evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 140));
  await expect(p).toHaveAttribute('data-p', 'open');
  await settled(page);
  const gap = await p.evaluate((sec) => sec.querySelector('.full .pbul')!.getBoundingClientRect().top - sec.querySelector('.full .pl')!.getBoundingClientRect().bottom);
  expect(gap, 'lede → bullets').toBeLessThanOrEqual(24);
});
