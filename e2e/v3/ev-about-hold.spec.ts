import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { drive, engineOn, settled, touch } from './lib';

/**
 * U80 (§4.5, owner approved U72): Contact follows About after the normal section gap, and About's landing is held
 * instead: after an About landing (a jump or a deep link) the item and the hash stay About and the Contact zone stays
 * shut until the page end (Contact, once) or until the visitor's scroll puts Contact's rule back under the zone line.
 * Plain scrolling still goes Writing → About → Contact.
 */

/** Records every hash the page writes and every Contact-zone entry, from page load. */
async function watch(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __h: string[]; __z: number };
    w.__h = [];
    w.__z = 0;
    const rs = history.replaceState.bind(history);
    history.replaceState = (d, u, url) => {
      if (url !== undefined && url !== null) w.__h.push(new URL(String(url), location.href).hash);
      return rs(d, u, url);
    };
    const ps = history.pushState.bind(history);
    history.pushState = (d, u, url) => {
      if (url !== undefined && url !== null) w.__h.push(new URL(String(url), location.href).hash);
      return ps(d, u, url);
    };
    new MutationObserver(() => {
      if (document.querySelector('[data-testid=composer]')?.hasAttribute('data-inc')) w.__z++;
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-inc'] });
  });
}
const hashes = (page: Page) => page.evaluate(() => (window as unknown as { __h: string[] }).__h.slice());
const zoneEntries = (page: Page) => page.evaluate(() => (window as unknown as { __z: number }).__z);
const state = (page: Page) =>
  page.evaluate(() => ({
    hash: location.hash,
    current: document.querySelector('.idx a[aria-current]')?.getAttribute('data-for') ?? null,
    inc: document.querySelector('[data-testid=composer]')!.hasAttribute('data-inc'),
    fromEnd: document.documentElement.scrollHeight - innerHeight - scrollY,
    margin: document.querySelector<HTMLElement>('[data-sec=contact]')!.style.getPropertyValue('margin-top'),
  }));

async function landAbout(page: Page, via: 'index' | 'hash' | 'deep link') {
  if (via === 'deep link') {
    await page.goto('/#about');
    await engineOn(page);
  } else {
    await page.goto('/#writing');
    await engineOn(page);
    await settled(page);
    if (via === 'hash') await page.evaluate(() => (location.hash = '#about'));
    else if (touch()) {
      // The phone drawer (rnext review M-7): a real tap on "Index", then on its About item.
      await page.getByTestId('index-button').tap();
      await expect(page.getByTestId('drawer')).toHaveAttribute('data-open', '');
      await page.getByTestId('drawer').locator('a[data-for=about]').tap();
    } else await page.getByTestId('index-item-about').click();
  }
  await settled(page);
  await page.waitForTimeout(1500);
}

for (const via of ['index', 'hash', 'deep link'] as const)
  test(`an About landing (${via}) holds About and never opens the Contact zone @d1440 @t768 @t390`, async ({ page }) => {
    await watch(page);
    await landAbout(page, via);
    const s = await state(page);
    expect(s.margin, 'Contact keeps the normal section gap (no engine margin)').toBe('');
    expect(s.hash).toBe('#about');
    expect(s.current).toBe('about');
    expect(s.inc, 'the Contact zone is shut').toBe(false);
    expect(await zoneEntries(page), 'the zone never opened').toBe(0);
    expect(s.fromEnd, 'the landing is not the page end').toBeGreaterThan(6);
    await expect(page.locator('[data-sec=contact]')).toHaveAttribute('data-beat', 'idle');
  });

test('from an About landing, the page end makes Contact active and writes #contact once @d1440 @t768 @t390 @wk1440', async ({ page }) => {
  await watch(page);
  await landAbout(page, 'deep link');
  const d = drive(page);
  for (let i = 0; i < 20 && (await state(page)).fromEnd > 2; i++) {
    await d.scroll(60);
    await page.waitForTimeout(250);
  }
  await settled(page);
  await page.waitForTimeout(1500);
  const s = await state(page);
  expect(s.current).toBe('contact');
  expect(s.hash).toBe('#contact');
  expect(s.inc, 'the Contact zone opened at the end').toBe(true);
  const h = await hashes(page);
  expect(h.filter((x) => x === '#contact'), `hashes written: ${h.join(' ')}`).toHaveLength(1);
  expect(h.indexOf('#contact'), 'nothing after #contact').toBe(h.length - 1);
});

test('from an About landing, scrolling back up never makes Contact active @d1440 @t768 @t390 @wk1440', async ({ page }) => {
  await watch(page);
  await landAbout(page, 'deep link');
  const d = drive(page);
  for (let i = 0; i < 4; i++) {
    await d.scroll(-60);
    await page.waitForTimeout(200);
  }
  await settled(page);
  await page.waitForTimeout(800);
  const s = await state(page);
  expect(await hashes(page), 'no #contact while going up').not.toContain('#contact');
  expect(await zoneEntries(page), 'the zone never opened').toBe(0);
  expect(s.current).not.toBe('contact');
});

test('plain scrolling goes Writing → About → Contact for the item and the hash @d1440 @t768 @t390 @wk1440', async ({ page }) => {
  await watch(page);
  await page.goto('/#writing');
  await engineOn(page);
  await settled(page);
  await page.evaluate(() => {
    const w = window as unknown as { __c: string[] };
    w.__c = [];
    const rec = () => {
      const c = document.querySelector('.idx a[aria-current]')?.getAttribute('data-for') ?? '';
      if (c && w.__c.at(-1) !== c) w.__c.push(c);
    };
    rec();
    new MutationObserver(rec).observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  });
  const d = drive(page);
  for (let i = 0; i < 80 && (await state(page)).fromEnd > 2; i++) {
    await d.scroll(60);
    await page.waitForTimeout(150);
  }
  await settled(page);
  await page.waitForTimeout(1500);
  const items = await page.evaluate(() => (window as unknown as { __c: string[] }).__c);
  expect(items, 'the index items in order').toEqual(['writing', 'about', 'contact']);
  // The landing's own '#writing' (written as the deep link lands) is not a change of section.
  const h = (await hashes(page)).filter((x) => x !== '#writing').filter((x, i, a) => x !== a[i - 1]);
  expect(h, 'the hashes in order').toEqual(['#about', '#contact']);
});

// U80: the index line is read on the plate at rest, so FORM closing on the way up never hands an item back (390 did).
test('from the end with FORM open, scrolling up goes Contact → About → Writing once each @d1440 @t768 @t390 @wk1440', async ({ page }) => {
  await watch(page);
  await page.goto('/#writing');
  await engineOn(page);
  await settled(page);
  const d = drive(page);
  for (let i = 0; i < 80 && (await state(page)).fromEnd > 2; i++) {
    await d.scroll(120);
    await page.waitForTimeout(120);
  }
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form', { timeout: 10_000 });
  await settled(page);
  await page.waitForTimeout(1500);
  expect((await state(page)).current).toBe('contact');
  await page.evaluate(() => {
    const w = window as unknown as { __u: string[] };
    w.__u = [];
    const rec = () => {
      const c = document.querySelector('.idx a[aria-current]')?.getAttribute('data-for') ?? '';
      if (c && w.__u.at(-1) !== c) w.__u.push(c);
    };
    rec();
    new MutationObserver(rec).observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  });
  const writing = async () => (await page.locator('[data-sec=writing] [data-rule]').evaluate((e) => e.getBoundingClientRect().top)) > 300;
  for (let i = 0; i < 80 && !(await writing()); i++) {
    await d.scroll(-60);
    await page.waitForTimeout(150);
  }
  await settled(page);
  await page.waitForTimeout(800);
  const items = await page.evaluate(() => (window as unknown as { __u: string[] }).__u);
  expect(items.slice(0, 3), `items going up: ${items.join(' ')}`).toEqual(['contact', 'about', 'writing']);
  expect(new Set(items).size, `no item twice: ${items.join(' ')}`).toBe(items.length);
});

// rnext review I-2 + parked R3-1 (coord Dec 5): a phone's toolbar or keyboard changes innerHeight, not the reader's place.
// The index's FORM line (its rest measure) and the page-end hold must survive it: only a width change is a new layout.
/** A toolbar showing and hiding: the window 56 px shorter, then back, as a phone browser's bars do on a scroll. */
async function toolbar(page: Page, times = 2) {
  const v = page.viewportSize()!;
  for (let i = 0; i < times; i++) {
    await page.setViewportSize({ width: v.width, height: v.height - 56 });
    await page.waitForTimeout(250);
    await page.setViewportSize(v);
    await page.waitForTimeout(250);
  }
}

async function endWithForm(page: Page) {
  await watch(page);
  await page.goto('/#writing');
  await engineOn(page);
  await settled(page);
  const d = drive(page);
  for (let i = 0; i < 80 && (await state(page)).fromEnd > 2; i++) {
    await d.scroll(120);
    await page.waitForTimeout(120);
  }
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form', { timeout: 10_000 });
  await settled(page);
  await page.waitForTimeout(1500);
  expect((await state(page)).current).toBe('contact');
  return d;
}

// In BAR (the zone's FORM closed this visit, as NI1's case): at the end Contact is active by the end hold alone, its rule
// short of the line, so a height change that released the hold would hand the item and the hash back to About.
test('at the end in BAR, a toolbar showing and hiding keeps Contact and #contact @t390 @wk390', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('v3.formClosed', '1'));
  await watch(page);
  await page.goto('/#writing');
  await engineOn(page);
  await settled(page);
  const d = drive(page);
  for (let i = 0; i < 80 && (await state(page)).fromEnd > 2; i++) {
    await d.scroll(120);
    await page.waitForTimeout(120);
  }
  await settled(page);
  await page.waitForTimeout(1500);
  expect((await state(page)).current).toBe('contact');
  const before = (await hashes(page)).length;
  await toolbar(page);
  await settled(page);
  await page.waitForTimeout(1200);
  const s = await state(page);
  const h = (await hashes(page)).slice(before);
  expect(h, `hashes written after the toolbar: ${h.join(' ')}`).toEqual([]);
  expect(s.current).toBe('contact');
  expect(s.hash).toBe('#contact');
});

// rbatchb review I-1: the reader's own swipe up is what brings a phone's toolbar back. A height change, then a scroll up
// that stops inside the 600 ms window, is the reader leaving the end: the item and the hash follow the section in view,
// never Contact held mid-page.
test('at the end in BAR, a toolbar change then a scroll up inside its window hands the item back @t390 @wk390', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('v3.formClosed', '1'));
  await watch(page);
  await page.goto('/#writing');
  await engineOn(page);
  await settled(page);
  const d = drive(page);
  for (let i = 0; i < 80 && (await state(page)).fromEnd > 2; i++) {
    await d.scroll(120);
    await page.waitForTimeout(120);
  }
  await settled(page);
  await page.waitForTimeout(1500);
  expect((await state(page)).current).toBe('contact');
  const v = page.viewportSize()!;
  await page.setViewportSize({ width: v.width, height: v.height - 56 });
  await d.scroll(-400, 2400);
  await settled(page);
  await page.waitForTimeout(1200);
  const s = await state(page);
  expect(s.fromEnd, 'the reader left the end').toBeGreaterThan(200);
  expect(s.current, 'the item follows the section in view').not.toBe('contact');
  expect(s.hash).toBe(`#${s.current}`);
});

test('from the end with FORM open, a toolbar change, then scrolling up goes Contact → About → Writing once each @t390 @wk390', async ({ page }) => {
  const d = await endWithForm(page);
  await toolbar(page, 1);
  await settled(page);
  await page.evaluate(() => {
    const w = window as unknown as { __u: string[] };
    w.__u = [];
    const rec = () => {
      const c = document.querySelector('.idx a[aria-current]')?.getAttribute('data-for') ?? '';
      if (c && w.__u.at(-1) !== c) w.__u.push(c);
    };
    rec();
    new MutationObserver(rec).observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  });
  const writing = async () => (await page.locator('[data-sec=writing] [data-rule]').evaluate((e) => e.getBoundingClientRect().top)) > 300;
  for (let i = 0; i < 80 && !(await writing()); i++) {
    await d.scroll(-60);
    await page.waitForTimeout(150);
  }
  await settled(page);
  await page.waitForTimeout(800);
  const items = await page.evaluate(() => (window as unknown as { __u: string[] }).__u);
  expect(items.slice(0, 3), `items going up: ${items.join(' ')}`).toEqual(['contact', 'about', 'writing']);
  expect(new Set(items).size, `no item twice: ${items.join(' ')}`).toBe(items.length);
});
