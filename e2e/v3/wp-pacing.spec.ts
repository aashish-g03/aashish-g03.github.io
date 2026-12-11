import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { compLog, drive, engineOn, hydrated, pointAtPage, record, scrollToBand, settled, steady, touchFlick } from './lib';
import { decode, luma } from './pixels';

/**
 * The wow-pacing changes (owner, 2026-11-29, merged 2026-11-30; §7.4.8), each switchable by URL as a dev toggle
 * (`?catch`, `?catchflight`, `?chain`, `?stream`, `?s3`, `?edge`; `?wow=0` turns all off). Defaults are on. Each case
 * runs the new default and, where the switch is the proof, the same drive with it off.
 * - The catch-up line: a pending unit never stays pending above min(.5 H, E), at any scroll speed under `quick`.
 * - The short chain: on scripted sections after the first, the agent line is final at SEND and the heading rises
 *   during the flight; Projects and a typed question keep the route and work phases.
 * - The stream ends by .60 H: the answer's last word lands with its top at or below .60 H on a slow scroll.
 * - S3: a reader stopped with the question's bubble behind the composer sees it wait typed, then send in view.
 */

type Ev = { t: number; sec: string; what: string; top?: number };
type PaceLog = { ev: Ev[]; late: string[]; frames: number };

/** The page's log: every `data-beat`, `data-phase` and `data-b` change per section, and per frame the catch-up check. */
function logPace() {
  const log: PaceLog = { ev: [], late: [], frames: 0 };
  (window as unknown as { __wp: PaceLog }).__wp = log;
  const start = () => {
    const secs = [...document.querySelectorAll<HTMLElement>('[data-sec]')];
    if (!secs.length) return;
    const push = (sec: string, what: string, top?: number) => log.ev.push({ t: performance.now(), sec, what, top });
    for (const s of secs) {
      const sec = s.dataset.sec!;
      new MutationObserver((ms) => {
        for (const m of ms) {
          const el = m.target as HTMLElement;
          if (el === s) push(sec, `beat:${s.getAttribute('data-beat')}`);
          else if (m.attributeName === 'data-phase') push(sec, `phase:${el.getAttribute('data-phase')}`);
          else if (m.attributeName === 'data-b' && el.dataset.u)
            push(sec, `${el.dataset.u}:${el.getAttribute('data-b')}`, el.getBoundingClientRect().top);
          else if (m.attributeName === 'data-on' && el.hasAttribute('data-on')) {
            const u = el.closest<HTMLElement>('[data-u]');
            if (!u) continue;
            const words = u.querySelectorAll('[data-w]');
            // Only the heading's words (the rise) and a paragraph's last word (the stream's end) are logged.
            if (u.dataset.u === 'h') push(sec, `hword:${s.getAttribute('data-beat')}`);
            else if (u.dataset.u === 'p' && el === words[words.length - 1]) push(sec, 'plast', u.getBoundingClientRect().top);
          }
        }
      }).observe(s, { attributes: true, subtree: true, attributeFilter: ['data-beat', 'data-phase', 'data-b', 'data-on'] });
    }
    // The catch-up check, per frame: a unit (outside the intro, and outside Projects while its head plays) pending or
    // playing above the line for two frames running is late. One frame of grace: this rAF can run before the engine's.
    const anchor = document.querySelector<HTMLElement>('[data-testid=plate-anchor]');
    let prev = new Set<string>();
    const tick = () => {
      if (document.documentElement.getAttribute('data-engine') === 'on' && anchor) {
        log.frames++;
        const A = anchor.getBoundingClientRect().top;
        const line = Math.min(0.5 * innerHeight, 0.75 * innerHeight, A - 160);
        const now = new Set<string>();
        for (const s of secs) {
          const sec = s.dataset.sec!;
          if (sec === 'intro') continue;
          const units = [...s.querySelectorAll<HTMLElement>('[data-u]')];
          const head = units.filter((u) => ['q', 'agent', 'h'].includes(u.dataset.u!));
          if (sec === 'projects' && head.some((u) => u.getAttribute('data-b') !== 'written')) continue;
          units.forEach((u, i) => {
            const b = u.getAttribute('data-b');
            if (b === 'written' || !u.offsetHeight) return;
            if (u.getBoundingClientRect().top < line) now.add(`${sec}/${u.dataset.u}#${i}`);
          });
        }
        for (const k of now) if (prev.has(k) && !log.late.includes(k)) log.late.push(k);
        prev = now;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}

/**
 * The caret check, per frame (the letter flow): the caret's box (1.5 px, its right edge at `--f-cx`) never overlaps a
 * glyph on its line that is not wholly inside the mask's opaque part (the current line's gradient, serialized
 * "rgb(0, 0, 0) A px, transparent B px", is opaque to A). Glyph boxes come from a Range per letter.
 */
function logCaret() {
  const log = { frames: 0, bad: [] as string[] };
  (window as unknown as { __caret: typeof log }).__caret = log;
  const glyphs = new WeakMap<Element, DOMRect[]>();
  const tick = () => {
    const u = document.querySelector<HTMLElement>('[data-u=p][data-b=playing]');
    const p = u?.querySelector<HTMLElement>('p');
    const cx = u?.style.getPropertyValue('--f-cx');
    const mask = p?.style.getPropertyValue('mask') || p?.style.getPropertyValue('-webkit-mask') || '';
    const stops = [...mask.matchAll(/rgb\(0, 0, 0\) (-?[\d.]+)px, transparent (-?[\d.]+)px\)/g)];
    if (u && p && cx && stops.length) {
      log.frames++;
      if (!glyphs.has(p)) {
        const rs: DOMRect[] = [];
        const p0 = p.getBoundingClientRect();
        const range = document.createRange();
        const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode())
          for (let k = 0; k < (n.textContent ?? '').length; k++) {
            range.setStart(n, k);
            range.setEnd(n, k + 1);
            const r = range.getBoundingClientRect();
            // Relative to the <p>: the page scrolls under the cache.
            if (r.width && (n.textContent ?? '')[k].trim()) rs.push(new DOMRect(r.left - p0.left, r.top - p0.top, r.width, r.height));
          }
        glyphs.set(p, rs);
      }
      const ur = u.getBoundingClientRect();
      const pr = p.getBoundingClientRect();
      const right = ur.left + parseFloat(cx);
      const top = ur.top + parseFloat(u.style.getPropertyValue('--f-cy'));
      const h = parseFloat(u.style.getPropertyValue('--f-ch'));
      const last = stops[stops.length - 1];
      const solid = pr.left + Number(last[1]);
      for (const g0 of glyphs.get(p)!) {
        const g = new DOMRect(g0.left + pr.left, g0.top + pr.top, g0.width, g0.height);
        const onLine = g.top < top + h - 1 && g.bottom > top + 1;
        const overlap = Math.min(right, g.right) - Math.max(right - 1.5, g.left);
        if (onLine && overlap > 0.25 && g.right > solid + 0.5)
          log.bad.push(`caret ${right.toFixed(1)} over glyph ${g.left.toFixed(1)}–${g.right.toFixed(1)}, solid to ${solid.toFixed(1)}`);
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const wp = (page: Page) => page.evaluate(() => (window as unknown as { __wp: PaceLog }).__wp);
const beatOf = (page: Page, sec: string) => page.locator(`[data-sec=${sec}]`).getAttribute('data-beat');

async function open(page: Page, path: string) {
  await page.addInitScript(compLog);
  await page.addInitScript(logPace);
  await page.goto(path);
  await engineOn(page);
  await hydrated(page);
  await page.waitForTimeout(600);
}

/** Real input to just above `sec`: its rule `gap` px below the plate's top edge A, then 700 ms with no input. */
async function approach(page: Page, sec: string, gap: number) {
  await pointAtPage(page);
  for (let i = 0; i < 300; i++) {
    const d = await page.evaluate(
      ([s, g]) => {
        const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
        return document.querySelector(`[data-sec=${s}] [data-rule]`)!.getBoundingClientRect().top - A - Number(g);
      },
      [sec, gap] as const,
    );
    if (d <= 0) break;
    // Steps under a big move (.25 H, §7.4.4.2), which would write what is on screen, and slow at the end.
    await page.mouse.wheel(0, Math.min(Math.round(d), d > 60 ? 150 : 10));
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(700);
}

test.describe('wow pacing', () => {
  test.setTimeout(120_000);

  for (const speed of [300, 600]) {
    test(`the catch-up line: nothing stays pending above mid-screen at ${speed} px/s @d1440`, async ({ page }) => {
      await open(page, '/#experience');
      await steady(page, speed, async (p) => (await beatOf(p, 'writing')) === 'done', { timeoutMs: 25_000 });
      const l = await wp(page);
      expect(l.frames).toBeGreaterThan(30);
      expect(l.late, 'units still pending above the catch-up line').toEqual([]);
    });
  }

  test('the catch-up switch off leaves units pending above mid-screen at 600 px/s (the switch works) @d1440', async ({ page }) => {
    await open(page, '/?catch=0#experience');
    await steady(page, 600, async (p) => (await beatOf(p, 'writing')) === 'done', { timeoutMs: 25_000 });
    expect((await wp(page)).late.length).toBeGreaterThan(0);
  });

  // Concern 1 (owner's dial): at ≥ 500 px/s the catch-up line can cut a question's flight. `?catchflight=0` lets the
  // flight land first; the default keeps the cut. A flight that lands takes its 500 ms (380 ms when the bubble is below).
  for (const [q, lands] of [
    ['?catchflight=0', true],
    ['', false],
  ] as const) {
    test(`the flight ${lands ? 'lands before the catch-up line writes it' : 'is cut by the catch-up line'} at 600 px/s${q ? ` (${q})` : ''} @d1440`, async ({
      page,
    }) => {
      await open(page, `/${q}#experience`);
      await steady(page, 600, async (p) => (await beatOf(p, 'writing')) === 'done', { timeoutMs: 25_000 });
      const ev = (await wp(page)).ev;
      // Awards only: a later section taking the plate (§7.4.4.3) also writes the section above it, which this switch
      // leaves alone; Awards' long card keeps Before's rule far from the plate during Awards' flight.
      const flights = ['awards']
        .map((sec) => {
          const f = ev.find((e) => e.sec === sec && e.what === 'beat:flight');
          const w = ev.find((e) => e.sec === sec && e.what === 'q:written');
          return f && w ? Math.round(w.t - f.t) : null;
        })
        .filter((x): x is number => x !== null);
      expect(flights.length, 'flights seen').toBeGreaterThan(0);
      if (lands) expect(Math.min(...flights), `flight times ${flights.join(', ')} ms`).toBeGreaterThanOrEqual(360);
      else expect(Math.min(...flights), `flight times ${flights.join(', ')} ms`).toBeLessThan(360);
    });
  }

  for (const q of ['', '?edge=0'] as const)
    test(`the caret never sits over a partly faded letter, scrolling and stopped${q ? ` (${q})` : ''} @d1440`, async ({ page }) => {
      await page.addInitScript(logCaret);
      await open(page, `/${q}#experience`);
      await approach(page, 'awards', 120);
      // Scrolling (the scroll-linked edge) through Awards' answer, then stopped in Before's (the timed edge).
      await steady(page, 150, async (p) => (await beatOf(p, 'awards')) === 'done', { timeoutMs: 40_000 });
      await steady(page, 150, async (p) => (await beatOf(p, 'before')) === 'stream', { timeoutMs: 40_000 });
      // Its answer streams out at the timed pace (the cards under it wait for the next scroll).
      await expect
        .poll(() => page.locator('[data-sec=before] [data-u=p]').first().getAttribute('data-b'), { timeout: 10_000 })
        .toBe('written');
      const log = await page.evaluate(() => (window as unknown as { __caret: { frames: number; bad: string[] } }).__caret);
      expect(log.frames, 'frames sampled with the edge on screen').toBeGreaterThan(20);
      expect(log.bad.slice(0, 5), `${log.bad.length} of ${log.frames} frames`).toEqual([]);
    });

  test('the short chain: Awards shows its agent line final at SEND and its heading rises during the flight @d1440', async ({ page }) => {
    await open(page, '/#experience');
    await approach(page, 'awards', 120);
    await steady(page, 150, async (p) => (await beatOf(p, 'awards')) === 'done', { timeoutMs: 40_000 });
    const ev = (await wp(page)).ev.filter((e) => e.sec === 'awards');
    const at = (what: string) => ev.find((e) => e.what === what)?.t ?? Infinity;
    const phases = ev.filter((e) => e.what.startsWith('phase:')).map((e) => e.what);
    expect(phases, 'no route or work phase on a scripted section after the first').not.toContain('phase:route');
    expect(phases).not.toContain('phase:work');
    expect(at('agent:written'), 'the agent line is final by the flight').toBeLessThanOrEqual(at('beat:flight'));
    expect(at('agent:written'), 'and not before SEND').toBeGreaterThanOrEqual(at('beat:send'));
    expect(
      ev.some((e) => e.what === 'hword:flight'),
      'the heading rose during the flight',
    ).toBe(true);
    expect(ev.map((e) => e.what)).not.toContain('beat:agent');
  });

  test('the full chain stays on Projects and comes back on Awards with ?chain=0 @d1440', async ({ page }) => {
    await open(page, '/');
    const d = drive(page);
    for (let i = 0; i < 120 && (await beatOf(page, 'projects')) !== 'stream' && (await beatOf(page, 'projects')) !== 'done'; i++) {
      await d.scroll(24, 400);
      await page.waitForTimeout(40);
    }
    await expect
      .poll(async () => (await wp(page)).ev.filter((e) => e.sec === 'projects').map((e) => e.what), { timeout: 10_000 })
      .toEqual(expect.arrayContaining(['phase:route', 'phase:work', 'beat:agent', 'beat:heading']));
    await page.goto('/?chain=0#experience');
    await engineOn(page);
    await page.waitForTimeout(600);
    await approach(page, 'awards', 120);
    await steady(page, 150, async (p) => (await beatOf(p, 'awards')) === 'done', { timeoutMs: 40_000 });
    const ev = (await wp(page)).ev.filter((e) => e.sec === 'awards').map((e) => e.what);
    expect(ev).toEqual(expect.arrayContaining(['phase:route', 'phase:work', 'beat:agent', 'beat:heading']));
  });

  test('a typed question keeps the route and work phases @d1440', async ({ page }) => {
    await page.goto('/#projects');
    await engineOn(page);
    await hydrated(page);
    await settled(page);
    await scrollToBand(page, page.getByTestId('panel-handoff'));
    await settled(page);
    await page.evaluate(() => {
      const seen: string[] = ((window as unknown as { __ph: string[] }).__ph = []);
      // The turn's agent line arrives already in its route phase, then changes: read it on every mutation.
      new MutationObserver(() => {
        const v = document.querySelector('[data-ask-slot] details.agent')?.getAttribute('data-phase');
        if (v && seen.at(-1) !== v) seen.push(v);
      }).observe(document.body, { attributes: true, childList: true, subtree: true });
    });
    const field = page.getByTestId('ask-field');
    await field.click();
    await field.fill('tell me about crewmate');
    await field.press('Enter');
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __ph: string[] }).__ph), { timeout: 10_000 })
      .toEqual(expect.arrayContaining(['route', 'work']));
  });

  for (const [q, end] of [
    ['', 0.6],
    // The catch-up line (.5 H) would cut a stream that runs on to .40 H: off for the old band's check.
    ['?stream=40&catch=0', 0.4],
  ] as const) {
    test(`the answer's stream ends by ${end} H on a slow scroll${q ? ` (${q})` : ''} @d1440`, async ({ page }) => {
      await open(page, `/${q}#experience`);
      // Awards: nothing below it reaches the plate before its answer ends (Before's answer is cut by Writing's claim).
      await approach(page, 'awards', 120);
      await steady(page, 150, async (p) => (await beatOf(p, 'awards')) === 'done', { timeoutMs: 40_000 });
      const ev = (await wp(page)).ev.filter((e) => e.sec === 'awards');
      // The stream is over when the answer is written: its last letter is in (with the letter flow, the edge has also
      // run past it), 60 ms before.
      const played = ev.some((e) => e.what === 'p:playing');
      const last = ev.find((e) => e.what === 'p:written');
      expect(played && last, `the stream played (${ev.map((e) => e.what).join(' ')})`).toBeTruthy();
      // Within 40 px of the line (one frame's travel and the flow's 120 ms closing on the scroll's position).
      expect(Math.abs(last!.top! - end * 900), `the stream ended with the answer's top at ${last!.top}`).toBeLessThan(40);
    });
  }

  test('S3: a reader stopped with the bubble behind the composer sees the question wait typed, then send in view @d1440', async ({
    page,
  }) => {
    await open(page, '/#experience');
    // The Awards rule just past the plate's top edge (p > 0), its bubble still wholly behind the composer (its top under the
    // band's bottom, A − 8: S3 waits only then, since 2026-12-03; the bubble sits ~25 px under the rule).
    await approach(page, 'awards', -10);
    // U109: the work log's footer may open on the way (its 64 px row sits in the band where the 132 px card did not); its
    // open moves the rule up past the staged point, so the reader steps back to it once the open has settled.
    const over = await page.evaluate(
      () => document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top - 10 - document.querySelector('[data-sec=awards] [data-rule]')!.getBoundingClientRect().top,
    );
    if (over > 4) {
      await page.mouse.wheel(0, -Math.round(over));
      await page.waitForTimeout(700);
    }
    const geo = () =>
      page.evaluate(() => {
        const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
        const q = document.querySelector('[data-sec=awards] [data-u=q]')!.getBoundingClientRect();
        const h = document.querySelector('[data-sec=awards] [data-u=h]')!.getBoundingClientRect();
        return {
          A,
          qH: q.height,
          hH: h.height,
          qTop: q.top,
          qBottom: q.bottom,
          hBottom: h.bottom,
          beat: document.querySelector('[data-sec=awards]')!.getAttribute('data-beat'),
          line: document.querySelector('[data-testid=beat-line]')!.textContent ?? '',
          q: document.querySelector('[data-sec=awards] [data-u=q]')!.textContent!.trim(),
        };
      });
    const g0 = await geo();
    expect(g0.qTop, 'the bubble starts wholly behind the composer').toBeGreaterThanOrEqual(g0.A - 8);
    // The reader stays stopped for 4 s: the question types out and waits; it never sends into the hidden slot.
    await page.waitForTimeout(4000);
    const g1 = await geo();
    expect(g1.beat, 'held at typing while the bubble is hidden').toBe('typing');
    expect(g1.line, 'the question waits typed in the bar').toBe(g1.q);
    // The reader scrolls on: the flight starts with the bubble in view, and the heading rises in view.
    await steady(page, 130, async (p) => (await beatOf(p, 'awards')) === 'done', { timeoutMs: 30_000 });
    const ev = (await wp(page)).ev.filter((e) => e.sec === 'awards');
    const qw = ev.find((e) => e.what === 'q:playing');
    expect(qw, 'the flight played').toBeTruthy();
    expect(qw!.top!, 'the bubble was in view at the flight').toBeLessThanOrEqual(g0.A - 8 + 8);
    const hw = ev.find((e) => e.what === 'h:playing');
    expect(hw, 'the heading rose').toBeTruthy();
    expect(hw!.top!, 'the heading was in view as it rose').toBeLessThanOrEqual(g0.A - 8 + 8);
  });

  test("S3 off: the stopped reader's question sends into the hidden slot (the switch works) @d1440", async ({ page }) => {
    await open(page, '/?s3=0#experience');
    await approach(page, 'awards', -30);
    await page.waitForTimeout(4000);
    expect(await beatOf(page, 'awards')).not.toBe('typing');
  });
});

// CP44c C1: the letter flow's CSS (a transparent mask until the engine's first edge, the edge caret) applied to every
// playing answer paragraph, so the intro's paragraphs, written by the hero's exit (hp .30 → .85, §7.2) and never a
// stream job, stayed invisible while they wrote and drew a stray caret at their top-left.
test('the intro writes visibly while the hero exits: its shown words ink, no mask, no edge caret (CP44c C1) @d1440', async ({ page }) => {
  await page.goto('/');
  await engineOn(page);
  await hydrated(page);
  await pointAtPage(page);
  const hpNow = () => page.getByTestId('hero').evaluate((el) => Number(getComputedStyle(el).getPropertyValue('--hp') || 0));
  // Small wheel steps until hp is past .6 (the column is in by then) and an intro paragraph is mid-write.
  let mid: { mask: string; after: string; box: { x: number; y: number; width: number; height: number } } | null = null;
  for (let i = 0; i < 120 && !mid; i++) {
    await page.mouse.wheel(0, 20);
    await page.waitForTimeout(30);
    if ((await hpNow()) < 0.6) continue;
    mid = await page.evaluate(() => {
      const u = document.querySelector<HTMLElement>('[data-sec=intro] [data-u=p][data-b=playing]');
      const on = u?.querySelectorAll<HTMLElement>('[data-w][data-on]');
      if (!u || !on?.length) return null;
      const r = on[0].getBoundingClientRect();
      return {
        mask: getComputedStyle(u.querySelector('p') ?? u).maskImage,
        after: getComputedStyle(u, '::after').content,
        box: { x: r.x, y: r.y, width: r.width, height: r.height },
      };
    });
  }
  expect(mid, 'an intro paragraph mid-write was reached').toBeTruthy();
  expect(mid!.mask, 'no flow mask on the intro').toBe('none');
  expect(mid!.after, 'no edge caret on the intro unit').toBe('none');
  // Its first shown word has ink.
  const png = await page.screenshot({ clip: mid!.box });
  const img = decode(png);
  let ink = 0;
  for (let i = 0; i < img.data.length; i += 4) if (luma(img.data, i) < 140) ink++;
  expect(ink, 'the first shown word draws').toBeGreaterThan(10);
});

// U101 (owner, Dec 7; §7.4.4 invariant 6): "on phones, a typing line that is less than half visible above the ask bar when
// its turn comes appears already written; the lines you can see still type." The lane's WebKit iPhone run had 10 of 30
// units start with under half of them above the composer (0.08–0.40), three written still mostly hidden. A reader
// swiping 300 px with 1.5 s rests to the end of Home: every unit that starts to play does so at least half above the
// composer's top, and lines still play on the way.
test('on a phone a unit mostly behind the composer when its turn comes is written, never played (U101) @t390', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await engineOn(page);
  await hydrated(page);
  type Start = { u: string; seen: number; top: number; bot: number; A: number };
  await page.evaluate(() => {
    const w = window as unknown as { __u101: Start[] };
    const starts: Start[] = (w.__u101 = []);
    new MutationObserver((ms) => {
      for (const m of ms) {
        const e = m.target as HTMLElement;
        if (e.getAttribute('data-b') !== 'playing' || m.oldValue === 'playing') continue;
        const r = e.getBoundingClientRect();
        const A = document.querySelector('[data-testid=composer]')!.getBoundingClientRect().top;
        const seen = Math.max(0, Math.min(r.bottom, A) - Math.max(r.top, 0)) / Math.max(1, r.height);
        const sec = e.closest<HTMLElement>('[data-sec]')?.dataset.sec;
        const u = `${sec}:${e.dataset.art ?? e.dataset.u}`;
        starts.push({ u, seen: Math.round(seen * 100) / 100, top: Math.round(r.top), bot: Math.round(r.bottom), A: Math.round(A) });
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-b'], attributeOldValue: true });
  });
  let last = -1;
  for (let i = 0, same = 0; i < 50 && same < 3; i++) {
    await touchFlick(page, { dy: 300, pxPerS: 600, momentum: false });
    await page.waitForTimeout(1500);
    const y = await page.evaluate(() => Math.round(scrollY));
    same = y === last ? same + 1 : 0;
    last = y;
  }
  const starts = await page.evaluate(() => (window as unknown as { __u101: Start[] }).__u101);
  // The intro plays on its own path with the hero's exit (§7.2), at the top of the page.
  const played = starts.filter((s) => !s.u.startsWith('intro:'));
  const hidden = played.filter((s) => s.seen < 0.5).map((s) => `${s.u} ${s.top}..${s.bot} A ${s.A} seen ${s.seen}`);
  await record(test.info(), 'wp-pacing-u101', { starts: starts.length, played: played.length, hidden });
  expect(played.length, 'lines the reader can see still play').toBeGreaterThan(8);
  expect(hidden, 'units that started to play under half above the composer').toEqual([]);
});
