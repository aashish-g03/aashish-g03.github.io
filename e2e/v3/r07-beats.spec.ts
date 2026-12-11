import { execSync } from 'node:child_process';
import type { Page, TestInfo } from '@playwright/test';
import { test, expect } from './fixtures';
import { compLog, drive, engineOn, inputValid, netAt, pointAtPage, record, steady, touchFlick } from './lib';
import { hp } from './pixels';

/**
 * R7 (§11.3, §7.4.1, §7.4.2, §7.4.4 invariant 5): beats, slow and quick. A slow visitor (130 px/s) through Awards sees
 * the whole beat in order, and nothing above the reading position moves while the answer streams. Timing tests
 * (`@timing`): one worker, a quiet machine, and the achieved speed recorded; a drive more than 15% off is invalid.
 */

const SLOW = 130;
/** R7's quick drive (§11.3): 900 px/s, clear of the 780 px/s `quick` threshold. */
const QUICK = 900;
const PHASES = ['typing', 'send', 'flight', 'agent', 'heading', 'stream', 'done'] as const;
/**
 * The short chain (wow-pacing, §7.4.1, §7.4.8): on a scripted section after the first, the agent line is final at SEND
 * and the heading rises during the flight, so Awards goes typing → send → flight → stream → done. `?chain=0` brings
 * back the full seven phases.
 */
const SHORT = ['typing', 'send', 'flight', 'stream', 'done'] as const;

/** `a`: Awards' answer paragraph is written (its stream is over). */
type Sample = { t: number; y: number; n: number; h: number; p: number; written: boolean; a: boolean };
type Log = { beats: { v: string; t: number; y: number }[]; frames: Sample[]; mark: number };

/**
 * The page's own log, from its first script on: every change of Awards' `data-beat` (a MutationObserver), and per
 * frame the Awards heading's viewport top, section p (§7.4.2, from the section rule and the plate anchor) and whether
 * the heading is written.
 */
function logBeats() {
  const log: Log = { beats: [], frames: [], mark: 0 };
  (window as unknown as { __r7: Log }).__r7 = log;
  const start = () => {
    const sec = document.querySelector<HTMLElement>('[data-sec=awards]');
    if (!sec) return;
    new MutationObserver(() => {
      const v = sec.getAttribute('data-beat');
      if (v && log.beats.at(-1)?.v !== v) log.beats.push({ v, t: performance.now(), y: scrollY });
    }).observe(sec, { attributes: true, attributeFilter: ['data-beat'] });
    const head = sec.querySelector<HTMLElement>('h2')!;
    const unit = sec.querySelector<HTMLElement>('[data-u=h]')!;
    const answer = sec.querySelector<HTMLElement>('[data-u=p]')!;
    const rule = sec.querySelector<HTMLElement>('[data-rule]') ?? sec;
    const anchor = document.querySelector<HTMLElement>('[data-testid=plate-anchor]');
    const tick = () => {
      const A = anchor?.getBoundingClientRect().top ?? innerHeight;
      const E = Math.min(0.75 * innerHeight, A - 160);
      const p = Math.min(1, Math.max(0, (A - rule.getBoundingClientRect().top) / (A - E)));
      log.frames.push({
        t: performance.now(),
        y: scrollY,
        // The visitor's own travel: scrollY less the page's panel compensation (compLog, controller ruling Task 38).
        n: scrollY - ((window as unknown as { __comp?: number }).__comp ?? 0),
        h: head.getBoundingClientRect().top,
        p,
        written: unit.getAttribute('data-b') === 'written',
        a: answer.getAttribute('data-b') === 'written',
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}

type HeroLog = { frames: { hp: number; shown: number; len: number; line: number; qlen: number }[]; beats: string[] };

/**
 * Per frame from the first: hp (`--hp`), the intro's written count in its units (the bare heading counts 1, each answer
 * word 1; a written unit counts all of it, a playing one its shown words), and the first question's typed length in
 * the bar. Every change of Projects' `data-beat`.
 */
function logHero() {
  const log: HeroLog = { frames: [], beats: [] };
  (window as unknown as { __hx: HeroLog }).__hx = log;
  const start = () => {
    const intro = document.querySelector('[data-sec=intro]');
    const projects = document.querySelector('[data-sec=projects]');
    const hero = document.querySelector<HTMLElement>('[data-testid=hero]');
    const line = document.querySelector('[data-testid=beat-line]');
    if (!intro || !projects || !hero || !line) return;
    const qlen = projects.querySelector('[data-u=q]')!.textContent!.trim().length;
    new MutationObserver(() => {
      const v = projects.getAttribute('data-beat');
      if (v && log.beats.at(-1) !== v) log.beats.push(v);
    }).observe(projects, { attributes: true, attributeFilter: ['data-beat'] });
    const tick = () => {
      if (document.documentElement.getAttribute('data-engine') === 'on') {
        let shown = 0;
        let len = 0;
        for (const u of intro.querySelectorAll<HTMLElement>('[data-u]')) {
          if (!u.offsetHeight) continue;
          const w = u.querySelectorAll('[data-w]');
          const b = u.getAttribute('data-b');
          len += w.length || 1;
          if (b === null || b === 'written') shown += w.length || 1;
          else if (b === 'playing') shown += u.querySelectorAll('[data-w][data-on]').length;
        }
        const hp = Number(getComputedStyle(hero).getPropertyValue('--hp') || 0);
        log.frames.push({ hp, shown, len, line: (line.textContent ?? '').length, qlen });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}

const beat = (page: Page) => page.locator('[data-sec=awards]').evaluate((el) => el.getAttribute('data-beat'));
const log = (page: Page) => page.evaluate(() => (window as unknown as { __r7: Log }).__r7);

/** The power state the run was taken on (§11.2): timing results count only on a quiet machine. */
function power(): string {
  try {
    const batt = execSync('pmset -g batt', { encoding: 'utf8' }).split('\n')[0].trim();
    const lpm = /lowpowermode\s+(\d)/.exec(execSync('pmset -g', { encoding: 'utf8' }))?.[1] ?? '?';
    return `${batt}; lowpowermode ${lpm}`;
  } catch {
    return 'unknown';
  }
}

/**
 * A constant-speed visitor scroll for this project: the wheel on mouse projects (`steady`), and on touch projects a chain
 * of real touch gestures (`touchFlick`, no momentum), checking `until` between gestures. Each gesture costs about 250 ms
 * of its own start-up, so it covers the distance owed since the start plus a quarter second ahead, at 1.5 × the asked
 * speed (195 px/s for 130: well under `quick`); the mean, which the drive is judged by, is the asked speed.
 */
async function slow(page: Page, pxPerS: number, until: (p: Page) => Promise<boolean>, timeoutMs = 90_000) {
  if (!test.info().project.use.hasTouch) return steady(page, pxPerS, until, { timeoutMs });
  const at = () => page.evaluate(netAt);
  const start = await at();
  const t0 = Date.now();
  let reached = false;
  while (Date.now() - t0 < timeoutMs) {
    if (await until(page)) {
      reached = true;
      break;
    }
    const cur = await at();
    const owed = (pxPerS * (cur.t - start.t)) / 1000 - (cur.n - start.n);
    await touchFlick(page, { dy: Math.max(12, Math.round(owed + pxPerS / 4)), pxPerS: Math.round(pxPerS * 1.5), momentum: false });
  }
  const end = await at();
  const secs = (end.t - start.t) / 1000;
  return { achieved: secs > 0 ? (end.n - start.n) / secs : 0, gross: secs > 0 ? (end.y - start.y) / secs : 0, reached, sent: 0, travel: 0 };
}

/** Real input to just above Awards: its rule ends 1.5 × the band span (A − E) below A, then 700 ms with no input. */
async function approach(page: Page) {
  await pointAtPage(page);
  const touch = !!test.info().project.use.hasTouch;
  for (let i = 0; i < 200; i++) {
    const gap = await page.evaluate(() => {
      const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
      const rule = document.querySelector('[data-sec=awards] [data-rule]')!.getBoundingClientRect().top;
      return rule - A - 1.5 * (A - Math.min(0.75 * innerHeight, A - 160));
    });
    if (gap <= 0) break;
    const dy = Math.min(Math.round(gap), 300);
    if (touch) await touchFlick(page, { dy, pxPerS: 1500, momentum: false });
    else await page.mouse.wheel(0, dy);
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(700);
}

/** A drive more than 15% off the speed asked for is invalid: never a product verdict. */
function driveValid(info: TestInfo, achieved: number, want: number) {
  if (Math.abs(achieved - want) / want > 0.15) throw new Error(`drive invalid: asked ${want} px/s, achieved ${achieved.toFixed(1)} px/s`);
}

async function open(page: Page, query = '') {
  await page.addInitScript(compLog);
  await page.addInitScript(logBeats);
  await page.goto(`/${query}#experience`);
  await engineOn(page);
  await expect.poll(() => beat(page)).toBe('idle');
}

test.describe('R7: beats', () => {
  test.setTimeout(120_000);

  for (const [query, phases] of [
    ['', SHORT],
    ['?chain=0', PHASES],
  ] as const)
    test(`slow (130 px/s) through Awards plays the whole beat in order${query ? ` (${query})` : ''} @d1440 @t390 @timing`, async ({
      page,
    }, info) => {
      await open(page, query);
      await approach(page);
      const drive = await slow(page, SLOW, async (p) => (await beat(p)) === 'done');
      const l = await log(page);
      const order = l.beats.map((b) => b.v);
      await record(info, 'r07-slow', {
        want: SLOW,
        achieved: Math.round(drive.achieved),
        gross: Math.round(drive.gross),
        sent: drive.sent,
        travel: Math.round(drive.travel),
        reached: drive.reached,
        order,
        power: power(),
      });
      inputValid(drive.travel, drive.sent);
      driveValid(info, drive.achieved, SLOW);
      expect(drive.reached, `Awards' beat never reached done; it went ${order.join(' → ')}`).toBe(true);
      expect(order).toEqual(expect.arrayContaining([...phases]));
      if (phases === SHORT) expect(order, 'the short chain has no agent or heading phase of its own').not.toContain('agent');
      const at = phases.map((ph) => order.indexOf(ph));
      expect(at, `the phases in order: ${order.join(' → ')}`).toEqual([...at].sort((a, b) => a - b));
      // Typing followed the scroll: the question started typing as the rule crossed A (p > 0), not before.
      const typing = l.beats.find((b) => b.v === 'typing')!;
      const before = l.frames.filter((f) => f.t < typing.t).at(-1);
      expect(before?.p ?? 0, 'typing started with the section rule at the plate edge').toBeLessThan(0.35);
    });

  test('no drift while the answer streams @d1440 @t390 @timing', async ({ page }, info) => {
    await open(page);
    await approach(page);
    const drive = await slow(page, SLOW, async (p) => ['stream', 'done'].includes((await beat(p)) ?? ''));
    inputValid(drive.travel, drive.sent);
    driveValid(info, drive.achieved, SLOW);
    // The pause: input already sent has landed (two frames), then the reading position is the heading's top from here.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.evaluate(() => ((window as unknown as { __r7: Log }).__r7.mark = performance.now()));
    const paused = await beat(page);
    // Until the answer has streamed out (wow-pacing: with the short chain the stream starts ~1 s of scroll earlier, so the
    // Awards card under it can still be behind the composer at the pause; the section is `done` only once the reader
    // scrolls it into the band, which this paused drive never does).
    const answer = () => page.locator('[data-sec=awards] [data-u=p]').first().getAttribute('data-b');
    await expect.poll(answer, { timeout: 15_000 }).toBe('written');
    const l = await log(page);
    const stream = l.beats.find((b) => b.v === 'stream')!;
    const done = l.frames.find((f) => f.t >= stream.t && f.a)!;
    const fromStream = l.frames.filter((f) => f.t >= stream.t && f.t <= done.t);
    const fromPause = l.frames.filter((f) => f.t >= l.mark && f.t <= done.t);
    const spread = (s: Sample[]) => (s.length ? Math.max(...s.map((f) => f.h)) - Math.min(...s.map((f) => f.h)) : 0);
    const docSpread = (s: Sample[]) => (s.length ? Math.max(...s.map((f) => f.h + f.y)) - Math.min(...s.map((f) => f.h + f.y)) : 0);
    await record(info, 'r07-drift', {
      want: SLOW,
      achieved: Math.round(drive.achieved),
      gross: Math.round(drive.gross),
      sent: drive.sent,
      travel: Math.round(drive.travel),
      pausedAt: paused,
      lagPx: Math.round((fromPause[0]?.y ?? 0) - stream.y),
      driftFromPause: +spread(fromPause).toFixed(2),
      driftFromStream: +spread(fromStream).toFixed(2),
      layoutDrift: +docSpread(fromStream).toFixed(2),
      streamMs: Math.round(done.t - stream.t),
      power: power(),
    });
    expect(paused, 'the drive paused during the stream').toBe('stream');
    expect(fromPause.length).toBeGreaterThan(2);
    expect(spread(fromPause), 'the Awards heading moved while the answer streamed').toBeLessThan(2);
    // And nothing above it changed size at any point of the stream (its document top, the visitor's own scroll removed).
    expect(docSpread(fromStream), 'layout above the Awards heading moved while the answer streamed').toBeLessThan(2);
    // Then the visitor resumes: the next beat still plays (Before Leena starts typing).
    const next = () => page.locator('[data-sec=before]').evaluate((el) => el.getAttribute('data-beat'));
    const resumed = await slow(page, SLOW, async (p) => !['idle', null].includes(await next()), 30_000);
    expect(resumed.reached, 'the next beat started once the visitor scrolled again').toBe(true);
  });

  test('quick (900 px/s) through Awards: the heading is written within one frame of p ≥ 1 @d1440 @t390 @timing', async ({ page }, info) => {
    await open(page);
    await approach(page);
    const mark = await page.evaluate(() => performance.now());
    const pAt1 = (p: Page) => page.evaluate(() => ((window as unknown as { __r7: Log }).__r7.frames.at(-1)?.p ?? 0) >= 1);
    if (!test.info().project.use.hasTouch) {
      // The wheel at a constant 900 px/s until Awards' p reaches 1 (two frames more are logged after the last step).
      const d = await steady(page, QUICK, pAt1, { timeoutMs: 20_000 });
      inputValid(d.travel, d.sent);
      expect(d.reached, 'the drive never took Awards to p = 1').toBe(true);
    } else {
      // One uninterrupted touch gesture at 900 px/s from here to past p = 1: chained gestures leave start-up gaps the
      // speed window would straddle.
      const dist = await page.evaluate(() => {
        const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
        const rule = document.querySelector('[data-sec=awards] [data-rule]')!.getBoundingClientRect().top;
        return Math.round(rule - Math.min(0.75 * innerHeight, A - 160) + 80);
      });
      await touchFlick(page, { dy: dist, pxPerS: QUICK, momentum: false });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    // The achieved speed is the page's own: from the frame before the first move to the last moving frame.
    const frames = (await log(page)).frames.filter((f) => f.t >= mark);
    const moving = frames.filter((f, k) => k > 0 && f.y !== frames[k - 1].y);
    const a = frames[frames.indexOf(moving[0]) - 1] ?? moving[0];
    const b = moving.at(-1)!;
    // Net of the page's panel compensation (controller ruling, Task 38); gross kept for the record.
    const achieved = ((b.n - a.n) * 1000) / Math.max(1, b.t - a.t);
    const gross = ((b.y - a.y) * 1000) / Math.max(1, b.t - a.t);
    const i = frames.findIndex((f) => f.p >= 1);
    // The page logs each frame before the engine's write in that frame, so the engine's write at p ≥ 1 shows a frame later.
    // Within one frame of p ≥ 1 (§11.3 R7), and never before it: a head written early by a broadened pass fails (CP7 M4).
    const ok = i >= 0 && (frames[i].written || !!frames[i + 1]?.written) && frames.findIndex((f) => f.written) >= i - 1;
    await record(info, 'r07-quick', {
      want: QUICK,
      achieved: Math.round(achieved),
      gross: Math.round(gross),
      atP1: i,
      writtenAt: frames.findIndex((f) => f.written),
      power: power(),
    });
    driveValid(info, achieved, QUICK);
    expect(i, 'Awards never reached p = 1').toBeGreaterThanOrEqual(0);
    expect(
      ok,
      `the heading was not written within one frame of p ≥ 1 (written from frame ${frames.findIndex((f) => f.written)}, p ≥ 1 at ${i})`,
    ).toBe(true);
  });

  // The owner's report: after a fast scroll down Home, About stopped mid-sentence with the caret showing and the sections
  // below blank. It was the queue's backlog (one timed beat takes 3–4 s, played one at a time; skipping is Task 33b), and
  // it finished on its own. This guards the real failure: once the visitor stops, playback always drains. Nothing stays
  // playing, no caret remains, the plate is clean, and no unit above the plate is left pending.
  test('a fast scroll that stops never leaves a beat stalled @d1440 @t390 @timing', async ({ page }, info) => {
    test.setTimeout(90_000);
    await page.goto('/');
    await engineOn(page);
    await pointAtPage(page);
    const touch = !!test.info().project.use.hasTouch;
    /** About's rule above the reading position E (§7.4.2: min(.75 H, A − 160)). */
    const past = () =>
      page.evaluate(() => {
        const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
        const E = Math.min(0.75 * innerHeight, A - 160);
        return document.querySelector('[data-sec=about] [data-rule]')!.getBoundingClientRect().top < E;
      });
    // Real input at about 1500 px/s from the top down past About: wheel bursts on mouse, touch flicks on touch.
    const t0 = Date.now();
    const y0 = await page.evaluate(() => scrollY);
    let reached = false;
    while (Date.now() - t0 < 30_000) {
      if (touch) await touchFlick(page, { dy: 450, pxPerS: 1500, momentum: false });
      else
        for (let i = 0; i < 6; i++) {
          await page.mouse.wheel(0, 50);
          await page.waitForTimeout(33);
        }
      if (await past()) {
        reached = true;
        break;
      }
    }
    const achieved = ((await page.evaluate(() => scrollY)) - y0) / ((Date.now() - t0) / 1000);
    expect(reached, 'the drive never took About above the reading position').toBe(true);
    const state = () =>
      page.evaluate(() => {
        const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
        const c = document.querySelector('[data-testid=composer]')!;
        const open = [...document.querySelectorAll<HTMLElement>('[data-u]')]
          .filter((u) => {
            const b = u.getAttribute('data-b');
            const r = u.getBoundingClientRect();
            return b === 'playing' || (b === 'pending' && r.height > 0 && r.top < A - 8 && r.bottom > 0);
          })
          .map((u) => `${u.closest<HTMLElement>('[data-sec]')!.dataset.sec}/${u.dataset.u}:${u.getAttribute('data-b')}`);
        return {
          open,
          carets: document.querySelectorAll('[data-b-cur]').length,
          plate: {
            typing: c.hasAttribute('data-typing'),
            fly: c.hasAttribute('data-fly'),
            line: document.querySelector('[data-testid=beat-line]')!.textContent,
            lit: !!document.querySelector('[data-testid=knob].lit, [data-testid=knob].press'),
          },
        };
      });
    const clean = { open: [], carets: 0, plate: { typing: false, fly: false, line: '', lit: false } };
    const stop = Date.now();
    // At the stop, one frame on: no unit of any section above the plate's owner (the last section with p > 0, §7.4.4.3)
    // is left to play: the beats above the reading position are written at once, never queued (owner, ledger :436).
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    const above = await page.evaluate(() => {
      const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
      const E = Math.min(0.75 * innerHeight, A - 160);
      const secs = [...document.querySelectorAll<HTMLElement>('[data-sec]')];
      const p = (s: HTMLElement) => (A - (s.querySelector('[data-rule]') ?? s).getBoundingClientRect().top) / (A - E);
      const owner = secs.map(p).reduce((o, v, i) => (v > 0 ? i : o), -1);
      return secs
        .slice(0, Math.max(0, owner))
        .flatMap((s) => [...s.querySelectorAll<HTMLElement>('[data-u]')].filter((u) => u.getAttribute('data-b') !== 'written'))
        .map((u) => `${u.closest<HTMLElement>('[data-sec]')!.dataset.sec}/${u.dataset.u}:${u.getAttribute('data-b')}`);
    });
    const atStop = await state();
    // The visitor stops: the backlog drains at the timed pace, within a generous ceiling (about 3–4 s per pending beat).
    await expect.poll(state, { timeout: 20_000, intervals: [250] }).toEqual(clean);
    await record(info, 'r07-fast-stop', {
      achieved: Math.round(achieved),
      atStop: atStop.open.length,
      drainMs: Date.now() - stop,
      aboveOwner: above.length,
      power: power(),
    });
    expect(above, 'units above the section owning the plate still to play at the stop').toEqual([]);
  });

  // Not timing cases: the intro and the first question follow the hero's progress (§7.2 rows .30 → .85 and .50 → 1).
  test('the intro and the first question follow the hero exit @d1440 @t390', async ({ page }) => {
    await page.addInitScript(logHero);
    await page.goto('/');
    await engineOn(page);
    const d = drive(page);
    const lastHp = () => page.evaluate(() => (window as unknown as { __hx: HeroLog }).__hx.frames.at(-1)?.hp ?? 0);
    // A visitor's scroll under `quick` (about 400 px/s), never stopped for 600 ms, to the end of the hero.
    for (let i = 0; i < 80 && (await lastHp()) < 0.97; i++) {
      await d.scroll(24, 400);
      await page.waitForTimeout(40);
    }
    const f = (await page.evaluate(() => (window as unknown as { __hx: HeroLog }).__hx)).frames;
    expect(f.at(-1)!.hp, 'the drive never ended the hero').toBeGreaterThanOrEqual(0.97);
    const len = f[0].len;
    const owed = (h: number) => Math.round(Math.min(1, Math.max(0, (h - 0.3) / 0.55)) * len);
    const ahead = f.filter((x) => x.hp < 0.29 && x.shown > 0);
    expect(
      ahead.map((x) => [x.hp, x.shown]),
      'intro written before hp .3',
    ).toEqual([]);
    const behind = f.filter((x) => x.hp >= 0.3 && x.shown < owed(x.hp) - 1);
    expect(
      behind.map((x) => [x.hp, x.shown, owed(x.hp)]),
      'intro behind round(p × units)',
    ).toEqual([]);
    expect(
      f.some((x) => x.hp > 0.4 && x.hp < 0.8 && x.shown > 0 && x.shown < len),
      'the intro written part way, scroll-linked',
    ).toBe(true);
    const typed = f.filter((x) => x.hp < 0.97 && x.line > 0 && x.line < x.qlen);
    expect(typed.length, 'the first question typed into the bar part way before hp 1').toBeGreaterThan(0);
    expect(f.filter((x) => x.hp < 0.5 && x.line > 0).length, 'typing before hp .5').toBe(0);
  });

  test('stopped mid-hero, the intro and the first beat finish on their own @d1440 @t390', async ({ page }) => {
    await page.addInitScript(logHero);
    await page.goto('/');
    await engineOn(page);
    const d = drive(page);
    for (let i = 0; i < 60 && (await hp(page)) < 0.62; i++) {
      await d.scroll(20, 400);
      await page.waitForTimeout(40);
    }
    const at = await hp(page);
    expect(at, 'stopped inside both windows').toBeGreaterThanOrEqual(0.55);
    expect(at).toBeLessThan(0.8);
    const projects = page.locator('[data-sec=projects]');
    const head = () =>
      projects.evaluate((s) => [...s.querySelectorAll('[data-u=q], [data-u=agent], [data-u=h]')].map((u) => u.getAttribute('data-b')));
    await expect.poll(head, { timeout: 15_000 }).toEqual(['written', 'written', 'written']);
    const l = await page.evaluate(() => (window as unknown as { __hx: HeroLog }).__hx);
    expect(l.frames.at(-1)!.shown, 'the intro finished').toBe(l.frames[0].len);
    expect(l.beats, 'the first beat played SEND and the flight').toEqual(expect.arrayContaining(['typing', 'send', 'flight']));
    expect(await hp(page), 'the hero stayed where the visitor stopped').toBeLessThan(0.8);
  });

  // Not a timing case: the snap a quick scroll arms ends with that scroll (CP7 I2 ruling: armed until IDLE, never a latch).
  test('after a quick scroll and a stop, a slower scroll keeps the snap off @d1440', async ({ page }) => {
    await page.goto('/#experience');
    await engineOn(page);
    const awards = page.locator('[data-sec=awards]');
    await expect.poll(() => awards.getAttribute('data-beat')).toBe('idle');
    // U109: with the work log's 64 px footer the landing can open it in the band, leaving Awards' rule ~430 px higher than
    // the old 132 px card did; the reader first steps back up to where the old landing left it (rule at ~1,230 px).
    const rule0 = await awards.evaluate((s) => s.querySelector('[data-rule]')!.getBoundingClientRect().top);
    if (rule0 < 1200) {
      await pointAtPage(page);
      for (let left = 1230 - rule0; left > 0; left -= 120) {
        await page.mouse.wheel(0, -Math.min(120, left));
        await page.waitForTimeout(80);
      }
      await page.waitForTimeout(1000);
    }
    // Quick (about 1,500 px/s for ~250 ms) arms the snap; then a stop longer than IDLE (600 ms).
    await steady(page, 1500, async () => false, { timeoutMs: 250 });
    await page.waitForTimeout(1200);
    const at = () =>
      awards.evaluate((s) => {
        const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
        return {
          rule: s.querySelector('[data-rule]')!.getBoundingClientRect().top,
          answer: s.querySelector('[data-u=p]')!.getAttribute('data-b'),
          beat: s.getAttribute('data-beat'),
          nextBelowA: document.querySelector('[data-sec=before] [data-rule]')!.getBoundingClientRect().top > A,
        };
      });
    expect((await at()).rule, "Awards' rule starts below the plate").toBeGreaterThan(900 * 0.75);
    // Then 600 px/s, under `quick` (780): Awards' rule passes the snap line (.30 H) while its beat plays its head.
    // Read on the frame the rule passes the line, in the page: the wheel runs on ~50 px after the slow scroll stops, and
    // a Playwright-side loop steps ~75 px under load, while the slow visitor's own stream (scroll-linked) finishes
    // Awards' short answer just past the line (U72's 32 px heading gap).
    await awards.evaluate((s) => {
      const w = window as unknown as { __cross?: Record<string, unknown> };
      // Two frames after the crossing: the engine's write for that frame (its rAF may run after this one) has landed.
      let after = -1;
      const tick = () => {
        const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
        const rule = s.querySelector('[data-rule]')!.getBoundingClientRect().top;
        if (after < 0 && rule < 0.3 * innerHeight) after = 0;
        if (after >= 0 && after++ === 2) {
          w.__cross = {
            rule,
            answer: s.querySelector('[data-u=p]')!.getAttribute('data-b'),
            beat: s.getAttribute('data-beat'),
            nextBelowA: document.querySelector('[data-sec=before] [data-rule]')!.getBoundingClientRect().top > A,
          };
        } else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const crossed = () => page.evaluate(() => (window as unknown as { __cross?: Record<string, unknown> }).__cross ?? null);
    const d = await steady(page, 600, async () => !!(await crossed()), { timeoutMs: 20_000 });
    expect(d.reached, "Awards' rule never passed the snap line").toBe(true);
    const now = (await crossed())!;
    expect(now.nextBelowA, 'the next section has not reached the plate (nothing else writes Awards)').toBe(true);
    // An armed snap would write the section through (its answer written, the beat done); a slow visitor's beat plays on.
    expect(now, 'Awards written by a snap that the stopped quick scroll left armed').not.toMatchObject({ answer: 'written', beat: 'done' });
    expect(now.answer).not.toBe('written');
  });

  // Not a timing case: whatever the speed, a beat interrupted by the hero never leaves the plate frozen (Task 32 review).
  test('scrolling back into the hero mid-beat leaves the plate clean @d1440 @t390', async ({ page }) => {
    await page.goto('/');
    await engineOn(page);
    const d = drive(page);
    const projects = () => page.locator('[data-sec=projects]').evaluate((el) => el.getAttribute('data-beat'));
    // Down through the hero until the first beat plays (typing, SEND or the flight).
    let at: string | null = null;
    // Under `quick` (about 500 px/s): a quick visitor's head is written at once at p = 1 (§7.4.3), with nothing to interrupt.
    for (let i = 0; i < 60 && !['typing', 'send', 'flight'].includes(at ?? ''); i++) {
      await d.scroll(80, 500);
      await page.waitForTimeout(120);
      at = await projects();
    }
    expect(['typing', 'send', 'flight'], `the first beat never started playing (data-beat ${at})`).toContain(at);
    // Back up into the hero at once.
    await d.scroll(-1600, 4000);
    await expect.poll(() => page.evaluate(() => scrollY < innerHeight * 0.3)).toBe(true);
    await page.waitForTimeout(300);
    const plate = await page.evaluate(() => {
      const c = document.querySelector('[data-testid=composer]')!;
      const sec = document.querySelector('[data-sec=projects]')!;
      return {
        typing: c.hasAttribute('data-typing'),
        fly: c.hasAttribute('data-fly'),
        line: document.querySelector('[data-testid=beat-line]')!.textContent,
        lit: !!document.querySelector('[data-testid=knob].lit, [data-testid=knob].press'),
        beat: sec.getAttribute('data-beat'),
        head: [...sec.querySelectorAll('[data-u=q], [data-u=agent], [data-u=h]')].map((u) => u.getAttribute('data-b')),
      };
    });
    expect(plate, `interrupted at ${at}`).toMatchObject({ typing: false, fly: false, line: '', lit: false });
    // The interrupted beat was written at once: its head is final, never half played.
    expect(plate.head).toEqual(['written', 'written', 'written']);
  });
});

/**
 * Polish 2 defect (rating 1, fable-d06): a text card (rows, awards, link rows) never shows before its own section's
 * head. Every card write is checked the moment it happens (a MutationObserver on `data-b`): the question, agent line
 * and heading above it in its section are written by then (§7.4.1: cards never wait for the stream, only the head).
 */
function logCardOrder() {
  const bad: string[] = [];
  (window as unknown as { __cards: string[] }).__cards = bad;
  const start = () => {
    const isCard = (u: HTMLElement) =>
      u.dataset.u === 'rows' || u.dataset.u === 'awards' || (u.dataset.u === 'p' && !u.querySelector('[data-w]'));
    new MutationObserver((ms) => {
      for (const m of ms) {
        const u = m.target as HTMLElement;
        if (!isCard(u) || u.getAttribute('data-b') !== 'written') continue;
        const s = u.closest<HTMLElement>('[data-sec]')!;
        const head = [...s.querySelectorAll<HTMLElement>('[data-u=q], [data-u=agent], [data-u=h]')].filter(
          (h) => h.compareDocumentPosition(u) & Node.DOCUMENT_POSITION_FOLLOWING && h.getAttribute('data-b') !== 'written',
        );
        if (head.length) bad.push(`${s.dataset.sec} ${u.dataset.u} before ${head.map((h) => h.dataset.u).join(',')}`);
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-b'] });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}

test('a slow scroll never shows a card before its own heading @d1440 @t390', async ({ page }) => {
  await page.addInitScript(logCardOrder);
  await page.goto('/');
  await engineOn(page);
  const d = drive(page);
  const done = () => page.locator('[data-sec=awards]').getAttribute('data-beat');
  // About 550 px/s, under `quick` (the rater's drive: 100 px every 180 ms), through Experience into Awards.
  for (let i = 0; i < 140 && (await done()) !== 'done'; i++) {
    await d.scroll(100, 550);
    await page.waitForTimeout(180);
  }
  expect(await done(), 'the drive reached the end of Awards').toBe('done');
  expect(await page.evaluate(() => (window as unknown as { __cards: string[] }).__cards)).toEqual([]);
});
