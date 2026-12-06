// The engine's scene controller against its runtimes (§7.9 "one moving thing"; r17:142's flake): on the test build, after
// every press on the Home work log's controls, the controller's per-item state and what the frame driver really ticks must
// agree, and no runtime ticks that no item owns. A drift here is two tiles moving while the controller says one (or none).
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, REF, scrollToBand, settled } from './lib';

type Snap = { items: { id: string; st: string; seen: boolean; live: boolean; ticking: number }[]; ticking: number; owned: number; flips: { t: number; id: string; st: string }[] };
const snap = (page: Page) => page.evaluate(() => (window as unknown as { __v3: { scenes(): Snap } }).__v3.scenes());

/** Every ticking runtime is owned by an item that is 'on' (and only those); returns what is ticking, by id. */
async function agreed(page: Page) {
  const s = await snap(page);
  expect(s.ticking, `a runtime ticks that no item owns: ${JSON.stringify(s)}`).toBe(s.owned);
  for (const it of s.items) expect(it.ticking > 0, `${it.id}: state ${it.st} but ticking ${it.ticking} (${JSON.stringify(s)})`).toBe(it.st === 'on');
  return s.items.filter((it) => it.ticking > 0).map((it) => it.id);
}

test('Home work log: the controller and its runtimes agree after ▶ and II @d1440', async ({ page }) => {
  await page.goto(`${REF}/#experience`);
  await engineOn(page);
  const panel = page.locator('[data-u=panel][data-art=worklog]');
  await scrollToBand(page, panel);
  await expect(panel).toHaveAttribute('data-p', 'open');
  await scrollToBand(page, page.locator('[data-art=worklog] .wls'));
  await settled(page);
  await page.mouse.move(2, 2);
  await expect.poll(async () => (await agreed(page)).length, { timeout: 15_000 }).toBe(1);
  const [on] = await agreed(page);
  const ids = (await snap(page)).items.filter((it) => it.live && it.seen).map((it) => it.id);
  const other = ids.find((i) => i !== on)!;
  const btn = (id: string) => page.locator(`[data-art=worklog] [data-testid=pause-${id}]`);
  const click = async (id: string) => {
    const r = (await btn(id).boundingBox())!;
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.down();
    await page.mouse.up();
  };
  await click(other);
  await expect(btn(other)).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => agreed(page)).toEqual([other]);
  // II, then held for a second: nothing starts behind the pointer's back, not even for a frame (a play then a finish moves
  // pixels), from the press on.
  const t0 = await page.evaluate(() => performance.now());
  await click(other);
  await expect(btn(other)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => agreed(page)).toEqual([]);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 1000)));
  expect(await agreed(page)).toEqual([]);
  const s = await snap(page);
  expect(s.flips.filter((f) => f.t >= t0 && f.st === 'on'), `items started after II: ${JSON.stringify(s.flips)}`).toEqual([]);
});
