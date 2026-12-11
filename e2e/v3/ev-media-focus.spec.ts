import type { Locator, Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, hydrated, scrollToBand } from './lib';
import { diffShare } from './media';

/**
 * One moving thing in view (§7.9, Task 44b): of the scenes and GIFs on screen only the one in focus moves, the hovered or
 * tapped one, else the most centred; every other one shows its finished frame. A GIF in focus plays its trimmed copy over its
 * still; out of focus it is the last-frame still. Release build, real input.
 */

/** Home's work log open in the band, its three scenes on screen (one row at 1440, stacked on a phone). */
async function workLog(page: Page): Promise<Locator> {
  await page.goto('/#experience');
  await engineOn(page);
  await hydrated(page);
  // Forge's card sits just above the work log's: at 390 both can share the reading band, and Forge's open then pushes the
  // work log's card out of it, so it stays a card (§7.8: a card opens while its centre is in the band). Forge first, open,
  // so the work log is the one card the band holds when the page reaches it.
  const forge = page.locator('[data-u=panel][data-art=forge]');
  await scrollToBand(page, forge);
  await expect(forge).toHaveAttribute('data-p', 'open');
  const panel = page.locator('[data-u=panel][data-art=worklog]');
  await scrollToBand(page, panel);
  await expect(panel).toHaveAttribute('data-p', 'open');
  // Then the tiles to the middle (the panel stays open while it is in the band).
  await scrollToBand(page, page.locator('[data-art=worklog] .wls'));
  await expect(panel).toHaveAttribute('data-p', 'open');
  return page.locator('[data-art=worklog] .scn[data-scene]');
}

/**
 * Which of `els` change pixels over `ms` (each sampled at both ends and polled in between): more than `min` of them (a
 * re-raster as a neighbour's control flips can touch a few pixels of a still tile).
 */
async function moving(els: Locator[], ms = 1500, min = 0): Promise<boolean[]> {
  const first = await Promise.all(els.map((l) => l.screenshot({ animations: 'allow' })));
  const out = els.map(() => false);
  const end = Date.now() + ms;
  while (Date.now() < end)
    for (let i = 0; i < els.length; i++) if (!out[i] && diffShare(first[i], await els[i].screenshot({ animations: 'allow' })) > min) out[i] = true;
  return out;
}

/** The scenes wholly on screen, and the index of the one whose centre is nearest the screen's. */
async function onScreen(scenes: Locator) {
  const boxes = await scenes.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { full: r.top >= 0 && r.bottom <= innerHeight, d: Math.hypot(r.left + r.width / 2 - innerWidth / 2, r.top + r.height / 2 - innerHeight / 2) };
    }),
  );
  const idx = boxes.map((b, i) => (b.full ? i : -1)).filter((i) => i >= 0);
  const centred = idx.reduce((a, b) => (boxes[b].d < boxes[a].d ? b : a), idx[0]);
  return { idx, centred };
}

test('one moving thing in view @d1440', async ({ page }) => {
  const scenes = await workLog(page);
  // Move the pointer off every item, so the focus is the centre's.
  await page.mouse.move(2, 2);
  const { idx } = await onScreen(scenes);
  expect(idx.length, 'at least two scenes in view').toBeGreaterThanOrEqual(2);
  const els = idx.map((i) => scenes.nth(i));
  // The work log's tiles take turns (owner 13:01): whichever has the turn, exactly one of them moves.
  await expect.poll(async () => (await moving(els)).filter(Boolean).length, { timeout: 10_000 }).toBe(1);
});

test('the work log tiles take turns, left to right, one loop each (owner 13:01) @d1440', async ({ page }) => {
  test.setTimeout(90_000);
  const scenes = await workLog(page);
  await page.mouse.move(2, 2);
  const { idx } = await onScreen(scenes);
  expect(idx.length, 'three tiles in a row').toBe(3);
  const els = idx.map((i) => scenes.nth(i));
  // Settled first (the band's scroll and the panel's entrance move every tile's pixels).
  await expect.poll(async () => (await moving(els)).filter(Boolean).length, { timeout: 10_000 }).toBe(1);
  // Who moves, sampled for 30 s (three loops of about 3–6 s each, twice over): one at a time; each tile in turn. A sample
  // may straddle a hand-over (the tile that played settles on its finished frame as the next one starts): then the two
  // are that tile and the next one on its right, never any other pair.
  const seen: number[] = [];
  const end = Date.now() + 30_000;
  while (Date.now() < end) {
    const m = await moving(els, 700, 0.001);
    const on = m.flatMap((v, i) => (v ? [i] : []));
    if (on.length === 2) {
      const prev = seen[seen.length - 1];
      if (prev === undefined) continue; // the very first sample: who started is unknown
      expect(on.includes(prev) && on.includes((prev + 1) % 3), `two at once only across a hand-over (${m}, after ${prev})`).toBe(true);
      seen.push((prev + 1) % 3);
      continue;
    }
    expect(on.length, `one at a time (${m}; turns seen ${seen}; ${Math.round((end - Date.now()) / 1000)} s left)`).toBeLessThanOrEqual(1);
    if (on.length && seen[seen.length - 1] !== on[0]) seen.push(on[0]);
  }
  // Every tile plays, and each hand-over goes to the next one on the right (the last back to the first).
  expect(new Set(seen).size, `turns seen: ${seen}`).toBe(3);
  for (let i = 1; i < seen.length; i++) expect(seen[i], `turns seen: ${seen}`).toBe((seen[i - 1] + 1) % 3);
});

test('hover moves the focus @d1440', async ({ page }) => {
  const scenes = await workLog(page);
  const { idx, centred } = await onScreen(scenes);
  const other = idx.find((i) => i !== centred)!;
  await scenes.nth(other).hover();
  await expect.poll(async () => (await moving([scenes.nth(other)]))[0], { timeout: 10_000 }).toBe(true);
  const m = await moving(idx.map((i) => scenes.nth(i)));
  expect(m, `only the hovered scene (${other}) moves`).toEqual(idx.map((i) => i === other));
});

test('a tap moves the focus @t390', async ({ page }) => {
  const scenes = await workLog(page);
  const { idx, centred } = await onScreen(scenes);
  expect(idx.length, 'at least two scenes in view').toBeGreaterThanOrEqual(2);
  const other = idx.find((i) => i !== centred)!;
  // A tap on the scene's top-left, clear of its pause control.
  await scenes.nth(other).tap({ position: { x: 12, y: 12 } });
  await expect.poll(async () => (await moving([scenes.nth(other)]))[0], { timeout: 10_000 }).toBe(true);
  const m = await moving(idx.map((i) => scenes.nth(i)));
  expect(m, `only the tapped scene (${other}) moves`).toEqual(idx.map((i) => i === other));
});

test('a GIF gaining focus plays its trimmed copy; losing it shows the last frame @d1440', async ({ page }) => {
  // The crewmate detail's deck (owner, Dec 10): its top card's GIF has the focus; › brings the other one up.
  await page.goto('/projects/crewmate/');
  await engineOn(page);
  const critique = page.locator('[data-gif-id=crewmate-critique] img:not(.gplay)');
  const ask = page.locator('[data-gif-id=crewmate-ask] img:not(.gplay)');
  // What the slide paints: the trimmed copy over its still while in focus (the detail's own controller, DetailMedia.tsx),
  // else the still (its file may come from a <picture> source at this width).
  const painted = (l: typeof ask) =>
    l.evaluate((el) => {
      const play = el.parentElement!.querySelector<HTMLImageElement>('img.gplay[data-shown]');
      return (play ?? (el as HTMLImageElement)).currentSrc;
    });
  await page.locator('[data-gif-id=crewmate-critique]').hover();
  await expect.poll(() => painted(critique)).toMatch(/-trim\.gif$/);
  await expect.poll(() => painted(ask)).toMatch(/-last\.webp$/);
  await page.getByTestId('detail').first().getByTestId('strip-next').click();
  await page.locator('[data-gif-id=crewmate-ask]').hover();
  await expect.poll(() => painted(ask)).toMatch(/-trim\.gif$/);
  await expect.poll(() => painted(critique)).toMatch(/-last\.webp$/);
  // The GIF faded in over its still: fully shown once loaded.
  await expect.poll(() => page.locator('[data-gif-id=crewmate-ask] img.gplay').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});
