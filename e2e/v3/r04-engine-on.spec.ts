import path from 'node:path';
import { createRequire } from 'node:module';
import type { Browser } from '@playwright/test';
import { test, expect } from './fixtures';
import { record } from './lib';

/**
 * R4's engine-on clause (§3.2, §11.3; owner ruling C, 2026-11-15): on the gate's slow profile, `data-engine="on"`
 * arrives within 2.0 s of the head script's `v3-head` mark (median of 3), and the failsafe never fires. The profile is
 * Lighthouse's mobile preset as its applied (`devtools`) throttling sets it: 562.5 ms request latency, 1474.56 kbps
 * down, 675 kbps up, 4× CPU, the Moto G Power viewport and UA, no cache. The page is served by lhci's own server
 * (express with compression), as the gate serves it. `@timing`: AC power, one worker (§11.2).
 *
 * The failsafe is armed on Home only (`src/lib/boot/head.ts`); on `/experience/` the "never fires" check holds
 * trivially and engine-on is the clause that counts.
 */

const req = createRequire(path.resolve('package.json'));
const FallbackServer = req('@lhci/cli/src/collect/fallback-server.js') as new (
  dir: string,
  spa: boolean,
) => { port: number; listen(): Promise<void>; close(): Promise<void> };

/** Lighthouse's mobileSlow4G, as `throttlingMethod: 'devtools'` applies it (lantern `simulation/Constants.js`). */
const GATE = { latency: 562.5, downKbps: 1474.56, upKbps: 675, cpu: 4 };
const MOTO = {
  viewport: { width: 412, height: 823 },
  deviceScaleFactor: 1.75,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36',
};
const RUNS = 3;
const LIMIT_MS = 2000;

/** Armed before the document exists: the first `data-engine="on"` and the first `data-written="all"` (the failsafe). */
function recordBoot() {
  const log: { engine: number | null; written: number | null } = { engine: null, written: null };
  (window as unknown as { __boot: typeof log }).__boot = log;
  new MutationObserver((recs) => {
    const now = performance.now();
    for (const r of recs) {
      const el = r.target as Element;
      if (r.attributeName === 'data-engine' && el.getAttribute('data-engine') === 'on') log.engine ??= now;
      if (r.attributeName === 'data-written' && el.getAttribute('data-written') === 'all') log.written ??= now;
    }
  }).observe(document, { attributes: true, subtree: true, attributeFilter: ['data-engine', 'data-written'] });
}

type Run = { head: number; engineOn: number | null; written: number | null; load: number };

async function boot(browser: Browser, url: string): Promise<Run> {
  const ctx = await browser.newContext(MOTO);
  try {
    const page = await ctx.newPage();
    await page.addInitScript(recordBoot);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: GATE.latency,
      downloadThroughput: (GATE.downKbps * 1024) / 8,
      uploadThroughput: (GATE.upKbps * 1024) / 8,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: GATE.cpu });
    await page.goto(url, { waitUntil: 'load', timeout: 60_000 });
    // Watch until the engine is on and 3.2 s have passed since v3-head (past the 2.5 s failsafe and its slack), or 8 s.
    await page.waitForFunction(
      () => {
        const h = performance.getEntriesByName('v3-head')[0];
        if (!h) return false;
        const t = performance.now() - h.startTime;
        return ((window as unknown as { __boot: { engine: number | null } }).__boot.engine !== null && t > 3200) || t > 8000;
      },
      null,
      { timeout: 30_000, polling: 50 },
    );
    return await page.evaluate(() => {
      const o = performance.getEntriesByName('v3-head')[0].startTime;
      const at = (t: number | null) => (t === null ? null : Math.round(t - o));
      const b = (window as unknown as { __boot: { engine: number | null; written: number | null } }).__boot;
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      return { head: Math.round(o), engineOn: at(b.engine), written: at(b.written), load: at(nav.loadEventStart)! };
    });
  } finally {
    await ctx.close();
  }
}

test.describe.configure({ mode: 'serial' });

let server: InstanceType<typeof FallbackServer>;
test.beforeAll(async () => {
  server = new FallbackServer(path.resolve('out'), false);
  await server.listen();
});
test.afterAll(async () => {
  await server?.close();
});

for (const route of ['/', '/experience/']) {
  test(`engine on within 2.0 s of v3-head on the gate's slow profile, median of 3, failsafe never fires: ${route} @t390 @timing`, async ({
    browser,
  }, testInfo) => {
    test.setTimeout(180_000);
    const runs: Run[] = [];
    for (let i = 0; i < RUNS; i++) runs.push(await boot(browser, `http://localhost:${server.port}${route}`));
    const on = runs.map((r) => r.engineOn);
    const sorted = [...on].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
    const median = sorted[(RUNS - 1) / 2];
    await record(testInfo, 'r04-engine-on', { route, profile: GATE, runs, median });
    for (const [i, r] of runs.entries()) {
      expect(r.engineOn, `run ${i + 1}: the engine came on`).not.toBeNull();
      expect(r.written, `run ${i + 1}: the failsafe never fired (data-written at ${r.written} ms)`).toBeNull();
    }
    expect(median!, `median engine-on after v3-head (runs ${on.join(', ')} ms)`).toBeLessThanOrEqual(LIMIT_MS);
  });
}
