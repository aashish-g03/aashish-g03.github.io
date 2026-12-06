import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { delayRoute, drive, press, scrollToBand, sec, watchConsole } from './lib';
import { askGeom, atRest } from './scenarios/composer';
import { framesAfterEngine } from './pixels';
import { register } from './scenarios';
import { bootLog, bootScenarios, hiddenFrames, notWrittenThrough, recordBoot, untilSinceHead } from './scenarios/boot';

/**
 * R2 (§11.3, §9.1 with boot patch r4): boot and landings with no flash. Every case navigates with `waitUntil: 'commit'`
 * and measures every time from the head script's `v3-head` mark.
 */

register(bootScenarios, 'chromium');

const ENGINE = '**/_v3/engine.*.js';
const html = (page: Page, name: string) => page.evaluate((n) => document.documentElement.getAttribute(n), name);
const bCount = (page: Page) => page.evaluate(() => document.querySelectorAll('[data-b]').length);

/** Scrolls `px` down with real input, in steps. */
async function scrollBy(page: Page, px: number, step = 200) {
  const d = drive(page);
  for (let done = 0; done < px; done += step) {
    await d.scroll(step);
    await page.waitForTimeout(80);
  }
}

/** The 404 of the faulted URL is the only failure: its response line and Chromium's console line for it. */
const only404 = (lines: string[], url: RegExp) =>
  lines.filter((l) => !(url.test(l) || /^console: Failed to load resource: the server responded with a status of 404/.test(l)));

test('after /#awards, a wheel or touch nudge starts the next beat @d1440 @t390', async ({ page }) => {
  await page.goto('/#awards', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  const d = drive(page);
  for (let i = 0; i < 40; i++) {
    await d.scroll(50);
    await page.waitForTimeout(100);
    if ((await page.locator('[data-sec=before]').getAttribute('data-beat')) === 'typing') break;
  }
  await expect(page.locator('[data-sec=before]')).toHaveAttribute('data-beat', 'typing');
});

test('engine delayed 4 s: everything shows by 2.5 s from the head script and is never re-hidden @d1440 @t390', async ({ page }) => {
  await page.addInitScript(recordBoot);
  await delayRoute(page, ENGINE, 4000);
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 4000 });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached', timeout: 8000 });
  await untilSinceHead(page, 4500);
  const log = await bootLog(page);
  expect(log.written!, 'the failsafe ran by 2.5 s (+100 ms) from v3-head').toBeLessThanOrEqual(2600);
  expect(log.written!, 'the 2.5 s timer is what restored the page').toBeGreaterThanOrEqual(2400);
  expect(log.engine!, 'the engine arrived after the failsafe').toBeGreaterThan(log.written!);
  expect(log.engine!, 'data-engine=on by 5 s').toBeLessThanOrEqual(5000);
  expect(hiddenFrames(log, '*', log.written!), 'no unit hidden in any frame after the failsafe').toBe(0);
  expect(log.frames.at(-1)!.t).toBeGreaterThanOrEqual(4500);
  expect(log.b, 'the late engine set no data-b').toBeNull();
  expect(await bCount(page)).toBe(0);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('engine 404: everything shows by 2.5 s from the head script @d1440 @t390', async ({ page }) => {
  const errors = watchConsole(page);
  await page.addInitScript(recordBoot);
  await page.route(ENGINE, (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 4000 });
  await untilSinceHead(page, 4500);
  const log = await bootLog(page);
  expect(log.written!).toBeLessThanOrEqual(2600);
  expect(hiddenFrames(log, '*', log.written!)).toBe(0);
  expect(await html(page, 'data-engine')).toBeNull();
  expect(log.b).toBeNull();
  const lines = errors();
  expect(
    lines.some((l) => /_v3\/engine\./.test(l)),
    'the 404 was seen',
  ).toBe(true);
  expect(only404(lines, /_v3\/engine\./)).toEqual([]);
});

test('the failsafe never depends on a page global: window.d = null after the head script @d1440 @t390', async ({ page }) => {
  await page.addInitScript(recordBoot);
  // Runs after the head script: a later classic script that reuses a short global name.
  await page.addInitScript(() =>
    document.addEventListener('DOMContentLoaded', () => ((window as unknown as { d: unknown }).d = null), { capture: true }),
  );
  await page.route(ENGINE, (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 4000 });
  const log = await bootLog(page);
  expect(log.written!).toBeLessThanOrEqual(2600);
  expect(await page.evaluate(() => (window as unknown as { d: unknown }).d)).toBeNull();
});

test('the landing CSS hides exactly the sections after /#awards until the engine is on @d1440 @t390', async ({ page }) => {
  await page.addInitScript(recordBoot);
  await delayRoute(page, ENGINE, 1000);
  await page.goto('/#awards', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached', timeout: 5000 });
  const log = await bootLog(page);
  expect(log.written, 'the engine came before the failsafe').toBeNull();
  const after = ['before', 'writing', 'about', 'contact'];
  const pre = log.frames.filter((f) => f.t < log.engine! && f.parsed.length > 0);
  // A frame while the parser is still streaming the transcript (CI on Linux, at 14 ms) holds only the sections parsed so
  // far: each of those after /#awards is hidden, and the rest of the page is not yet there to show.
  expect(pre.filter((f) => after.every((s) => f.parsed.includes(s))).length, 'frames with the transcript parsed before the engine').toBeGreaterThan(5);
  for (const f of pre) expect(f.hidden, `frame at ${Math.round(f.t)} ms`).toEqual(after.filter((s) => f.parsed.includes(s)));
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('reload at mid-page lands written at its section @d1440 @t390', async ({ page }) => {
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  // Scroll until Experience clearly spans the index line (.40 of the reading band).
  const d = drive(page);
  for (let i = 0; i < 200; i++) {
    const top = await page.locator('[data-sec=experience]').evaluate((el) => el.getBoundingClientRect().top / innerHeight);
    if (top < 0.15) break;
    await d.scroll(200);
    await page.waitForTimeout(60);
  }
  const span = await page.locator('[data-sec=experience]').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top / innerHeight, bottom: r.bottom / innerHeight };
  });
  expect(span.top).toBeLessThan(0.15);
  expect(span.bottom).toBeGreaterThan(0.6);
  await page.addInitScript(recordBoot);
  await page.reload({ waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));
  expect(await html(page, 'data-land')).toBe('experience');
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  const log = await bootLog(page);
  expect(log.frames.length).toBeGreaterThan(5);
  expect(hiddenFrames(log, 'experience')).toBe(0);
  expect(await notWrittenThrough(page, 'experience')).toEqual([]);
});

test('Back from /projects/ to /#projects lands written @d1440 @t390', async ({ page }) => {
  await page.goto('/#projects', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  await page.goto('/projects/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  await page.addInitScript(recordBoot);
  await page.goBack({ waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  await framesAfterEngine(page);
  expect(new URL(page.url()).hash).toBe('#projects');
  expect(await html(page, 'data-land')).toBe('projects');
  const log = await bootLog(page);
  expect(log.frames.length).toBeGreaterThan(5);
  expect(hiddenFrames(log, 'projects')).toBe(0);
  expect(await notWrittenThrough(page, 'projects')).toEqual([]);
});

test('a bfcache restore keeps the page written through its section @bfcache @bfcache390', async ({ page }) => {
  await page.addInitScript(recordBoot);
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  await page.locator('a[href^="/projects/"]:visible').first().click();
  await page.waitForURL('**/projects/**');
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  await page.goBack({ waitUntil: 'commit' });
  await page.waitForFunction(
    () => (window as unknown as { __boot?: { pageshow: { persisted: boolean }[] } }).__boot?.pageshow.some((p) => p.persisted),
    null,
    {
      timeout: 5000,
    },
  );
  // Frames after the restore: the check below must not pass on an empty interval.
  await page.waitForFunction(() => {
    const b = (window as unknown as { __boot: { frames: { t: number }[]; pageshow: { persisted: boolean; t: number }[] } }).__boot;
    const at = b.pageshow.find((p) => p.persisted)!.t;
    return b.frames.filter((f) => f.t >= at).length >= 10;
  });
  const log = await bootLog(page);
  const restored = log.pageshow.find((p) => p.persisted);
  expect(restored, 'a pageshow with persisted === true').toBeTruthy();
  expect(await html(page, 'data-engine')).toBe('on');
  expect(await notWrittenThrough(page, 'projects')).toEqual([]);
  expect(log.frames.filter((f) => f.t >= restored!.t).length, 'frames recorded after the restore').toBeGreaterThanOrEqual(5);
  expect(hiddenFrames(log, 'projects', restored!.t)).toBe(0);
});

test('unknown hash lands at the top @d1440 @t390', async ({ page }) => {
  for (const hash of ['#nope', '#a-nope', '#a-constructor', '#__proto__']) {
    const errors = watchConsole(page);
    await page.goto(`/${hash}`, { waitUntil: 'commit' });
    await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
    expect(await html(page, 'data-land'), hash).toBe('top');
    expect(await page.evaluate(() => scrollY), hash).toBe(0);
    expect(errors(), hash).toEqual([]);
    await page.goto('about:blank');
  }
});

test('a module mount throws (no ResizeObserver): restore, never re-hidden, no engine @d1440 @t390', async ({ page }) => {
  const errors = watchConsole(page, { allow: [/\[v3\] engine stopped/] });
  await page.addInitScript(() => delete (window as unknown as { ResizeObserver?: unknown }).ResizeObserver);
  await page.addInitScript(recordBoot);
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 3000 });
  expect(await html(page, 'data-engine')).toBeNull();
  // From the restore itself, not the last recorded frame: that frame can predate the restore (no rAF ran between it and
  // this read), and it still shows the units hidden.
  const before = (await bootLog(page)).written!;
  await scrollBy(page, 2000);
  const log = await bootLog(page);
  expect(hiddenFrames(log, '*', before)).toBe(0);
  expect(await bCount(page)).toBe(0);
  // The board, with no engine, works locally.
  await page.goto('/projects/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-hydrated="1"]', { state: 'attached' });
  const press = page.locator('[data-testid^=board-card-]:visible, [data-testid^=list-row-]:visible').first();
  await press.click();
  await expect(page.getByTestId('detail')).toBeVisible();
  expect(errors()).toEqual([]);
});

test('hero-three chunk 404: the flat mark stays, the page is written and never re-hidden @d1440 @t390', async ({ page }) => {
  await page.addInitScript(recordBoot);
  await page.route('**/_v3/hero-three.*.js', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  const vp = page.viewportSize()!;
  await page.mouse.move(vp.width / 2, vp.height / 3);
  await page.mouse.move(vp.width / 2 + 40, vp.height / 3 + 20);
  // The rejected chunk takes the soft-failure path: wait for the page to be written, not for a fixed time.
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 10_000 });
  expect(await page.locator('canvas').count()).toBe(0);
  await expect(page.getByTestId('hero-mark')).toBeVisible();
  expect(await html(page, 'data-written')).toBe('all');
  expect(await html(page, 'data-engine')).toBe('on');
  // From the restore itself, not the last recorded frame: that frame can predate the restore (no rAF ran between it and
  // this read), and it still shows the units hidden.
  const before = (await bootLog(page)).written!;
  await scrollBy(page, 2000);
  expect(hiddenFrames(await bootLog(page), '*', before)).toBe(0);
});

test('hero-three chunk 404: the composer still works (the knob opens PLATE) @d1440 @t390', async ({ page }) => {
  await page.route('**/_v3/hero-three.*.js', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  const vp = page.viewportSize()!;
  await page.mouse.move(vp.width / 2, vp.height / 3);
  await page.mouse.move(vp.width / 2 + 40, vp.height / 3 + 20);
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 8000 });
  const composer = page.getByTestId('composer');
  // The machine is kept by the soft-failure path and drops the hero's hide: the composer is live again. The written
  // first screen keeps the chrome below it until the hero is passed (6eda58c), so scroll past it first.
  await expect(composer).not.toHaveAttribute('inert', '');
  await scrollBy(page, vp.height);
  // The machine's geometry answer (within 1 s) follows the composer up into the viewport.
  const geom = await askGeom(page);
  expect(geom, 'the machine answered').not.toBeNull();
  expect(geom!.top).toBeLessThan(vp.height);
  await press(page.getByTestId('knob'));
  await expect(composer).toHaveAttribute('data-state', 'plate');
});

/**
 * The static first screen (§3.5, §9.1 rule 4): with no engine running the hero shares the screen with the chrome. No
 * box of its text or links may sit over a visible chrome control, and every hero link and jump link must take a press
 * at its centre (`elementFromPoint` reaches it, not the chrome or a hidden control above it).
 */
async function heroClear(page: Page) {
  return page.evaluate(() => {
    const seen = (el: Element) => {
      if (el.closest('[inert]') || getComputedStyle(el).visibility !== 'visible') return false;
      let op = 1;
      for (let n: Element | null = el; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
      const r = el.getBoundingClientRect();
      return op >= 0.1 && r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
    };
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''}` +
      `${el.getAttribute('data-testid') ? `[${el.getAttribute('data-testid')}]` : ''} "${(el.textContent ?? '').trim().slice(0, 24)}"`;
    const chrome = [...document.querySelectorAll('.side, .top, .secbar, [data-testid=composer], .nojs-mail')].flatMap((root) => [
      ...root.querySelectorAll('a, button, input, textarea, [tabindex]:not([tabindex="-1"])'),
    ]);
    const controls = chrome.filter(seen);
    const copy = [
      ...document.querySelectorAll('[data-testid=hero-copy] :is(.hero-id, .hero-proof, .hero-drum-view, .hero-lk a, .hero-jl a, .hero-cue)'),
    ].filter(seen);
    const overlaps: string[] = [];
    for (const a of copy)
      for (const b of controls) {
        const ra = a.getBoundingClientRect(),
          rb = b.getBoundingClientRect();
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (w > 1 && h > 1) overlaps.push(`${name(a)} × ${name(b)}`);
      }
    const misses: string[] = [];
    const links = [...document.querySelectorAll('[data-testid=hero-copy] :is(.hero-lk, .hero-jl) a')];
    for (const a of links) {
      const r = a.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(hit === a || a.contains(hit))) misses.push(`${name(a)} → ${hit ? name(hit) : 'nothing (off screen)'}`);
    }
    return { copy: copy.length, links: links.length, overlaps, misses };
  });
}

const expectHeroClear = async (page: Page, state: string) => {
  const s = await heroClear(page);
  expect(s.copy, `${state}: hero text measured`).toBeGreaterThanOrEqual(8);
  expect(s.links, `${state}: hero links measured`).toBe(6);
  expect(s.overlaps, `${state}: hero text over a chrome control`).toEqual([]);
  expect(s.misses, `${state}: a hero link that a press misses`).toEqual([]);
};

test('the written first screen clears the chrome: the failsafe (engine 404) and a hero chunk 404 @d1440 @t390', async ({ page }) => {
  await page.route(ENGINE, (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 4000 });
  await page.evaluate(() => document.fonts.ready);
  await expectHeroClear(page, 'the failsafe');
  await page.unrouteAll({ behavior: 'ignoreErrors' });

  await page.route('**/_v3/hero-three.*.js', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  await drive(page).scroll(1); // intent: the reveal's loading trigger asks for the chunk at once
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 10_000 });
  await page.evaluate(() => scrollTo(0, 0));
  await expectHeroClear(page, 'a hero chunk 404');
});

test('before the engine is on, a hidden composer never takes a press meant for a hero link @d1440 @t390', async ({ page }) => {
  await delayRoute(page, ENGINE, 4000);
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-hydrated="1"]', { state: 'attached' });
  expect(await html(page, 'data-engine'), 'still before the engine').toBeNull();
  expect(await html(page, 'data-written'), 'still before the failsafe').toBeNull();
  await expectHeroClear(page, 'before the engine');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('no JS', () => {
  test.use({ javaScriptEnabled: false });
  test('the static first screen clears the chrome @d1440 @t390', async ({ page }) => {
    await page.goto('/');
    await expectHeroClear(page, 'no JS');
  });
  test('no JS: the chrome comes back past the hero, and is there from the start off Home @d1440 @t390', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => scrollTo(0, innerHeight + 100));
    await expect.poll(() => takesPress(page), { message: 'past the hero' }).toBe(true);
    await page.goto('/projects/');
    await expect.poll(() => takesPress(page), { message: '/projects/ at the top' }).toBe(true);
  });
});

/**
 * Reduced motion on Home (§9.1 rules 1 and 4): the head script arms the failsafe on `/` whether or not motion is
 * allowed. With no engine, the restore only marks the page written (nothing was hidden): the hero keeps its full screen
 * and the chrome waits below it until the hero is passed, so no hero text lies under the chrome (the offset layout is
 * only the `@supports not` fallback).
 */
test('reduced motion, engine 404: written by 2.5 s from the head script, the first screen clears the chrome @rm1440', async ({ page }) => {
  await page.addInitScript(recordBoot);
  await page.route(ENGINE, (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await untilSinceHead(page, 3000);
  const log = await bootLog(page);
  expect(log.written, 'the failsafe wrote the page').not.toBeNull();
  expect(log.written!, 'by 2.5 s (+100 ms) from v3-head').toBeLessThanOrEqual(2600);
  expect(await html(page, 'data-engine')).toBeNull();
  await page.evaluate(() => document.fonts.ready);
  await expectHeroClear(page, 'reduced motion, the failsafe');
});

test('reduced motion, the engine on time: the failsafe never fires, so the first screen never moves @rm1440', async ({ page }) => {
  await page.addInitScript(recordBoot);
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  await untilSinceHead(page, 3500);
  const log = await bootLog(page);
  expect(log.engine!, 'the engine came before the failsafe').toBeLessThan(2500);
  expect(log.written, 'the failsafe did nothing').toBeNull();
  // CLS 0: nothing on the first screen moves (the cue is an outline since Task 26b, so no font swap shifts it).
  expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls), 'CLS').toBe(0);
});

/**
 * CLS on the paths that end written (§3.2: CLS ≤ 0.1; this asks < 0.05). The written first screen sits beside the
 * chrome (checkpoint-5 A1), so a page the failsafe or a soft failure restores must not move the hero by much. Every
 * layout shift without recent input, from navigation to 4 s after the head script, is summed (pointer moves are not
 * input, so they don't excuse a shift).
 */
const watchCls = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __shifts: { t: number; v: number; src: string }[] };
    w.__shifts = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as unknown as {
        startTime: number;
        value: number;
        hadRecentInput: boolean;
        sources: { node?: Node }[];
      }[])
        if (!e.hadRecentInput)
          w.__shifts.push({
            t: e.startTime,
            v: e.value,
            src: e.sources.map((x) => (x.node instanceof Element ? `${x.node.tagName.toLowerCase()}.${x.node.className}` : '?')).join(' '),
          });
    }).observe({ type: 'layout-shift', buffered: true });
  });

async function clsBy4s(page: Page) {
  await untilSinceHead(page, 4000);
  return page.evaluate(() => {
    const o = performance.getEntriesByName('v3-head')[0].startTime;
    const all = (window as unknown as { __shifts: { t: number; v: number; src: string }[] }).__shifts.filter((s) => s.t - o <= 4000);
    return {
      sum: all.reduce((a, s) => a + s.v, 0),
      shifts: all.map((s) => `${Math.round(s.t - o)} ms ${s.v.toFixed(4)} ${s.src.slice(0, 60)}`),
    };
  });
}

test('CLS < 0.05 when the failsafe writes the page (engine delayed 4 s) @d1440 @t390', async ({ page }) => {
  await watchCls(page);
  await delayRoute(page, ENGINE, 4000);
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 4000 });
  const c = await clsBy4s(page);
  expect(c.sum, `CLS ${c.sum.toFixed(4)}: ${c.shifts.join('; ')}`).toBeLessThan(0.05);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('CLS < 0.05 when a hero-three 404 writes the page @d1440 @t390', async ({ page }) => {
  await watchCls(page);
  await page.route('**/_v3/hero-three.*.js', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  const vp = page.viewportSize()!;
  // Pointer moves: the reveal's intent trigger asks for the chunk at once, and they don't count as input for CLS.
  await page.mouse.move(vp.width / 2, vp.height / 3);
  await page.mouse.move(vp.width / 2 + 40, vp.height / 3 + 20);
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 4000 });
  const c = await clsBy4s(page);
  expect(c.sum, `CLS ${c.sum.toFixed(4)}: ${c.shifts.join('; ')}`).toBeLessThan(0.05);
});

test('CLS < 0.05 when the failsafe writes a reduced-motion page (engine 404) @rm1440', async ({ page }) => {
  await watchCls(page);
  await page.route(ENGINE, (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 4000 });
  const c = await clsBy4s(page);
  expect(c.sum, `CLS ${c.sum.toFixed(4)}: ${c.shifts.join('; ')}`).toBeLessThan(0.05);
});

/** The chrome control a visitor uses first at this size: the sidebar's first index link, or the phone top bar's menu. */
const chromeControl = (page: Page) => page.locator(page.viewportSize()!.width > 860 ? '.side a[href*="#"]' : '.top button, .top a').first();

/** It shows, sits in the viewport (to within 1 px: the phone brand sits at y -0.5), and takes a press at its centre. */
const takesPress = (page: Page) =>
  chromeControl(page).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return getComputedStyle(el).visibility === 'visible' && r.left >= -1 && r.top >= -1 && !!hit && (hit === el || el.contains(hit));
  });

test('the written first screen keeps the chrome out until the hero is passed, then the chrome works @d1440 @t390 @rm1440', async ({
  page,
}) => {
  await page.route(ENGINE, (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 4000 });
  expect(await takesPress(page), 'at the top: the chrome is out of the hero').toBe(false);
  // The state past the hero is what counts here, not the gesture (a wheel doesn't scroll a phone context).
  await page.evaluate(() => scrollTo(0, innerHeight + 100));
  await expect.poll(() => takesPress(page), { message: 'past the hero: the chrome is back and takes a press' }).toBe(true);
  // Off Home there is no hero: the chrome is there from the start.
  await page.goto('/projects/');
  await expect.poll(() => takesPress(page), { message: '/projects/: the chrome takes a press at the top' }).toBe(true);
});

test('a failsafe that hides the focused composer moves focus to the content @d1440 @t390 @rm1440', async ({ page }) => {
  await page.route(ENGINE, (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await page.waitForSelector('[data-testid=ask-field]', { state: 'attached' });
  expect(await html(page, 'data-written'), 'still before the failsafe').toBeNull();
  await page.getByTestId('ask-field').evaluate((el) => (el as HTMLElement).focus());
  expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'the field holds focus').toBe('ask-field');
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 4000 });
  const f = await page.evaluate(() => {
    const a = document.activeElement as HTMLElement;
    return { hidden: getComputedStyle(a).visibility === 'hidden', id: a.id || a.tagName, y: scrollY };
  });
  expect(f.hidden, `focus (${f.id}) is not on a hidden control`).toBe(false);
  expect(f.id).toBe('content');
  expect(f.y, 'no scroll').toBe(0);
});

test('a restore while reading keeps the content in place @d1440 @t390', async ({ page }) => {
  // The hero chunk is held until the visitor reads Experience, then fails: the soft-failure path restores the page,
  // and the spacer grows from the hand-off's heroEnd + 64 px to 100svh above what is being read. Run twice: with
  // Chromium's scroll anchoring, and without it (WebKit has none, and Task 31 turns it off on the transcript), where
  // only the restore itself can keep the content still.
  for (const anchoring of ['auto', 'none']) {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    await page.route('**/_v3/hero-three.*.js', async (route) => {
      await held;
      await route.fulfill({ status: 404, body: 'not found' }).catch(() => {});
    });
    const asked = page.waitForRequest(/\/_v3\/hero-three\./, { timeout: 15_000 });
    await page.goto('/');
    await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
    if (anchoring === 'none') await page.addStyleTag({ content: '* { overflow-anchor: none !important; }' });
    await drive(page).scroll(1);
    await asked;
    const heading = sec(page, 'experience').getByRole('heading').first();
    await scrollToBand(page, heading);
    expect(await html(page, 'data-written'), `${anchoring}: not yet restored`).toBeNull();
    const top = () => heading.evaluate((el) => el.getBoundingClientRect().top);
    const before = await top();
    release();
    await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 10_000 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(Math.abs((await top()) - before), `${anchoring}: the heading moved from ${before.toFixed(1)}`).toBeLessThan(2);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  }
});

test('router chunk 404: a question takes the human path to FORM @d1440', async ({ page }) => {
  await page.route('**/_v3/router.*.js', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/#projects', { waitUntil: 'commit' });
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  // The composer settled first (hydrated, at rest in BAR): a fill right after engine-on raced hydration and the landing's
  // morph (the step-0 ruling: the test waits, the product is unchanged).
  await page.waitForSelector('html[data-hydrated="1"]', { state: 'attached' });
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'bar');
  await atRest(page);
  const q = 'tell me about crewmate';
  await page.getByTestId('ask-field').fill(q);
  await page.getByTestId('ask-field').press('Enter');
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form');
  await expect(page.getByTestId('form-message')).toHaveValue(q);
  await expect(page.getByTestId('trace')).toContainText('› no agent owns this · asking a human');
});
