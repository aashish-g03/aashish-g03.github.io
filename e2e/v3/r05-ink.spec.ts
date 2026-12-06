import { execSync } from 'node:child_process';
import fs from 'node:fs';
import type { BrowserContext, Page, TestInfo } from '@playwright/test';
import { test, expect } from './fixtures';
import { capture, column, inkBlank, inkLevel, pair, poseLogger, poses, Refs, rgb, tokens, type Logged, type Paired } from './ink';
import { compLog, engineOn, inputValid, needRef, netAt, pointAtPage, record, REF, touchFlick } from './lib';
import { decode } from './pixels';

/**
 * R5 (§11.3): never a blank band. The medium scroll from the top to Contact is recorded as a screencast; each frame,
 * aligned by its own scroll offset, is compared against the fully written reference of the same position from the test
 * build (`__v3.pose`, §9.6): at most 25% of the reading column may be blank where the reference is inked (rows in runs
 * of ≥ 72 blank rows; lead ruling 2026-11-28, the mockup's measure that set the 25%), with the composer (and the section bar and strip, when shown) excluded. Two controls validate the measure first, on the test
 * build itself: the written page against its own reference (CAL ≤ 2%, §11.4), and a panel body made blank, which the
 * measure must catch. Timing tests (`@timing`): one worker, a quiet machine, the achieved speed recorded; a drive more
 * than 15% off its asked speed is invalid.
 */

/** R5's limit, CAL's, the dropped-frame budget, and the blank control's catch (Task 33a). */
const LIMIT = 0.25;
const CAL = 0.02;
const DROPS = 0.05;
const BLANK_COVER = 0.3;
/** The desktop drive: wheel events of 100 px every 70 ms (≈ 1,429 px/s), at most 400. */
const WHEEL = { dy: 100, everyMs: 70, max: 400 };
/** The touch drive: gestures of .6 H at 1,400 px/s, each once the last one's momentum has ended, at most 60. */
const FLICK = { share: 0.6, pxPerS: 1400, max: 60, stillMs: 150 };

/** The power state the run was taken on, recorded: a counted timing run is on AC only (§11.2); battery runs are indicative. */
function power(): string {
  try {
    const batt = execSync('pmset -g batt', { encoding: 'utf8' }).split('\n')[1]?.trim() ?? '';
    const lpm = /lowpowermode\s+(\d)/.exec(execSync('pmset -g', { encoding: 'utf8' }))?.[1] ?? '?';
    return `${batt}; lowpowermode ${lpm}`;
  } catch {
    return 'unknown';
  }
}

/** Contact's rule is above A: the drive's end (R5). */
const pastContact = (page: Page) =>
  page.evaluate(() => {
    const rule = document.querySelector('[data-sec=contact] [data-rule]') ?? document.querySelector('[data-sec=contact]');
    const A = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
    return !!rule && rule.getBoundingClientRect().top < A;
  });

/** `achieved` is the visitor's own speed, net of the page's panel compensation (controller ruling, Task 38); `gross` is Δ scrollY's. */
type Drive = {
  kind: 'wheel' | 'touch';
  inputs: number;
  reached: boolean;
  want: number;
  achieved: number;
  gross: number;
  /** Wheel drives: the px sent and the visitor's own travel (net of compensation), checked within 2%. */
  sent?: number;
  travel?: number;
  perGesture?: number[];
  grossPerGesture?: number[];
};

/** Wheel events of 100 px every 70 ms on a fixed schedule (timer jitter never changes the mean), until past Contact. */
async function wheelDrive(page: Page): Promise<Drive> {
  await pointAtPage(page);
  const at = () => page.evaluate(netAt);
  const start = await at();
  const t0 = Date.now();
  let n = 0;
  let reached = false;
  while (n < WHEEL.max) {
    await page.mouse.wheel(0, WHEEL.dy);
    n++;
    if (await pastContact(page)) {
      reached = true;
      break;
    }
    const wait = t0 + n * WHEEL.everyMs - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
  }
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const end = await at();
  const want = (WHEEL.dy * 1000) / WHEEL.everyMs;
  const secs = (end.t - start.t) / 1000;
  return {
    kind: 'wheel',
    inputs: n,
    reached,
    want,
    achieved: (end.n - start.n) / secs,
    gross: (end.y - start.y) / secs,
    sent: n * WHEEL.dy,
    travel: end.n - start.n,
  };
}

/** The scroll events of the driven page, from its first script on (each gesture's own speed comes from them). */
function scrollLog() {
  // [time, scrollY, the visitor's own travel]: compLog (installed first) books compensation in its capture listener.
  const s: [number, number, number][] = [];
  (window as unknown as { __r5s: [number, number, number][] }).__r5s = s;
  addEventListener('scroll', (e) => s.push([e.timeStamp, scrollY, scrollY - ((window as unknown as { __comp?: number }).__comp ?? 0)]), {
    passive: true,
  });
}

/**
 * Touch gestures of .6 H at 1,400 px/s, each once scrollY has been still for 150 ms (the last one's momentum ended),
 * until past Contact. Each gesture's speed is its own scroll events' distance over their time, momentum excluded (only
 * the events within the gesture's asked distance).
 */
async function touchDrive(page: Page): Promise<Drive> {
  const H = page.viewportSize()!.height;
  const dy = Math.round(FLICK.share * H);
  const per: number[] = [];
  const gross: number[] = [];
  let n = 0;
  let reached = false;
  const still = () =>
    page.evaluate(
      (ms) =>
        new Promise<void>((resolve) => {
          let y = scrollY;
          let since = performance.now();
          const tick = () => {
            if (scrollY !== y) {
              y = scrollY;
              since = performance.now();
            }
            if (performance.now() - since >= ms) resolve();
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
      FLICK.stillMs,
    );
  while (n < FLICK.max) {
    const from = await page.evaluate(() => (window as unknown as { __r5s: unknown[] }).__r5s.length);
    await touchFlick(page, { dy, pxPerS: FLICK.pxPerS, momentum: true });
    n++;
    await still();
    const ev = await page.evaluate((from) => (window as unknown as { __r5s: [number, number, number][] }).__r5s.slice(from), from);
    // The visitor's own travel (net of compensation) within the gesture's asked distance; gross kept for the record.
    const own = ev.filter(([, , y]) => y - ev[0][2] <= dy);
    if (own.length > 2) {
      const ms = own.at(-1)![0] - own[0][0];
      per.push(((own.at(-1)![2] - own[0][2]) * 1000) / ms);
      gross.push(((own.at(-1)![1] - own[0][1]) * 1000) / ms);
    }
    if (await pastContact(page)) {
      reached = true;
      break;
    }
  }
  const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
  return {
    kind: 'touch',
    inputs: n,
    reached,
    want: FLICK.pxPerS,
    achieved: mean(per),
    gross: mean(gross),
    perGesture: per.map(Math.round),
    grossPerGesture: gross.map(Math.round),
  };
}

const driveFor = (info: TestInfo) => (info.project.use.hasTouch ? touchDrive : wheelDrive);

/** A drive more than 15% off its asked speed is invalid: never a product verdict. */
function driveValid(d: Drive) {
  if (d.sent !== undefined && d.travel !== undefined) inputValid(d.travel, d.sent);
  const off = Math.abs(d.achieved - d.want) / d.want;
  const bad = d.perGesture?.filter((v) => Math.abs(v - d.want) / d.want > 0.15) ?? [];
  if (off > 0.15 || bad.length)
    throw new Error(
      `drive invalid: asked ${d.want} px/s, achieved ${d.achieved.toFixed(0)}${bad.length ? ` (gestures ${bad.join(', ')})` : ''}`,
    );
}

type Row = {
  y: number;
  t: number;
  blank: number;
  pixels: number;
  ink: number;
  hp: number;
  cover: number;
  expect: number;
  bodyRows: number;
  frameInkInBody: number;
};

/**
 * The pipeline: the drive under a screencast, frames paired with the page's poses, each judged against its reference.
 * Frames with hp < 1 are the hero exit (Task 33a ruling 4): counted and recorded apart, never judged by R5.
 */
async function measure(info: TestInfo, page: Page, refs: Refs, drive: (p: Page) => Promise<Drive>) {
  let d!: Drive;
  const frames = await capture(page, async () => {
    d = await drive(page);
  });
  const log = await poses(page);
  const { paired, dropped, misses } = pair(frames, log);
  const t = await tokens(page);
  const level = inkLevel(t.bg, t.ink);
  const bg = rgb(t.bg);
  const rows: Row[] = [];
  const hero: { y: number; t: number; hp: number }[] = [];
  let worst: { blank: number; p: Paired } | null = null;
  let clamped = 0;
  for (const p of paired) {
    if (p.pose.hp < 1) {
      hero.push({ y: Math.round(p.frame.y), t: Math.round(p.frame.t), hp: +p.pose.hp.toFixed(3) });
      continue;
    }
    const ref = await refs.get(p.pose, p.frame.y);
    if (Math.abs(ref.at - p.frame.y) > 1) clamped++;
    const img = { ...decode(p.frame.png), px: 1 / p.frame.scale };
    const col = column(p.pose);
    const r = inkBlank(img, ref, col, p.pose.ex, level, bg);
    const pr = p.pose.probe;
    const cover = pr
      ? (Math.max(0, Math.min(pr.x + pr.width, col.x + col.width) - Math.max(pr.x, col.x)) *
          Math.max(0, Math.min(pr.y + pr.height, col.y + col.height) - Math.max(pr.y, col.y))) /
        Math.max(1, col.width * col.height)
      : 0;
    // The blank control's discriminating check: rows inked in the reference inside the probe (the blanked body), over the
    // column's rows — what a correct row measure reads when the body is all that is missing.
    let expect_ = 0;
    let bodyRows = 0;
    let frameInkInBody = 0;
    if (pr) {
      const n = r.refRows.length;
      for (let i = 0; i < n; i++) {
        const y = r.y0 + i;
        if (!r.skip[i] && y >= pr.y && y < pr.y + pr.height) {
          bodyRows++;
          expect_ += r.refRows[i];
          frameInkInBody += r.frameRows[i];
        }
      }
      expect_ = r.counted ? expect_ / r.counted : 0;
    }
    const row = {
      y: Math.round(p.frame.y),
      t: Math.round(p.frame.t),
      blank: +r.blank.toFixed(4),
      pixels: +r.pixels.toFixed(4),
      ink: r.ink,
      hp: +p.pose.hp.toFixed(3),
      cover: +cover.toFixed(3),
      expect: +expect_.toFixed(4),
      bodyRows,
      frameInkInBody,
    };
    rows.push(row);
    // R5_DUMP=1 keeps every frame over the limit and its reference, for diagnosis.
    if (process.env.R5_DUMP && r.blank > LIMIT) {
      fs.writeFileSync(info.outputPath(`over-${row.y}-${row.t}-frame.png`), p.frame.png);
      fs.writeFileSync(info.outputPath(`over-${row.y}-${row.t}-ref.png`), ref.png);
    }
    if (!worst || r.blank > worst.blank) worst = { blank: r.blank, p };
  }
  // The worst frame and its reference, for a reader of a failure.
  if (worst) {
    const ref = (await refs.get(worst.p.pose, worst.p.frame.y)).png;
    for (const [name, body] of [
      ['worst-frame.png', worst.p.frame.png],
      ['worst-ref.png', ref],
    ] as const) {
      fs.writeFileSync(info.outputPath(name), body);
      await info.attach(name, { path: info.outputPath(name), contentType: 'image/png' });
    }
  }
  const max = rows.reduce((a, r) => Math.max(a, r.blank), 0);
  return { d, frames: frames.length, dropped, misses, rows, hero, max, clamped, worstY: worst ? Math.round(worst.p.frame.y) : null };
}

/** The test-build page as its own drive: frozen, posed written at its composer state, then scrolled for real. */
async function writtenRef(page: Page, style?: string) {
  // The panels-open control for the net speed (controller ruling, Task 38): nothing compensates here, so net = gross.
  await page.addInitScript(compLog);
  await page.addInitScript(scrollLog);
  await page.goto(`${REF}/`);
  await engineOn(page);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    const v3 = (window as unknown as { __v3: { freeze(): void; pose(p: unknown): void } }).__v3;
    v3.freeze();
    // Every panel posed open: `open` is laid out at its natural height, so `h` (the frozen card's) is unused.
    const panels: Record<string, { p: string; h: number; e: number }> = {};
    for (const el of document.querySelectorAll<HTMLElement>('[data-u=panel][data-art]'))
      panels[el.dataset.art!] = { p: 'open', h: el.offsetHeight, e: 1 };
    const state = document.querySelector('[data-testid=composer]')!.getAttribute('data-state') ?? 'bar';
    v3.pose({ t: 0, y: 0, composer: { state, ph: 0, mw: 0, kh: 0, lblw: 0, rest: true }, panels });
  });
  if (style) await page.addStyleTag({ content: style });
}

test.describe('R5: never a blank band', () => {
  test.setTimeout(240_000);

  test('control, written page: CAL ≤ 2% @d1440 @t390 @timing', async ({ page, context }, info) => {
    needRef();
    await page.addInitScript(poseLogger, null);
    await writtenRef(page);
    const refs = new Refs(await context.newPage());
    await refs.open(`${REF}/`);
    const r = await measure(info, page, refs, driveFor(info));
    await record(info, 'r05-cal', { ...summary(r), series: r.rows, power: power() });
    expect(r.d.reached, 'the drive never reached Contact').toBe(true);
    expect(r.clamped, 'references that could not reach the frame offset (the pages differ in height)').toBe(0);
    expect(r.rows.length, 'no frame was judged').toBeGreaterThan(20);
    expect(r.dropped / r.frames, `dropped ${r.dropped} of ${r.frames} frames`).toBeLessThanOrEqual(DROPS);
    expect(r.max, `CAL: the written page against its own reference (worst at y ${r.worstY})`).toBeLessThanOrEqual(CAL);
  });

  /** The blank control: the handoff panel's body made blank on the drive page only. */
  const blankCase = async ({ page, context }: { page: Page; context: BrowserContext }, info: TestInfo) => {
    needRef();
    await page.addInitScript(poseLogger, '[data-art=handoff] .body');
    // The drive page only: the reference page keeps the body (Task 33a ruling 11). Added after load: hydration drops a
    // node an init script puts in <html>.
    await writtenRef(page, '[data-art=handoff] .body{opacity:0!important}');
    const refs = new Refs(await context.newPage());
    await refs.open(`${REF}/`);
    const r = await measure(info, page, refs, driveFor(info));
    const covered = r.rows.filter((x) => x.cover >= BLANK_COVER);
    await record(info, 'r05-blank', {
      ...summary(r),
      covered: covered.map((x) => [x.y, x.cover, x.blank, x.expect, x.bodyRows, x.frameInkInBody]),
      power: power(),
    });
    expect(r.d.reached, 'the drive never reached Contact').toBe(true);
    expect(covered.length, 'no frame had the blank body over 30% of the column').toBeGreaterThan(0);
    // Controller ruling (R5 #2): wherever the blank body covers ≥ 30% of the column, the measure reads at least 0.9 × what
    // the body alone owes (its inked reference rows over the column's rows), and at least one frame reads ≥ 25%.
    const missed = covered.filter((x) => x.blank < 0.9 * x.expect);
    expect(missed, 'frames with the blank body over ≥ 30% of the column that read under 0.9 × its inked rows').toEqual([]);
    expect(Math.max(...covered.map((x) => x.blank)), 'no frame with the blank body read ≥ 25%').toBeGreaterThanOrEqual(LIMIT);
  };

  test('control, a blank panel is caught @d1440 @t390 @timing', blankCase);

  /** The engine case (R5): the release build driven top → Contact, judged frame by frame. */
  const engineCase = async ({ page, context }: { page: Page; context: BrowserContext }, info: TestInfo) => {
    needRef();
    await page.addInitScript(compLog);
    await page.addInitScript(scrollLog);
    await page.addInitScript(poseLogger, null);
    // The release build: R5 is a release-tier criterion (§11.2); only the references come from the test build.
    await page.goto('/');
    await engineOn(page);
    await page.evaluate(() => document.fonts.ready);
    const refs = new Refs(await context.newPage());
    await refs.open(`${REF}/`);
    const r = await measure(info, page, refs, driveFor(info));
    await record(info, 'r05-engine', { ...summary(r), series: r.rows, heroExit: r.hero, power: power() });
    driveValid(r.d);
    expect(r.d.reached, `the drive reached its cap (${r.d.inputs} inputs) before Contact`).toBe(true);
    expect(r.clamped, 'references that could not reach the frame offset (the pages differ in height)').toBe(0);
    expect(r.rows.length, 'no frame was judged').toBeGreaterThan(20);
    expect(r.dropped / r.frames, `dropped ${r.dropped} of ${r.frames} frames`).toBeLessThanOrEqual(DROPS);
    expect(r.max, `the worst frame (y ${r.worstY}) is more than 25% blank`).toBeLessThanOrEqual(LIMIT);
  };

  test('the medium scroll top → Contact never leaves a blank band (≤ 25%) @d1440 @t390 @timing', engineCase);
});

function summary(r: Awaited<ReturnType<typeof measure>>) {
  return {
    drive: r.d,
    frames: r.frames,
    dropped: r.dropped,
    misses: r.misses,
    judged: r.rows.length,
    heroExitFrames: r.hero.length,
    max: +r.max.toFixed(4),
    // The ink-pixel share, a diagnostic beside R5's row measure (see ink.ts).
    maxPixels: +r.rows.reduce((a, x) => Math.max(a, x.pixels), 0).toFixed(4),
    worstY: r.worstY,
    clamped: r.clamped,
  };
}
