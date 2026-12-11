import type { Locator, Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { capture } from './ink';
import { compLog, drive, engineOn, hydrated, netAt, pointAtPage, press, record, scrollToBand, touch, touchFlick } from './lib';
import { decode, luma } from './pixels';
import { expectState } from './scenarios/composer';

/**
 * Home's panels (§7.8): the card at rest, the open and close in the reading band, never empty, compensated, held under a
 * board detail; closed bodies out of the Tab order; the action row ("copy link", "ask about this") and its hover reveal
 * (C14). Release build, real input. The card, Open and body-click rows open the takeover: Task 39's (prep 38 ruling 28).
 */

const panel = (page: Page, art: string) => page.getByTestId(`panel-${art}`);
const opacity = (l: Locator) => l.evaluate((el) => Number(getComputedStyle(el).opacity));

/** Lands on Projects (written through it), React hydrated, the handoff panel's action row on screen. */
async function atProjects(page: Page) {
  await page.goto('/#projects');
  await engineOn(page);
  await hydrated(page);
  const acts = panel(page, 'handoff').locator('.acts');
  await acts.scrollIntoViewIfNeeded();
  return acts;
}

test.describe('the action row', () => {
  test.beforeEach(async ({ context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  });

  test('copy link: click, tap, Enter → clipboard /#a-<art>, label "link copied" for 1.6 s @d1440 @t390', async ({ page }) => {
    const acts = await atProjects(page);
    const copy = acts.locator('[data-act=copy]');
    const origin = new URL(page.url()).origin;
    const once = async (act: () => Promise<void>) => {
      await page.evaluate(() => navigator.clipboard.writeText(''));
      await act();
      const t0 = Date.now();
      await expect(copy).toHaveAccessibleName('link copied');
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/#a-handoff`);
      await expect(copy).toHaveAccessibleName('copy link', { timeout: 3000 });
      const held = Date.now() - t0;
      expect(held, 'the label reads "link copied" for 1.6 s').toBeGreaterThan(1400);
      expect(held).toBeLessThan(2100);
    };
    await once(() => press(copy));
    if (!touch()) {
      await copy.focus();
      await once(() => page.keyboard.press('Enter'));
    }
  });

  test('copy link is announced, and with no Clipboard API it still copies and keeps the focus @d1440', async ({ page }) => {
    // A real missing API (an http LAN URL is not a secure context): the fallback copy path.
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
    const acts = await atProjects(page);
    const copy = acts.locator('[data-act=copy]');
    await copy.focus();
    await page.keyboard.press('Enter');
    await expect(copy).toHaveAccessibleName('link copied');
    await expect(copy, 'the copy keeps the visitor\'s place').toBeFocused();
    // The polite trace says it (the label change on a focused button is not reliably spoken).
    await expect(page.getByTestId('trace')).toHaveText('› copied a link to this panel');
  });

  test('ask about this: click, tap, Enter pre-fills "tell me more about <name>" @d1440 @t390', async ({ page }) => {
    const acts = await atProjects(page);
    const ask = acts.locator('[data-act=ask]');
    const field = page.getByTestId('ask-field');
    const once = async (act: () => Promise<void>) => {
      await field.evaluate((el: HTMLInputElement) => {
        el.value = '';
        el.blur();
      });
      await act();
      await expect(field).toHaveValue('tell me more about Handoff Graph');
      await expect(field).toBeFocused();
    };
    await once(() => press(ask));
    if (!touch()) {
      await ask.focus();
      await once(() => page.keyboard.press('Enter'));
    }
  });

  test('C14: the row shows on hover or focus with a pointer, always on touch @d1440 @t390', async ({ page }) => {
    const acts = await atProjects(page);
    if (touch()) {
      expect(await opacity(acts)).toBe(1);
      return;
    }
    await page.mouse.move(2, 2);
    await expect.poll(() => opacity(acts)).toBe(0);
    await panel(page, 'handoff').hover();
    await expect.poll(() => opacity(acts)).toBe(1);
    await page.mouse.move(2, 2);
    await expect.poll(() => opacity(acts)).toBe(0);
    await acts.locator('[data-act=copy]').focus();
    await expect.poll(() => opacity(acts)).toBe(1);
  });
});

/**
 * Logs, from the page's first script, every write of the page's own scroll that compensates more than the height changes
 * of the panels above the band's top (compLog's band top): the rest is an in-band panel's open grown up from the content
 * under it (§7.8 "keep"). And every wheel event. [time, what]. `scrollTo` is the engine's own write (frame.ts writeOwn).
 */
function keepLog() {
  const w = window as unknown as { __kl: [number, string][] };
  const log: [number, string][] = [];
  w.__kl = log;
  let last = new Map<HTMLElement, number>();
  const tick = () => {
    last = new Map([...document.querySelectorAll<HTMLElement>('[data-u=panel][data-art]')].map((e) => [e, e.offsetHeight]));
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const own = window.scrollTo.bind(window) as (x: number, y: number) => void;
  window.scrollTo = ((x: number, y: number) => {
    const top = matchMedia('(max-width: 860px)').matches ? 56 : 0;
    let above = 0;
    const inBand: string[] = [];
    for (const [e, h] of last) {
      const dh = e.offsetHeight - h;
      if (!dh) continue;
      if (e.getBoundingClientRect().top < top) above += dh;
      else inBand.push(`${e.dataset.art} ${e.dataset.p} ${dh}`);
    }
    if (inBand.length && Math.abs(y - scrollY - above) > 1) log.push([performance.now(), `keep ${inBand.join(', ')}: wrote ${Math.round(y - scrollY)}, above ${above}`]);
    own(x, y);
  }) as typeof window.scrollTo;
  addEventListener('wheel', (e) => log.push([e.timeStamp, 'wheel']), { passive: true, capture: true });
}

// Batch D (rbatchc M-2): the "focused" and "lower" keep paths wait for the reader's rest as (iii) does, and a focus a mouse
// click left on the action row is not a keyboard focus: a wheel scroll through a panel's open never meets its compensation.
for (const how of ['mouse', 'keyboard'] as const)
  test(`a wheel through a panel opening with a ${how} focus left on its action row makes no compensating write mid-scroll @d1440`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.addInitScript(keepLog);
    const acts = await atProjects(page);
    const copy = acts.locator('[data-act=copy]');
    if (how === 'mouse') await copy.click();
    else {
      await copy.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
    }
    await expect(copy).toBeFocused();
    // Away by a jump far below (the panel closes out of the band), then back with a slow wheel through its open.
    const h = panel(page, 'handoff');
    for (let k = 0; k < 6 && (await h.getAttribute('data-p')) !== 'card'; k++) {
      await page.evaluate(() => scrollBy(0, 1300));
      await page.waitForTimeout(500);
    }
    await expect(h).toHaveAttribute('data-p', 'card');
    await expect(copy).toBeFocused();
    await page.waitForTimeout(600);
    await page.evaluate(() => ((window as unknown as { __kl: unknown[] }).__kl.length = 0));
    await pointAtPage(page);
    let opened = false;
    for (let i = 0; i < 80; i++) {
      await page.mouse.wheel(0, -60);
      await page.waitForTimeout(50);
      if (!opened && (await h.getAttribute('data-p')) !== 'card') opened = true;
      // Wheel on for a further second after the open starts, then stop.
      if (opened && i > 0 && (await h.getAttribute('data-p')) === 'open') break;
    }
    expect(opened, 'the wheel brought the panel into the band and it opened').toBe(true);
    const log = await page.evaluate(() => (window as unknown as { __kl: [number, string][] }).__kl);
    const wheels = log.filter(([, k]) => k === 'wheel').map(([t]) => t);
    const mid = log.filter(([t, k]) => k.startsWith('keep') && wheels.some((w) => t - w >= 0 && t - w < 400)).map(([t, k]) => `${k} @${Math.round(t)}`);
    expect(mid, 'no compensating write within REST (400 ms) of a wheel event').toEqual([]);
  });

test.describe('open and close in the band', () => {
  test('at rest every panel is its card; the worklog closes to its footer row (U109) @d1440 @t390', async ({ page }) => {
    await page.goto('/#awards');
    await engineOn(page);
    const wl = panel(page, 'worklog');
    await expect(wl).toHaveAttribute('data-p', 'card');
    expect(await wl.locator('.frame').evaluate((el) => (el as HTMLElement).offsetHeight)).toBe(touch() ? 88 : 64);
    await expect(wl.locator('.pv .k')).toHaveText('Leena AI · work log');
    await expect(wl.locator('.pv .s')).toHaveText('5 more pieces: streaming, voice, evals, matching, backend');
    await expect(wl.locator('.pv [data-tile]')).toHaveCount(0);
  });

  test('a panel leaving the band closes back to its card, compensated @d1440', async ({ page }) => {
    await page.goto('/#projects');
    await engineOn(page);
    const h = panel(page, 'handoff');
    await scrollToBand(page, h);
    await expect(h).toHaveAttribute('data-p', 'open');
    // A probe below the panel: its viewport top moves only by the visitor's own steps, never by the panel's collapse.
    await page.evaluate(() => {
      const probe = document.querySelector('[data-art=crewmate]')!;
      const log: [number, string | null][] = [];
      (window as unknown as { __pl: typeof log }).__pl = log;
      const tick = () => {
        log.push([probe.getBoundingClientRect().top, document.querySelector('[data-art=handoff]')!.getAttribute('data-p')]);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await pointAtPage(page);
    for (let i = 0; i < 60 && (await h.getAttribute('data-p')) !== 'card'; i++) {
      await page.mouse.wheel(0, 80);
      await page.waitForTimeout(60);
    }
    await expect(h).toHaveAttribute('data-p', 'card');
    expect(await h.locator('.frame').evaluate((el) => (el as HTMLElement).offsetHeight)).toBe(132);
    const log = await page.evaluate(() => (window as unknown as { __pl: [number, string | null][] }).__pl);
    const jumps = log.slice(1).map(([t], i) => Math.abs(t - log[i][0]));
    expect(Math.max(...jumps), 'the probe never jumps by the collapsed height').toBeLessThan(150);
  });

  test("a closed panel's links are out of the Tab order; focusing into one opens it @d1440", async ({ page }) => {
    await page.goto('/#projects');
    await engineOn(page);
    await hydrated(page);
    const forge = panel(page, 'forge');
    await expect(forge).toHaveAttribute('data-p', 'card');
    const ctrls = forge.locator('.full :is(a[href], button)');
    expect(await ctrls.count()).toBeGreaterThan(0);
    await expect.poll(() => ctrls.evaluateAll((els) => els.filter((e) => e.getAttribute('tabindex') !== '-1').length)).toBe(0);
    // Tab from the card skips the closed body (Forge draws no action row of its own, U109: its section's row follows the
    // work log's footer) to the footer.
    await forge.locator('.pv').evaluate((el) => (el as HTMLElement).focus({ preventScroll: true }));
    await page.keyboard.press('Tab');
    await expect(panel(page, 'worklog').locator('.pv')).toBeFocused();
    // A focus inside the closed body opens the panel at once, and keeps the focus.
    // The first link that can take focus (a strip's caption links wait hidden: the slide's own without JS, the caption
    // row's for the slides out of view).
    const r = await forge.locator('.full a[href]').evaluateAll((all) => {
      const a = all.find((e) => getComputedStyle(e).visibility === 'visible' && e.getClientRects().length)!;
      (a as HTMLElement).focus();
      return { p: a.closest('[data-u=panel]')!.getAttribute('data-p'), focused: document.activeElement === a };
    });
    expect(r).toEqual({ p: 'open', focused: true });
  });

  test('a focused card shows its 2 px accent ring inside the card\'s clip @d1440 @t390', async ({ page }) => {
    await page.goto('/#awards');
    await engineOn(page);
    await hydrated(page);
    // A detail hold keeps the card a card while focused (the case where a clipped ring would stay invisible).
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-detail', 'crewmate');
      window.dispatchEvent(new CustomEvent('v3:detail', { detail: { slug: 'crewmate' } }));
    });
    const card = panel(page, 'spark');
    // Keyboard focus: Tab from the action row before it lands on its card.
    await panel(page, 'crewmate').locator('[data-act=ask]').focus();
    await page.keyboard.press('Tab');
    await expect(card.locator('.pv')).toBeFocused();
    await card.locator('.pv').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(200);
    await expect(card).toHaveAttribute('data-p', 'card');
    const box = (await card.locator('.pv').boundingBox())!;
    const png = await page.screenshot({ clip: box, scale: 'css' });
    const img = decode(png);
    // The light theme's accent, #1f45e6: count its pixels on the card's own box.
    let ring = 0;
    for (let i = 0; i < img.data.length; i += 4)
      if (Math.abs(img.data[i] - 0x1f) < 40 && Math.abs(img.data[i + 1] - 0x45) < 40 && Math.abs(img.data[i + 2] - 0xe6) < 40) ring++;
    expect(ring, 'accent ring pixels inside the card').toBeGreaterThan(2 * (box.width + box.height));
  });

  test('held under a board detail: no open starts until it closes @d1440', async ({ page }) => {
    await page.goto('/#awards');
    await engineOn(page);
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-detail', 'crewmate');
      window.dispatchEvent(new CustomEvent('v3:detail', { detail: { slug: 'crewmate' } }));
    });
    const forge = panel(page, 'forge');
    // A detail locks the page (Task 40: html[data-detail] is overflow hidden), so no visitor scroll moves it; the panel
    // is brought into the band by a programmatic scroll, which the lock allows.
    await forge.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(800);
    await expect(forge).toHaveAttribute('data-p', 'card');
    await page.evaluate(() => {
      document.documentElement.removeAttribute('data-detail');
      window.dispatchEvent(new CustomEvent('v3:detail', { detail: { slug: null } }));
    });
    await expect(forge).toHaveAttribute('data-p', 'open');
  });

  test('reduced motion: open and close are instant, with no liquid edge @rm1440', async ({ page }) => {
    await page.goto('/#awards');
    await engineOn(page);
    await page.evaluate(() => {
      const seen = new Set<string>();
      let poly = false;
      (window as unknown as { __rm: () => unknown }).__rm = () => ({ seen: [...seen], poly });
      const tick = () => {
        for (const el of document.querySelectorAll('[data-u=panel][data-art]')) seen.add(el.getAttribute('data-p') ?? '');
        for (const a of document.getAnimations())
          for (const k of ((a.effect as KeyframeEffect | null)?.getKeyframes() ?? []) as { clipPath?: string }[])
            if (String(k.clipPath ?? '').startsWith('polygon')) poly = true;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const forge = panel(page, 'forge');
    await scrollToBand(page, forge);
    await expect(forge).toHaveAttribute('data-p', 'open');
    const r = (await page.evaluate(() => (window as unknown as { __rm: () => unknown }).__rm())) as { seen: string[]; poly: boolean };
    expect(r.seen).not.toContain('opening');
    expect(r.seen).not.toContain('closing');
    expect(r.poly).toBe(false);
  });
});

/** Per frame (read in a task after the frame's rAF, as R5's logger does): each panel's state, e and body rect. */
function panelLogger() {
  const log: unknown[] = [];
  (window as unknown as { __pn: unknown[] }).__pn = log;
  let frame = 0;
  const ch = new MessageChannel();
  ch.port1.onmessage = (e: MessageEvent<[number, number]>) => {
    if (e.data[0] !== frame) return;
    const arts: Record<string, { p: string | null; e: number; r: [number, number, number, number] }> = {};
    for (const el of document.querySelectorAll<HTMLElement>('[data-u=panel][data-art]')) {
      const b = el.querySelector('.full .body')!.getBoundingClientRect();
      arts[el.dataset.art!] = { p: el.getAttribute('data-p'), e: Number(el.style.getPropertyValue('--e') || 0), r: [b.x, b.y, b.width, b.height] };
    }
    log.push({ t: e.data[1], y: scrollY, arts });
  };
  const tick = (ts: number) => {
    requestAnimationFrame(tick);
    ch.port2.postMessage([++frame, ts]);
  };
  requestAnimationFrame(tick);
}
type PLog = { t: number; y: number; arts: Record<string, { p: string | null; e: number; r: [number, number, number, number] }> };

test('a panel in the band opens and is never empty: content from the first frames of the open @d1440 @t390', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(panelLogger);
  await page.goto('/#projects');
  await engineOn(page);
  await page.evaluate(() => document.fonts.ready);
  const arts = ['handoff', 'crewmate', 'spark', 'board'];
  const d = drive(page);
  const frames = await capture(page, async () => {
    for (const art of arts) {
      const el = panel(page, art);
      for (let i = 0; i < 80 && (await el.getAttribute('data-p')) !== 'open'; i++) {
        const c = await el.evaluate((x) => (x.getBoundingClientRect().top + 66) / innerHeight);
        if (c > 0.5) await d.scroll(touch() ? 120 : 80, 600);
        await page.waitForTimeout(80);
      }
      await expect(el).toHaveAttribute('data-p', 'open');
      await page.waitForTimeout(300);
    }
  });
  const log = (await page.evaluate(() => (window as unknown as { __pn: unknown[] }).__pn)) as PLog[];
  const vp = page.viewportSize()!;
  let judged = 0;
  const empty: string[] = [];
  for (const f of frames) {
    let k = -1;
    for (let i = 0; i < log.length && log[i].t <= f.t + 8; i++) k = i;
    let hit: PLog | null = null;
    for (let i = k; i >= 0 && f.t - log[i].t <= 34; i--)
      if (Math.abs(log[i].y - f.y) <= 2) {
        hit = log[i];
        break;
      }
    if (!hit) continue;
    const opening = Object.entries(hit.arts).filter(([, a]) => a.p === 'opening' && a.e >= 0.2);
    if (!opening.length) continue;
    const img = decode(f.png);
    const s = 1 / f.scale;
    for (const [art, a] of opening) {
      // The body's rect inside the viewport, above the plate (the composer covers the bottom of the column).
      const x0 = Math.max(0, a.r[0]);
      const y0 = Math.max(0, a.r[1]);
      const x1 = Math.min(vp.width, a.r[0] + a.r[2]);
      const y1 = Math.min(vp.height * 0.6, a.r[1] + a.r[3]);
      if (x1 - x0 < 40 || y1 - y0 < 40) continue;
      let n = 0;
      let sum = 0;
      let sq = 0;
      for (let y = y0; y < y1; y += 3)
        for (let x = x0; x < x1; x += 3) {
          const v = luma(img.data, (Math.floor(y * s) * img.width + Math.floor(x * s)) * 4);
          n++;
          sum += v;
          sq += v * v;
        }
      const variance = sq / n - (sum / n) ** 2;
      judged++;
      if (variance < 40) empty.push(`${art} e ${a.e.toFixed(2)} variance ${variance.toFixed(1)} at y ${f.y}`);
    }
  }
  expect(judged, 'opening frames judged').toBeGreaterThanOrEqual(5);
  expect(empty, 'an opening frame whose body is a flat box').toEqual([]);
});

test('the composer opens and minimises with a panel on screen: panels follow the band, nothing above moves @d1440 @t390', async ({ page }) => {
  await page.goto('/#projects');
  await engineOn(page);
  await hydrated(page);
  const h = panel(page, 'handoff');
  await scrollToBand(page, h);
  await expect(h).toHaveAttribute('data-p', 'open');
  /** After a settle: no panel mid-tween; an open panel meets the band; a card whose centre is in the inner band would have opened. */
  const check = () =>
    page.evaluate(() => {
      const top = matchMedia('(max-width: 860px)').matches ? 56 : 0;
      const bot = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top - 8;
      const span = bot - top;
      const bad: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('[data-u=panel][data-art][data-b=written]')) {
        const r = el.querySelector('.frame')!.getBoundingClientRect();
        const p = el.getAttribute('data-p');
        const c = r.top + Math.min(r.height, (el.querySelector('.pv') as HTMLElement).offsetHeight) / 2;
        if (p === 'opening' || p === 'closing') bad.push(`${el.dataset.art} still ${p}`);
        if (p === 'open' && !(r.bottom > top && r.top < bot)) bad.push(`${el.dataset.art} open out of the band`);
        if (p === 'card' && c > top + 0.06 * span && c < bot - 0.1 * span) bad.push(`${el.dataset.art} a card in the band`);
      }
      return bad;
    });
  // BAR → PLATE: the band shrinks; what is open stays coherent with it.
  await press(page.getByTestId('knob'));
  await expectState(page, 'plate');
  await page.waitForTimeout(1200);
  expect(await check(), 'after PLATE').toEqual([]);
  // Stage crewmate's card just above the plate: under PLATE it is outside the band's inner span, so a card; with the
  // bigger BAR band its centre is inside, so "–" must open it.
  await page.evaluate(() => {
    const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
    const f = document.querySelector('[data-art=crewmate] .frame')!.getBoundingClientRect();
    scrollTo(0, scrollY + f.top + f.height / 2 - (A - 12));
  });
  await page.waitForTimeout(900);
  const c = panel(page, 'crewmate');
  await expect(c).toHaveAttribute('data-p', 'card');
  // A probe above the band's top (the last unit starting above it), logged every frame from here on.
  await page.evaluate(() => {
    const top = matchMedia('(max-width: 860px)').matches ? 56 : 0;
    const units = [...document.querySelectorAll<HTMLElement>('[data-u]')].filter((u) => u.offsetHeight && u.getBoundingClientRect().top < top);
    const probe = units.at(-1)!;
    const log: number[] = [];
    (window as unknown as { __pr: number[] }).__pr = log;
    const tick = () => {
      log.push(probe.getBoundingClientRect().top);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await press(page.getByTestId('minimise'));
  await expectState(page, 'bar');
  await expect(c).toHaveAttribute('data-p', 'open');
  await page.waitForTimeout(1200);
  expect(await check(), 'after BAR').toEqual([]);
  const log = await page.evaluate(() => (window as unknown as { __pr: number[] }).__pr);
  const drift = Math.max(...log.map((v) => Math.abs(v - log[0])));
  expect(drift, 'the probe above the band never moves').toBeLessThan(2);
});

test('momentum scroll never stops dead or jumps while panels settle @t390 @timing', async ({ page }, info) => {
  test.setTimeout(90_000);
  await page.addInitScript(compLog);
  await page.goto('/#projects');
  await engineOn(page);
  await hydrated(page);
  // Per frame: scrollY, the page's own compensation booked by compLog (panel height changes above the band's top: the
  // page scrolls by them so nothing on screen moves), and the panels' states.
  await page.evaluate(() => {
    const w = window as unknown as { __mf: [number, number, number, string][]; __comp: number; __compBook: () => void };
    const log: [number, number, number, string][] = [];
    w.__mf = log;
    const arts = [...document.querySelectorAll<HTMLElement>('[data-u=panel][data-art]')];
    let c0 = w.__comp;
    const tick = (t: number) => {
      w.__compBook();
      log.push([t, scrollY, w.__comp - c0, arts.map((e) => e.getAttribute('data-p')).join(',')]);
      c0 = w.__comp;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  for (let i = 0; i < 3; i++) {
    await touchFlick(page, { dy: 700, pxPerS: 2400 });
    await page.waitForTimeout(1500);
  }
  const log = await page.evaluate(() => (window as unknown as { __mf: [number, number, number, string][] }).__mf);
  const bad: string[] = [];
  let prev = 0;
  for (let i = 1; i < log.length; i++) {
    // The visitor's own move this frame: the page's compensation taken out.
    const dy = log[i][1] - log[i - 1][1] - log[i][2];
    if (dy && prev && Math.sign(dy) !== Math.sign(prev)) bad.push(`sign change at ${i}: ${prev} → ${dy}`);
    if (dy && prev && Math.abs(dy) > 2 * Math.abs(prev) + 40) bad.push(`jump at ${i}: ${prev} → ${dy}`);
    // A panel's state never changes while the page moves under the finger or its momentum (§7.4.4.9). A change in the
    // first frame after the page stopped is the settle.
    if (dy && prev && log[i][3] !== log[i - 1][3]) bad.push(`data-p changed mid-fling at ${i}: ${log[i - 1][3]} → ${log[i][3]} (dy ${prev} → ${dy})`);
    prev = dy;
  }
  const moved = log.at(-1)![1] - log[0][1];
  await record(info, 'ev-panels-momentum', { frames: log.length, moved, bad });
  expect(moved, 'the flicks moved the page').toBeGreaterThan(1000);
  expect(bad).toEqual([]);
});

test('a panel above the band that grows mid-fling holds its height until the touch window ends @t390', async ({ page }) => {
  await page.goto('/#projects');
  await engineOn(page);
  await hydrated(page);
  const h = panel(page, 'handoff');
  await scrollToBand(page, h);
  await expect(h).toHaveAttribute('data-p', 'open');
  await page.waitForFunction(() => !document.querySelector('[data-p=opening], [data-p=closing]'));
  // The open panel's top just under the top bar, so the fling takes it above the band at once.
  await page.evaluate(() => scrollTo(0, scrollY + document.querySelector('[data-art=handoff]')!.getBoundingClientRect().top - 80));
  await page.waitForTimeout(400);
  await expect(h).toHaveAttribute('data-p', 'open');
  await page.evaluate(() => {
    const probe = document.querySelector('[data-art=crewmate]')!;
    const log: number[] = [];
    (window as unknown as { __gp: number[] }).__gp = log;
    const tick = () => {
      log.push(probe.getBoundingClientRect().top);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // Mid-fling the body grows by 300 px (a late image, a board mount): test-only, the body's own padding.
  await Promise.all([
    touchFlick(page, { dy: 600, pxPerS: 1200 }),
    (async () => {
      await page.waitForTimeout(250);
      await h.locator('.body').evaluate((b) => ((b as HTMLElement).style.paddingBottom = '324px'));
    })(),
  ]);
  await page.waitForTimeout(1500);
  const log = await page.evaluate(() => (window as unknown as { __gp: number[] }).__gp);
  const d = log.slice(1).map((v, i) => v - log[i]);
  const jumps: string[] = [];
  for (let i = 1; i < d.length; i++)
    if (Math.abs(d[i]) > 2 * Math.abs(d[i - 1]) + 40) jumps.push(`frame ${i}: ${d[i - 1].toFixed(1)} → ${d[i].toFixed(1)}`);
  expect(jumps, 'what is on screen never jumps by the growth').toEqual([]);
});

test("a panel waiting out a touch holds the next beat: it opens first, and the beat below plays where it started (forge, worklog) @t390", async ({ page }) => {
  test.skip(!!process.env.CI && process.platform === 'linux', 'Linux CI: synthesized slow touch strokes stretch past the touch window (no-fling hold); runs on the Mac (post-launch: investigate)');
  // Polish batch 3's first defect: the reader flicks into Awards and stops. A card in the band (worklog, or Forge) could not open
  // inside the touch window, so Awards' beat started below it; its 2.5 s hold then ran out mid-beat and the open pushed
  // the playing beat ~1,400 px down. A panel waiting for the window now holds the next unit (§7.4.4.5, the queue's wait).
  test.setTimeout(120_000);
  await page.goto('/#experience');
  await engineOn(page);
  await hydrated(page);
  const aw = page.locator('[data-sec=awards]');
  // Flick down until Awards' beat is under way: its section out of idle, or its question already written (Pass 9 fix
  // round 1: under five workers the head could play whole between two 1.2 s checks; the section then reads idle again
  // while its answer waits below the band for the reader, the loop flicked on past it, and Awards was written in passing
  // before the reader stopped, leaving no beat to watch; seen at 0975e67 too, before the engine fix). What is asserted below is unchanged.
  const started = async () => {
    const st = await aw.getAttribute('data-beat');
    return (!!st && st !== 'idle') || (await aw.locator('.msg.you[data-b=written]').count()) > 0;
  };
  for (let i = 0; i < 30; i++) {
    if (await started()) break;
    await touchFlick(page, { dy: 400, pxPerS: 1400, momentum: false });
    await page.waitForTimeout(1200);
  }
  expect(await started(), 'the flicks reached Awards').toBe(true);
  // Then the reader is still: record Awards' rule and scrollY on every frame until its beat is done.
  await page.evaluate(() => {
    const a = document.querySelector('[data-sec=awards]')!;
    const w = document.querySelector('[data-art=forge]')!;
    const w2 = document.querySelector('[data-art=worklog]')!;
    const log: [number, number, string, string | null][] = [];
    (window as unknown as { __aw: typeof log }).__aw = log;
    const tick = () => {
      log.push([a.getBoundingClientRect().top, scrollY, `${w.getAttribute('data-p')}/${w2.getAttribute('data-p')}`, a.getAttribute('data-beat')]);
      if ((a.getAttribute('data-beat') !== 'done' || log.length < 3) && log.length < 600) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // Done, or 8 s on (the bug pushed the beat's units below the band, where they wait for the reader and never finish).
  await expect(aw).toHaveAttribute('data-beat', 'done', { timeout: 8_000 }).catch(() => {});
  const log = await page.evaluate(() => (window as unknown as { __aw: [number, number, string, string | null][] }).__aw);
  const first = log[0];
  const moved = log.filter(([top, y]) => y === first[1] && Math.abs(top - first[0]) > 2).map(([top, , p, b]) => `${top.toFixed(0)} (${p}, ${b})`);
  // Only frames at the reader's own scrollY compare (CP10 M10): a page that moved on every frame would leave none and pass.
  const still = log.filter(([, y]) => y === first[1]).length;
  await record(test.info(), 'ev-panels-touch-wait', { start: first, end: log.at(-1), frames: log.length, still, moved: moved.length });
  expect(still, 'frames at the reader\'s own scrollY while Awards\' beat plays').toBeGreaterThanOrEqual(30);
  expect(moved.slice(0, 5), `Awards' rule stays at ${first[0].toFixed(0)} while its beat plays`).toEqual([]);
});

test('a played head holds the waiting panel until its answer starts (wow-pacing merge) @t390', async ({ page }) => {
  // The hold bridges a beat's head to its answer (fb0185a, bfa61f2): after Awards' question lands (the short chain's heading
  // rose in its flight), the section reads `flight` until the answer starts, and a panel above that wants to open waits,
  // up to its own 2.5 s from the last scroll. b35bd5d let go the moment the head was written: the worklog opened 2 ms
  // after the flight landed and pushed Awards ~1,400 px down.
  test.setTimeout(120_000);
  await page.goto('/#experience');
  await engineOn(page);
  await hydrated(page);
  await pointAtPage(page);
  const aw = page.locator('[data-sec=awards]');
  /** Touch drags until Awards' rule is `gap` px under the plate's top edge A (negative: past it), within 6 px. */
  const ruleTo = async (gap: number) => {
    for (let i = 0; i < 80; i++) {
      const d = await page.evaluate((g) => {
        const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
        return document.querySelector('[data-sec=awards] [data-rule]')!.getBoundingClientRect().top - (A + g);
      }, gap);
      if (d <= 6) return;
      await touchFlick(page, { dy: Math.max(12, Math.min(Math.round(d), 200)), pxPerS: 600, momentum: false });
    }
  };
  // First Awards' rule 60 px under A (its beat not started), until the panels above have settled: a panel opening or
  // waiting there later would hold, push or finish the question (under load its open landed mid-setup and the question
  // was written, never left typed in the bar).
  await ruleTo(60);
  const panelStates = () => page.locator('[data-u=panel][data-art]').evaluateAll((ps) => ps.map((p) => p.getAttribute('data-p')).join(','));
  let last = '';
  await expect
    .poll(
      async () => {
        const now = await panelStates();
        const still = now === last && !now.includes('opening') && !now.includes('closing');
        last = now;
        return still;
      },
      { message: 'the panels above Awards settle', timeout: 10_000, intervals: [700] },
    )
    .toBe(true);
  // Then a small drag to the rule 15 px past A: its question types and waits in the bar, its bubble wholly behind the
  // composer (S3: the bubble sits ~21 px under the rule at 390, so its top stays under A − 8 for a stop 0–28 px past A).
  await ruleTo(-15);
  const q = (await aw.locator('[data-u=q]').textContent())!.trim();
  await expect.poll(() => page.getByTestId('beat-line').textContent(), { message: 'typed and waiting', timeout: 8000 }).toBe(q);
  await expect(aw).toHaveAttribute('data-beat', 'typing');
  // One slow drag puts the heading 30 px above the plate's top edge A: the question and heading in view, so the question
  // sends and the heading rises in its flight, and the answer still under A, where it waits for the reader.
  const g = await page.evaluate(() => {
    const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
    const h = document.querySelector('[data-sec=awards] [data-u=h]')!.getBoundingClientRect();
    const p = document.querySelector('[data-sec=awards] [data-u=p]')!.getBoundingClientRect();
    return { A, dy: Math.round(h.bottom - (A - 30)), pTop: p.top };
  });
  expect(g.pTop - g.dy, 'the answer stays under the band after the drag').toBeGreaterThan(g.A - 8);
  await page.evaluate(() => {
    const a = document.querySelector('[data-sec=awards]')!;
    const q = a.querySelector('[data-u=q]')!;
    const ps = [...document.querySelectorAll('[data-u=panel][data-art]')].filter((p) => p.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
    const log: { t: number; beat: string; q: string; open: string }[] = [];
    (window as unknown as { __bh: typeof log }).__bh = log;
    const tick = () => {
      const open = ps.find((p) => p.getAttribute('data-p') === 'opening');
      log.push({ t: performance.now(), beat: a.getAttribute('data-beat') ?? '', q: q.getAttribute('data-b') ?? '', open: open?.getAttribute('data-art') ?? '' });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await touchFlick(page, { dy: g.dy, pxPerS: 130, momentum: false });
  // Still: the question lands, then a panel above opens once its hold is out (or the answer starts first).
  const bh = () => page.evaluate(() => (window as unknown as { __bh: { t: number; beat: string; q: string; open: string }[] }).__bh);
  await expect.poll(async () => (await bh()).some((f) => f.open), { timeout: 8000 }).toBe(true);
  const log = await bh();
  const land = log.find((f) => f.q === 'written');
  const opened = log.find((f) => f.open)!;
  const streamAt = log.find((f) => f.beat === 'stream' || f.beat === 'done');
  await record(test.info(), 'ev-panels-head-bridge', {
    panel: opened.open,
    openAfterLandMs: land ? Math.round(opened.t - land.t) : null,
    streamAfterLandMs: land && streamAt ? Math.round(streamAt.t - land.t) : null,
  });
  expect(land, 'the question landed (the case under test)').toBeTruthy();
  expect(opened.t, 'no panel opened before the question landed').toBeGreaterThan(land!.t);
  if (!streamAt || opened.t < streamAt.t)
    expect(opened.t - land!.t, `${opened.open} opened ${Math.round(opened.t - land!.t)} ms after the question landed, before its answer started`).toBeGreaterThan(1000);
});

/** Real touch to Awards' rule 1.5 band spans under A (R7's approach), then a 130 px/s drag until `until` holds; a lift. */
async function dragIntoAwards(page: Page, until: (beat: string) => boolean) {
  await pointAtPage(page);
  for (let i = 0; i < 200; i++) {
    const gap = await page.evaluate(() => {
      const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
      const rule = document.querySelector('[data-sec=awards] [data-rule]')!.getBoundingClientRect().top;
      return rule - A - 1.5 * (A - Math.min(0.75 * innerHeight, A - 160));
    });
    if (gap <= 0) break;
    await touchFlick(page, { dy: Math.min(Math.round(gap), 300), pxPerS: 1500, momentum: false });
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(700);
  const start = await page.evaluate(netAt);
  const beat = async () => (await page.locator('[data-sec=awards]').getAttribute('data-beat')) ?? '';
  for (let i = 0; i < 400 && !until(await beat()); i++) {
    const cur = await page.evaluate(netAt);
    const owed = (130 * (cur.t - start.t)) / 1000 - (cur.n - start.n);
    await touchFlick(page, { dy: Math.max(12, Math.round(owed + 130 / 4)), pxPerS: 195, momentum: false });
  }
}

for (const [lift, until] of [
  ['while its question types', (b: string) => b === 'typing'],
  ['at SEND', (b: string) => b === 'send' || b === 'flight'],
] as const)
  test(`a panel opening over a reader at rest keeps Awards where it is: a slow drag lifted ${lift} (case 1 iii) @t390`, async ({ page }) => {
    test.skip(!!process.env.CI && process.platform === 'linux', 'Linux CI: a synthesized slow drag times differently (one lift variant fails); runs on the Mac (post-launch: investigate)');
    // Case 1 (coordinator, option iii): a slow drag into Awards, then the reader is still. The worklog card above waited out
    // the touch window and its hold, then opened and pushed Awards ~1,405 px down the screen (no compensation: its top
    // was in the band). An open that starts with the reader at rest and the next section on screen below it is
    // compensated: the page keeps what is below it in place (invariant 5, drift < 2 px).
    test.setTimeout(120_000);
    await page.goto('/#experience');
    await engineOn(page);
    await hydrated(page);
    await dragIntoAwards(page, until);
    await page.evaluate(() => {
      const rule = document.querySelector('[data-sec=awards] [data-rule]')!;
      const ps = [...document.querySelectorAll('[data-art=forge], [data-art=worklog]')];
      const log: { t: number; top: number; p: string }[] = [];
      (window as unknown as { __iii: typeof log }).__iii = log;
      const tick = () => {
        log.push({ t: performance.now(), top: rule.getBoundingClientRect().top, p: ps.map((p) => p.getAttribute('data-p')).join('/') });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const iii = () => page.evaluate(() => (window as unknown as { __iii: { t: number; top: number; p: string }[] }).__iii);
    // Still until a panel above has opened and settled.
    const settled = (l: { p: string }[]) => {
      const a = l.findIndex((f) => f.p.includes('opening'));
      return a >= 0 && l.some((f, i) => i > a && !f.p.includes('opening'));
    };
    await expect.poll(async () => settled(await iii()), { timeout: 10_000 }).toBe(true);
    const log = await iii();
    const a = log.findIndex((f) => f.p.includes('opening'));
    const b = log.findIndex((f, i) => i > a && !f.p.includes('opening'));
    const span = log.slice(Math.max(0, a - 1), b + 1);
    const moved = Math.max(...span.map((f) => f.top)) - Math.min(...span.map((f) => f.top));
    await record(test.info(), 'ev-panels-iii', { lift, frames: span.length, moved: Math.round(moved), from: Math.round(span[0].top), to: Math.round(span.at(-1)!.top) });
    expect(a, 'a panel above opened (the case under test)').toBeGreaterThanOrEqual(0);
    expect(moved, `Awards' rule moved ${moved.toFixed(0)} px across the open`).toBeLessThan(2);
  });

test('a panel opened at once over a reader at rest compensates that open only: a later growth of it pushes down (CP44c I1) @t390', async ({ page }) => {
  test.skip(!!process.env.CI && process.platform === 'linux', 'Linux CI: touch-window timing of synthesized touch differs; runs on the Mac (post-launch: investigate)');
  // (iii)'s keep stayed set after an instant open (reduced motion): every later height change of that panel (a late
  // image, a board mount) was compensated, scrolling the page under the reader instead of pushing what is below down.
  test.setTimeout(120_000);
  await page.goto('/#experience');
  await engineOn(page);
  await hydrated(page);
  await dragIntoAwards(page, (b) => b === 'typing');
  // The reader rests 1 s, then turns reduced motion on before the worklog's 2.5 s hold runs out: its open is instant,
  // with the reader at rest (keep).
  await page.waitForTimeout(1000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const wl = page.locator('[data-u=panel][data-art=worklog]');
  await expect(wl).toHaveAttribute('data-p', 'open', { timeout: 8000 });
  // It grew upward; the reader scrolls back up until its top is in the band, and rests.
  const dy = await wl.evaluate((s) => Math.round(s.getBoundingClientRect().top - 200));
  await touchFlick(page, { dy, pxPerS: 1500, momentum: false });
  await page.waitForTimeout(600);
  const r = await wl.evaluate(async (s) => {
    const y0 = scrollY;
    const t0 = s.getBoundingClientRect().top;
    (s.querySelector('.body') as HTMLElement).style.paddingBottom = '324px';
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res))));
    return { dy: scrollY - y0, dtop: s.getBoundingClientRect().top - t0, top: t0 };
  });
  await record(test.info(), 'ev-panels-keep-stale', r);
  expect(Math.abs(r.top - 200), 'the worklog\'s top is in the band, where a growth pushes down').toBeLessThan(60);
  expect(r.dy, 'the page did not scroll for the later growth').toBe(0);
});

// U28 (§7.8 "copy link", §7.4.6 jumps land written): a panel's deep link `/#a-<art>`, the URL "copy link" hands out, lands that
// panel's top in the band and keeps it there: the panels above settle as cards before the offset is taken, and the landing
// panel opens in place (it was pushed 451–1,341 px above the screen by the opens and closes after the anchor scroll).
for (const art of ['handoff', 'crewmate', 'spark', 'board', 'forge', 'worklog'])
  test(`/#a-${art} lands its panel in the band and keeps it there @d1440 @t390`, async ({ page }) => {
    await page.goto(`/#a-${art}`);
    await engineOn(page);
    const top = () => panel(page, art).evaluate((el) => el.getBoundingClientRect().top);
    const band = await page.evaluate(() => innerHeight * 0.3);
    await expect.poll(top, { timeout: 5000 }).toBeGreaterThanOrEqual(0);
    // Settled: the landing's opens and closes have run (a second and a half), and the panel's top is still in the band's top.
    await page.evaluate(() => new Promise((r) => setTimeout(r, 1500)));
    const t = await top();
    expect(t, `#a-${art}: its top`).toBeGreaterThanOrEqual(0);
    expect(t, `#a-${art}: its top`).toBeLessThanOrEqual(band);
  });

// U98 (owner's "motion off-screen" on phones, Dec 7): after a swipe the touch window ends 150 ms after the last scroll,
// short of REST (400 ms), so an open starting in between was neither held nor at rest and grew down, pushing the section
// being read off the screen (the work log 490 → 2,051 px at 390). Equal 400 px swipes at three rest cadences: whatever
// The next section, when its top is on screen between the card and the plate as the open starts (case 1 iii's own
// condition, 90dd2e6), stays within 2 px on screen until the open settles. An open whose tween meets the next swipe can't
// be judged (the swipe moves it) and is left out. A card the reader stopped on, with no next section on screen, still
// grows down by design (§7.8).
for (const rest of [300, 1200, 3000])
  test(`after a swipe, an open never pushes the section below it: rest ${rest} ms (U98) @t390`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/');
    await engineOn(page);
    await hydrated(page);
    await page.evaluate(() => {
      type Open = { id: string; below: Element; top0: number; dev: number; done: boolean; swiped: boolean };
      const w = window as unknown as { __u98: Open[]; __swiping: boolean };
      const opens: Open[] = (w.__u98 = []);
      w.__swiping = false;
      const after = (el: Element): Element | null => {
        const secs = [...document.querySelectorAll('[data-sec]')];
        return secs[secs.indexOf(el.closest('[data-sec]')!) + 1] ?? null;
      };
      new MutationObserver((ms) => {
        for (const m of ms) {
          const e = m.target as Element;
          const v = e.getAttribute('data-p');
          if (v === 'opening' && m.oldValue !== 'opening') {
            const below = after(e);
            const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
            const t = below?.getBoundingClientRect().top ?? Infinity;
            if (below && t < A && t > e.getBoundingClientRect().bottom)
              opens.push({ id: e.id, below, top0: t, dev: 0, done: false, swiped: w.__swiping });
          } else if (m.oldValue === 'opening' && v !== 'opening') for (const o of opens) if (o.id === e.id) o.done = true;
        }
      }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-p'], attributeOldValue: true });
      const tick = () => {
        for (const o of opens)
          if (!o.done) {
            o.swiped ||= w.__swiping;
            o.dev = Math.max(o.dev, Math.abs(o.below.getBoundingClientRect().top - o.top0));
          }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const swiping = (on: boolean) => page.evaluate((v) => void ((window as unknown as { __swiping: boolean }).__swiping = v), on);
    for (let i = 0; i < 18; i++) {
      await swiping(true);
      await touchFlick(page, { dy: 400, pxPerS: 1000, momentum: false });
      await page.waitForTimeout(60); // the gesture's last frames
      await swiping(false);
      await page.waitForTimeout(rest);
    }
    await page.waitForTimeout(1500);
    const opens = await page.evaluate(() =>
      (window as unknown as { __u98: { id: string; top0: number; dev: number; swiped: boolean }[] }).__u98.map(({ id, top0, dev, swiped }) => ({
        id,
        top0: Math.round(top0),
        dev: Math.round(dev),
        swiped,
      })),
    );
    await record(test.info(), 'ev-panels-u98', { rest, opens });
    const judged = opens.filter((o) => !o.swiped);
    // At a 300 ms rest the reader is never still for REST, so an open meets (iii) only once the swipes stop.
    if (rest > 300) expect(judged.length, `opens judged (${opens.length} seen)`).toBeGreaterThan(0);
    expect(judged.filter((o) => o.dev >= 2), 'opens that moved what was on screen below them').toEqual([]);
  });

// U99 (mobile lane, Dec 7): a quick swipe's queue let a unit start below a panel that had just begun to open. The next
// swipe paused that open in its touch window and resumed it after, so the unit played and was written 550–1,300 px below
// the screen (the work log's open, then the line under "Where I work"). Equal 400 px swipes, 300 ms apart (the cadence
// that met it): no unit goes pending → playing while a panel above it is opening, and a unit playing while one above it
// opened is written on screen, above the composer's top. Units the queue starts only: a question's bubble turns `playing` at
// its flight, and the short chain's heading rises in that flight (section `data-beat=flight`); that job began earlier,
// typing in the bar, which the queue never holds for a question the visitor scrolls through. Those are recorded apart.
test('a unit never starts below a panel that is opening, and is written on screen: quick swipes 300 ms apart (U99) @t390', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await engineOn(page);
  await hydrated(page);
  await page.evaluate(() => {
    type Ev = { t: number; u: string; v: string; top: number; A: number; above: string[]; under: boolean; flight: boolean };
    const w = window as unknown as { __u99: Ev[]; __opens: number; __pl: Map<Element, boolean> };
    const ev: Ev[] = (w.__u99 = []);
    w.__opens = 0;
    // Units that played while a panel above them was opening (from their start or later, on any frame).
    const pl = (w.__pl = new Map());
    const aboveOf = (e: Element) =>
      [...document.querySelectorAll<HTMLElement>('[data-u=panel][data-p=opening]')]
        .filter((p) => p !== e && p.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)
        .map((p) => p.dataset.art!);
    const A = () => document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
    const name = (e: HTMLElement) => e.dataset.art ?? `${e.closest<HTMLElement>('[data-sec]')?.dataset.sec}:${e.dataset.u}`;
    new MutationObserver((ms) => {
      for (const m of ms) {
        const e = m.target as HTMLElement;
        const v = e.getAttribute(m.attributeName!);
        if (v === m.oldValue) continue;
        if (m.attributeName === 'data-p') {
          if (v === 'opening') w.__opens++;
          continue;
        }
        if (v !== 'playing' && !(v === 'written' && m.oldValue === 'playing')) continue;
        const above = aboveOf(e);
        if (v === 'playing') pl.set(e, above.length > 0);
        const flight = e.dataset.u === 'q' || e.closest('[data-sec]')?.getAttribute('data-beat') === 'flight';
        ev.push({ t: Math.round(performance.now()), u: name(e), v, top: Math.round(e.getBoundingClientRect().top), A: Math.round(A()), above, under: !!pl.get(e), flight });
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-p', 'data-b'], attributeOldValue: true });
    const tick = () => {
      for (const [e] of pl) if (e.getAttribute('data-b') === 'playing' && aboveOf(e).length) pl.set(e, true);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  for (let i = 0; i < 24; i++) {
    await touchFlick(page, { dy: 400, pxPerS: 1000, momentum: false });
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(1500);
  const { ev, opens } = await page.evaluate(() => {
    const w = window as unknown as {
      __u99: { u: string; v: string; top: number; A: number; above: string[]; under: boolean; flight: boolean }[];
      __opens: number;
    };
    return { ev: w.__u99, opens: w.__opens };
  });
  const starts = ev.filter((e) => e.v === 'playing' && !e.flight);
  const under = starts.filter((e) => e.above.length).map((e) => `${e.u} under ${e.above.join(',')} at ${e.top}`);
  const off = ev.filter((e) => e.v === 'written' && !e.flight && e.under && e.top >= e.A).map((e) => `${e.u} at ${e.top} (A ${e.A})`);
  const flights = ev.filter((e) => e.v === 'playing' && e.flight && e.above.length).map((e) => `${e.u} under ${e.above.join(',')} at ${e.top}`);
  await record(test.info(), 'ev-panels-u99', { opens, starts: starts.length, under, off, flights });
  expect(opens, 'panels opened on the way').toBeGreaterThan(0);
  expect(starts.length, 'units played on the way').toBeGreaterThan(0);
  expect(under, 'units that started below a panel opening').toEqual([]);
  expect(off, 'units under an opening panel written below the composer').toEqual([]);
});
