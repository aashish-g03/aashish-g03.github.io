import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, PAUSE_IDS, steady } from './lib';
import { MEDIA_AT, media, still, toTop } from './media';
import { hp } from './pixels';

/**
 * R8 (§11.3, §3.4, §3.3): reduced motion. Everything is final at once when reached; the hero stays in place and fades
 * (opacity 1 − hp); the bar appears without a slide at hp .6; no liquid edge, scan or sweep; scenes and GIFs show their
 * finished frame. And a change to reduced motion during the visit applies at once (Review Focus 5).
 */

type RmLog = { playing: number; late: { u: string; b: string | null; y: number }[]; clip: string[]; frames: number };

/**
 * The page's own log, from its first script on: every `data-b` set to `playing` (a MutationObserver), and per frame
 * each unit with a box in the viewport that is not written once the engine is on, and every running animation with a
 * clip-path polygon keyframe (the liquid edge, a scan, a sweep).
 */
function logReduced() {
  const log: RmLog = { playing: 0, late: [], clip: [], frames: 0 };
  (window as unknown as { __rm: RmLog }).__rm = log;
  new MutationObserver((ms) => {
    for (const m of ms) if ((m.target as Element).getAttribute('data-b') === 'playing') log.playing++;
  }).observe(document, { attributes: true, attributeFilter: ['data-b'], subtree: true });
  const tick = () => {
    log.frames++;
    if (document.documentElement.getAttribute('data-engine') === 'on')
      for (const u of document.querySelectorAll<HTMLElement>('[data-u]')) {
        const b = u.getAttribute('data-b');
        if (b === null || b === 'written') continue;
        const r = u.getBoundingClientRect();
        if (r.height > 0 && r.bottom > 0 && r.top < innerHeight && log.late.length < 20)
          log.late.push({ u: `${u.closest<HTMLElement>('[data-sec]')?.dataset.sec}/${u.dataset.u}`, b, y: Math.round(scrollY) });
      }
    for (const a of document.getAnimations()) {
      const kf = (a.effect as KeyframeEffect | null)?.getKeyframes?.() ?? [];
      if (kf.some((k) => String((k as Record<string, unknown>).clipPath ?? '').includes('polygon')) && log.clip.length < 20)
        log.clip.push(String((a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? a.id));
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const rm = (page: Page) => page.evaluate(() => (window as unknown as { __rm: RmLog }).__rm);
const atEnd = (page: Page) => page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 2);
/** A node's effective opacity: its own times every ancestor's. */
const opacity = (page: Page, sel: string) =>
  page.evaluate((s) => {
    let op = 1;
    for (let n: Element | null = document.querySelector(s); n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
    return op;
  }, sel);
const centre = (page: Page, sel: string) =>
  page.locator(sel).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });

test.describe('R8: reduced motion', () => {
  test.setTimeout(120_000);

  test('everything is final at once when reached @rm1440', async ({ page }) => {
    await page.addInitScript(logReduced);
    await page.goto('/');
    await engineOn(page);
    const d = await steady(page, 600, atEnd, { timeoutMs: 90_000 });
    expect(d.reached, 'the scroll never reached the page end').toBe(true);
    const l = await rm(page);
    expect(l.frames).toBeGreaterThan(100);
    expect(l.playing, 'a unit was set playing under reduced motion').toBe(0);
    expect(l.late, 'units on screen that were not written in that frame').toEqual([]);
  });

  test('the hero stays in place and fades (opacity 1 − hp) @rm1440', async ({ page }) => {
    await page.goto('/');
    await engineOn(page);
    const mark = '[data-testid=hero-mark]';
    const c0 = await centre(page, mark);
    for (const target of [0.25, 0.5, 0.75]) {
      await steady(page, 200, async (p) => (await hp(p)) >= target);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const h = await hp(page);
      expect(h, `stopped near hp ${target}`).toBeLessThan(target + 0.1);
      expect(Math.abs((await opacity(page, mark)) - (1 - h)), `opacity at hp ${h.toFixed(3)}`).toBeLessThanOrEqual(0.05);
      const c = await centre(page, mark);
      expect(Math.abs(c.x - c0.x), `x at hp ${h.toFixed(3)}`).toBeLessThanOrEqual(2);
      expect(Math.abs(c.y - c0.y), `y at hp ${h.toFixed(3)}`).toBeLessThanOrEqual(2);
    }
  });

  test('the bar appears without a slide at hp .6 @rm1440', async ({ page }) => {
    await page.goto('/');
    await engineOn(page);
    const composer = '[data-testid=composer]';
    const moved = () =>
      page.locator(composer).evaluate((el) => {
        const cs = getComputedStyle(el);
        return { translate: cs.translate, transform: cs.transform };
      });
    await steady(page, 200, async (p) => (await hp(p)) >= 0.5);
    expect(await hp(page)).toBeLessThan(0.6);
    expect(await opacity(page, composer), 'the bar shows below hp .6').toBe(0);
    await steady(page, 200, async (p) => (await hp(p)) >= 0.62);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await opacity(page, composer), 'the bar is fully in at hp ≥ .6').toBe(1);
    const m = await moved();
    expect(m.translate, 'no slide').toMatch(/^(none|0px( 0px)?)$/);
    expect(m.transform, 'no slide').toBe('none');
  });

  test('no liquid edge, scan or sweep @rm1440', async ({ page }) => {
    await page.addInitScript(logReduced);
    await page.goto('/');
    await engineOn(page);
    const d = await steady(page, 1200, atEnd, { timeoutMs: 60_000 });
    expect(d.reached, 'the scroll never reached the page end').toBe(true);
    expect((await rm(page)).clip, 'animations with a clip-path polygon keyframe').toEqual([]);
  });

  test('scenes and GIFs show their finished frame @rm1440', async ({ page }) => {
    for (const id of PAUSE_IDS) {
      await page.goto(MEDIA_AT[id]);
      await engineOn(page);
      // A deck's card is met on top (a card behind is inert, its drawing hidden under the blank face).
      await toTop(page, page.locator(`.scn[data-testid=scene-${id}], [data-gif-id=${id}]`).first());
      const host = media(page, id);
      await host.scrollIntoViewIfNeeded();
      // The finished frame is the server's: the host's markup as exported, and its pixels hold.
      const served = await page.evaluate(async (sel) => {
        const doc = new DOMParser().parseFromString(await (await fetch(location.pathname)).text(), 'text/html');
        return doc.querySelector(sel)?.innerHTML ?? null;
      }, id.startsWith('crewmate') ? `[data-gif-id=${id}]` : `.scn[data-testid=scene-${id}]`);
      if (!id.startsWith('crewmate')) expect(await host.innerHTML(), `${id}: the finished frame`).toBe(served);
      else {
        expect(await host.locator('img').first().evaluate((el) => (el as HTMLImageElement).currentSrc), `${id}: the last-frame still`).toMatch(/-last\.webp$/);
        expect(await host.locator('img.gplay').count(), `${id}: no trimmed copy over it`).toBe(0);
      }
      expect(await still(host), `${id}: nothing moves`).toBe(true);
    }
  });
});

type LiveLog = { t0: number; t1: number | null; playingAfter: string[]; typing: boolean };

/** Review Focus 5 (§3.3): reduced motion turned on while a beat types writes everything at once and nothing plays after. */
test('reduced motion turned on mid-beat applies at once @d1440', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/#experience');
  await engineOn(page);
  const awards = page.locator('[data-sec=awards]');
  await expect.poll(() => awards.getAttribute('data-beat')).toBe('idle');
  const d = await steady(page, 130, async () => (await awards.getAttribute('data-beat')) === 'typing', { timeoutMs: 60_000 });
  expect(d.reached, 'the Awards beat never started typing').toBe(true);
  // In the page: from the change event, the first frame with every Awards unit written, and any unit set playing after.
  await page.evaluate(() => {
    const log: LiveLog = { t0: 0, t1: null, playingAfter: [], typing: false };
    (window as unknown as { __live: LiveLog }).__live = log;
    const sec = document.querySelector('[data-sec=awards]')!;
    const all = () => [...sec.querySelectorAll('[data-u]')].every((u) => u.getAttribute('data-b') === 'written');
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
      if (!e.matches) return;
      log.t0 = performance.now();
      if (all()) log.t1 = log.t0;
      const tick = () => {
        if (log.t1 === null && all()) log.t1 = performance.now();
        if (log.t1 === null) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      new MutationObserver((ms) => {
        for (const m of ms)
          if ((m.target as Element).getAttribute('data-b') === 'playing')
            log.playingAfter.push((m.target as HTMLElement).closest<HTMLElement>('[data-sec]')?.dataset.sec ?? '?');
      }).observe(document, { attributes: true, attributeFilter: ['data-b'], subtree: true });
    });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __live: LiveLog }).__live.t1 !== null)).toBe(true);
  // Then the visitor scrolls on: nothing types into the bar and nothing plays.
  await steady(page, 300, async () => false, { timeoutMs: 2_500 });
  const live = await page.evaluate(() => {
    const l = (window as unknown as { __live: LiveLog }).__live;
    l.typing = document.querySelector('[data-testid=composer]')!.hasAttribute('data-typing');
    return { ...l, line: document.querySelector('[data-testid=beat-line]')!.textContent };
  });
  expect(live.t1! - live.t0, 'ms from the change to every Awards unit written').toBeLessThanOrEqual(100);
  expect(live.playingAfter, 'units set playing after the change').toEqual([]);
  expect(live.typing, 'the bar typing after the change').toBe(false);
  expect(live.line, 'text in the bar after the change').toBe('');
});
