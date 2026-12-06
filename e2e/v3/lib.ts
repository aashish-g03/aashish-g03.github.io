import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { test } from './fixtures';

export { SECTIONS, ARTS, SLUGS, EXP_IDS, SCENE_IDS, GIF_IDS, PAUSE_IDS, ART_SECTION, ROUTES } from '@/content/ids';

/** The test build's origin (`out-test/`, served by the second web server). */
export const REF = 'http://localhost:4174';

/**
 * Skips the current test when the test build is missing: without `out-test/` there is no server on REF, and the test
 * would fail with a refused connection instead of saying why. Call it at the top of every test that opens REF.
 */
export const needRef = () =>
  test.skip(!fs.existsSync(path.resolve('out-test')), 'out-test/ is missing: run `npm run build:test` (the test build REF serves)');

/** URLs the T1 guard answers on purpose; their 4xx/5xx replies are not failures. */
const INTERCEPTED = /api\.emailjs\.com/;

/**
 * Collects console errors, page errors and responses ≥ 400 (other than deliberate interceptions) from now on.
 * `allow` drops lines a failure case expects. Call the returned function to read what was collected.
 */
export function watchConsole(page: Page, opts: { allow?: RegExp[] } = {}): () => string[] {
  const out: string[] = [];
  const allowed = (line: string) => (opts.allow ?? []).some((re) => re.test(line));
  const push = (line: string) => void (allowed(line) || out.push(line));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Chromium's own "Failed to load resource" line for a reply the T1 guard gave on purpose (500, 429).
    if (/Failed to load resource/.test(m.text()) && INTERCEPTED.test(m.location().url ?? '')) return;
    push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => push(`pageerror: ${e.message}`));
  page.on('response', (r) => r.status() >= 400 && !INTERCEPTED.test(r.url()) && push(`response ${r.status()}: ${r.url()}`));
  // A document request the browser aborts because the page navigated away is not a failure; an aborted script or
  // chunk load still is.
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText ?? '';
    if (INTERCEPTED.test(r.url())) return;
    if (r.resourceType() === 'document' && /ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(why)) return;
    push(`requestfailed: ${r.url()} ${why}`);
  });
  return () => [...out];
}

/** Holds every request matching `glob` for `ms`, then lets it through (a page that has gone by then is ignored). */
export async function delayRoute(page: Page, glob: string, ms: number) {
  await page.route(glob, async (route) => {
    await new Promise((r) => setTimeout(r, ms));
    try {
      await route.continue();
    } catch {
      /* the page may be gone by now */
    }
  });
}

/** An engine build's static imports (`chunk.*.js` names; `out` the release, `out-test` the test build): every other
 * `/_v3/chunk.*` file is lazy. */
export function engineStaticChunks(build: 'out' | 'out-test' = 'out'): Set<string> {
  const dir = path.resolve(build, '_v3');
  const engine = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
    .engine.split('/')
    .pop();
  return new Set([...fs.readFileSync(path.join(dir, engine), 'utf8').matchAll(/from"\.\/(chunk\.[A-Z0-9]+\.js)"/g)].map((m) => m[1]));
}

const isLazy = (eager: Set<string>, url: string) => !eager.has(new URL(url).pathname.split('/').pop()!);

/**
 * Holds every lazy engine chunk (a `/_v3/chunk.*` file the engine does not import statically: the composer's send and
 * EmailJS, the hero's loader) until `release` is called. The engine and its static imports load at once.
 */
export async function holdLazyChunks(page: Page) {
  const eager = engineStaticChunks();
  let release!: () => void;
  const open = new Promise<void>((r) => (release = r));
  let held = 0;
  await page.route('**/_v3/chunk.*.js', async (route) => {
    if (isLazy(eager, route.request().url())) {
      held++;
      await open;
    }
    try {
      await route.continue();
    } catch {
      /* the page may be gone by now */
    }
  });
  return { release, held: () => held };
}

/** Fails every lazy engine chunk's request (a network error): the composer's send never arrives. */
export async function abortLazyChunks(page: Page) {
  const eager = engineStaticChunks();
  await page.route('**/_v3/chunk.*.js', async (route) => {
    try {
      await (isLazy(eager, route.request().url()) ? route.abort() : route.continue());
    } catch {
      /* the page may be gone by now */
    }
  });
}

/** True on a touch project (t390): presses are taps there. */
export const touch = () => !!test.info().project.use.hasTouch;
/** A real press: a tap on a touch project, a click otherwise. */
export const press = (l: Locator) => (touch() ? l.tap() : l.click());

/** A storage key's value, or 'threw' when the page's storage throws. */
export const stored = (page: Page, k: string, area: 'local' | 'session' = 'local') =>
  page.evaluate(
    ([k, area]) => {
      try {
        return (area === 'local' ? localStorage : sessionStorage).getItem(k);
      } catch {
        return 'threw';
      }
    },
    [k, area] as const,
  );

/** Resolves once the page's scroll has stopped: `scrollY` unchanged over five frames. */
export const settled = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let last = scrollY;
        let still = 0;
        const tick = () => {
          still = scrollY === last ? still + 1 : 0;
          last = scrollY;
          if (still >= 5) resolve(scrollY);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );

export const engineOn = (page: Page) => page.waitForSelector('html[data-engine=on]', { state: 'attached' });
export const hydrated = (page: Page) => page.waitForSelector('html[data-hydrated="1"]', { state: 'attached' });

/** Puts the pointer over the middle of the content column, so wheel input scrolls the page, not a side panel. */
export async function pointAtPage(page: Page) {
  const vp = page.viewportSize()!;
  await page.mouse.move(Math.round(vp.width / 2), Math.round(vp.height / 2));
}

/** Real mouse-wheel input: `count` notches of `dy`, `everyMs` apart. */
export async function wheel(page: Page, { dy, everyMs, count }: { dy: number; everyMs: number; count: number }) {
  await pointAtPage(page);
  for (let i = 0; i < count; i++) {
    await page.mouse.wheel(0, dy);
    if (i < count - 1) await page.waitForTimeout(everyMs);
  }
}

function chromiumOnly(page: Page, what: string) {
  if (page.context().browser()?.browserType().name() !== 'chromium') throw new Error(`${what}: Chromium only`);
}

/**
 * A finger's scroll gesture from (x, y): `dx`/`dy` px of content travel (positive scrolls right/down) at `speed` px/s,
 * `fling: false` stops the fling. Chromium's synthesizeScrollGesture on macOS. On Linux (CI) headless Chromium accepts
 * a touch gesture and scrolls nothing, so there it is dispatched touches: a press, moves every 16 ms at the speed (the
 * touch slop added, which Chromium eats before the scroll starts), a 100 ms hold when there is to be no fling, a lift.
 */
export async function touchGesture(
  page: Page,
  { x, y, dx = 0, dy, speed, fling }: { x: number; y: number; dx?: number; dy: number; speed: number; fling: boolean },
) {
  chromiumOnly(page, 'touchGesture');
  const cdp = await page.context().newCDPSession(page);
  try {
    if (process.platform !== 'linux') {
      await cdp.send('Input.synthesizeScrollGesture', { x, y, xDistance: -dx, yDistance: -dy, speed, gestureSourceType: 'touch', preventFling: !fling });
      return;
    }
    const vp = page.viewportSize()!;
    // Each stroke stays on the screen: a long gesture is several strokes, re-pressed where it began.
    const reach = Math.max(40, Math.min(dy > 0 ? y - 8 : vp.height - 8 - y, dx > 0 ? x - 8 : dx < 0 ? vp.width - 8 - x : Infinity) - SLOP);
    let left = Math.hypot(dx, dy);
    const ux = dx / (left || 1);
    const uy = dy / (left || 1);
    while (left > 0.5) {
      const len = Math.min(left, reach);
      left -= len;
      const steps = Math.max(2, Math.round((len / speed) * 60));
      const at = (d: number) => [{ x: Math.round(x - ux * d), y: Math.round(y - uy * d) }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(SLOP) });
      for (let i = 1; i <= steps; i++) {
        await new Promise((r) => setTimeout(r, 16));
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(SLOP + (len * i) / steps) });
      }
      if (!fling || left > 0.5) await new Promise((r) => setTimeout(r, 100));
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
  } finally {
    await cdp.detach();
  }
}
const SLOP = 15;

/** A real touch scroll at the screen's centre (positive dy scrolls the page down). `momentum: false` stops the fling. */
export async function touchFlick(page: Page, { dy, pxPerS, momentum = true }: { dy: number; pxPerS: number; momentum?: boolean }) {
  const vp = page.viewportSize()!;
  await touchGesture(page, { x: Math.round(vp.width / 2), y: Math.round(vp.height / 2), dy, speed: Math.round(pxPerS), fling: momentum });
}

/** The CPU throttle (was `e2e/phone.ts`): `rate` 4 is the 4× CPU check. */
export async function throttle(page: Page, rate: number) {
  chromiumOnly(page, 'throttle');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
}

/**
 * A constant-speed visitor scroll by wheel. Each step sends the distance owed since the start, so timer jitter never
 * changes the mean speed. Stops when `until` resolves true (checked every step) or the timeout passes, and returns the
 * achieved speed from `scrollY` over page time.
 */
export async function steady(
  page: Page,
  pxPerS: number,
  until: (page: Page) => Promise<boolean>,
  { timeoutMs = 30_000, stepMs = 16 }: { timeoutMs?: number; stepMs?: number } = {},
): Promise<{ achieved: number; gross: number; reached: boolean; sent: number; travel: number }> {
  const at = () => page.evaluate(netAt);
  await pointAtPage(page);
  const start = await at();
  const t0 = Date.now();
  let sent = 0;
  let reached = false;
  while (Date.now() - t0 < timeoutMs) {
    const owed = Math.round((pxPerS * (Date.now() - t0)) / 1000 - sent);
    if (owed > 0) {
      await page.mouse.wheel(0, owed);
      sent += owed;
    }
    if (await until(page)) {
      reached = true;
      break;
    }
    await page.waitForTimeout(stepMs);
  }
  // Let the last wheel's scroll settle before sampling.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const end = await at();
  const secs = (end.t - start.t) / 1000;
  return {
    achieved: secs > 0 ? (end.n - start.n) / secs : 0,
    gross: secs > 0 ? (end.y - start.y) / secs : 0,
    reached,
    sent,
    travel: end.n - start.n,
  };
}

/**
 * The page's own panel compensation, booked from the page's first script on (`page.addInitScript(compLog)`; controller
 * ruling, Task 38): a panel whose top was above the reading band's top when its height changed moved the page by that
 * change (the engine scrolls by it so nothing on screen moves, §7.4.4.5). `window.__comp` sums it, so `scrollY − __comp`
 * is the visitor's own travel. Booked on every frame and every scroll event, so a compensating scroll's event already
 * sees its height change. The release build exposes no engine bookkeeping (§9.6), hence the re-derivation; it agreed
 * with the wheel input sent to the pixel (Task 38 diagnosis).
 */
export function compLog() {
  const w = window as unknown as { __comp: number; __compBook: () => void };
  w.__comp = 0;
  let last: { top: number; h: number }[] | null = null;
  let arts: HTMLElement[] = [];
  const book = () => {
    if (!arts.length) arts = [...document.querySelectorAll<HTMLElement>('[data-u=panel][data-art]')];
    if (!arts.length) return;
    const top = matchMedia('(max-width: 860px)').matches ? 56 : 0;
    const cur = arts.map((e) => ({ top: e.getBoundingClientRect().top, h: e.offsetHeight }));
    if (last) cur.forEach((c, i) => last![i].top < top && (w.__comp += c.h - last![i].h));
    last = cur;
  };
  // A reader books first, so its scrollY and __comp describe the same instant (netAt, the momentum test).
  w.__compBook = book;
  addEventListener('scroll', book, { passive: true, capture: true });
  const tick = () => {
    book();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * The net speed's own check (review r38 I3): on a wheel drive the visitor's own travel (net of compensation) is the
 * wheel input sent, within 2%. A compensation booked that the page never wrote (or one missed) breaks it, so an
 * under-delivered drive can never pass as valid. Throws "drive invalid", never a product verdict.
 */
export function inputValid(travel: number, sent: number): void {
  if (sent > 0 && Math.abs(travel - sent) / sent > 0.02)
    throw new Error(`drive invalid: sent ${sent} px of wheel, the visitor's own travel was ${Math.round(travel)} px (net of compensation)`);
}

/** Now: `scrollY`, the visitor's own travel (`scrollY − __comp`, = scrollY without `compLog`) and `performance.now()`. */
export const netAt = () => {
  const w = window as unknown as { __comp?: number; __compBook?: () => void };
  w.__compBook?.();
  return { y: scrollY, n: scrollY - (w.__comp ?? 0), t: performance.now() };
};

/**
 * The scroll input for this browser and project: Chromium touch projects use the CDP touch gesture; Chromium mouse
 * projects and both WebKit projects use the mouse wheel. For a set speed, use `steady` (wheel) or `touchFlick`.
 */
export function drive(page: Page): { kind: 'touch' | 'wheel'; scroll(dy: number, pxPerS?: number): Promise<void> } {
  const chromium = page.context().browser()?.browserType().name() === 'chromium';
  const touch = chromium && !!test.info().project.use.hasTouch;
  return touch
    ? { kind: 'touch', scroll: (dy, pxPerS = 1200) => touchFlick(page, { dy, pxPerS, momentum: false }) }
    : {
        kind: 'wheel',
        scroll: async (dy) => {
          await pointAtPage(page);
          await page.mouse.wheel(0, dy);
        },
      };
}

/**
 * Scrolls with real input (drive) until the target's centre sits in the middle band of the viewport (20%–70%), in
 * whichever direction it lies. Never a programmatic scroll: the beats and panels must see visitor input.
 */
export async function scrollToBand(page: Page, target: Locator, { maxSteps = 200 } = {}) {
  const d = drive(page);
  for (let i = 0; i < maxSteps; i++) {
    const pos = await target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return (r.top + r.height / 2) / innerHeight;
    });
    if (pos >= 0.2 && pos <= 0.7) return;
    await d.scroll(pos > 0.7 ? 160 : -160);
    await page.waitForTimeout(60);
  }
  throw new Error('scrollToBand: target never reached the band');
}

export const sec = (page: Page, id: string): Locator => page.locator(`[data-sec="${id}"]`);

/** The section rule's viewport top (the section element's top edge). */
export const ruleTop = (page: Page, id: string) => sec(page, id).evaluate((el) => el.getBoundingClientRect().top);

/** A: the plate anchor's viewport top. */
export const anchorTop = (page: Page) => page.getByTestId('plate-anchor').evaluate((el) => el.getBoundingClientRect().top);

/** The reading frame's rect when it has a box, else the selected article's (phones). */
export const readingBox = (page: Page) =>
  page.evaluate(() => {
    const frame = document.querySelector('[data-testid=reading-frame]');
    const r = frame?.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) return r.toJSON() as DOMRect;
    const art = document.querySelector('article[aria-current], article[data-selected], [data-testid=reading-frame] article');
    return art ? (art.getBoundingClientRect().toJSON() as DOMRect) : null;
  });

export type VisibleControl = { el: string; rects: { x: number; y: number; width: number; height: number }[] };

/**
 * Every focusable control that a visitor can see at the current scroll position: not inert, visibility visible,
 * effective opacity ≥ .1, and at least one client rect inside the viewport after clipping by its ancestors.
 */
export const visibleControls = (page: Page): Promise<VisibleControl[]> =>
  page.evaluate(() => {
    const sel = 'a, button, input, textarea, summary, [tabindex]:not([tabindex="-1"])';
    const vw = innerWidth;
    const vh = innerHeight;
    const describe = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.getAttribute('data-testid') ? `[data-testid=${el.getAttribute('data-testid')}]` : ''}`;
    const out: { el: string; rects: { x: number; y: number; width: number; height: number }[] }[] = [];
    for (const el of document.querySelectorAll(sel)) {
      if (el.closest('[inert]')) continue;
      if (getComputedStyle(el).visibility !== 'visible') continue;
      let op = 1;
      for (let n: Element | null = el; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
      if (op < 0.1) continue;
      const rects: { x: number; y: number; width: number; height: number }[] = [];
      for (const r of el.getClientRects()) {
        let l = Math.max(r.left, 0),
          t = Math.max(r.top, 0),
          rt = Math.min(r.right, vw),
          b = Math.min(r.bottom, vh);
        for (let p = el.parentElement; p; p = p.parentElement) {
          const cs = getComputedStyle(p);
          if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
            const c = p.getBoundingClientRect();
            if (cs.overflowX !== 'visible') {
              l = Math.max(l, c.left);
              rt = Math.min(rt, c.right);
            }
            if (cs.overflowY !== 'visible') {
              t = Math.max(t, c.top);
              b = Math.min(b, c.bottom);
            }
          }
        }
        if (rt > l && b > t) rects.push({ x: l, y: t, width: rt - l, height: b - t });
      }
      if (rects.length) out.push({ el: describe(el), rects });
    }
    return out;
  });

/** Recorded and timing tests report numbers only this way (the evidence reporter collects them). */
export function record(testInfo: TestInfo, name: string, data: Record<string, unknown>) {
  return testInfo.attach('record', { body: JSON.stringify({ name, ...data }), contentType: 'application/json' });
}

export type TextUnit = { kind: 'sentence'; text: string } | { kind: 'tile'; value: string; label: string };

/**
 * The export's text as R18 reads it (run with JavaScript off): `main`'s innerText and each <template>'s content as
 * sentences, plus every [data-tile] figure as one tile unit from its [data-tile-value] and [data-tile-label].
 */
export const exportUnits = (page: Page): Promise<TextUnit[]> =>
  page.evaluate(() => {
    const split = (t: string) =>
      t
        .split(/(?<=[.?!])\s+|\n+/)
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
    const tiles = new Set<Element>(document.querySelectorAll('[data-tile]'));
    const units: ({ kind: 'sentence'; text: string } | { kind: 'tile'; value: string; label: string })[] = [];
    const main = document.querySelector('main');
    if (main) {
      const clone = main.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('[data-tile]').forEach((t) => t.remove());
      // Scenes are role="img" SVGs: their labels and bars are drawing, not sentences (their aria-label is the text).
      clone.querySelectorAll('svg').forEach((t) => t.remove());
      const holder = document.createElement('div');
      holder.style.cssText = 'position:absolute;left:-99999px;top:0;width:1200px';
      holder.append(clone);
      document.body.append(holder);
      units.push(...split(clone.innerText).map((text) => ({ kind: 'sentence' as const, text })));
      holder.remove();
    }
    for (const tpl of document.querySelectorAll('template')) {
      const div = document.createElement('div');
      div.style.cssText = 'position:absolute;left:-99999px;top:0;width:1200px';
      div.append(tpl.content.cloneNode(true));
      document.body.append(div);
      // Tiles are read whole: keep a copy, and take them out of the sentence text.
      div.querySelectorAll('svg').forEach((t) => t.remove());
      div.querySelectorAll('[data-tile]').forEach((t) => {
        tiles.add(t.cloneNode(true) as Element);
        t.remove();
      });
      units.push(...split(div.innerText).map((text) => ({ kind: 'sentence' as const, text })));
      div.remove();
    }
    for (const t of tiles) {
      const value = t.querySelector('[data-tile-value]')?.textContent?.trim() ?? '';
      const label = t.querySelector('[data-tile-label]')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      units.push({ kind: 'tile', value, label });
    }
    return units;
  });

/**
 * R14: the serious and critical axe violations on the page as it stands (WCAG 2.0–2.2 A and AA). `contrastExempt` drops
 * `color-contrast` nodes inside that selector only; every other rule still runs on them.
 */
export async function axe(page: Page, { contrastExempt }: { contrastExempt?: string } = {}): Promise<string[]> {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const out: string[] = [];
  for (const v of r.violations) {
    if (v.impact !== 'serious' && v.impact !== 'critical') continue;
    let nodes = v.nodes;
    if (v.id === 'color-contrast' && contrastExempt) {
      const inside = await page.evaluate(({ sels, ex }) => sels.map((s) => !!document.querySelector(s)?.closest(ex)), {
        sels: nodes.map((n) => String(n.target[0])),
        ex: contrastExempt,
      });
      nodes = nodes.filter((_, i) => !inside[i]);
    }
    if (nodes.length) out.push(`${v.id}: ${nodes.map((n) => n.target.join(' ')).join(' | ')}`);
  }
  return out;
}
