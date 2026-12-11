import { test, expect } from './fixtures';
import { engineOn } from './lib';
import { MEDIA_AT, media, moves, toTop } from './media';
import { MOCKUP_SCENE_IDS } from '@/content/ids';

/**
 * The scene runtimes (§7.9, Task 44a): each of the moving scenes animates the server-rendered skeleton by attributes only
 * (its node count never changes); a deck card off the top rests on its first frame (U88).
 */
for (const id of MOCKUP_SCENE_IDS) {
  test(`${id}: the scene animates when in view and its node count never changes @d1440`, async ({ page }) => {
    await page.goto(MEDIA_AT[id]);
    await engineOn(page);
    const host = media(page, id);
    // A deck's card is met on top (a card behind is inert, its face blank and its drawing hidden).
    await toTop(page, page.locator(`.scn[data-testid=scene-${id}], [data-gif-id=${id}]`).first());
    await host.scrollIntoViewIfNeeded();
    // crewmate's replay is the detail strip's third slide, beside the ask GIF: it moves once it has the focus (§7.9).
    if (id === 'crew-run') await host.hover({ position: { x: 12, y: 12 } });
    const count = () => host.evaluate((el) => el.querySelectorAll('*').length);
    const n0 = await count();
    // The node count is sampled every frame while it plays, not only at both ends.
    await host.evaluate((el) => {
      const w = window as unknown as { __nodes: number[] };
      w.__nodes = [];
      const tick = () => {
        w.__nodes.push(el.querySelectorAll('*').length);
        if (w.__nodes.length < 600) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    expect(await moves(host), 'its pixels change while in view').toBe(true);
    const counts = await page.evaluate(() => (window as unknown as { __nodes: number[] }).__nodes);
    expect(new Set([...counts, n0, await count()])).toEqual(new Set([n0]));
  });
}

test('a deck card off the top rests on its first frame and plays from it when back (U88) @d1440', async ({ page }) => {
  // Read from the drawing's own attributes (exact, so the full run's load can't blur it): the runtime writes only in a
  // frame, so markup read in the same task as a key's move is the frame the scene left or came back on.
  await page.goto(MEDIA_AT.streaming);
  await engineOn(page);
  const host = media(page, 'streaming');
  const strip = page.locator('article#streaming .exp-strip');
  await expect(host).toBeVisible();
  expect(await moves(host), 'it plays first').toBe(true);
  // The element itself, not the locator (which finds only a visible one: the card gone by is hidden).
  const el0 = (await host.elementHandle())!;
  const markup = () => el0.evaluate((el) => [...el.querySelectorAll('svg')].map((s) => s.outerHTML).join(''));
  // Off the top (the deck's next card comes forward; this one goes by, inert): held once the controller's rescan for the
  // card's inert and two more frames have run (its hold is written in the next frame).
  await strip.evaluate(
    (box) =>
      new Promise<void>((resolve) => {
        box.querySelector<HTMLElement>('[data-testid=strip-next]')!.click();
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      }),
  );
  const left = await markup();
  // U88 (strip A): off the strip it rests where its loop starts, the frame the server drew (not held mid-loop)…
  const ssr = await page.evaluate(async () => {
    const d = new DOMParser().parseFromString(await (await fetch('/experience/')).text(), 'text/html');
    return [...d.querySelectorAll('.scn[data-testid=scene-streaming] svg')].map((s) => s.outerHTML).join('');
  });
  expect(left, 'off the strip: its first frame').toBe(ssr);
  // …two seconds off screen: nothing written to it…
  await page.evaluate(() => new Promise((r) => setTimeout(r, 2000)));
  expect(await markup(), 'still off screen').toBe(left);
  // …and back, it plays from that first frame.
  const back = await strip.evaluate((box) => {
    box.querySelector<HTMLElement>('[data-testid=strip-prev]')!.click();
    return [...box.querySelectorAll('.scn[data-testid=scene-streaming] svg')].map((s) => s.outerHTML).join('');
  });
  expect(back, 'back from its first frame').toBe(ssr);
  expect(await moves(host), 'and plays on').toBe(true);
});

// §7.9: Pause holds the frame it is on, in a strip too (U88's rest on the first frame is for a slide out of view only).
test('a strip slide paused holds its current frame, not its first @d1440', async ({ page }) => {
  await page.goto(MEDIA_AT.streaming);
  await engineOn(page);
  const host = media(page, 'streaming');
  await expect(host).toBeVisible();
  expect(await moves(host), 'it plays first').toBe(true);
  await page.waitForTimeout(1500);
  await page.getByTestId('pause-streaming').click();
  await page.waitForTimeout(200);
  const markup = () => host.evaluate((el) => [...el.querySelectorAll('svg')].map((s) => s.outerHTML).join(''));
  const ssr = await page.evaluate(async () => {
    const d = new DOMParser().parseFromString(await (await fetch('/experience/')).text(), 'text/html');
    return [...d.querySelectorAll('.scn[data-testid=scene-streaming] svg')].map((s) => s.outerHTML).join('');
  });
  const held = await markup();
  expect(held, 'held mid-loop, not reset to its first frame').not.toBe(ssr);
  await page.waitForTimeout(800);
  expect(await markup(), 'and it holds').toBe(held);
});

test('streaming types word by word at a calm pace (owner 13:01: 0.6× the first) @d1440', async ({ page }) => {
  await page.goto(MEDIA_AT.streaming);
  await engineOn(page);
  const host = media(page, 'streaming');
  await expect(host).toBeVisible();
  // The typed words' reveals (opacity 0 → 1), one at a time, over the loop: the shortest step between two single reveals
  // in a row. (A loop's restore shows every word at once: such a batch is no step.)
  const step = await host.evaluate(
    (el) =>
      new Promise<{ n: number; min: number }>((resolve) => {
        const svg = [...el.querySelectorAll('svg')].find((s) => s.getBoundingClientRect().width > 0)!;
        const words = [...svg.querySelectorAll('[data-k^=w]')].filter((w) => /^w\d+$/.test((w as SVGElement).dataset.k!));
        const at: number[] = [];
        new MutationObserver((ms) => {
          const on = new Set(ms.filter((m) => words.includes(m.target as Element) && (m.target as Element).getAttribute('opacity') === '1').map((m) => m.target));
          if (on.size === 1) at.push(performance.now());
          else if (on.size > 1) at.push(NaN);
          const gaps = at.slice(1).map((t, i) => t - at[i]).filter((g) => g > 0);
          if (gaps.length >= 4) resolve({ n: words.length, min: Math.min(...gaps) });
        }).observe(svg, { attributes: true, attributeFilter: ['opacity'], subtree: true });
      }),
  );
  // 0.6× the first pace: the words open over 7.33 s (they opened over 4.4 s), one every 7333 / n ms (was 4400 / n).
  expect(step.min, `${step.n} words`).toBeGreaterThan((0.9 * 7333) / step.n);
});
