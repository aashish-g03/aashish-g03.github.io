import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, hydrated, scrollToBand, steady } from './lib';
import { hp } from './pixels';
import { atBoard, card, expectOpen } from './scenarios/board';
import { expectState, land } from './scenarios/composer';
import { media, moves, still } from './media';

/**
 * §3.3 "A `prefers-reduced-motion` change during the visit applies at once" (Review Focus 5), for each kind of motion:
 * every case starts with motion on and turns reduced motion on mid-motion with `page.emulateMedia`. Times are read on the
 * page's clock: from the `change` event (stamped by a listener added before any of the page's scripts, so it is heard
 * before the engine's) to the first frame where the motion's end state holds.
 */

type Live = { t0: number | null; t1: number | null; after: string[]; end: boolean };
const QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Arms, in the page, a watch for the switch: `done()` is the end state; `bad()` names anything that moves after it. From
 * the change event, every frame until `done()` holds stamps t1 (3 s at most); `bad()` is then sampled for `watchMs` and
 * collected, and `end` is set.
 */
async function armLive(page: Page, fns: { done: string; bad?: string; watchMs?: number }) {
  await page.evaluate(
    ({ q, done, bad, watchMs }) => {
      const log: Live = { t0: null, t1: null, after: [], end: false };
      (window as unknown as { __live: Live }).__live = log;
      const isDone = new Function(`return (${done})();`) as () => boolean;
      const isBad = bad ? (new Function(`return (${bad})();`) as () => string | null) : () => null;
      const mq = matchMedia(q);
      const on = (e: MediaQueryListEvent) => {
        if (!e.matches || log.t0 !== null) return;
        log.t0 = (window as unknown as { __t0?: number }).__t0 ?? performance.now();
        const tick = () => {
          const now = performance.now();
          if (log.t1 === null && isDone()) log.t1 = now;
          if (log.t1 !== null) {
            const b = isBad();
            if (b && log.after.length < 10) log.after.push(b);
          }
          const more = log.t1 === null ? now - log.t0! < 3000 : now - log.t1 < watchMs;
          if (more) requestAnimationFrame(tick);
          else log.end = true;
        };
        tick();
      };
      mq.addEventListener('change', on);
    },
    { q: QUERY, done: fns.done, bad: fns.bad ?? '', watchMs: fns.watchMs ?? 600 },
  );
}
const live = (page: Page) => page.evaluate(() => (window as unknown as { __live: Live }).__live);

/** Turns reduced motion on, then waits for the watch to end; returns the log. */
async function switchAndRead(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(async () => (await live(page)).t0, { message: 'the change event' }).not.toBeNull();
  await expect.poll(async () => (await live(page)).end, { message: 'the watch ended', timeout: 10_000 }).toBe(true);
  return live(page);
}
const elapsed = (l: Live) => (l.t1 === null ? Infinity : l.t1 - l.t0!);

test.describe('reduced motion turned on mid-motion applies at once', () => {
  test.setTimeout(120_000);
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((q) => {
      matchMedia(q).addEventListener('change', (e) => {
        const w = window as unknown as { __t0?: number; __playingAt?: string[] };
        if (!e.matches || w.__t0 !== undefined) return;
        w.__t0 = performance.now();
        // The sections whose beat is under way at the change (typing the question, streaming, a unit playing), read
        // before the engine hears it.
        const under = [...document.querySelectorAll<HTMLElement>('[data-sec][data-beat]')].filter((x) => !['idle', 'done'].includes(x.dataset.beat!));
        const playing = [...document.querySelectorAll('[data-u][data-b=playing]')].map((u) => u.closest<HTMLElement>('[data-sec]'));
        w.__playingAt = [...new Set([...under, ...playing].map((x) => x?.dataset.sec ?? '?'))];
      });
    }, QUERY);
  });

  test('during the hero hand-off: the mark jumps to the reduced presentation for the current hp within 100 ms @d1440', async ({ page }) => {
    test.skip(!!process.env.CI && process.platform === 'linux', 'Linux CI: the hero hand-off ends before the test can stop it mid-way (software WebGL timing); runs on the Mac');
    await page.goto('/');
    await engineOn(page);
    // Into the hand-off and stopped there: the mark mid-flight (a FLIP transform toward the logo).
    await steady(page, 300, async (p) => (await hp(p)) >= 0.3);
    await page.waitForTimeout(300);
    const h = await hp(page);
    expect(h, 'stopped inside the hand-off').toBeGreaterThan(0.2);
    expect(h).toBeLessThan(0.6);
    const art = page.locator('[data-testid=hero] .hero-art');
    expect(await art.evaluate((el) => el.style.transform), 'the mark is mid-flight before the change').toMatch(/translate/);
    // Reduced: the mark stays in its own box (no transform) and fades to 1 − hp (§3.4, hero.ts apply).
    await armLive(page, {
      done: `() => {
        const hero = document.querySelector('[data-testid=hero]');
        const a = hero.querySelector('.hero-art');
        const p = Number(getComputedStyle(hero).getPropertyValue('--hp') || 0);
        const op = Number(getComputedStyle(a).opacity);
        return getComputedStyle(a).transform === 'none' && Math.abs(op - (1 - p)) <= 0.02;
      }`,
    });
    const l = await switchAndRead(page);
    expect(elapsed(l), 'ms from the change to the reduced presentation').toBeLessThanOrEqual(100);
  });

  test('during a panel tween: data-p reaches its target within 100 ms; no clip-path animation left @d1440', async ({ page }) => {
    await page.goto('/#projects');
    await engineOn(page);
    await hydrated(page);
    const spark = page.locator('[data-u=panel][data-art=spark]');
    await expect(spark).toHaveAttribute('data-p', 'card');
    // Bring it into the band; the open is a 650 ms tween. Switch while it is opening.
    void scrollToBand(page, spark);
    await expect.poll(() => spark.getAttribute('data-p'), { intervals: [10], timeout: 15_000 }).toBe('opening');
    await armLive(page, {
      done: `() => document.querySelector('[data-u=panel][data-art=spark]').getAttribute('data-p') === 'open'`,
      // The liquid edge is written per frame as inline clip-paths: after the jump they hold still.
      bad: `() => {
        const s = document.querySelector('[data-u=panel][data-art=spark]');
        const now = [...s.querySelectorAll('*')].map((el) => el.style.clipPath).join('|');
        const w = window;
        if (w.__clip === undefined) { w.__clip = now; return null; }
        return now === w.__clip ? null : 'clip-path changed after the jump';
      }`,
    });
    const l = await switchAndRead(page);
    expect(elapsed(l), 'ms from the change to data-p open').toBeLessThanOrEqual(100);
    expect(l.after, 'clip-path frames after the jump').toEqual([]);
    // Nothing animates a clip-path in the page either (no CSS or Web Animations tween left).
    const anims = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => ((a.effect as KeyframeEffect | null)?.getKeyframes?.() ?? []).some((k) => 'clipPath' in k)).length,
    );
    expect(anims, 'clip-path animations running').toBe(0);
  });

  test('during a board scan: the detail shows within 100 ms and no card is mid-flight @d1440', async ({ page }) => {
    await atBoard(page, 'projects');
    await card(page).click();
    await page.waitForTimeout(250);
    await expect(page.getByTestId('detail-layer'), 'still scanning').toHaveCount(0);
    await armLive(page, { done: `() => !!document.querySelector('[data-testid=detail-layer]')`, watchMs: 300 });
    const l = await switchAndRead(page);
    expect(elapsed(l), 'ms from the change to the detail').toBeLessThanOrEqual(100);
    await expectOpen(page);
    const moving = await page
      .locator('[data-testid^=board-card-]')
      .evaluateAll((cs) => cs.flatMap((c) => c.getAnimations({ subtree: true })).filter((a) => a.playState === 'running').length);
    expect(moving, 'cards mid-flight').toBe(0);
  });

  test('during a scene: it holds its finished frame (two screenshots 1 s apart identical) @d1440', async ({ page }) => {
    await page.goto('/projects/spark-lakehouse-etl/');
    await engineOn(page);
    const host = media(page, 'spark');
    await host.scrollIntoViewIfNeeded();
    expect(await moves(host), 'the scene plays before the change').toBe(true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(100);
    expect(await still(host, 1000), 'the scene holds still').toBe(true);
    // The finished frame: the server's markup.
    const served = await page.evaluate(async () => {
      const doc = new DOMParser().parseFromString(await (await fetch(location.pathname)).text(), 'text/html');
      return doc.querySelector('.scn[data-testid=scene-spark]')?.innerHTML ?? null;
    });
    expect(await host.innerHTML(), 'the finished frame').toBe(served);
  });

  test('during a composer morph: --ph reaches its end value within 100 ms @d1440', async ({ page }) => {
    await land(page);
    await expectState(page, 'bar');
    const composer = page.getByTestId('composer');
    await expect(composer).toHaveClass(/\bmorph\b/);
    await page.getByTestId('knob').click();
    await expectState(page, 'plate');
    await page.waitForTimeout(80);
    // Mid-morph: the plate's --ph is still on its way to the target the root carries (--a-ph).
    const mid = await composer.evaluate((el) => ({
      ph: getComputedStyle(el.querySelector('.m')!).getPropertyValue('--ph').trim(),
      to: (el as HTMLElement).style.getPropertyValue('--a-ph').trim(),
    }));
    expect(mid.to, 'the target').not.toBe('');
    expect(mid.ph, 'mid-morph').not.toBe(mid.to);
    await armLive(page, {
      done: `() => {
        const c = document.querySelector('[data-testid=composer]');
        return getComputedStyle(c.querySelector('.m')).getPropertyValue('--ph').trim() === c.style.getPropertyValue('--a-ph').trim();
      }`,
    });
    const l = await switchAndRead(page);
    expect(elapsed(l), 'ms from the change to the end --ph').toBeLessThanOrEqual(100);
    await expect(composer).not.toHaveClass(/\bmorph\b/);
  });

  test('during a beat: everything playing is written; nothing types afterwards @d1440', async ({ page }) => {
    await page.goto('/#experience');
    await engineOn(page);
    const awards = page.locator('[data-sec=awards]');
    await expect.poll(() => awards.getAttribute('data-beat')).toBe('idle');
    const d = await steady(page, 130, async () => (await awards.getAttribute('data-beat')) === 'typing', { timeoutMs: 60_000 });
    expect(d.reached, 'a beat is typing').toBe(true);
    await page.evaluate(() => {
      // Every unit set playing, and the bar typing, after the change.
      const w = window as unknown as { __beat: { playingAfter: string[]; typed: boolean } };
      w.__beat = { playingAfter: [], typed: false };
      matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
        if (!e.matches) return;
        new MutationObserver((ms) => {
          for (const m of ms) {
            const t = m.target as Element;
            if (m.attributeName === 'data-b' && t.getAttribute('data-b') === 'playing')
              w.__beat.playingAfter.push(t.closest<HTMLElement>('[data-sec]')?.dataset.sec ?? '?');
            if (m.attributeName === 'data-typing' && t.hasAttribute('data-typing')) w.__beat.typed = true;
          }
        }).observe(document, { attributes: true, attributeFilter: ['data-b', 'data-typing'], subtree: true });
      });
    });
    await armLive(page, {
      done: `() => [...document.querySelectorAll('[data-sec=awards] [data-u]')].every((u) => u.getAttribute('data-b') === 'written')`,
    });
    const l = await switchAndRead(page);
    const left = await page
      .locator('[data-sec=awards] [data-u]')
      .evaluateAll((us) => us.filter((u) => u.getAttribute('data-b') !== 'written').map((u) => `${u.getAttribute('data-u')}:${u.getAttribute('data-b')}`));
    expect(elapsed(l), `ms from the change to every Awards unit written (not written now: ${left.join(' ')})`).toBeLessThanOrEqual(100);
    // The visitor scrolls on: nothing plays and nothing types.
    await steady(page, 300, async () => false, { timeoutMs: 2_500 });
    const b = await page.evaluate(() => (window as unknown as { __beat: { playingAfter: string[]; typed: boolean } }).__beat);
    const secs = await page.evaluate(() => (window as unknown as { __playingAt: string[] }).__playingAt);
    expect(secs, 'a beat was playing at the change').toContain('awards');
    for (const s of secs) {
      const pending = await page
        .locator(`[data-sec=${s}] [data-u]`)
        .evaluateAll((us) => us.filter((u) => u.getAttribute('data-b') !== 'written').length);
      expect(pending, `${s}: units not written`).toBe(0);
    }
    expect(b.playingAfter, 'units set playing after the change').toEqual([]);
    expect(b.typed, 'the bar typing after the change').toBe(false);
    expect(await page.getByTestId('beat-line').textContent(), 'text in the bar').toBe('');
  });
});
