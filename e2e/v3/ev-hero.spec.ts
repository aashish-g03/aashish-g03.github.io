import { test, expect } from './fixtures';
import { drive, engineOn, steady, touch } from './lib';
import { hp } from './pixels';
import { site } from '@/content/site';

/**
 * The hero hand-off (§7.2, §3.3, §3.4, §4.3): the hero links and jump links, the mark's flight, and the chrome the
 * hero keeps off the first screen. hp is read from `--hp` on the hero root (raw hero progress, 0 → 1).
 */

/** The input rows of "Every user event stays tested": click on d1440, tap on t390, Enter on both. */
const VIAS = ['click', 'tap', 'Enter'] as const;
const skipVia = (via: (typeof VIAS)[number]) => {
  test.skip(via === 'click' && touch(), 'click is the mouse row (d1440)');
  test.skip(via === 'tap' && !touch(), 'tap is the touch row (t390)');
};

for (const via of VIAS)
  test(`jump link Projects (${via}) ends the hero and lands on Projects @d1440 @t390`, async ({ page }) => {
    skipVia(via);
    await page.goto('/');
    await engineOn(page);
    const work = page.getByTestId('jump-links').getByRole('link', { name: site.hero.jumps[0].text, exact: true });
    if (via === 'click') await work.click();
    else if (via === 'tap') await work.tap();
    else {
      await work.focus();
      await page.keyboard.press('Enter');
    }
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#projects');
    await expect.poll(() => hp(page)).toBe(1);
    await expect(page.locator('[data-sec=projects]').getByRole('heading').first()).toBeInViewport();
    await expect(page.getByTestId('hero')).toBeHidden();
  });

// Ledger :5 (Task 25 → 35): the hero jump goes through the shared jump, whose hold keeps beats from playing.
test('jump link Projects: Projects is written through and nothing types 2.5 s later @d1440 @t390', async ({ page }) => {
  await page.goto('/');
  await engineOn(page);
  await page.getByTestId('jump-links').getByRole('link', { name: site.hero.jumps[0].text, exact: true }).click();
  await page.waitForTimeout(2500);
  const pending = await page
    .locator('[data-sec=intro] [data-u], [data-sec=projects] [data-u]')
    .evaluateAll((us) => us.filter((u) => u.getAttribute('data-b') !== 'written').length);
  expect(pending).toBe(0);
  expect(await page.locator('[data-typing]').count()).toBe(0);
});

for (const via of VIAS)
  test(`hero links are real links (${via}) @d1440 @t390`, async ({ page, sends }) => {
    skipVia(via);
    await page.goto('/');
    await engineOn(page);
    const copy = page.getByTestId('hero-copy');
    await expect(copy.getByRole('link', { name: 'GitHub', exact: true })).toHaveAttribute('href', site.links.github);
    await expect(copy.getByRole('link', { name: 'LinkedIn', exact: true })).toHaveAttribute('href', site.links.linkedin);
    const mail = copy.getByRole('link', { name: site.email, exact: true });
    await expect(mail).toHaveAttribute('href', `mailto:${site.email}`);
    // The guard records and cancels the mailto (T1): the page stays, the hero stays up.
    if (via === 'click') await mail.click();
    else if (via === 'tap') await mail.tap();
    else {
      await mail.focus();
      await page.keyboard.press('Enter');
    }
    await expect.poll(() => sends.mailtos()).toEqual([`mailto:${site.email}`]);
    expect(page.url()).toMatch(/\/$/);
    expect(await hp(page)).toBe(0);
  });

test('the mark never covers the name while the name is visible @d1440 @t390', async ({ page }) => {
  await page.goto('/');
  await engineOn(page);
  // Every frame in the page: the name's effective opacity, and whether the mark's box (the flat box, which the 3D
  // mark lands on and travels with) meets the h1's box.
  await page.evaluate(() => {
    const w = window as unknown as { __rec: { hp: number; op: number; hit: boolean }[] };
    w.__rec = [];
    const h1 = document.querySelector('[data-testid=hero-copy] h1')!;
    const mark = document.querySelector('[data-testid=hero-mark]')!;
    const tick = () => {
      let op = 1;
      for (let n: Element | null = h1; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
      if (getComputedStyle(h1).visibility !== 'visible') op = 0;
      const a = h1.getBoundingClientRect();
      const b = mark.getBoundingClientRect();
      const hit =
        b.width > 0 && Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
      const hp = Number(getComputedStyle(document.querySelector('[data-testid=hero]')!).getPropertyValue('--hp') || 0);
      w.__rec.push({ hp, op, hit });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  // Small real scroll steps, each followed by two frames, so the recorder samples the exit however slow frames are.
  const d = drive(page);
  for (let i = 0; i < 120 && (await hp(page)) < 0.98; i++) {
    await d.scroll(16, 300);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  }
  const rec = await page.evaluate(() => (window as unknown as { __rec: { hp: number; op: number; hit: boolean }[] }).__rec);
  const moving = rec.filter((r) => r.hp > 0 && r.hp < 1);
  expect(moving.length, 'frames sampled during the exit').toBeGreaterThan(5);
  // The name fades out before the mark reaches it: in frames where both show, they never meet.
  expect(rec.filter((r) => r.op > 0.3 && r.hit)).toEqual([]);
  // The whole flight is sampled, up to the logo slot.
  expect(rec.at(-1)!.hp).toBeGreaterThanOrEqual(0.98);
  // The live control: the mark's path does cross the name's box later in the flight, so the check above could fail.
  expect(
    rec.some((r) => r.hit && r.hp > 0.5),
    'the mark meets the name box after hp .5',
  ).toBe(true);
});

test('a landing skips the hero: the chrome is in place and live at once @d1440 @t390', async ({ page }) => {
  await page.goto('/#awards');
  await engineOn(page);
  expect(await hp(page)).toBe(1);
  await expect(page.getByTestId('hero')).toBeHidden();
  const composer = page.getByTestId('composer');
  await expect(composer).not.toHaveAttribute('inert', /.*/);
  await expect(composer).not.toHaveAttribute('aria-hidden', /.*/);
  expect(await composer.evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);
  const chrome = touch() ? page.locator('.top') : page.locator('.side');
  await expect(chrome).not.toHaveAttribute('inert', /.*/);
  const box = await chrome.evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
  expect(box.top, 'the chrome is at the top edge').toBe(0);
  expect(box.left, 'the chrome is at the left edge').toBe(0);
});

test('reduced motion: the mark stays and fades; the bar appears at .6 without a slide @rm1440', async ({ page }) => {
  await page.goto('/');
  await engineOn(page);
  const mark = page.getByTestId('hero-mark');
  const at0 = (await mark.boundingBox())!;
  const composer = page.getByTestId('composer');
  const opacity = (sel: string) =>
    page.evaluate((s) => {
      let op = 1;
      for (let n: Element | null = document.querySelector(s); n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
      return op;
    }, sel);
  await steady(page, 300, async (p) => (await hp(p)) >= 0.4);
  const h = await hp(page);
  expect(h).toBeLessThan(0.6);
  expect((await mark.boundingBox())!, 'no travel').toEqual(at0);
  expect(Math.abs((await opacity('[data-testid=hero-mark]')) - (1 - h))).toBeLessThanOrEqual(0.02);
  await expect(composer).toHaveAttribute('inert', '');
  expect(await opacity('[data-testid=composer]')).toBe(0);
  await steady(page, 300, async (p) => (await hp(p)) >= 0.65);
  await expect(composer).not.toHaveAttribute('inert', /.*/);
  expect(await opacity('[data-testid=composer]')).toBe(1);
  expect(await composer.evaluate((el) => getComputedStyle(el).translate)).toMatch(/^(none|0px( 0px)?)$/);
});

test('/index.html, served directly as a static host may, is Home: the hand-off runs @d1440', async ({ page }) => {
  // serve's clean URLs redirect /index.html; a host that serves the file itself is modelled by answering it directly.
  await page.route('**/index.html', (r) => r.fulfill({ path: 'out/index.html', contentType: 'text/html' }));
  await page.goto('/index.html');
  await engineOn(page);
  expect(await page.evaluate(() => [location.pathname, document.documentElement.getAttribute('data-land')])).toEqual([
    '/index.html',
    'top',
  ]);
  await steady(page, 600, async (p) => (await hp(p)) >= 0.5, { timeoutMs: 10_000 });
  expect(await hp(page)).toBeGreaterThanOrEqual(0.5);
});

test('a resize past the hero keeps the mark its size when the visitor scrolls back @d1440 @t390', async ({ page }) => {
  // At hp 1 the hero is display:none, so a width change measures nothing there; the travel must measure again once
  // the hero shows, never from an unrendered (zero) box. The reveal's chunk is held, so its late first frame (which
  // re-measures) cannot rescue the travel by chance: the flat mark's box is the one measured.
  await page.route('**/_v3/hero-three.*.js', () => {});
  await page.goto('/');
  await engineOn(page);
  const w0 = (await page.getByTestId('hero-mark').boundingBox())!.width;
  const d = drive(page);
  for (let i = 0; i < 40 && (await hp(page)) < 1; i++) await d.scroll(200);
  expect(await hp(page)).toBe(1);
  const vp = page.viewportSize()!;
  await page.setViewportSize({ width: vp.width - 60, height: vp.height });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  for (let i = 0; i < 80 && (await hp(page)) > 0.55; i++) await d.scroll(-40);
  const h = await hp(page);
  expect(h, 'back inside the hand-off').toBeGreaterThan(0.2);
  expect(h).toBeLessThan(1);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const w = (await page.getByTestId('hero-mark').boundingBox())!.width;
  expect(w, `the mark at hp ${h.toFixed(2)} against ${w0.toFixed(0)} px at hp 0`).toBeLessThanOrEqual(w0 + 1);
});

test('reduced motion: the first screen does not shift when the engine comes on @rm1440', async ({ page }) => {
  // Under reduced motion the head script sets no `beats`, so the page is static until the engine turns the hand-off on.
  // The first screen must look the same either side of that moment (§3.2, CLS).
  await page.addInitScript(() => {
    const w = window as unknown as { __shift: number };
    w.__shift = 0;
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => {
        const s = e as unknown as { value: number; hadRecentInput: boolean };
        if (!s.hadRecentInput) w.__shift += s.value;
      }),
    ).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto('/');
  await engineOn(page);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 1000)));
  expect(await page.evaluate(() => (window as unknown as { __shift: number }).__shift)).toBeLessThan(0.01);
});

/**
 * Owner list (Dec 4): a click or tap on the bare hero focuses main (tabIndex -1) but is not a jump; Tab into main
 * still is (R6). With reduced motion, or in the first second before the reveal covers the spacer.
 */
test('a click on the bare hero does not skip it @rm1440 @t390', async ({ page }) => {
  await page.goto('/');
  await engineOn(page);
  const at = await page.evaluate(() => {
    for (let y = innerHeight - 40; y > 40; y -= 20)
      for (let x = innerWidth - 20; x > 20; x -= 20)
        if (document.elementFromPoint(x, y)?.classList.contains('hero-spacer')) return { x, y };
    return null;
  });
  expect(at, 'a point on the bare hero').not.toBeNull();
  if (touch()) await page.touchscreen.tap(at!.x, at!.y);
  else await page.mouse.click(at!.x, at!.y);
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => document.activeElement?.id), 'the click focused main').toBe('content');
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await page.evaluate(() => location.hash)).toBe('');
  expect(await hp(page)).toBe(0);
});

// uiux U90 (owner): "Projects · Experience · Contact" stays one line on a phone, clear of the scroll cue (hidden < 360).
test('the jump links are one line, clear of the scroll cue @t390 @w320', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('html[data-hydrated="1"]', { state: 'attached' });
  const m = await page.evaluate(() => {
    const as = [...document.querySelectorAll('[data-testid=jump-links] a')].map((a) => a.getBoundingClientRect());
    const cue = document.querySelector('[data-testid=hero-cue]')!.getBoundingClientRect();
    return { tops: as.map((r) => Math.round(r.top)), right: Math.max(...as.map((r) => r.right)), cue: cue.width ? cue.left : null };
  });
  expect(new Set(m.tops).size).toBe(1);
  if (m.cue !== null) expect(m.right).toBeLessThanOrEqual(m.cue);
});
