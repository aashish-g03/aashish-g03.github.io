import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { atBoard, card, centre, dragTo, expectOpen, layer } from './scenarios/board';
import { boardCopy } from '@/content/work';

/**
 * The board's drag, magnet and scan (§7.13.1): real mouse and touch input on the release build. Times are from release,
 * read on the page's clock (a MutationObserver stamps the layer's arrival).
 */

const slotOf = (page: Page) => page.getByTestId('scanner').locator('.slot');

/** Stamps, on the page's clock, when the detail layer arrives. */
const watchLayer = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __layerAt: number | null };
    w.__layerAt = null;
    new MutationObserver(() => {
      if (w.__layerAt === null && document.querySelector('[data-testid=detail-layer]')) {
        w.__layerAt = performance.now();
        // The page as the layer arrives, read in the same task (CP9 re-review M2: no polling margin).
        const board = document.querySelector('[data-testid=board]');
        (w as unknown as { __atArrival: unknown }).__atArrival = {
          dlayer: document.documentElement.hasAttribute('data-dlayer'),
          vis: board ? getComputedStyle(board).visibility : null,
        };
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
const layerAt = (page: Page) => page.evaluate(() => (window as unknown as { __layerAt: number | null }).__layerAt);

test('a mouse drag into the scanner reads the card; the detail opens after the scan @d1440', async ({ page }) => {
  await atBoard(page, 'projects');
  await watchLayer(page);
  // Near the slot the dock says so.
  const slot = await centre(slotOf(page));
  const from = await centre(card(page));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) {
    await page.mouse.move(from.x + ((slot.x - from.x) * i) / 24, from.y + ((slot.y - from.y) * i) / 24);
    await page.waitForTimeout(16);
  }
  await expect(page.getByTestId('scanner')).toContainText('drop here to read');
  await page.waitForTimeout(120);
  await page.mouse.up();
  const t0 = await page.evaluate(() => performance.now());
  await expect(page.getByTestId('readout')).toContainText('reading crewmate');
  // The scan plays on the board, in sight: nothing is hidden until the layer is up.
  expect(await layerAt(page), 'mid-scan').toBeNull();
  await expect(card(page)).toBeVisible();
  await expect(page.getByTestId('readout')).toBeVisible();
  await expectOpen(page);
  const dt = (await layerAt(page))! - t0;
  expect(dt, 'the detail layer, from release (ms)').toBeGreaterThanOrEqual(1400);
  expect(dt, 'the detail layer, from release (ms)').toBeLessThanOrEqual(2200);
  // The read card is seated in the slot; the others have left the board.
  const seat = await centre(card(page));
  expect(Math.abs(seat.x - slot.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(seat.y - slot.y)).toBeLessThanOrEqual(2);
});

test('a touch drag into the scanner reads the card @t768', async ({ page }) => {
  await atBoard(page, 'projects');
  await page.getByTestId('board').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(300);
  const from = await centre(card(page));
  const to = await centre(slotOf(page));
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', from.x, from.y);
  await page.waitForTimeout(400); // the 280 ms hold lifts it
  for (let i = 1; i <= 24; i++) {
    await touch('touchMove', from.x + ((to.x - from.x) * i) / 24, from.y + ((to.y - from.y) * i) / 24);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(120);
  await touch('touchEnd', to.x, to.y);
  await expect(layer(page).getByTestId('detail')).toHaveAttribute('data-slug', 'crewmate');
});

test('a card dropped on the composer returns home @d1440', async ({ page }) => {
  await atBoard(page, 'projects');
  const c0 = await centre(card(page));
  const plate = await centre(page.getByTestId('composer'));
  // The drop point is on the cards' area too, so the composer rule (not "off the board") sends it home.
  const area = (await page.getByTestId('board').locator('.bcards').boundingBox())!;
  expect(plate.x > area.x && plate.x < area.x + area.width && plate.y > area.y && plate.y < area.y + area.height, 'the plate over the cards').toBe(true);
  await dragTo(page, card(page), plate);
  await page.waitForTimeout(1000);
  const c1 = await centre(card(page));
  expect(Math.abs(c1.x - c0.x), 'home x').toBeLessThanOrEqual(2);
  expect(Math.abs(c1.y - c0.y), 'home y').toBeLessThanOrEqual(2);
  await expect(layer(page)).toHaveCount(0);
});

test('a miss stays where it was dropped @d1440', async ({ page }) => {
  await atBoard(page, 'projects');
  const c = card(page, 'spark-lakehouse-etl');
  const c0 = await centre(c);
  await dragTo(page, c, { x: c0.x + 60, y: c0.y - 30 });
  await page.waitForTimeout(450); // the settle to its rest rotation (400 ms)
  const r1 = await c.boundingBox();
  await page.waitForTimeout(1000);
  const r2 = await c.boundingBox();
  for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(r2![k] - r1![k]), `rect ${k} 1 s on`).toBeLessThanOrEqual(2);
  const c1 = await centre(c);
  expect(Math.abs(c1.x - (c0.x + 60))).toBeLessThanOrEqual(2);
  expect(Math.abs(c1.y - (c0.y - 30))).toBeLessThanOrEqual(2);
  await expect(layer(page)).toHaveCount(0);
});

test('quick presses read one card @d1440', async ({ page }) => {
  await atBoard(page, 'projects');
  const len = await page.evaluate(() => history.length);
  const pts = await Promise.all(['crewmate', 'handoff-graph', 'resume-forge'].map((s) => centre(card(page, s))));
  for (const p of pts) await page.mouse.click(p.x, p.y);
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-detail')), 'the first press').toBe('crewmate');
  await expectOpen(page, 'crewmate');
  await expect(layer(page)).toHaveCount(1);
  expect(await page.evaluate(() => history.length), 'one entry').toBe(len + 1);
});

test('reduced motion: a cross-fade straight to the detail @rm1440', async ({ page }) => {
  await atBoard(page, 'projects');
  await watchLayer(page);
  await card(page).click();
  const t0 = await page.evaluate(() => performance.now());
  await expectOpen(page);
  expect((await layerAt(page))! - t0, 'no scan before the detail (ms)').toBeLessThan(300);
  // Nothing moved: no card animates (the read card is seated at once, as the mockup's reduced path).
  const moving = await page.locator('[data-testid^=board-card-]').evaluateAll((cs) => cs.flatMap((c) => c.getAnimations({ subtree: true })).length);
  expect(moving, 'card animations').toBe(0);
});

test('reduced motion switched on mid-scan ends the scan at the detail @d1440', async ({ page }) => {
  await atBoard(page, 'projects');
  await watchLayer(page);
  await card(page).click();
  await page.waitForTimeout(300);
  expect(await layerAt(page), 'mid-scan').toBeNull();
  const t0 = await page.evaluate(() => performance.now());
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expectOpen(page);
  expect((await layerAt(page))! - t0, 'the detail at once (ms)').toBeLessThan(300);
  const slot = await centre(slotOf(page));
  const seat = await centre(card(page));
  expect(Math.abs(seat.x - slot.x), 'seated').toBeLessThanOrEqual(2);
});

test('a resize keeps a read card seated @d1440', async ({ page }) => {
  await atBoard(page, 'projects');
  await card(page).click();
  await expectOpen(page);
  // 900 px: the column narrows below the dock-beside query, so the dock moves under the cards (the slot moves apart
  // from the card; at 1200 the column stays 720 and nothing would need reseating).
  const slot0 = await centre(slotOf(page));
  await page.setViewportSize({ width: 900, height: 860 });
  await page.waitForTimeout(400);
  const slot = await centre(slotOf(page));
  expect(Math.hypot(slot.x - slot0.x, slot.y - slot0.y), 'the slot moved').toBeGreaterThan(100);
  const seat = await centre(card(page));
  expect(Math.abs(seat.x - slot.x), 'seated x').toBeLessThanOrEqual(2);
  expect(Math.abs(seat.y - slot.y), 'seated y').toBeLessThanOrEqual(2);
});

// CP9 I3: the page stays in sight while the layer enters over it; only then does it leave the tree.
for (const [tag, rm] of [['@d1440', false], ['@rm1440', true]] as const)
  test(`the board stays visible while the layer enters, and is hidden once it is up ${tag}`, async ({ page }) => {
    await atBoard(page, 'projects');
    await watchLayer(page);
    await card(page, 'handoff-graph').click();
    await expect.poll(() => layerAt(page), { timeout: 4000 }).not.toBeNull();
    const at = await page.evaluate(() => (window as unknown as { __atArrival: unknown }).__atArrival);
    expect(at, 'as the layer arrives').toEqual({ dlayer: false, vis: 'visible' });
    await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-dlayer')), { timeout: rm ? 800 : 1200 }).toBe(true);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=board]')!).visibility)).toBe('hidden');
  });

// Owner recording 2026-11-30 (0a): a press seated the card in the frame after the click, with no travel. The seat glides
// from home to the slot: sampled every frame from the press, some frames show the card strictly between the two.
test('a press glides the card into the slot (no teleport) @d1440', async ({ page }) => {
  await atBoard(page, 'projects');
  const home = await centre(card(page));
  const slot = await centre(slotOf(page));
  await card(page).evaluate((c) => {
    const w = window as unknown as { __seat: { x: number; y: number }[] };
    w.__seat = [];
    let t0 = 0;
    const tick = () => {
      const r = c.getBoundingClientRect();
      w.__seat.push({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      if (performance.now() - t0 < 700) requestAnimationFrame(tick);
    };
    c.addEventListener(
      'click',
      () => {
        t0 = performance.now();
        requestAnimationFrame(tick);
      },
      { once: true },
    );
  });
  await page.mouse.click(home.x, home.y);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __seat: unknown[] }).__seat.length), { timeout: 3000 }).toBeGreaterThan(30);
  const seat = await page.evaluate(() => (window as unknown as { __seat: { x: number; y: number }[] }).__seat);
  const span = Math.hypot(slot.x - home.x, slot.y - home.y);
  const between = seat.filter((p) => {
    const a = Math.hypot(p.x - home.x, p.y - home.y);
    const b = Math.hypot(p.x - slot.x, p.y - slot.y);
    return a > 8 && b > 8 && a < span && b < span;
  });
  expect(between.length, `frames between home and slot (of ${seat.length})`).toBeGreaterThanOrEqual(3);
  const last = seat[seat.length - 1];
  expect(Math.hypot(last.x - slot.x, last.y - slot.y), 'seated at the end').toBeLessThanOrEqual(2);
});

// Scanner review (item 5, recording 0g): a captured card read "› no card yet", and the readout lagged the magnet. From
// the frame the magnet draws the card captured, the readout names it.
test('a captured card: the readout says "release to read <name>" in the same frame @d1440', async ({ page }) => {
  await atBoard(page, 'projects');
  await card(page).evaluate((c) => {
    const w = window as unknown as { __atCapture: string | null };
    w.__atCapture = null;
    new MutationObserver(() => {
      if (w.__atCapture === null && c.hasAttribute('data-latched')) w.__atCapture = document.querySelector('[data-testid=readout]')!.textContent;
    }).observe(c, { attributes: true, attributeFilter: ['data-latched'] });
  });
  const slot = await centre(slotOf(page));
  const from = await centre(card(page));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) {
    await page.mouse.move(from.x + ((slot.x - from.x) * i) / 24, from.y + ((slot.y - from.y) * i) / 24);
    await page.waitForTimeout(16);
  }
  await expect.poll(() => page.evaluate(() => (window as unknown as { __atCapture: string | null }).__atCapture)).toBe('› release to read crewmate');
  await expect(page.getByTestId('readout')).toHaveText('› release to read crewmate');
  await page.mouse.up();
  await expect(page.getByTestId('readout')).toContainText('reading crewmate');
});

// Owner (2026-12-03): the readout must name a seated card. At a close the read card stays in the slot until it hops out
// last (~1.1 s), and the readout already said "no card yet" under it. Sampled every frame from the close: whenever the
// card's centre is in the slot, the readout names it; once it has left, the readout is idle again.
test('the readout names the seated card until it leaves the slot @d1440', async ({ page }) => {
  await atBoard(page, 'projects');
  await card(page, 'crewmate').click();
  await expect(page.getByTestId('detail-layer')).toBeVisible();
  await expect(page.getByTestId('readout')).toContainText(boardCopy.putBack);
  await page.evaluate(() => {
    const L: { inSlot: boolean; ro: string }[] = [];
    (window as unknown as { __S: typeof L }).__S = L;
    const t0 = performance.now();
    const tick = () => {
      const s = document.querySelector('[data-testid=board] .slot')!.getBoundingClientRect();
      const c = document.querySelector('[data-testid=board-card-crewmate]')!.getBoundingClientRect();
      const cx = c.left + c.width / 2;
      const cy = c.top + c.height / 2;
      L.push({ inSlot: cx > s.left && cx < s.right && cy > s.top && cy < s.bottom, ro: document.querySelector('[data-testid=readout]')!.textContent ?? '' });
      if (performance.now() - t0 < 3200) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __S: unknown[] }).__S.length), { timeout: 10_000 }).toBeGreaterThan(30);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __S: { ro: string }[] }).__S.at(-1)!.ro), { timeout: 10_000 }).toContain(boardCopy.idle);
  const S = await page.evaluate(() => (window as unknown as { __S: { inSlot: boolean; ro: string }[] }).__S);
  const seated = S.filter((x) => x.inSlot);
  expect(seated.length, 'the card sat in the slot after the close began').toBeGreaterThan(0);
  expect(seated.filter((x) => !x.ro.includes('crewmate')).map((x) => x.ro), 'readouts under the seated card that do not name it').toEqual([]);
});

// Owner (2026-12-03): the scanner fits the card. The slot's glass (inside its 7 px bezel) has a card's aspect ratio plus an
// even inset, and a card seated by a press or a drag sits in it with that gap on every side: its box equals the glass's
// box inset by the gap within 1 px, at every cards width.
for (const [w, h] of [
  [1440, 900],
  [1024, 768],
  [900, 800],
] as const)
  for (const how of ['press', 'drag'] as const)
    test(`a ${how} seats the card filling the scanner's glass at ${w} @d1440`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await atBoard(page, 'projects');
      const c = card(page, 'crewmate');
      if (how === 'press') await c.click();
      else {
        const s = (await slotOf(page).boundingBox())!;
        await dragTo(page, c, { x: s.x + s.width / 2, y: s.y + s.height / 2 });
      }
      // Seated: the seat's glide has ended (no animation left on the card).
      await expect.poll(() => c.evaluate((el) => el.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
      const { glass, box } = await page.evaluate(() => {
        const s = document.querySelector<HTMLElement>('[data-testid=board] .slot')!;
        const r = s.getBoundingClientRect();
        const b = parseFloat(getComputedStyle(s).borderLeftWidth) + parseFloat(getComputedStyle(s).getPropertyValue('--gap'));
        const k = document.querySelector('[data-testid=board-card-crewmate]')!.getBoundingClientRect();
        return { glass: [r.left + b, r.top + b, r.right - b, r.bottom - b], box: [k.left, k.top, k.right, k.bottom] };
      });
      for (let i = 0; i < 4; i++) expect(Math.abs(box[i] - glass[i]), `edge ${i}: card ${box.map(Math.round)} vs glass ${glass.map(Math.round)}`).toBeLessThanOrEqual(1);
    });

// U84 (coord): during a close's hop home the read card is still in the slot, and its place in the row shows empty. A
// press on that empty place reopens the card, as a press on the seated card does. Six cases: Escape, × and Back, on
// /projects/ and on Home's board.
for (const where of ['projects', 'home'] as const)
  for (const how of ['Escape', '×', 'Back'] as const)
    test(`a press on the read card's empty place during the close reopens it (${where}, ${how}) @d1440`, async ({ page }) => {
      await atBoard(page, where);
      const li = card(page).locator('xpath=..');
      await card(page).click();
      await expectOpen(page);
      await page.waitForTimeout(300);
      if (how === 'Escape') await page.keyboard.press('Escape');
      else if (how === '×') await layer(page).getByTestId('detail-close').click();
      else await page.goBack();
      await expect(layer(page)).toHaveCount(0);
      await page.waitForTimeout(250);
      // Its place, read now: on Home the panels above may have moved the board since the open (their hold ends with the
      // close), so a place read before the open can miss the row.
      const home = await centre(li);
      // The card is not at home yet: its place is empty under the press.
      const at = await card(page).evaluate((c, p) => {
        const r = c.getBoundingClientRect();
        return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
      }, home);
      expect(at, 'the card is away from its place at the press').toBe(false);
      await page.mouse.click(home.x, home.y);
      await expect(layer(page)).toBeVisible({ timeout: 3000 });
      await expect(layer(page).getByTestId('detail')).toHaveAttribute('data-slug', 'crewmate');
    });

// rbatchb review I-3: the press must land on the empty place, not on the card arriving home. The hop is slowed to a
// crawl (its animations at 1/1000 speed, still running), so the card stays away while the press is read and made; the
// press point is the list item itself, never the card, so only U84's branch can reopen it. And a press that goes down on
// the empty place and comes up after the card has landed still reopens it.
async function closeAndSlow(page: Page, how: 'Escape' | '×') {
  await card(page).click();
  await expectOpen(page);
  await page.waitForTimeout(300);
  if (how === 'Escape') await page.keyboard.press('Escape');
  else await layer(page).getByTestId('detail-close').click();
  await expect(layer(page)).toHaveCount(0);
  await card(page).evaluate((c) => c.getAnimations().forEach((a) => (a.playbackRate = 0.001)));
}
async function emptyPlace(page: Page) {
  const li = card(page).locator('xpath=..');
  const home = await centre(li);
  const hit = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return { li: !!el?.closest('.bcards li'), card: !!el?.closest('.pc[data-slug]') };
  }, home);
  expect(hit, 'the press point is the empty list item, not a card').toEqual({ li: true, card: false });
  return home;
}
for (const where of ['projects', 'home'] as const) {
  test(`a press on the empty place, the hop held mid-way, reopens through the place (${where}) @d1440`, async ({ page }) => {
    await atBoard(page, where);
    await closeAndSlow(page, 'Escape');
    const home = await emptyPlace(page);
    await page.mouse.click(home.x, home.y);
    await expect(layer(page)).toBeVisible({ timeout: 3000 });
    await expect(layer(page).getByTestId('detail')).toHaveAttribute('data-slug', 'crewmate');
  });
  test(`a press held on the empty place across the card's landing still reopens it (${where}) @d1440`, async ({ page }) => {
    await atBoard(page, where);
    await closeAndSlow(page, '×');
    const home = await emptyPlace(page);
    await page.mouse.move(home.x, home.y);
    await page.mouse.down();
    // The card lands while the press is held.
    await card(page).evaluate((c) => c.getAnimations().forEach((a) => a.finish()));
    await expect.poll(() => card(page).evaluate((c) => c.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
    await page.mouse.up();
    await expect(layer(page)).toBeVisible({ timeout: 3000 });
    await expect(layer(page).getByTestId('detail')).toHaveAttribute('data-slug', 'crewmate');
  });
}

// uiux Pass 14 (coord item B): on a close the board is never empty. Sampled every frame from Escape: the other cards are
// at home the whole time (they never leave on a close), the read card is home by the screen's 800 ms plus its hop, and the
// readout names the card only while its centre is in the slot.
for (const where of ['projects', 'home'] as const)
  test(`a close keeps the board whole: the others stay home, the read card hops home after the screen, the readout follows it (${where}) @d1440`, async ({
    page,
  }) => {
    await atBoard(page, where);
    const homes: Record<string, [number, number]> = await page.evaluate(() =>
      Object.fromEntries(
        [...document.querySelectorAll<HTMLElement>('[data-testid=board] .bcards .pc[data-slug]')].map((a) => {
          const r = a.getBoundingClientRect();
          const b = a.closest('.bcards')!.getBoundingClientRect();
          return [a.dataset.slug!, [r.left + r.width / 2 - b.left, r.top + r.height / 2 - b.top] as [number, number]];
        }),
      ),
    );
    await card(page).click();
    await expectOpen(page);
    await page.waitForTimeout(400);
    // Sampled on the page's own frames from the close's first frame.
    await page.evaluate(() => {
      const w = window as unknown as { __f: unknown[] };
      w.__f = [];
      addEventListener(
        'keydown',
        () => {
          // Escape is a history step: the close starts when the popstate shuts the detail (data-detail goes).
          let t0 = -1;
          const tick = () => {
            if (t0 < 0 && document.documentElement.hasAttribute('data-detail')) return void requestAnimationFrame(tick);
            if (t0 < 0) t0 = performance.now();
            const t = performance.now() - t0;
            // Card centres and the slot in the cards' own box (Home's page may scroll under the close).
            const b = document.querySelector('[data-testid=board] .bcards')!.getBoundingClientRect();
            const sr = document.querySelector('[data-testid=scanner] .slot')!.getBoundingClientRect();
            const slot = { left: sr.left - b.left, top: sr.top - b.top, right: sr.right - b.left, bottom: sr.bottom - b.top };
            const cards = Object.fromEntries(
              [...document.querySelectorAll<HTMLElement>('[data-testid=board] .bcards .pc[data-slug]')].map((a) => {
                const r = a.getBoundingClientRect();
                const b = a.closest('.bcards')!.getBoundingClientRect();
                return [a.dataset.slug!, [r.left + r.width / 2 - b.left, r.top + r.height / 2 - b.top]];
              }),
            );
            w.__f.push({ t, cards, slot: [slot.left, slot.top, slot.right, slot.bottom], readout: document.querySelector('[data-testid=readout]')!.textContent });
            if (t < 2600) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        },
        { once: true, capture: true },
      );
    });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(2800);
    type F = { t: number; cards: Record<string, [number, number]>; slot: [number, number, number, number]; readout: string };
    const frames = (await page.evaluate(() => (window as unknown as { __f: F[] }).__f)) as F[];
    expect(frames.length, 'frames sampled').toBeGreaterThan(60);
    const off = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const away: string[] = [];
    const stale: string[] = [];
    let homeAt = Infinity;
    for (const f of frames) {
      for (const [slug, c] of Object.entries(f.cards)) if (slug !== 'crewmate' && off(c, homes[slug]) > 2) away.push(`${slug} ${Math.round(f.t)} ms ${Math.round(off(c, homes[slug]))} px`);
      const [x, y] = f.cards.crewmate;
      const inSlot = x > f.slot[0] && x < f.slot[2] && y > f.slot[1] && y < f.slot[3];
      const named = /crewmate/i.test(f.readout);
      if (named !== inSlot) stale.push(`${Math.round(f.t)} ms: ${inSlot ? 'in the slot' : 'out of it'}, readout "${f.readout}"`);
      if (homeAt === Infinity && off(f.cards.crewmate, homes.crewmate) <= 2) homeAt = f.t;
      if (off(f.cards.crewmate, homes.crewmate) > 2) homeAt = Infinity;
    }
    expect(away.slice(0, 5), 'the other cards off their place during the close').toEqual([]);
    expect(homeAt, 'the read card home (ms after Escape)').toBeLessThanOrEqual(1600);
    // The readout's own render may land a frame after the card crosses the slot's edge.
    expect(stale.length, stale.slice(0, 4).join('; ')).toBeLessThanOrEqual(2);
  });
