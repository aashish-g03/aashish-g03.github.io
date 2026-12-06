import type { Page } from '@playwright/test';
import { expect } from '../fixtures';
import { SECTIONS } from '../lib';
import { framesAfterEngine } from '../pixels';
import type { Scenario } from './index';

export type BootLog = {
  /** `parsed`: the sections with a `[data-u]` in the DOM in that frame (the parser may not have reached the rest). */
  frames: { t: number; hidden: string[]; parsed: string[] }[];
  written: number | null;
  engine: number | null;
  b: number | null;
  pageshow: { persisted: boolean; t: number }[];
};

/**
 * R2's frame recorder (an init script, so it runs in every document before any page script). Every rAF from the first
 * it records `performance.now()` and the sections with any `[data-u]` hidden (computed opacity < .5 or a clip-path that
 * isn't `none`). A MutationObserver on the document (documentElement may not exist yet) records when `data-written`
 * becomes `all`, when `data-engine` becomes `on`, and when any `data-b` is first set.
 */
export function recordBoot() {
  const log: BootLog = { frames: [], written: null, engine: null, b: null, pageshow: [] };
  (window as unknown as { __boot: BootLog }).__boot = log;
  const parsedSecs = () => [...document.querySelectorAll('[data-sec]')].filter((s) => s.querySelector('[data-u]')).map((s) => s.getAttribute('data-sec')!);
  const hiddenSecs = () => {
    const out: string[] = [];
    document.querySelectorAll('[data-sec]').forEach((s) => {
      for (const u of s.querySelectorAll('[data-u]')) {
        const cs = getComputedStyle(u);
        if (Number(cs.opacity) < 0.5 || (cs.clipPath && cs.clipPath !== 'none')) {
          out.push(s.getAttribute('data-sec')!);
          break;
        }
      }
    });
    return out;
  };
  const tick = () => {
    log.frames.push({ t: performance.now(), hidden: hiddenSecs(), parsed: parsedSecs() });
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  new MutationObserver((recs) => {
    const now = performance.now();
    for (const r of recs) {
      const el = r.target as Element;
      if (r.attributeName === 'data-written' && el.getAttribute('data-written') === 'all') log.written ??= now;
      if (r.attributeName === 'data-engine' && el.getAttribute('data-engine') === 'on') log.engine ??= now;
      if (r.attributeName === 'data-b' && el.hasAttribute('data-b')) log.b ??= now;
    }
  }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-written', 'data-engine', 'data-b'] });
  addEventListener('pageshow', (e) => log.pageshow.push({ persisted: (e as PageTransitionEvent).persisted, t: performance.now() }));
}

/** The recorder's log, every time measured from the head script's `v3-head` mark. */
export async function bootLog(page: Page): Promise<BootLog> {
  return page.evaluate(() => {
    const log = (window as unknown as { __boot: BootLog }).__boot;
    const o = performance.getEntriesByName('v3-head')[0].startTime;
    const at = (t: number | null) => (t === null ? null : t - o);
    return {
      frames: log.frames.map((f) => ({ ...f, t: f.t - o })),
      written: at(log.written),
      engine: at(log.engine),
      b: at(log.b),
      pageshow: log.pageshow.map((p) => ({ persisted: p.persisted, t: p.t - o })),
    };
  });
}

/** Frames (at or after `from` ms from v3-head) in which `sec` had a hidden unit; `sec` '*' means any section. */
export const hiddenFrames = (log: BootLog, sec: string, from = -Infinity) =>
  log.frames.filter((f) => f.t >= from && (sec === '*' ? f.hidden.length > 0 : f.hidden.includes(sec))).length;

/** Every unit in the sections up to and including `sec` that is not `data-b="written"`. */
export const notWrittenThrough = (page: Page, sec: string) =>
  page.evaluate(
    ({ sec, order }) => {
      const upTo = order.slice(0, order.indexOf(sec) + 1);
      return upTo.flatMap((s) =>
        [...document.querySelectorAll(`[data-sec="${s}"] [data-u]`)]
          .filter((u) => u.getAttribute('data-b') !== 'written')
          .map((u) => `${s}: ${u.getAttribute('data-u')} ${u.getAttribute('data-b')}`),
      );
    },
    { sec, order: [...SECTIONS] as string[] },
  );

/** Waits until `ms` have passed since v3-head. */
export const untilSinceHead = (page: Page, ms: number) =>
  // Polled from `commit`, which can come before the head script has marked `v3-head`: no mark yet is not yet.
  page.waitForFunction((ms) => {
    const head = performance.getEntriesByName('v3-head')[0];
    return !!head && performance.now() - head.startTime >= ms;
  }, ms, {
    timeout: ms + 10_000,
  });

export const bootScenarios: Scenario[] = [
  {
    id: 'deep link /#awards',
    criterion: 'lands written with no flash',
    route: '/#awards',
    input: 'mouse',
    applies: ['desktop', 'phone'],
    async run({ page }) {
      await page.addInitScript(recordBoot);
      await page.goto('/#awards', { waitUntil: 'commit' });
      await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
      await framesAfterEngine(page);
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-land'))).toBe('awards');
      const log = await bootLog(page);
      expect(log.frames.length).toBeGreaterThan(5);
      expect(hiddenFrames(log, 'awards')).toBe(0);
      expect(await notWrittenThrough(page, 'awards')).toEqual([]);
    },
  },
];
