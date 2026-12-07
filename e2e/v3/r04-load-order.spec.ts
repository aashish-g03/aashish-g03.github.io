import { test, expect } from './fixtures';
import { deferredAt } from './deferred';
import { engineStaticChunks, record, throttle } from './lib';
import { phoneFlat } from './pixels';

/**
 * R4's load order (§3.2, §11.3): on `/`, the last LCP entry before any input is the hero text, and nothing lazy (the
 * hero-three, glyphs and router chunks, the reveal's code face, any GIF or video, any deferred image of Task 26b) starts loading before it. No input is sent at all, so the
 * hero engine loads on its idle trigger. `@timing`: AC power, one worker (§11.2).
 */

const LAZY_BASE = /\/_v3\/(hero-three|glyphs|router)\.|JetBrainsMono|\.(gif|mp4|webm)(\?|$)/;
/**
 * The engine's own lazy chunks (the composer's send and EmailJS, the hero's loader): every `/_v3/chunk.*` file other
 * than the engine's static imports.
 */
const lazyEngine = () => {
  const eager = [...engineStaticChunks()].map((c) => c.replace(/\./g, '\\.'));
  return eager.length ? `\\/_v3\\/(?!${eager.join('|')})chunk\\.` : `\\/_v3\\/chunk\\.`;
};
/** At a viewport width: the lazy chunks and media, and Task 26b's deferred images. */
const lazyAt = (width: number) => new RegExp(`${LAZY_BASE.source}|${lazyEngine()}|${deferredAt(width).source}`);

type Seen = {
  lcp: { startTime: number; inHero: boolean; tag: string; text: string } | null;
  lazy: { name: string; startTime: number }[];
};

for (const [size, cpu] of [
  ['@t390', 4],
  ['@d1440', 1],
] as const) {
  for (const run of [1, 2, 3]) {
    test(`load order run ${run} ${size} @timing`, async ({ page }, testInfo) => {
      test.setTimeout(90_000);
      // A buffered observer, armed before the document exists, keeps every LCP candidate with its element.
      await page.addInitScript(() => {
        const w = window as unknown as { __lcp: { startTime: number; el: Element | null }[] };
        w.__lcp = [];
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as (PerformanceEntry & { element: Element | null })[])
            w.__lcp.push({ startTime: e.startTime, el: e.element });
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      });
      if (cpu > 1) await throttle(page, cpu);
      await page.goto('/');
      await page.waitForTimeout(6000);

      const seen = await page.evaluate<Seen, string>((src) => {
        const lazy = new RegExp(src);
        const all = (window as unknown as { __lcp: { startTime: number; el: Element | null }[] }).__lcp;
        const last = all[all.length - 1];
        return {
          lcp: last
            ? {
                startTime: last.startTime,
                inHero: !!last.el?.closest('[data-testid=hero-copy]'),
                tag: last.el ? last.el.tagName.toLowerCase() + (last.el.className ? `.${String(last.el.className)}` : '') : 'null',
                text: (last.el?.textContent ?? '').trim().slice(0, 60),
              }
            : null,
          lazy: (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
            .filter((r) => lazy.test(r.name))
            .map((r) => ({ name: new URL(r.name).pathname, startTime: r.startTime })),
        };
      }, lazyAt(page.viewportSize()!.width).source);

      const firstLazy = seen.lazy.length ? Math.min(...seen.lazy.map((r) => r.startTime)) : null;
      await record(testInfo, 'r04', { size, cpu, run, lcp: seen.lcp?.startTime, lcpEl: seen.lcp?.tag, firstLazy, lazy: seen.lazy });

      expect(seen.lcp, 'an LCP entry was recorded').not.toBeNull();
      expect(seen.lcp!.inHero, `LCP element ${seen.lcp!.tag} "${seen.lcp!.text}" is inside hero-copy`).toBe(true);
      for (const r of seen.lazy) expect(r.startTime, `${r.name} starts after the LCP`).toBeGreaterThanOrEqual(seen.lcp!.startTime);
      // The order check above passes on an empty set: where the reveal ships (all but a phone in the flat mode), its
      // chunks must actually have loaded in this run.
      if (!(size === '@t390' && phoneFlat))
        for (const chunk of ['hero-three', 'glyphs'])
          expect(
            seen.lazy.some((r) => r.name.startsWith(`/_v3/${chunk}.`)),
            `${chunk} was loaded`,
          ).toBe(true);
    });
  }
}
