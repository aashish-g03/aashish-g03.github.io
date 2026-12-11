import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, pointAtPage, touchGesture } from './lib';

/**
 * Skipping a beat (§7.4.5): a click or tap on the page outside the composer and every interactive control, or any key
 * but Tab with focus outside fields and controls, finishes the beat on screen and anything else on screen; then the
 * beats wait until the visitor has scrolled 40 px. Release build, real input.
 */

/** What a click never skips (the engine's list, §7.4.5): a point the test clicks on must be outside all of these. */
const CONTROLS =
  'a, button, input, textarea, select, summary, label, [role=button], [contenteditable], [tabindex]:not([tabindex="-1"]), ' +
  '[data-testid=composer], [data-testid=board], [data-testid=strip], [data-testid^=pause-], .drawer, .scrim, [data-testid=takeover]';

const beatOf = (page: Page, sec: string) => page.locator(`[data-sec=${sec}]`).evaluate((el) => el.getAttribute('data-beat'));

/** The rule of `sec` minus A (px): positive while the rule is still below the plate's top edge. */
const gap = (page: Page, sec: string) =>
  page.evaluate((sec) => {
    const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
    const s = document.querySelector(`[data-sec=${sec}]`)!;
    return (s.querySelector('[data-rule]') ?? s).getBoundingClientRect().top - A;
  }, sec);

/** Every unit playing, and every pending unit on screen above the plate (the reading band). */
const onScreen = (page: Page) =>
  page.evaluate(() => {
    const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
    const name = (u: HTMLElement) => `${u.closest<HTMLElement>('[data-sec]')!.dataset.sec}/${u.dataset.u}:${u.getAttribute('data-b')}`;
    const units = [...document.querySelectorAll<HTMLElement>('[data-u]')];
    return {
      playing: units.filter((u) => u.getAttribute('data-b') === 'playing').map(name),
      pending: units
        .filter((u) => {
          const r = u.getBoundingClientRect();
          return u.getAttribute('data-b') === 'pending' && r.height > 0 && r.top < A - 8 && r.bottom > 0;
        })
        .map(name),
      typing: document.querySelector('[data-testid=composer]')!.hasAttribute('data-typing'),
    };
  });

const frame = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

/** A real scroll step: the wheel on mouse projects, a touch gesture with no fling on touch projects. */
async function nudge(page: Page, dy: number) {
  if (test.info().project.use.hasTouch) {
    const vp = page.viewportSize()!;
    await touchGesture(page, { x: Math.round(vp.width / 2), y: Math.round(vp.height / 2), dy, speed: 600, fling: false });
  } else {
    await pointAtPage(page);
    await page.mouse.wheel(0, dy);
  }
}

/**
 * From a landing at `from`, real scroll under `quick` (steps of at most 60 px about every 100 ms) until `sec`'s beat
 * plays, then on, `step(page)` px at a time (default 20), until `until` holds. Returns with the beat mid-play.
 */
async function playBeat(
  page: Page,
  from: string,
  sec: string,
  opts: { until?: (p: Page) => Promise<boolean>; step?: (p: Page) => Promise<number>; query?: string } = {},
) {
  // A fresh document each time: a hash change alone would keep the played sections.
  if (page.url() !== 'about:blank') await page.goto('about:blank');
  await page.goto(`/${opts.query ?? ''}#${from}`);
  await engineOn(page);
  await expect.poll(() => beatOf(page, sec)).toBe('idle');
  for (let i = 0; i < 200 && (await gap(page, sec)) > 120; i++) {
    await nudge(page, Math.min(60, Math.round((await gap(page, sec)) - 100)));
    await page.waitForTimeout(100);
  }
  for (let i = 0; i < 300; i++) {
    const b = await beatOf(page, sec);
    if (b === 'done') break;
    if (b !== 'idle' && (!opts.until || (await opts.until(page)))) return;
    await nudge(page, opts.step && b !== 'idle' ? await opts.step(page) : 20);
    await page.waitForTimeout(60);
  }
  throw new Error(`the ${sec} beat never played to the staged point (data-beat ${await beatOf(page, sec)})`);
}

/** Something of a beat is under way on screen: a unit playing, a question typing, or a pending unit in the band. */
const busy = (s: Awaited<ReturnType<typeof onScreen>>) => s.playing.length + s.pending.length + (s.typing ? 1 : 0) > 0;

/**
 * A point in the reading band whose element is outside every control (scanned on a grid), with no control within
 * `CLEAR` px of it: a tap is a touch area, and Chromium's touch adjustment moves a tap a few px from a button onto the
 * button (bffix item 12: the t390 skip test failed when its point sat ~8 px from a panel's "copy link", which the tap then
 * pressed; a press on a control is rightly no skip). A mouse click lands where it is sent: 8 px is its margin (CI on
 * Linux, whose text metrics differ by a few px, found no point 24 px clear of every control in the band mid-beat).
 */
const CLEAR = 24;
const blankPoint = (page: Page, clear = 8) =>
  page.evaluate(
    ({ controls, clear }) => {
      const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
      const col = document.querySelector('[data-testid=transcript]')!.getBoundingClientRect();
      const near = (x: number, y: number) => {
        for (let dy = -clear; dy <= clear; dy += 8)
          for (let dx = -clear; dx <= clear; dx += 8) if (document.elementFromPoint(x + dx, y + dy)?.closest(controls)) return true;
        return false;
      };
      for (let y = A - 40; y > 80; y -= 23)
        for (let x = col.left + 8; x < col.right - 8; x += 31) {
          const el = document.elementFromPoint(x, y);
          if (el && !el.closest(controls) && el.closest('[data-testid=transcript]') && !near(x, y)) return { x, y };
        }
      return null;
    },
    { controls: CONTROLS, clear },
  );

test.describe('skip a beat', () => {
  test('a click on the page outside controls finishes the beat on screen @d1440', async ({ page }) => {
    await playBeat(page, 'experience', 'awards');
    expect(busy(await onScreen(page)), 'a beat is under way').toBe(true);
    const pt = await blankPoint(page);
    expect(pt, 'a point outside every control').not.toBeNull();
    await page.mouse.click(pt!.x, pt!.y);
    await frame(page);
    expect(await onScreen(page)).toEqual({ playing: [], pending: [], typing: false });
  });

  test('a tap outside controls finishes the beat on screen @t390', async ({ page }) => {
    await playBeat(page, 'experience', 'awards');
    expect(busy(await onScreen(page)), 'a beat is under way').toBe(true);
    const pt = await blankPoint(page, CLEAR);
    expect(pt, 'a point outside every control').not.toBeNull();
    await page.touchscreen.tap(pt!.x, pt!.y);
    await frame(page);
    expect(await onScreen(page)).toEqual({ playing: [], pending: [], typing: false });
  });

  test('any key but Tab finishes it; Tab does not @d1440', async ({ page }) => {
    await playBeat(page, 'experience', 'awards');
    // Tab moves on from just before an on-screen panel (Task 38: panels rest as cards, so the first control after the
    // document start may lie far above, where Tab's own scroll is a big move that writes the screen). The starting
    // point is the action row of the panel before it: the next Tab stop is that panel's card or Open. No input.
    await page.evaluate(() => {
      const arts = [...document.querySelectorAll<HTMLElement>('[data-u=panel]')];
      let i = -1;
      arts.forEach((a, k) => {
        const r = a.getBoundingClientRect();
        if (r.top >= 0 && r.top < innerHeight / 2) i = k;
      });
      const from = i > 0 ? arts[i - 1].querySelector<HTMLElement>('[data-act=ask]') : null;
      from?.focus({ preventScroll: true });
      from?.blur();
    });
    await page.keyboard.press('Tab');
    await frame(page);
    const afterTab = await onScreen(page);
    expect(busy(afterTab), 'Tab is not a skip: the beat still plays').toBe(true);
    // Focus back on the page (not a field or a control), then any other key.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowRight');
    await frame(page);
    expect(await onScreen(page)).toEqual({ playing: [], pending: [], typing: false });
  });

  test('after a skip, beats wait for 40 px of scroll @d1440', async ({ page }) => {
    // Before Leena's beat under way, and the skip lands with Writing's rule just under A (3–12 px): without the hold, a
    // 15 px nudge would start Writing's beat.
    // Staged with the wow-pacing switches off (§7.4.8): with them on, Before's beat is done well before Writing's rule
    // nears A (the short chain, the .60 H stream end and the catch-up line), so no beat is under way to skip there. The
    // skip and its 40 px hold are untouched by those switches.
    await playBeat(page, 'awards', 'before', {
      query: '?wow=0',
      until: async (p) => (await gap(p, 'writing')) <= 12,
      step: async (p) => Math.max(2, Math.min(40, Math.round((await gap(p, 'writing')) - 7))),
    });
    expect(await gap(page, 'writing'), 'staged with the rule just under A').toBeGreaterThanOrEqual(3);
    expect(busy(await onScreen(page)), 'the skip is not a no-op').toBe(true);
    const pt = await blankPoint(page);
    await page.mouse.click(pt!.x, pt!.y);
    await frame(page);
    // 30 px of the visitor's scroll: the rule is past A, and the beat still waits.
    await nudge(page, 15);
    await page.waitForTimeout(120);
    await nudge(page, 15);
    await page.waitForTimeout(300);
    expect(await gap(page, 'writing'), 'the rule has crossed A').toBeLessThan(0);
    expect(await beatOf(page, 'writing'), 'under 40 px since the skip: no beat starts').toBe('idle');
    // 45 px: the hold is gone and the beat starts.
    await nudge(page, 15);
    await expect.poll(() => beatOf(page, 'writing'), { timeout: 3000 }).not.toBe('idle');
  });

  test('a click on a link, a button, the board or a pause control is not a skip @d1440', async ({ page }) => {
    // Links navigate nowhere here: a window listener cancels their default, after which the engine still sees the click.
    await page.addInitScript(() =>
      addEventListener('click', (e) => (e.target as Element | null)?.closest?.('a') && e.preventDefault(), { capture: true }),
    );
    /** The centre of the first client rect of a `sel` element in the reading band where the element under it passes `ok`. */
    const target = (sel: string, kind: 'a' | 'button' | 'board') =>
      page.evaluate(
        ({ sel, kind }) => {
          const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
          const ok = (hit: Element) =>
            kind === 'board'
              ? !!hit.closest('[data-testid=board]') && !hit.closest('a, button, [data-testid^=board-card]')
              : !!hit.closest(kind) && !hit.closest('[data-testid=board]');
          for (const el of document.querySelectorAll(sel)) {
            const rects = kind === 'board' ? [el.getBoundingClientRect()] : [...el.getClientRects()];
            for (const r of rects)
              for (let y = Math.max(r.top + 4, 84); y < Math.min(r.bottom - 2, A - 16); y += kind === 'board' ? 9 : 4)
                for (let x = r.left + 4; x < r.right - 2; x += kind === 'board' ? 13 : 6) {
                  const hit = document.elementFromPoint(x, y);
                  if (hit && ok(hit)) return { x, y };
                }
          }
          return null;
        },
        { sel, kind },
      );
    const notSkip = async (what: string, pt: { x: number; y: number } | null) => {
      expect(pt, `a ${what} on screen`).not.toBeNull();
      expect(busy(await onScreen(page)), `a beat is under way before the ${what} click`).toBe(true);
      await page.mouse.click(pt!.x, pt!.y);
      await frame(page);
      expect(busy(await onScreen(page)), `a click on a ${what} skipped the beat`).toBe(true);
    };
    // A link: Awards' link rows, on screen while Before Leena's beat plays.
    await playBeat(page, 'awards', 'before');
    await notSkip('link', await target('[data-sec=awards] a', 'a'));
    // A button and the board: the board panel (the last of Projects) and its action row, while Experience's beat plays.
    // U109: the board's closed state is a 64 px footer row just above Experience's rule, held closed once that beat starts;
    // so the read starts from the board's own link (it lands open) and moves on to the beat.
    await playBeat(page, 'a-board', 'experience');
    // The action row's (the bar's Open opens the takeover, Task 39).
    await notSkip('button', await target('[data-art=board] .acts button', 'button'));
    await notSkip('board', await target('[data-testid=board]', 'board'));
    // A pause control (Task 44c): the work log's, its panel open in the band while Awards' beat plays.
    await playBeat(page, 'a-worklog', 'awards'); // U109: from the work log's own link, as for the board
    await notSkip('pause control', await target('[data-art=worklog] .pause', 'button'));
  });
});
