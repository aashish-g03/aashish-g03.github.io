import type { Locator, Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { delayRoute, engineOn, hydrated, scrollToBand, touch, touchFlick, watchConsole } from './lib';
import { decode, luma } from './pixels';

/**
 * The takeover (§7.8 "Open", §4.2, §9.4, §7.6.1): a panel's body full screen, in place. Opened by "Open", a card or a
 * body click; closed by ×, Escape and Back through the history transition protocol; a wheel or swipe over it never
 * moves the page. Release build, real input. The card, Open and body-click rows moved here from Task 38 (prep 38
 * ruling 28).
 */

const panel = (page: Page, art: string) => page.getByTestId(`panel-${art}`);
const take = (page: Page, art: string) => page.locator(`[data-testid=takeover][data-art="${art}"]`);
/** The sheet up (`data-open`, held through the close's liquid edge). At rest the wrapper is `display: contents`, which
 * Playwright counts as visible whenever the panel is, so visibility alone never tells open from closed. */
const shown = (page: Page, art: string) => page.locator(`[data-testid=takeover][data-art="${art}"][data-open]`);
const v3State = (page: Page) => page.evaluate(() => (history.state as { __v3?: unknown } | null)?.__v3 ?? null);
/** The open sheet's liquid edge has run (its hit area is the whole viewport only then). */
const settledOpen = (l: Locator) => expect.poll(() => l.evaluate((el) => el.getAnimations().length)).toBe(0);

async function atProjects(page: Page, sec = 'projects') {
  await page.goto(`/#${sec}`);
  await engineOn(page);
  await hydrated(page);
}

/** The handoff panel grown in place, in the band (its Open and body are live). */
async function openPanel(page: Page, art = 'handoff') {
  // Re-placed once: a panel just above (Forge over the work log's 64 px footer, U109) may open in the same moment and push
  // it out of the band, where it closes again.
  for (let k = 0; ; k++) {
    await scrollToBand(page, panel(page, art));
    try {
      await expect(panel(page, art)).toHaveAttribute('data-p', 'open');
      return;
    } catch (e) {
      if (k === 2) throw e;
    }
  }
}

/**
 * A written panel still a card, wholly on screen above the composer: its centre in the band's bottom 10%, where it
 * never opens (§7.8: 6%–90%). The band ends at A − 8; its span is at most that, so a centre 4% of A − 8 above it is in
 * the bottom 10% of any band at least 40% of the viewport. Re-placed until the panels above have settled.
 */
async function asCard(page: Page, art: string) {
  const sec = panel(page, art);
  for (let i = 0; i < 8; i++) {
    const off = await sec.evaluate((el) => {
      const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
      const pv = el.querySelector<HTMLElement>('.pv')!;
      return el.getBoundingClientRect().top + pv.offsetHeight / 2 - (A - 8) * 0.96;
    });
    if (Math.abs(off) < 4 && (await sec.getAttribute('data-p')) === 'card') return;
    await page.evaluate((dy) => scrollBy(0, dy), Math.round(off));
    await page.waitForTimeout(900);
  }
  throw new Error(`asCard: ${art} never settled as a card above the composer`);
}

/** Open, as every opener must leave it: the sheet over the whole viewport, a modal dialog, focus on Close, composer HIDDEN. */
async function expectOpen(page: Page, art: string) {
  const t = take(page, art);
  await expect(shown(page, art)).toBeVisible();
  await expect(t).toHaveAttribute('data-layer', /\d/);
  await expect(t).toHaveAttribute('role', 'dialog');
  await expect(t).toHaveAttribute('aria-modal', 'true');
  await expect(t).toHaveAccessibleName((await panel(page, art).getAttribute('aria-label'))!);
  await expect(page.getByTestId(`takeover-close-${art}`)).toBeFocused();
  await expect(page.getByTestId('composer')).toHaveAttribute('data-hidden-by', 'takeover');
  await settledOpen(t);
  // Fixed over the viewport, above every chrome layer, never cut by the panel's own clip (a clip-path clips fixed
  // descendants): the takeover's box is the viewport and every probe point hits inside it.
  const g = await t.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const sheet = el.querySelector<HTMLElement>('.sheet')!;
    const s = sheet.getBoundingClientRect();
    const probes = [
      [2, 2],
      [innerWidth - 3, 2],
      [2, innerHeight - 3],
      [innerWidth - 3, innerHeight - 3],
      [innerWidth / 2, innerHeight - 40],
      [s.left + 4, s.bottom - 4],
      [s.right - 4, s.bottom - 4],
    ];
    return {
      box: [r.left, r.top, r.width, r.height].map(Math.round),
      vp: [0, 0, innerWidth, innerHeight],
      sheetW: Math.round(s.width),
      sheetH: Math.round(s.height),
      radius: getComputedStyle(sheet).borderTopLeftRadius,
      scrim: getComputedStyle(el).backgroundColor,
      outside: probes.filter(([x, y]) => !el.contains(document.elementFromPoint(x, y))).map((p) => p.map(Math.round).join(',')),
    };
  });
  expect(g.box, 'the takeover covers the viewport').toEqual(g.vp);
  expect(g.outside, 'probe points that hit something other than the takeover').toEqual([]);
  const phone = (page.viewportSize()?.width ?? 0) <= 860;
  const pad = phone ? 0 : 24;
  expect(g.sheetW).toBe(Math.min(1280, g.vp[2] - 2 * pad));
  expect(g.sheetH).toBe(g.vp[3] - 2 * pad);
  expect(g.radius).toBe(phone ? '0px' : '16px');
  expect(g.scrim, 'the 94% ground scrim').toMatch(/0\.94\)$/);
}

async function expectClosed(page: Page, art: string) {
  await expect(shown(page, art)).toBeHidden();
  await expect(take(page, art)).not.toHaveAttribute('data-layer', /./);
  await expect(page.getByTestId('composer')).not.toHaveAttribute('data-hidden-by', 'takeover');
}

for (const via of ['click', 'tap', 'Enter'] as const) {
  const tags = via === 'click' ? '@d1440' : via === 'tap' ? '@t390' : '@d1440 @t390';
  test(`Open (${via}) shows the sheet, focus on Close, the composer hidden ${tags}`, async ({ page }) => {
    const errors = watchConsole(page);
    await atProjects(page);
    const act = async (l: Locator) => {
      if (via === 'click') await l.click();
      else if (via === 'tap') await l.tap();
      else {
        // Focused where it is (a locator focus would scroll it to the middle of the band, where a card opens in place).
        await l.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
        await page.keyboard.press('Enter');
      }
    };
    // 1. "Open" in the panel's bar; Escape returns the focus to it.
    await openPanel(page);
    const open = page.getByTestId('panel-open-handoff');
    await act(open);
    await expectOpen(page, 'handoff');
    await page.keyboard.press('Escape');
    await expectClosed(page, 'handoff');
    await expect(open).toBeFocused();
    // 2. A panel body outside its links and controls (no keyboard path: the body is not a control).
    if (via !== 'Enter') {
      await act(panel(page, 'handoff').locator('.body h3').first());
      await expectOpen(page, 'handoff');
      await page.keyboard.press('Escape');
      await expectClosed(page, 'handoff');
    }
    // 3. The card at rest (role=button): click, tap, Enter and Space. The sheet closes back to the panel as it was.
    await asCard(page, 'spark');
    const card = panel(page, 'spark').locator('.pv');
    if (via === 'Enter') await act(card);
    else {
      // At a point on it, as placed: a locator action would first scroll it to the middle, where a card opens in place.
      const r = (await card.boundingBox())!;
      if (via === 'click') await page.mouse.click(r.x + r.width / 2, r.y + 30);
      else await page.touchscreen.tap(r.x + r.width / 2, r.y + 30);
    }
    await expectOpen(page, 'spark');
    await page.keyboard.press('Escape');
    await expectClosed(page, 'spark');
    await expect(panel(page, 'spark')).toHaveAttribute('data-p', 'card');
    await expect(card).toBeFocused();
    if (via === 'Enter') {
      await page.keyboard.press(' ');
      await expectOpen(page, 'spark');
      await page.keyboard.press('Escape');
      await expectClosed(page, 'spark');
    }
    expect(errors()).toEqual([]);
  });
}

test('× / Escape / Back close it and return focus to the opener @d1440 @t390', async ({ page }) => {
  const errors = watchConsole(page);
  await atProjects(page);
  await openPanel(page);
  const sec = panel(page, 'handoff');
  const where = () =>
    sec.evaluate((el) => ({
      p: el.getAttribute('data-p'),
      h: (el.querySelector('.frame') as HTMLElement).offsetHeight,
      y: scrollY,
    }));
  const before = await where();
  const open = page.getByTestId('panel-open-handoff');
  const closers: [string, () => Promise<unknown>][] = [
    ['×', () => (touch() ? page.getByTestId('takeover-close-handoff').tap() : page.getByTestId('takeover-close-handoff').click())],
    ['Escape', () => page.keyboard.press('Escape')],
    ['Back', () => page.goBack()],
  ];
  for (const [name, close] of closers) {
    await (touch() ? open.tap() : open.click());
    await expectOpen(page, 'handoff');
    expect(await v3State(page), `${name}: the pushed entry`).toEqual({ kind: 'take', art: 'handoff' });
    await close();
    await expectClosed(page, 'handoff');
    await expect(open, `${name}: focus back on the opener`).toBeFocused();
    // Its own entry was consumed: one Back's worth, the page is where it was, the panel as it was. (The browser's scroll
    // restoration is off around layer entries, in the history adapter.)
    await expect.poll(() => v3State(page), `${name}: back on the entry before`).toBeNull();
    await expect.poll(where, { message: `${name}: the panel and the page as they were` }).toEqual(before);
    await page.waitForTimeout(600);
    expect(await where(), `${name}: and still are`).toEqual(before);
  }
  expect(errors()).toEqual([]);
});

test('a double × or Escape consumes exactly one history entry @d1440', async ({ page }) => {
  // about:blank is the entry before the site: a second Back would leave it.
  await atProjects(page);
  await openPanel(page);
  for (const twice of [
    () => page.getByTestId('takeover-close-handoff').evaluate((b: HTMLElement) => (b.click(), b.click())),
    () =>
      page.evaluate(() => {
        for (let i = 0; i < 2; i++) document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }),
  ]) {
    await page.getByTestId('panel-open-handoff').click();
    await expectOpen(page, 'handoff');
    await twice();
    await expectClosed(page, 'handoff');
    await page.waitForTimeout(1200);
    expect(new URL(page.url()).pathname).toBe('/');
    expect(await v3State(page)).toBeNull();
  }
});

test('a wheel over the sheet never scrolls the page and never closes it @d1440', async ({ page }) => {
  // A short window, so the worklog sheet has room to scroll (at 1440 × 900 every sheet fits, and a wheel moves nothing).
  await page.setViewportSize({ width: 1440, height: 600 });
  await atProjects(page, 'experience');
  await openPanel(page, 'worklog');
  await page.getByTestId('panel-open-worklog').click();
  await expectOpen(page, 'worklog');
  const t = take(page, 'worklog');
  const sheet = t.locator('.sheet');
  const y0 = await page.evaluate(() => scrollY);
  const box = (await sheet.boundingBox())!;
  const can = await sheet.evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(can, 'the worklog sheet has room to scroll at 1440 × 600').toBeGreaterThan(40);
  // Down past its end, then back up past its top, over the sheet and over the scrim beside it.
  for (const [x, dy] of [
    [box.x + box.width / 2, 400],
    [box.x + box.width / 2, 400],
    [box.x + box.width / 2, 2000],
    [box.x + box.width / 2, 2000],
    [box.x + 10, 600],
    [12, 600],
    [box.x + box.width / 2, -6000],
    [12, -600],
  ] as const) {
    await page.mouse.move(x, box.y + box.height / 2);
    await page.mouse.wheel(0, dy);
    await page.waitForTimeout(120);
  }
  const top = await sheet.evaluate((el) => el.scrollTop);
  expect(top, 'back at the sheet top').toBe(0);
  expect(await page.evaluate(() => scrollY), 'the page never moved').toBe(y0);
  await expect(shown(page, 'worklog')).toBeVisible();
  await expect(t).toHaveAttribute('data-layer', /\d/);
  // The wheel reached the sheet: midway it had scrolled.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 300);
  await expect.poll(() => sheet.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => scrollY)).toBe(y0);
});

test('a page scroll of more than 40 px by other means closes it @d1440', async ({ page }) => {
  await atProjects(page);
  await openPanel(page);
  await page.getByTestId('panel-open-handoff').click();
  await expectOpen(page, 'handoff');
  // A move under 40 px (find-in-page nudging) keeps it; past 40 px it closes, consuming its entry.
  await page.evaluate(() => scrollBy(0, 20));
  await page.waitForTimeout(300);
  await expect(shown(page, 'handoff')).toBeVisible();
  await page.evaluate(() => scrollBy(0, 200));
  await expectClosed(page, 'handoff');
  await expect.poll(() => v3State(page)).toBeNull();
});

test('a swipe over the sheet scrolls only inside it @t390', async ({ page }) => {
  // Landed on Experience: the worklog is written there (scrolled to from Projects, a beat may hold it as a card).
  await atProjects(page, 'experience');
  // From its card or its Open, whichever it shows (a beat below may hold it as a card for up to 2.5 s).
  await scrollToBand(page, panel(page, 'worklog'));
  if ((await panel(page, 'worklog').getAttribute('data-p')) === 'card') {
    const r = (await panel(page, 'worklog').locator('.pv').boundingBox())!;
    await page.touchscreen.tap(r.x + r.width / 2, r.y + 30);
  } else await page.getByTestId('panel-open-worklog').tap();
  await expectOpen(page, 'worklog');
  const sheet = take(page, 'worklog').locator('.sheet');
  const y0 = await page.evaluate(() => scrollY);
  expect(await sheet.evaluate((el) => el.scrollHeight - el.clientHeight), 'the worklog sheet scrolls at 390').toBeGreaterThan(200);
  await touchFlick(page, { dy: 300, pxPerS: 1200, momentum: false });
  await expect.poll(() => sheet.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  // Past its end and back past its top: the page never moves, the sheet stays.
  await touchFlick(page, { dy: 6000, pxPerS: 3000, momentum: false });
  await touchFlick(page, { dy: 2000, pxPerS: 2000, momentum: false });
  await touchFlick(page, { dy: -9000, pxPerS: 3000, momentum: false });
  await touchFlick(page, { dy: -2000, pxPerS: 2000, momentum: false });
  await page.waitForTimeout(300);
  expect(await sheet.evaluate((el) => el.scrollTop)).toBe(0);
  expect(await page.evaluate(() => scrollY), 'the page never moved').toBe(y0);
  await expect(take(page, 'worklog')).toHaveAttribute('data-layer', /\d/);
});

test('Forward after a close does not reopen it, and the entry is sanitised @d1440', async ({ page }) => {
  await atProjects(page);
  await openPanel(page);
  await page.getByTestId('panel-open-handoff').click();
  await expectOpen(page, 'handoff');
  await page.getByTestId('takeover-close-handoff').click();
  await expectClosed(page, 'handoff');
  await page.goForward();
  await page.waitForTimeout(500);
  await expect(shown(page, 'handoff')).toBeHidden();
  await expect(page.getByTestId('composer')).not.toHaveAttribute('data-hidden-by', 'takeover');
  await expect.poll(() => v3State(page)).toBeNull();
});

test('opened before React hydrates, it survives hydration with no error and its entry is kept @d1440', async ({ page }) => {
  const errors = watchConsole(page);
  // Next's chunks held: the engine runs, React has not hydrated (the engine writes only attributes, §9.2).
  await delayRoute(page, '**/_next/static/chunks/**', 2500);
  await page.goto('/#projects', { waitUntil: 'commit' });
  await engineOn(page);
  await openPanel(page);
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-hydrated'))).toBeNull();
  await page.getByTestId('panel-open-handoff').click();
  await expect(shown(page, 'handoff')).toBeVisible();
  await hydrated(page);
  // The push waited for Next's history patch and was written then: Escape consumes it.
  await expect.poll(() => v3State(page)).toEqual({ kind: 'take', art: 'handoff' });
  await page.keyboard.press('Escape');
  await expectClosed(page, 'handoff');
  await expect.poll(() => v3State(page)).toBeNull();
  expect(errors()).toEqual([]);
});

// Task 40 (the Task 39 carry): the history adapter turns scroll restoration off around layer entries; leaving the
// document turns it on again, so a reload after a layer still lands where the page was.
test('after a takeover open and close, a reload still restores the scroll @d1440', async ({ page }) => {
  await atProjects(page);
  await openPanel(page);
  await page.getByTestId('panel-open-handoff').click();
  await expectOpen(page, 'handoff');
  await page.keyboard.press('Escape');
  await expectClosed(page, 'handoff');
  expect(await page.evaluate(() => history.scrollRestoration), 'off while the page runs').toBe('manual');
  const y = await page.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(500);
  await page.reload();
  await engineOn(page);
  await expect.poll(() => page.evaluate(() => scrollY), { message: 'the reload lands where the page was' }).toBeGreaterThan(y - 200);
});

test("the close never shows an empty card: the panel's slot holds content at every frame (U19) @d1440 @t390", async ({ page }) => {
  // U19: the sheet shrank into the click point while the lent body was still in it, so the panel's slot behind showed a
  // blank card for ~300 ms before the inline panel came back. The slot (the part on screen) must never be a flat field.
  await atProjects(page);
  await openPanel(page, 'crewmate');
  const open = page.getByTestId('panel-open-crewmate');
  await (touch() ? open.tap() : open.click());
  await expectOpen(page, 'crewmate');
  await settledOpen(take(page, 'crewmate'));
  const slot = await panel(page, 'crewmate').locator('.frame').evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = Math.max(r.top, 0);
    return { x: Math.round(r.left), y: Math.round(top), width: Math.round(r.width), height: Math.round(Math.min(r.bottom, innerHeight * 0.75) - top) };
  });
  const close = page.getByTestId('takeover-close-crewmate');
  await (touch() ? close.tap() : close.click());
  // The close's own frames, stepped by its own clock: the sheet's return and the scrim (480 ms) are held and sampled at
  // nine points from start to end. A 700 ms wall-clock loop of screenshots got only 4 under the full run's load (each
  // capture ~175 ms; the close is not shorter), so the sampler, not the close, decided the count.
  const steps = await page.evaluate(() => {
    const t = document.querySelector('[data-testid=takeover][data-art=crewmate]')!;
    const as = t.getAnimations({ subtree: true }).filter((a) => a.playState !== 'finished');
    for (const a of as) a.pause();
    (window as unknown as { __close: Animation[] }).__close = as;
    return as.length ? Number(as[0].effect!.getComputedTiming().endTime) : 0;
  });
  expect(steps, 'the close runs as an animation').toBeGreaterThan(0);
  const spread: number[] = [];
  for (let i = 0; i <= 8; i++) {
    await page.evaluate((ms) => {
      for (const a of (window as unknown as { __close: Animation[] }).__close) a.currentTime = ms;
      return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, (steps * i) / 8);
    const { data, width, height } = decode(await page.screenshot({ clip: slot, animations: 'allow' }));
    // Luma spread on a coarse grid: text and the terminal give a wide one; a blank card a near-zero one.
    const v: number[] = [];
    for (let y = 0; y < height; y += 6) for (let x = 0; x < width; x += 6) v.push(luma(data, (y * width + x) * 4));
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    spread.push(Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length));
  }
  await page.evaluate(() => {
    for (const a of (window as unknown as { __close: Animation[] }).__close) a.finish();
  });
  await expectClosed(page, 'crewmate');
  expect(spread.length, 'frames sampled during the close').toBeGreaterThan(4);
  expect(Math.min(...spread), `the slot's luma spread per sampled frame: ${spread.map((s) => s.toFixed(0)).join(' ')}`).toBeGreaterThan(20);
});
