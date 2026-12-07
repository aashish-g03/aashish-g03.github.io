import type { CDPSession, Page } from '@playwright/test';
import { test, expect, hardwareGL } from './fixtures';
import { REF, drive, engineOn, needRef, settled, steady, watchConsole } from './lib';
import { capture, decode, hp, isDark, luma, phoneFlat, type Clip } from './pixels';
import { site } from '@/content/site';
import { notWrittenThrough } from './scenarios/boot';

/**
 * The hero reveal (§7.1, §3.2): the canvas replaces the flat mark after `load` and intent, pointer and touch paint,
 * and every fallback keeps the flat mark. The phone case follows the shipped mode (`V3_PHONE_FLAT`, else
 * `scripts/hero-mode.json`), the same rule as the engine build, so this file stays right when Task 26 flips it.
 */

// WebGL runs on SwiftShader in headless Chromium: under a parallel full run, a frame can take a while.
test.describe.configure({ timeout: 180_000 });

const MARK = '[data-testid=hero-mark]';
const CANVAS = `${MARK} canvas`;

/** Intent the trigger may wait for: a pointer move over the mark on a mouse, a 1 px scroll on touch. */
async function intent(page: Page) {
  if (test.info().project.use.hasTouch) {
    await drive(page).scroll(1);
    return;
  }
  const m = (await page.locator(MARK).boundingBox())!;
  await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
  await page.mouse.move(m.x + m.width / 2 + 8, m.y + m.height / 2 + 4);
}

/**
 * Records every request for the reveal's downloads from now on: its chunk (with no request, no reveal can ever start)
 * and its code face, which starts beside the chunk once the probe has passed, so the flat path asks for neither.
 */
function heroThree(page: Page): () => string[] {
  const seen: string[] = [];
  page.on('request', (r) => void (/\/_v3\/hero-three\.|JetBrainsMono/.test(r.url()) && seen.push(r.url())));
  return () => [...seen];
}

/** Waits past every point the loading trigger could fire (§3.2): `load`, then its 2 s idle ceiling and a margin. */
async function pastTrigger(page: Page) {
  await page.waitForLoadState('load');
  await page.waitForTimeout(2500);
}

/** The reveal is on screen: its canvas exists and has started its fade-in and clip (the first frame is drawn). */
async function revealIn(page: Page) {
  await engineOn(page);
  await intent(page);
  await page.locator(`${CANVAS}.in`).waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForTimeout(1000); // the .8 s clip has opened
}

type Stats = { dark: number; diff: number };

/**
 * Pixel stats of a crop: the share of dark pixels (the luma test: the obsidian reveal), and, against an earlier crop
 * of the same box, the share whose colour moved by more than 24 in any channel.
 */
function stats(now: Buffer, before?: Buffer): Stats {
  const d = decode(now).data;
  const e = before ? decode(before).data : null;
  let dark = 0,
    diff = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (isDark(d, i)) dark++;
    if (e && Math.max(Math.abs(d[i] - e[i]), Math.abs(d[i + 1] - e[i + 1]), Math.abs(d[i + 2] - e[i + 2])) > 24) diff++;
  }
  const n = d.length / 4;
  return { dark: dark / n, diff: diff / n };
}

/** A crop of the page, with the shared capture's retry. */
const shot = (page: Page, clip: Clip) => capture(page, clip);

/**
 * The reveal's own obsidian (#0A0D12, luma ~13), told from the graphite mark at rest (#3B424C, luma ~64; its darkest
 * lit facets measured no pixel under luma 50 in any rest crop at 1440, 1024 or 390): luma under 30. rbatchb review I-2:
 * the old rest bound, a share of luma < 60 under 0.05 so the graphite could pass, let a stuck residue of up to ~5% of
 * the crop pass as rest.
 */
const DEEP = 30;
/** The rest crop's share of deep pixels at most: none at rest, so a stuck residue of 0.05% of the crop fails. */
const REST_DEEP = 0.0005;
function deep(png: Buffer): number {
  const d = decode(png).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (luma(d, i) < DEEP) n++;
  return n / (d.length / 4);
}
/** The old bound stays as a second condition: a still residue in the luma 30–60 band over 5% of the crop fails too. */
const REST_DARK = 0.05;
const atRest = (png: Buffer) => deep(png) <= REST_DEEP && stats(png).dark < REST_DARK;

/** Waits until the crop shows no reveal (the idle sweep, if one ran, has dissolved): no obsidian, and still. */
async function calm(page: Page, clip: Clip) {
  let prev: Buffer | null = null;
  for (let i = 0; i < 40; i++) {
    const png = await shot(page, clip);
    if (atRest(png) && prev && stats(png, prev).diff < 0.001) return png;
    prev = png;
    await page.waitForTimeout(250);
  }
  throw new Error('the reveal never came to rest');
}

/**
 * Freezes the page's clock: the reveal draws only in its animation frames, so a painted stroke holds still while it is
 * captured, however slow the machine is. `step` advances one frame of fake time.
 */
async function freeze(page: Page) {
  const at = async () => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500);
  // Under load, more than 500 ms can pass between reading the time and pausing (a SwiftShader frame can block that
  // long); pauseAt then throws "Cannot fast-forward to the past" with the clock already paused, so a second read holds.
  await at().catch((e: Error) => {
    if (!/fast-forward to the past/.test(e.message)) throw e;
    return at();
  });
  return () => page.clock.runFor(32);
}

/** Records layout shifts and WebGL context requests from the start of the document. */
function probes() {
  const w = window as unknown as { __shifts: { t: number; value: number }[]; __gl: string[] };
  w.__shifts = [];
  w.__gl = [];
  new PerformanceObserver((l) =>
    l.getEntries().forEach((e) => w.__shifts.push({ t: e.startTime, value: (e as unknown as { value: number }).value })),
  ).observe({ type: 'layout-shift', buffered: true });
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
    if (/webgl/.test(kind)) w.__gl.push(kind);
    return (get as (...a: unknown[]) => unknown).call(this, kind, ...rest);
  } as typeof get;
}
const probe = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __shifts: { t: number; value: number }[]; __gl: string[] };
    return { __shifts: w.__shifts, __gl: w.__gl };
  });

/** A CDP touch drag from (x0, y0) to (x1, y1) in `steps` moves; `hold` keeps the finger down at the end. */
async function touchDrag(
  cdp: CDPSession,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  { steps = 12, hold = false, tick = () => new Promise<void>((r) => setTimeout(r, 16)) } = {},
) {
  const at = (x: number, y: number) => [{ x: Math.round(x), y: Math.round(y) }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(x0, y0) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: at(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps),
    });
    await tick();
  }
  if (!hold) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('the canvas replaces the flat mark after load and intent, in the same box @d1440', async ({ page }) => {
  await page.addInitScript(probes);
  await page.goto('/');
  const flat = (await page.locator(`${MARK} svg.flat`).boundingBox())!;
  const proof = (await page.getByTestId('hero-copy').locator('.hero-proof').boundingBox())!;
  const t0 = await page.evaluate(() => performance.now());
  await revealIn(page);
  // The canvas fills the first screen (the reveal flows under the hero text, §7.1) and covers the flat mark's box.
  const cv = (await page.locator(CANVAS).boundingBox())!;
  const art = (await page.locator('.hero-art').boundingBox())!;
  for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(cv[k] - art[k]), `canvas ${k}`).toBeLessThanOrEqual(1);
  // No layout change: the flat mark's box and the proof line are where they were, and nothing shifted.
  expect(await page.locator(`${MARK} svg.flat`).boundingBox()).toEqual(flat);
  expect(await page.getByTestId('hero-copy').locator('.hero-proof').boundingBox()).toEqual(proof);
  // Only shifts from here on count.
  const shifts = (await probe(page)).__shifts.filter((e) => e.t >= t0);
  expect(shifts, 'layout-shift entries since the reveal began loading').toEqual([]);
  // The 3D mark sits in the flat mark's box: its sculpted pixels differ from the ground there, at the box's centre.
  const centre = { x: flat.x + flat.width * 0.25, y: flat.y + flat.height * 0.2, width: flat.width * 0.5, height: flat.height * 0.6 };
  await page.mouse.move(2, 450);
  const d = decode(await calm(page, centre)).data;
  let off = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 0xee) + Math.abs(d[i + 1] - 0xf1) + Math.abs(d[i + 2] - 0xf4) > 30) off++;
  const ground = off / (d.length / 4);
  expect(ground, 'share of the box centre drawn by the mark').toBeGreaterThan(0.1);
});

// The code face is fetched beside the reveal's chunks, not after them (three fetches in parallel, not in series): its
// request starts before hero-three has finished arriving, and only once.
test('the code face loads beside the reveal chunks, once @d1440', async ({ page }) => {
  await page.goto('/?loop=0');
  await revealIn(page);
  const r = await page.evaluate(() =>
    (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      .filter((e) => /\/_v3\/hero-three\.|JetBrainsMono/.test(e.name))
      .map((e) => ({ font: /JetBrainsMono/.test(e.name), start: e.startTime, end: e.responseEnd })),
  );
  const font = r.filter((e) => e.font),
    three = r.filter((e) => !e.font);
  expect(font.length, 'code face requests').toBe(1);
  expect(three.length, 'hero-three requests').toBe(1);
  expect(font[0].start, 'the face starts before hero-three has arrived').toBeLessThan(three[0].end);
});

test('the 3D mark reports the flat mark box (test build) @d1440 @t390', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 't390' && phoneFlat, 'the phone flat mode has no reveal (§3.2)');
  needRef();
  // Reveal.box() is engine-internal: the test build exposes it as __v3.heroBox (§9.6). Centre ±2 px, width ±3%.
  await page.goto(`${REF}/`);
  const flat = (await page.locator(`${MARK} svg.flat`).boundingBox())!;
  await revealIn(page);
  const box = await page.evaluate(() =>
    (window as unknown as { __v3: { heroBox(): { cx: number; cy: number; w: number } | null } }).__v3.heroBox(),
  );
  expect(box, 'the reveal reports a box').not.toBeNull();
  expect(Math.abs(box!.cx - (flat.x + flat.width / 2)), 'centre x').toBeLessThanOrEqual(2);
  expect(Math.abs(box!.cy - (flat.y + flat.height / 2)), 'centre y').toBeLessThanOrEqual(2);
  expect(Math.abs(box!.w / flat.width - 1), 'width').toBeLessThanOrEqual(0.03);
});

test('the precompile covers every program: the first frame and painting create none (test build) @d1440', async ({ page }) => {
  // Three keys a program on the render target's colour space and the scene's lights; a precompile in another state
  // misses and the frame compiles synchronously. The test build exposes the renderer's program counts as __v3.heroPrograms.
  needRef();
  await page.goto(`${REF}/`);
  await revealIn(page);
  const m = (await page.locator(MARK).boundingBox())!;
  for (let i = 0; i <= 12; i++) await page.mouse.move(m.x + (m.width * i) / 12, m.y + m.height / 2, { steps: 2 });
  await page.waitForTimeout(1000);
  // the hand-off draws on a clear ground (U106): into the flight and back, still no new program
  for (const y of [120, 260, 0]) {
    await page.evaluate((y) => scrollTo(0, y), y);
    await page.waitForTimeout(600);
  }
  const p = await page.evaluate(() =>
    (window as unknown as { __v3: { heroPrograms(): { ready: number; first: number; now: number; keys: string[] } } }).__v3.heroPrograms(),
  );
  expect(p.ready, 'programs compiled ahead').toBeGreaterThan(0);
  expect(p.keys, 'programs created after the precompile').toEqual([]);
  expect(p.first, 'programs after the first frame').toBe(p.ready);
});

test('with the reveal live, a hero link still takes a click or a tap @d1440 @t390', async ({ page }, testInfo) => {
  // The canvas sits under the hero text and links (z 30 against 41): a press on a link reaches the link, never the reveal.
  await page.goto('/');
  if (testInfo.project.name === 't390' && phoneFlat) await engineOn(page);
  else await revealIn(page);
  const work = page.getByTestId('jump-links').getByRole('link', { name: site.hero.jumps[0].text, exact: true });
  if (test.info().project.use.hasTouch) await work.tap();
  else await work.click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe(site.hero.jumps[0].href);
  if (!(testInfo.project.name === 't390' && phoneFlat)) expect(await page.locator(`${CANVAS}`).getAttribute('data-full')).toBeNull();
});

test('with the reveal live, the composer stays above it once risen; the index takes a click at hp 1 @d1440', async ({ page }) => {
  // During the hand-off the canvas (z 30) is above the sidebar and top bar but below the composer (45). The hand-off
  // keeps the chrome off the first screen until it is live: the composer from hp .5 while the mark still shows, the
  // sidebar at hp 1, where the hero has gone.
  await page.goto('/');
  await revealIn(page);
  await steady(page, 300, async () => (await hp(page)) >= 0.6);
  expect(await hp(page), 'the mark still shows (it fades from .88)').toBeLessThan(0.88);
  await expect(page.locator(CANVAS)).toBeVisible();
  const c = (await page.getByTestId('composer').boundingBox())!;
  const onComposer = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid=composer]'), [
    c.x + c.width / 2,
    c.y + c.height / 2,
  ] as const);
  expect(onComposer, 'the composer is on top of the canvas').toBe(true);
  await steady(page, 600, async () => (await hp(page)) >= 1);
  const item = page.getByTestId('index-item-awards');
  const b = (await item.boundingBox())!;
  const hit = await page.evaluate(
    ([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return { inItem: !!el?.closest('[data-testid=index-item-awards]'), canvas: el?.tagName === 'CANVAS' };
    },
    [b.x + b.width / 2, b.y + b.height / 2] as const,
  );
  expect(hit).toEqual({ inItem: true, canvas: false });
  await item.click();
  // The click reached the item: the jump, not a native anchor (Task 25 carry: Awards lands written, its rule 32 px
  // under the top, the item active).
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#awards');
  await settled(page);
  expect(await notWrittenThrough(page, 'awards')).toEqual([]);
  const rule = await page.evaluate(() => document.querySelector('[data-sec=awards] [data-rule]')!.getBoundingClientRect().top);
  expect(Math.abs(rule - 32)).toBeLessThanOrEqual(2);
  await expect(item).toHaveAttribute('aria-current', 'true');
});

test('pointer movement paints: the crop changes and shows dark pixels @d1440', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await revealIn(page);
  const m = (await page.locator(MARK).boundingBox())!;
  const clip = { x: m.x - 40, y: m.y - 40, width: m.width + 80, height: m.height + 80 };
  await page.mouse.move(2, 450); // off the mark, so the next moves are a fresh stroke
  const before = await calm(page, clip);
  const step = await freeze(page);
  for (let i = 0; i <= 24; i++) {
    await page.mouse.move(m.x + (m.width * i) / 24, m.y + m.height / 2);
    await step();
  }
  const s = stats(await shot(page, clip), before);
  expect(s.diff, 'share of the crop that changed').toBeGreaterThan(0.01);
  // Over the rest crop's own dark share (the graphite mark).
  expect(s.dark - stats(before).dark, 'share of the crop with luma < 60, over rest').toBeGreaterThan(0.01);
});

test('phone, 3D mode: a horizontal touch drag paints; a vertical drag scrolls; a tap toggles @t390', async ({ page }) => {
  const requested = heroThree(page);
  await page.addInitScript(probes);
  await page.clock.install();
  await page.goto('/?loop=0');
  await engineOn(page);
  const m = (await page.locator(MARK).boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const scrolls = async () => {
    await page.evaluate(() => scrollTo(0, 0));
    await touchDrag(cdp, m.x + m.width / 2, m.y + m.height + 120, m.x + m.width / 2, m.y + m.height - 140);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => scrollY), 'a vertical drag over the mark scrolls the page').toBeGreaterThan(50);
    await page.evaluate(() => scrollTo(0, 0));
  };
  if (phoneFlat) {
    // The pre-approved phone fallback (§3.2): the flat mark, no canvas, and no WebGL context is ever created.
    await intent(page);
    await pastTrigger(page);
    expect(requested(), 'hero-three requests').toEqual([]);
    await expect(page.locator(CANVAS)).toHaveCount(0);
    await expect(page.locator(`${MARK} svg.flat`)).toBeVisible();
    expect((await probe(page)).__gl, 'WebGL contexts requested').toEqual([]);
    await scrolls();
    return;
  }
  await revealIn(page);
  // The mark's band only: the proof line sits 20 px under the mark here, and its blended text over a contour is dark too.
  const clip = { x: 0, y: m.y, width: 390, height: m.height };
  const before = await calm(page, clip);
  const y0 = await page.evaluate(() => scrollY); // the 1 px intent scroll
  // A horizontal drag paints (touch-action: pan-y keeps it on the canvas).
  const step = await freeze(page);
  await touchDrag(cdp, m.x + 10, m.y + m.height / 2, m.x + m.width - 10, m.y + m.height / 2, { hold: true, tick: step });
  const s = stats(await shot(page, clip), before);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.clock.resume();
  expect(s.diff, 'a horizontal drag changed the crop').toBeGreaterThan(0.01);
  expect(s.dark - stats(before).dark, 'a horizontal drag painted dark pixels (over the rest crop)').toBeGreaterThan(0.01);
  expect(await page.evaluate(() => scrollY), 'a horizontal drag never scrolls').toBe(y0);
  // A vertical drag scrolls.
  await scrolls();
  // A tap toggles a full reveal, and a second tap closes it.
  await calm(page, clip);
  await page.touchscreen.tap(m.x + m.width / 2, m.y + m.height / 2);
  await page.waitForTimeout(1500);
  expect(stats(await shot(page, clip)).dark, 'after a tap: the full reveal').toBeGreaterThan(0.5);
  await page.touchscreen.tap(m.x + m.width / 2, m.y + m.height / 2);
  await page.waitForTimeout(1500);
  expect(stats(await shot(page, clip)).dark, 'after a second tap: closed').toBeLessThan(0.1);
});

// rbatchb review I-2: the rest check is live. The graphite mark at rest passes it; a reveal stuck open and a stuck
// residue of 0.5% of the crop (an obsidian patch over the rest crop) each fail it.
test('the rest check passes the graphite at rest and fails a stuck reveal or a small stuck residue @t390', async ({ page }) => {
  test.skip(phoneFlat, 'the phone shows the flat mark');
  await page.goto('/?loop=0');
  await revealIn(page);
  const m = (await page.locator(MARK).boundingBox())!;
  const clip = { x: m.x, y: m.y, width: m.width, height: m.height };
  expect(atRest(await calm(page, clip)), 'the graphite at rest').toBe(true);
  // A residue: 0.5% of the crop in the reveal's obsidian, still.
  const side = Math.sqrt(0.005 * clip.width * clip.height);
  const patch = await page.addStyleTag({
    content: `body::after { content: ''; position: fixed; z-index: 2147483647; left: ${clip.x + clip.width / 3}px; top: ${clip.y + clip.height / 3}px; width: ${side}px; height: ${side}px; background: #0a0d12; }`,
  });
  const res = await shot(page, clip);
  expect(deep(res), 'the residue is read as obsidian').toBeGreaterThan(0.004);
  expect(atRest(res), 'a stuck residue of 0.5%').toBe(false);
  await patch.evaluate((el) => (el as Element).remove());
  // A reveal held open: a tap's full reveal.
  await page.touchscreen.tap(m.x + m.width / 2, m.y + m.height / 2);
  await page.waitForTimeout(1500);
  expect(atRest(await shot(page, clip)), 'a reveal held open').toBe(false);
});

// Owner, 4 Dec ("light-up"): inside the reveal the mark read dark on the obsidian. There it is the graphite's negative,
// #F2F4F7 lit with a rim (graphite signature 4025589; wow-v4 0ab68f2 is the reference), cut by the reveal's own mask.
// Under a tap's full reveal the mark's box shows light pixels (the code is cobalt, the ground obsidian: none reaches
// luma 200).
test("inside the reveal the mark is the graphite's light negative @t390", async ({ page }) => {
  test.skip(phoneFlat, 'the phone shows the flat mark');
  await page.goto('/?loop=0');
  await revealIn(page);
  const m = (await page.locator(MARK).boundingBox())!;
  const clip = { x: m.x, y: m.y, width: m.width, height: m.height };
  await calm(page, clip);
  await page.touchscreen.tap(m.x + m.width / 2, m.y + m.height / 2);
  await page.waitForTimeout(1500);
  const d = decode(await shot(page, clip)).data;
  let light = 0;
  for (let i = 0; i < d.length; i += 4) if (luma(d, i) > 200) light++;
  expect(stats(await shot(page, clip)).dark, 'the full reveal is up').toBeGreaterThan(0.3);
  expect(light / (d.length / 4), 'white mark pixels in the full reveal').toBeGreaterThan(0.05);
});

test('no WebGL2: the flat mark stays, no errors @d1440', async ({ page }) => {
  const errors = watchConsole(page);
  const requested = heroThree(page);
  await page.addInitScript(() => delete (window as unknown as { WebGL2RenderingContext?: unknown }).WebGL2RenderingContext);
  await page.goto('/');
  await engineOn(page);
  await intent(page);
  await pastTrigger(page);
  expect(requested(), 'hero-three requests').toEqual([]);
  await expect(page.locator(CANVAS)).toHaveCount(0);
  await expect(page.locator(`${MARK} svg.flat`)).toBeVisible();
  expect(errors()).toEqual([]);
});

/**
 * A software renderer counts as no WebGL2 (§3.2): PageSpeed's GPU-less servers drew the reveal on SwiftShader, on the
 * main thread, for seconds of blocking time. Both of the gate's signals, each alone: Chromium's performance caveat (its
 * fallback rasteriser), and the renderer string (a forced SwiftShader, Mesa's llvmpipe). Installed after the fixtures'
 * hardware spoof, so these win.
 */
for (const via of ['caveat', 'renderer'] as const)
  test(`a software renderer (${via}): the flat mark stays, nothing of the reveal loads @d1440 @t390`, async ({ page }) => {
    const errors = watchConsole(page);
    const requested = heroThree(page);
    const font: string[] = [];
    page.on('request', (r) => void (/JetBrainsMono/.test(r.url()) && font.push(r.url())));
    await page.addInitScript((v) => {
      if (v === 'caveat') {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, attrs?: unknown) {
          if (/webgl/.test(kind) && (attrs as { failIfMajorPerformanceCaveat?: boolean } | undefined)?.failIfMajorPerformanceCaveat) return null;
          return (get as (...a: unknown[]) => unknown).call(this, kind, attrs);
        } as typeof get;
        return;
      }
      const P = WebGL2RenderingContext.prototype;
      const ext = P.getExtension,
        param = P.getParameter;
      const INFO = { UNMASKED_VENDOR_WEBGL: 0x9245, UNMASKED_RENDERER_WEBGL: 0x9246 };
      P.getExtension = function (this: WebGL2RenderingContext, name: string) {
        return name === 'WEBGL_debug_renderer_info' ? INFO : (ext as (n: string) => unknown).call(this, name);
      } as typeof ext;
      P.getParameter = function (this: WebGL2RenderingContext, p: number) {
        return p === 0x9246 ? 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)' : param.call(this, p);
      } as typeof param;
    }, via);
    await page.goto('/?loop=0');
    await engineOn(page);
    await intent(page);
    await pastTrigger(page);
    expect(requested(), 'hero-three requests').toEqual([]);
    expect(font, 'code font requests').toEqual([]);
    await expect(page.locator(CANVAS)).toHaveCount(0);
    await expect(page.locator(`${MARK} svg.flat`)).toBeVisible();
    expect(errors()).toEqual([]);
  });

/**
 * The same gate on a real software rasteriser, end to end: a Chromium of its own on SwiftShader, without the fixtures'
 * hardware spoof, so the probe runs in its worker as on PageSpeed. The probe's context start (0.5–2 s on SwiftShader)
 * stays off the page's main thread: no long task near it after `load`.
 */
test('a real SwiftShader browser: the worker probe keeps the flat mark and the main thread free @d1440', async ({ playwright, baseURL }) => {
  const browser = await playwright.chromium.launch({ channel: 'chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.route('**/api.emailjs.com/**', (r) => r.abort());
    const requested = heroThree(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __long: { t: number; d: number }[] };
      w.__long = [];
      new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__long.push({ t: e.startTime, d: e.duration }))).observe({
        type: 'longtask',
        buffered: true,
      });
    });
    await page.goto(`${baseURL}/?loop=0`);
    await engineOn(page);
    const load = await page.evaluate(() => new Promise<number>((r) => (document.readyState === 'complete' ? r(performance.now()) : addEventListener('load', () => r(performance.now())))));
    await intent(page);
    await pastTrigger(page);
    expect(await page.evaluate(() => typeof OffscreenCanvas), 'the worker path runs').toBe('function');
    expect(requested(), 'hero-three requests').toEqual([]);
    await expect(page.locator(CANVAS)).toHaveCount(0);
    await expect(page.locator(`${MARK} svg.flat`)).toBeVisible();
    const long = await page.evaluate(() => (window as unknown as { __long: { t: number; d: number }[] }).__long);
    expect(long.filter((l) => l.t + l.d > load && l.d > 400), 'long tasks over 400 ms after load').toEqual([]);
  } finally {
    await browser.close();
  }
});

/**
 * A page whose CSP refuses the probe's blob worker (a `worker-src` without `blob:`) asks on the page instead, so a GPU
 * still gets the reveal. A browser of its own, with the hardware spoof but OffscreenCanvas kept, so the worker is tried.
 */
test("a CSP that refuses the probe's worker: the page probe runs and the reveal shows @d1440", async ({ playwright, baseURL }) => {
  const browser = await playwright.chromium.launch({ channel: 'chromium' });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.route('**/api.emailjs.com/**', (r) => r.abort());
    const refused: string[] = [];
    page.on('console', (m) => /worker-src|Content Security Policy/i.test(m.text()) && refused.push(m.text()));
    await page.route(
      (u) => u.pathname === '/',
      async (route) => {
        const res = await route.fetch();
        await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': "worker-src 'none'" } });
      },
    );
    await page.addInitScript(hardwareGL, true);
    await page.goto(`${baseURL}/?loop=0`);
    await engineOn(page);
    await intent(page);
    await page.locator(`${CANVAS}.in`).waitFor({ state: 'visible', timeout: 20_000 });
    expect(await page.evaluate(() => typeof OffscreenCanvas), 'the worker was tried').toBe('function');
    expect(refused.length, 'the CSP refused the worker').toBeGreaterThan(0);
  } finally {
    await browser.close();
  }
});

test('the renderer throws at start: no canvas, the flat mark stays, nothing unhandled @d1440', async ({ page }) => {
  // The probe's canvas (detached) gets a real context, so the chunks load; the reveal's own canvas (in the page) gets
  // one whose getParameter throws, so three's renderer constructor throws inside start(). three reports its own
  // failure with a THREE.WebGLRenderer console line: that line is the fault firing, and the only line allowed.
  const three: string[] = [];
  page.on('console', (m) => /THREE\.WebGLRenderer: injected/.test(m.text()) && three.push(m.text()));
  const errors = watchConsole(page, { allow: [/THREE\.WebGLRenderer: injected/] });
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      const ctx = (get as (...a: unknown[]) => unknown).call(this, kind, ...rest) as object | null;
      if (!ctx || !/webgl/.test(kind) || !this.isConnected) return ctx;
      return new Proxy(ctx, {
        get(t, k) {
          if (k === 'getParameter')
            return () => {
              throw new Error('injected getParameter failure');
            };
          const v = Reflect.get(t, k, t);
          return typeof v === 'function' ? v.bind(t) : v;
        },
      });
    } as typeof get;
  });
  await page.goto('/');
  await engineOn(page);
  await intent(page);
  await expect.poll(() => three.length, { timeout: 20_000 }).toBeGreaterThan(0);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(page.locator(CANVAS)).toHaveCount(0);
  await expect(page.locator(`${MARK} svg.flat`)).toBeVisible();
  expect(errors()).toEqual([]);
});

test('a deep landing never loads the 3D: no hero-three request, even after a scroll inside the section @d1440 @t390', async ({ page }) => {
  // §3.2: the 3D loads only for a hero that can show. A landing holds the hero at hp 1, so it never can.
  const requested = heroThree(page);
  await page.goto('/#awards');
  await engineOn(page);
  await page.waitForTimeout(4000);
  const d = drive(page);
  await d.scroll(200);
  await page.waitForTimeout(300);
  await d.scroll(-120);
  await page.waitForTimeout(2500); // past the trigger's 2 s idle ceiling
  expect(requested()).toEqual([]);
});

// Owner bug: a first frame past the hero (a reload mid-page restores the scroll) latched the load off for good, so
// scrolling back up to the hero kept the flat mark. Waiting while the hero can't show is right; never is not.
test('a reload mid-page loads nothing until the visitor scrolls back up to the hero, then the 3D shows @d1440', async ({ page }) => {
  await page.goto('/');
  await engineOn(page);
  // Down to Experience with the keyboard-free scroll the page restores on reload (no intent over the mark).
  await page.evaluate(() => document.querySelector('[data-sec="experience"]')!.scrollIntoView());
  await page.waitForTimeout(300);
  const requested = heroThree(page);
  await page.reload();
  await engineOn(page);
  expect(await page.evaluate(() => scrollY), 'the reload restored the scroll').toBeGreaterThan(1000);
  await pastTrigger(page);
  expect(requested(), 'no 3D download while the hero cannot show').toEqual([]);
  // Back up to the top with real wheel input.
  const d = drive(page);
  for (let i = 0; i < 80 && (await page.evaluate(() => scrollY)) > 0; i++) await d.scroll(-600);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await revealIn(page);
  expect(requested().length, 'the 3D loaded once the hero showed').toBeGreaterThan(0);
  // The canvas has faded in over the flat mark.
  expect(await page.locator(CANVAS).evaluate((c) => Number(getComputedStyle(c).opacity))).toBeGreaterThan(0.9);
});

test('a lost WebGL context stops the reveal and leaves the flat mark @d1440', async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto('/');
  await revealIn(page);
  await page.locator(CANVAS).evaluate((cv) => {
    const gl = (cv as HTMLCanvasElement).getContext('webgl2');
    gl!.getExtension('WEBGL_lose_context')!.loseContext();
  });
  await expect(page.locator(CANVAS)).toHaveCount(0);
  await expect(page.locator(`${MARK} svg.flat`)).toBeVisible();
  expect(errors()).toEqual([]);
});

test('reduced motion: no canvas @rm1440', async ({ page }) => {
  const errors = watchConsole(page);
  const requested = heroThree(page);
  await page.goto('/');
  await engineOn(page);
  await intent(page);
  await pastTrigger(page);
  expect(requested(), 'hero-three requests').toEqual([]);
  await expect(page.locator(CANVAS)).toHaveCount(0);
  await expect(page.locator(`${MARK} svg.flat`)).toBeVisible();
  expect(errors()).toEqual([]);
});

// U96 (owner, Dec 7: "the reveal should be on the scale of phones"): the phone code em was max(44, .15W), so every code
// row ran past the right edge from 320 to 412 px, in the idle sweep and the tap reveal alike (one code block). Each
// row now ends inside W − 16 and starts at .08W. The test build reports the block's box (__v3.heroCode).
test('the phone and tablet code rows fit the screen at 820/768/412/390/360/320 (test build) @d1440', async ({ page }) => {
  test.skip(phoneFlat, 'the phone flat mode has no reveal (§3.2)');
  needRef();
  // Portrait tablets take the phone layout too (aspect < .8): .055W uncapped there (owner, Dec 7: 768 → ~42 px).
  for (const [w, h] of [[820, 1180], [768, 1024], [412, 844], [390, 844], [360, 844], [320, 640]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`${REF}/`);
    await revealIn(page);
    const c = await page.evaluate(() =>
      (window as unknown as { __v3: { heroCode(): { left: number; right: number; em: number; W: number } | null } }).__v3.heroCode(),
    );
    expect(c, `${w}: the reveal reports its code box`).not.toBeNull();
    expect(c!.W, `${w}: canvas width`).toBe(w);
    expect(c!.left, `${w}: the code starts at .08W`).toBeGreaterThanOrEqual(w * 0.08 - 1);
    expect(c!.right, `${w}: the longest code row ends inside W − 16 (em ${c!.em.toFixed(1)})`).toBeLessThanOrEqual(w - 16);
    if (w > 600) expect(c!.em, `${w}: a tablet's em is .055W, not the phone cap`).toBeCloseTo(w * 0.055, 1);
  }
});

// U105 (restores the owner's U92 ruling): on a phone the reveal draws only crewmate's three code lines, so no code row
// sits under the hero text. Since U96's smaller em, the two rows after the gap ("WHERE l.added_at…") fell under the text
// on a tap at 320 and 412. One code texture serves the idle sweep and the tap reveal, so its box covers both states.
test('on a phone no code row sits under the hero text at 320–600 (test build) @d1440', async ({ page }) => {
  test.skip(phoneFlat, 'the phone flat mode has no reveal (§3.2)');
  needRef();
  for (const [w, h] of [[320, 640], [360, 740], [390, 844], [412, 915], [480, 860], [600, 960]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`${REF}/`);
    await revealIn(page);
    const c = await page.evaluate(
      () =>
        (window as unknown as { __v3: { heroCode(): { bottom: number; textTop: number | null; em: number } | null } }).__v3.heroCode(),
    );
    expect(c, `${w}: the reveal reports its code box`).not.toBeNull();
    expect(c!.textTop, `${w}: the phone layout found the hero text`).not.toBeNull();
    expect(c!.bottom, `${w}: the last code row ends above the hero text (em ${c!.em.toFixed(1)})`).toBeLessThanOrEqual(c!.textTop! + 1);
  }
});
