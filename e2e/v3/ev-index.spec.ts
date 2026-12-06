import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { drive, engineOn, settled, touchGesture, watchConsole } from './lib';
import { hp } from './pixels';
import { notWrittenThrough } from './scenarios/boot';

/**
 * The index (§4.6, §3.3, §7.6.1, §4.3): index items, the phone "Index" button and its drawer (scrim, Escape, the focus
 * trap, widening), the sticky section header and the section announcer. Drawer items are
 * `[data-testid=drawer] a[data-for=<sec>]` (one testid per page, prep 36 ruling 4).
 */

const drawer = (page: Page) => page.getByTestId('drawer');
const indexBtn = (page: Page) => page.getByTestId('index-button');
const ruleTop = (page: Page, sec: string) =>
  page.evaluate((s) => document.querySelector(`[data-sec=${s}] [data-rule]`)!.getBoundingClientRect().top, sec);

/** Lands below the hero (hp 1), so the chrome is live, and waits for the engine. */
async function landed(page: Page, path = '/#projects') {
  await page.goto(path);
  await engineOn(page);
  await settled(page);
}

/** Opens the drawer with a real tap on "Index". */
async function openDrawer(page: Page) {
  await indexBtn(page).tap();
  await expect(drawer(page)).toHaveAttribute('data-open', '');
  await expect(indexBtn(page)).toHaveAttribute('aria-expanded', 'true');
}

const closed = async (page: Page) => {
  await expect(drawer(page)).not.toHaveAttribute('data-open', '');
  await expect(indexBtn(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('composer')).not.toHaveAttribute('data-hidden-by', 'drawer');
};

test('index item: click and Enter jump @d1440', async ({ page }) => {
  await landed(page);
  // Click: Awards lands written, its rule 32 px under the top, its item active, the hash its own.
  await page.getByTestId('index-item-awards').click();
  await settled(page);
  expect(await notWrittenThrough(page, 'awards')).toEqual([]);
  expect(Math.abs((await ruleTop(page, 'awards')) - 32)).toBeLessThanOrEqual(2);
  await expect(page.getByTestId('index-item-awards')).toHaveAttribute('aria-current', 'true');
  expect(await page.evaluate(() => location.hash)).toBe('#awards');
  // Enter on a focused item: the same jump; focus stays on the item (prep 35 ruling 12).
  const writing = page.getByTestId('index-item-writing');
  await writing.focus();
  await page.keyboard.press('Enter');
  await settled(page);
  expect(await notWrittenThrough(page, 'writing')).toEqual([]);
  expect(Math.abs((await ruleTop(page, 'writing')) - 32)).toBeLessThanOrEqual(2);
  await expect(writing).toHaveAttribute('aria-current', 'true');
  await expect(writing).toBeFocused();
});

test('phone: an "Index" tap opens the drawer; the composer is hidden and inert; the last link is hit-testable @t390', async ({ page }) => {
  await landed(page);
  await openDrawer(page);
  const composer = page.getByTestId('composer');
  await expect(composer).toHaveAttribute('data-hidden-by', 'drawer');
  await expect(composer).toHaveAttribute('inert', '');
  // Focus moved into the drawer, to its first item.
  await expect(drawer(page).locator('a[data-for=intro]')).toBeFocused();
  // The drawer's last links (the index's Contact and the foot's last link) take a press where the composer was.
  for (const sel of ['a[data-for=contact]', '.side-foot a:last-child']) {
    const link = drawer(page).locator(sel);
    await link.scrollIntoViewIfNeeded();
    const b = (await link.boundingBox())!;
    const hit = await page.evaluate(([x, y, s]) => !!document.elementFromPoint(x, y)?.closest(`[data-testid=drawer] ${s}`), [
      b.x + b.width / 2,
      b.y + b.height / 2,
      sel,
    ] as const);
    expect(hit, `${sel} is hit-testable`).toBe(true);
  }
  // Polish U2 (§7.6.1 HIDDEN, F9): nothing paints over them either: the composer fades to 0 within its 150 ms fade.
  await expect.poll(() => composer.evaluate((el) => getComputedStyle(el).opacity), { timeout: 1000 }).toBe('0');
});

test('drawer: Escape closes it and returns focus to "Index" @t390', async ({ page }) => {
  await landed(page);
  await openDrawer(page);
  await page.keyboard.press('Escape');
  await closed(page);
  await expect(indexBtn(page)).toBeFocused();
});

test('drawer: a scrim tap closes it @t390', async ({ page }) => {
  await landed(page);
  await openDrawer(page);
  // The scrim shows to the right of the drawer (min(300 px, 84 vw)).
  await page.touchscreen.tap(375, 420);
  await closed(page);
  await expect(indexBtn(page)).toBeFocused();
});

test('drawer: Tab stays inside while it is open @t390', async ({ page }) => {
  await landed(page);
  await openDrawer(page);
  const n = await drawer(page).locator('a[href], button').count();
  const inside: boolean[] = [];
  for (let i = 0; i < n + 3; i++) {
    await page.keyboard.press(i % 5 === 4 ? 'Shift+Tab' : 'Tab');
    inside.push(await page.evaluate(() => !!document.activeElement?.closest('[data-testid=drawer]')));
  }
  expect(inside.every(Boolean), 'focus never left the drawer').toBe(true);
});

test('drawer: widening past 860 closes it @t390', async ({ page }) => {
  await landed(page);
  await openDrawer(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(drawer(page)).not.toHaveAttribute('data-open', '');
  await expect(page.getByTestId('drawer-scrim')).not.toHaveAttribute('data-open', '');
  await expect(page.getByTestId('composer')).not.toHaveAttribute('data-hidden-by', 'drawer');
});

for (const r of ['/projects/', '/experience/', '/contact/'])
  test(`off Home (${r}): a drawer item "Awards" closes the drawer and loads /#awards, landing written @t390`, async ({ page }) => {
    const errors = watchConsole(page);
    await landed(page, r);
    await openDrawer(page);
    await drawer(page).locator('a[data-for=awards]').tap();
    await page.waitForURL((u) => u.pathname === '/' && u.hash === '#awards');
    await engineOn(page);
    await settled(page);
    expect(await notWrittenThrough(page, 'awards')).toEqual([]);
    expect(errors()).toEqual([]);
  });

test('off Home: a sidebar item loads /#writing @d1440', async ({ page }) => {
  const errors = watchConsole(page);
  await landed(page, '/experience/');
  await page.getByTestId('index-item-writing').click();
  await page.waitForURL((u) => u.pathname === '/' && u.hash === '#writing');
  await engineOn(page);
  await settled(page);
  expect(await notWrittenThrough(page, 'writing')).toEqual([]);
  expect(errors()).toEqual([]);
});

test('the sticky header shows the section once its heading is under the top; it is solid and full width @d1440 @t390', async ({ page }) => {
  await landed(page, '/#awards');
  const bar = page.getByTestId('secbar');
  // Awards' rule is 32 px under the top (or the deep link's place): no heading under the top yet.
  await expect(bar).toBeHidden();
  // Scroll until Awards' heading has gone under the top chrome.
  const top0 = (await page.evaluate(() => innerWidth)) <= 860 ? 56 : 0;
  await page.evaluate(
    ([t]) => {
      const h = document.querySelector('[data-sec=awards] .sech')!.getBoundingClientRect();
      scrollBy(0, h.bottom - t + 4);
    },
    [top0] as const,
  );
  await settled(page);
  await expect(bar.locator('> span[data-for=awards]')).toHaveAttribute('data-on', '');
  await expect(bar).toBeVisible();
  expect(await bar.locator('> span[data-on]').count(), 'one entry shows').toBe(1);
  const look = await bar.evaluate((el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const main = document.querySelector('main')!.getBoundingClientRect();
    return {
      bg: cs.backgroundColor,
      ground: getComputedStyle(document.documentElement).backgroundColor,
      op: cs.opacity,
      filter: cs.backdropFilter,
      left: r.left,
      right: r.right,
      mainLeft: main.left,
      vw: innerWidth,
    };
  });
  expect(look.bg, 'a solid ground').toBe(look.ground);
  expect(look.op).toBe('1');
  expect(['none', '']).toContain(look.filter);
  expect(Math.abs(look.left - look.mainLeft), 'spans the main column from its left').toBeLessThanOrEqual(1);
  expect(Math.abs(look.right - look.vw), 'to the right edge').toBeLessThanOrEqual(1);
  // The next section takes over (prep 36 ruling 6, the mockup's secBar): once its rule passes the index line the bar
  // leaves Awards, and it shows Before Leena once that heading has gone under the top.
  const toTop = (sec: string, part: string, at: number) =>
    page.evaluate(
      ([s, p, a]) =>
        scrollBy(0, document.querySelector(`[data-sec=${s}] ${p}`)!.getBoundingClientRect()[p === '.sech' ? 'bottom' : 'top'] - a),
      [sec, part, at] as const,
    );
  await toTop('before', '[data-rule]', top0 + 100);
  await settled(page);
  await expect(bar.locator('> span[data-for=awards]')).not.toHaveAttribute('data-on', '');
  await toTop('before', '.sech', top0 - 4);
  await settled(page);
  await expect(bar.locator('> span[data-for=before]')).toHaveAttribute('data-on', '');
  expect(await bar.locator('> span[data-on]').count()).toBe(1);
});

test('the section name is announced at most once per second, never during a glide @d1440', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __ann: { t: number; text: string }[]; __glide: [number, number][] };
    w.__ann = [];
    w.__glide = [];
    addEventListener('DOMContentLoaded', () => {
      const el = document.querySelector('[data-announce]');
      if (el)
        new MutationObserver(() => w.__ann.push({ t: performance.now(), text: el.textContent ?? '' })).observe(el, {
          childList: true,
          characterData: true,
          subtree: true,
        });
    });
  });
  await landed(page, '/#intro');
  expect(await page.evaluate(() => (window as unknown as { __ann: unknown[] }).__ann), 'no announcement for the landing').toEqual([]);
  // A jump: nothing while it glides; its section once it has landed.
  const t0 = await page.evaluate(() => performance.now());
  await page.getByTestId('index-item-writing').click();
  const t1 = await settled(page).then(() => page.evaluate(() => performance.now()));
  await page.waitForTimeout(1200);
  const ann = await page.evaluate(() => (window as unknown as { __ann: { t: number; text: string }[] }).__ann);
  // The glide ran 760 ms from the click; the page then stood still for five frames.
  expect(
    ann.filter((a) => a.t >= t0 && a.t < t0 + 700),
    'nothing during the glide',
  ).toEqual([]);
  expect(ann.at(-1)?.text).toBe('Writing');
  expect(ann.at(-1)!.t).toBeGreaterThanOrEqual(t0 + 700);
  expect(t1).toBeGreaterThan(t0);
  // Quick scrolling through several sections: announcements stay a second apart.
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, -420);
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(1500);
  const all = await page.evaluate(() => (window as unknown as { __ann: { t: number; text: string }[] }).__ann);
  expect(all.length, 'some sections were announced').toBeGreaterThan(1);
  for (let i = 1; i < all.length; i++) expect(all[i].t - all[i - 1].t, `gap before "${all[i].text}"`).toBeGreaterThanOrEqual(990);
});

test('phone, mid hand-off (hp ≈ .7): "Index" opens the drawer above the mark; the top bar is hit-testable and its focus is not covered @t390', async ({
  page,
}) => {
  await page.goto('/');
  await engineOn(page);
  // Real touch scroll into the hand-off band where the top bar is live (≥ .6) and the mark still shows (< .88).
  for (let i = 0; i < 30 && (await hp(page)) < 0.66; i++) {
    await touchGesture(page, { x: 195, y: 600, dy: 60, speed: 600, fling: false });
    await page.waitForTimeout(60);
  }
  const p = await hp(page);
  expect(p).toBeGreaterThanOrEqual(0.6);
  expect(p).toBeLessThan(0.88);
  const centre = async (sel: string) => {
    const b = (await page.locator(sel).first().boundingBox())!;
    return page.evaluate(([x, y, s]) => !!document.elementFromPoint(x, y)?.closest(s), [
      b.x + b.width / 2,
      b.y + b.height / 2,
      sel,
    ] as const);
  };
  expect(await centre('.top .brand'), 'the brand takes a press').toBe(true);
  expect(await centre('[data-testid=index-button]'), '"Index" takes a press').toBe(true);
  // A keyboard focus on the top bar is not covered by the mark (WCAG 2.4.11): the mark drops under the bar.
  await page.locator('.top .brand').focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(page.locator('.top .brand')).toBeFocused();
  const z = await page.evaluate(() => ({
    art: Number(getComputedStyle(document.querySelector('.hero-art')!).zIndex),
    top: Number(getComputedStyle(document.querySelector('.top')!).zIndex),
  }));
  expect(z.art, 'the mark sits under the focused top bar').toBeLessThan(z.top);
  await openDrawer(page);
  expect(await centre('[data-testid=drawer] a[data-for=intro]'), "the drawer's first link is above the mark").toBe(true);
});

// CP8 I1 (then a margin-collapse stall in the About fit), kept under U80's landing hold: from a top load at a laptop
// height (1440×790), the index's About reaches the reading position without entering the Contact zone (§4.5).
test.describe('a laptop-height window', () => {
  test.use({ viewport: { width: 1440, height: 790 } });
  test('Index → About from a top load leaves Contact out of its zone @d1440', async ({ page }) => {
    await page.goto('/');
    await engineOn(page);
    const d = drive(page);
    for (let i = 0; i < 40 && (await hp(page)) < 1; i++) {
      await d.scroll(250);
      await page.waitForTimeout(60);
    }
    await page.getByTestId('index-item-about').click();
    await expect.poll(() => page.evaluate(() => location.hash)).toBe('#about');
    await settled(page);
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => ({
      current: document.querySelector('.idx a[aria-current]')?.getAttribute('data-for') ?? null,
      zone: document.querySelector('[data-testid=composer]')!.hasAttribute('data-inc'),
    }));
    expect(r.current, 'the index item stays About').toBe('about');
    expect(r.zone, 'the Contact zone is not entered').toBe(false);
  });
});

// Pass 9 fix round 3 (re-review NI1): the page end holds Contact while the reader is still (§4.6), but a window that
// changes width is not the reader holding still. Reached the end at 1440, then 768 × 1024 (narrower, so the page grows
// taller): the reader lands off the new end (87 px in Chromium on U80's page, bnext's report) with Contact's rule under
// the index line (.66 of the window against a .38 line), so the item and the hash must follow About; WebKit runs the same
// case (@wk1440) and the last expect makes sure it is not vacuous there. A height-only change (a phone's toolbar) is not
// a release (I-2, R3-1: ev-about-hold's toolbar cases).
test('a resize at the page end hands the item and the hash back to the section in view @d1440 @wk1440', async ({ page }) => {
  // The zone's FORM closed this visit (§7.6.5): the end stays BAR, so no FORM glide re-pins the page to its new end.
  await page.addInitScript(() => sessionStorage.setItem('v3.formClosed', '1'));
  await page.goto('/#about');
  await engineOn(page);
  const d = drive(page);
  for (let i = 0; i < 40; i++) {
    const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY);
    if (end <= 2) break;
    await d.scroll(400);
    await page.waitForTimeout(80);
  }
  await settled(page);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#contact');
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(600);
  await settled(page);
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => ({
    hash: location.hash,
    current: document.querySelector('.idx a[aria-current]')?.getAttribute('data-for') ?? null,
    fromEnd: document.documentElement.scrollHeight - innerHeight - scrollY,
    rule: document.querySelector('[data-sec=contact] [data-rule]')!.getBoundingClientRect().top / innerHeight,
    // The index line (layout.ts): .40 of the band from the top chrome (56 px under the drawer width) to the plate − 8.
    line: (() => {
      const top = innerWidth <= 860 ? 56 : 0;
      const a = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
      return (top + 0.4 * (a - 8 - top)) / innerHeight;
    })(),
  }));
  test.info().annotations.push({ type: 'resize', description: JSON.stringify(r) });
  console.log(`resize ${JSON.stringify(r)}`);
  // Contact still active is right only within the end rule's 6 px, or once Contact's rule has passed the index line
  // (read from the plate; .03 of the window leaves margin; U80's shorter page put the rule at .46, the line at .38).
  const under = r.rule > r.line + 0.03;
  if (r.fromEnd > 6 && under) {
    expect(r.hash, 'the hash follows the section in view, not the old end').not.toBe('#contact');
    expect(r.current, 'the index item follows the section in view').not.toBe('contact');
  } else test.info().annotations.push({ type: 'note', description: 'the resize left the page at its end: nothing to check' });
  expect(r.fromEnd > 6 && under, 'the resize moved the reader off the end (else the check above is vacuous)').toBe(true);
});
