import fs from 'node:fs';
import { defineConfig, devices, type LaunchOptions, type Project } from '@playwright/test';

const TIMING = !!process.env.V3_TIMING;
// Every Chromium project (and its rec- copy) launches the full Chromium build, which renders WebGL on the GPU (ANGLE
// Metal), as Lighthouse and visitors do; the default headless shell falls back to SwiftShader on the CPU.
const chrome = { ...devices['Desktop Chrome'], channel: 'chromium' };
const safari = devices['Desktop Safari'];

/** Each project runs only its own size tag. */
const tag = (t: string) => new RegExp(`${t}\\b`);

const sizes: Project[] = [
  { name: 'd1440', use: { ...chrome, viewport: { width: 1440, height: 900 } }, grep: tag('@d1440') },
  { name: 'd1024', use: { ...chrome, viewport: { width: 1024, height: 768 } }, grep: tag('@d1024') },
  {
    name: 't768',
    use: { ...chrome, viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    grep: tag('@t768'),
  },
  {
    name: 't390',
    use: { ...chrome, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 },
    grep: tag('@t390'),
  },
  { name: 'rm1440', use: { ...chrome, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }, grep: tag('@rm1440') },
  { name: 'w320', use: { ...chrome, viewport: { width: 320, height: 640 } }, grep: tag('@w320') },
  { name: 'z200', use: { ...chrome, viewport: { width: 720, height: 450 }, deviceScaleFactor: 2 }, grep: tag('@z200') },
  {
    name: 'bfcache',
    // The full Chromium build: the headless shell refuses bfcache (BackForwardCacheDisabledForDelegate).
    use: {
      ...chrome,
      channel: 'chromium',
      viewport: { width: 1440, height: 900 },
      launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] },
    },
    grep: tag('@bfcache'),
  },
  {
    name: 'bfcache390',
    // R2's phone bfcache case: the full Chromium build again, at 390 px with touch.
    use: {
      ...chrome,
      channel: 'chromium',
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 3,
      launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] },
    },
    grep: tag('@bfcache390'),
  },
  { name: 'wk1440', use: { ...safari, viewport: { width: 1440, height: 900 } }, grep: tag('@wk1440') },
  // Taps work and page.mouse.wheel scrolls; real WebKit touch scrolling is the owner's phone checklist (§11.6).
  { name: 'wk390', use: { ...safari, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: false }, grep: tag('@wk390') },
];

// V3_CLASSIC_SCROLLBAR=1 (with the stylesheet e2e/v3/fixtures.ts injects): Chromium lays out the classic 15 px scrollbar
// a Windows visitor sees. Headless Chromium otherwise hides scrollbars (--hide-scrollbars, CI too), and macOS overlays them.
if (process.env.V3_CLASSIC_SCROLLBAR)
  for (const p of sizes) {
    if (p.name!.startsWith('wk')) continue;
    const launch: LaunchOptions = (p.use as { launchOptions?: LaunchOptions }).launchOptions ?? {};
    const ignored = Array.isArray(launch.ignoreDefaultArgs) ? launch.ignoreDefaultArgs : [];
    p.use = { ...p.use, launchOptions: { ...launch, ignoreDefaultArgs: [...ignored, '--hide-scrollbars'] } };
  }

const release = sizes.map((p) => ({ ...p, testIgnore: 'recorded/**' }));
const recorded = sizes
  .filter((p) => !p.name!.startsWith('wk') && !p.name!.startsWith('bfcache'))
  .map((p) => ({ ...p, name: `rec-${p.name}`, testDir: 'e2e/v3/recorded', grep: tag('@rec') }));

export default defineConfig({
  testDir: 'e2e/v3',
  fullyParallel: !TIMING,
  // Five locally (the owner's measure from the mockup work on this Mac): every Home load runs the hero reveal. The
  // Chromium projects now render WebGL on the GPU (channel 'chromium'), not SwiftShader on the CPU.
  workers: process.env.CI ? 2 : 5,
  // Owner, Dec 6 (PR #1): CI only — GitHub's Ubuntu runners have no GPU and slower timing; locally a failure is never retried.
  retries: process.env.CI ? 2 : 0,
  timeout: 60_000,
  reporter: [['line'], ['./e2e/v3/evidence-reporter.ts']],
  use: { baseURL: 'http://localhost:4173' },
  webServer: [
    { command: 'npx serve out -l 4173', port: 4173, reuseExistingServer: true },
    ...(fs.existsSync('out-test') ? [{ command: 'npx serve out-test -l 4174', port: 4174, reuseExistingServer: true }] : []),
  ],
  projects: [...release, ...recorded],
});
