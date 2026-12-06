// One-off: render public/og.jpg (1200×630, JPEG q85) from the reduced-motion hero of a local build (npm run serve, :4173).
// The name scales with the page width, so the hero is shot at the 1440 desktop layout and scaled down to fit whole.
import { chromium } from '@playwright/test';

const out = process.argv[3] ?? new URL('../public/og.jpg', import.meta.url).pathname;
const W = 1440;
const H = Math.round((W * 630) / 1200);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H + 64 }, deviceScaleFactor: 1200 / W, reducedMotion: 'reduce' });
const page = await ctx.newPage();
await page.goto(process.argv[2] ?? 'http://localhost:4173/');
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(1200);
const bottom = await page.evaluate(() => document.querySelector('.hero').getBoundingClientRect().bottom);
await page.screenshot({ path: out, type: 'jpeg', quality: 85, clip: { x: 0, y: Math.max(0, bottom - H - 1), width: W, height: H + 1 } });
await browser.close();
console.log('saved', out);
