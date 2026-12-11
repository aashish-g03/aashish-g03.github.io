import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, hydrated, touchGesture } from './lib';

/**
 * A project page's media deck (owner, Dec 10; the Experience deck, lib/strip/deck.ts, replacing strip A's scroller of two
 * whole slides). The failure modes: the top card cut by a clipping box or the viewport; a drag that commits too early or
 * leaves a card between places; a caption clipped or under a card (or an edge); keys or arrow keys that skip or pass an
 * end; a touch swipe that doesn't commit, or a vertical swipe over it that no longer scrolls; a trackpad gesture that steps
 * more than one card; movement under reduced motion; a card smaller than the slide the scroller showed (no shrink).
 */

const DECK = '[data-testid=detail] .dsc-sbox > .exp-strip';
const DECKS = ['crewmate', 'handoff-graph'] as const;

/** Today's slide (strip A, two whole slides at 1440/1190/1024, one at 390), measured on the build before the deck (px tall). */
const BEFORE: Record<string, Record<number, number>> = {
  crewmate: { 1440: 307, 1190: 223, 1024: 210, 390: 201 },
  'handoff-graph': { 1440: 307, 1190: 206, 1024: 174, 390: 201 },
};

async function land(page: Page, slug: string) {
  await page.goto('about:blank');
  await page.goto(`/projects/${slug}/`);
  await engineOn(page);
  await hydrated(page);
  await page.waitForTimeout(500);
  await page.locator(DECK).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
}

/** The deck's state: the top card is the one the counter names; `cards` every painted card box (turned ones by their extent). */
const look = (page: Page) =>
  page.locator(DECK).first().evaluate((box) => {
    const media = box.querySelector<HTMLElement>('.exp-media')!;
    const slides = [...media.querySelectorAll<HTMLElement>(':scope > .exp-slide')];
    const count = (box.querySelector<HTMLElement>('[data-testid=strip-count]')?.innerText ?? '').trim();
    const k = Math.max(0, Number(count.split('/')[0]) - 1);
    const top = slides[k];
    const r = (el: Element) => {
      const b = el.getBoundingClientRect();
      return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height };
    };
    const painted = (el: Element) => {
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.02 && el.getClientRects().length > 0;
    };
    const card = r(top.querySelector('.dsl') ?? top);
    const clips: string[] = [];
    for (let el = top.parentElement; el && el !== document.documentElement; el = el.parentElement) {
      const cs = getComputedStyle(el);
      const clipX = cs.overflowX !== 'visible';
      const clipY = cs.overflowY !== 'visible';
      if (!clipX && !clipY) continue;
      const b = el.getBoundingClientRect();
      const l = b.left + el.clientLeft;
      const t = b.top + el.clientTop;
      const rr = l + (el.clientWidth || b.width);
      const bb = t + (el.clientHeight || b.height);
      const name = `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`;
      if (clipX && (card.l < l - 0.5 || card.r > rr + 0.5)) clips.push(`${name} x`);
      // A scrolling screen clips vertically only what it hasn't scrolled to: the card must be in its box.
      if (clipY && (card.t < t - 0.5 || card.b > bb + 0.5)) clips.push(`${name} y`);
    }
    if (card.l < -0.5 || card.r > innerWidth + 0.5) clips.push('viewport x');
    const boxes = slides.filter(painted).map((s) => r(s.querySelector('.dsl') ?? s));
    const cap = [...box.querySelectorAll<HTMLElement>('.exp-caps > .exp-cap')].filter(painted)[0] ?? null;
    const capR = cap ? r(cap) : null;
    const keys = r(box.querySelector('.strip-keys')!);
    const near = (x: { l: number; t: number; r: number; b: number } | null, pad = 0) =>
      x ? boxes.filter((b) => b.l < x.r + pad && b.r + pad > x.l && b.t < x.b + pad && b.b + pad > x.t).length : 0;
    const screen = (box.closest('.dsc') as HTMLElement | null)?.scrollTop ?? 0;
    return {
      count,
      n: slides.length,
      clips,
      card,
      cap: cap ? (cap.textContent ?? '').trim() : null,
      want: (top.querySelector('.dcap')?.textContent ?? '').trim(),
      capClipped: cap ? cap.scrollHeight > cap.clientHeight + 0.5 : false,
      capHit: near(capR, 8),
      keysHit: near(keys),
      prev: box.querySelector('[data-testid=strip-prev]')?.getAttribute('aria-disabled'),
      next: box.querySelector('[data-testid=strip-next]')?.getAttribute('aria-disabled'),
      y: scrollY + screen,
      x: scrollX,
      scrollers: (() => {
        const out: string[] = [];
        for (let el: Element | null = media; el; el = el.parentElement) {
          const ox = getComputedStyle(el).overflowX;
          if ((ox === 'auto' || ox === 'scroll' || el === document.documentElement) && el.scrollWidth > el.clientWidth + 1) out.push(el.className.toString());
        }
        return out;
      })(),
    };
  });

const desktop = () => test.info().project.name === 'd1440';
const widths = () => (desktop() ? ([[1440, 900], [1190, 800], [1024, 768]] as const) : ([[390, 844]] as const));

test('at rest the top card is whole, one card, nothing scrolls sideways, no smaller than the old slide @d1440 @t390 @wk390', async ({ page }) => {
  for (const [w, h] of widths()) {
    if (w !== 390) await page.setViewportSize({ width: w, height: h });
    for (const slug of DECKS) {
      await land(page, slug);
      const s = await look(page);
      expect(s.count, `${slug} ${w}`).toBe(`1 / ${s.n}`);
      expect(s.clips, `${slug} ${w}: the top card is cut by nothing`).toEqual([]);
      expect(s.scrollers, `${slug} ${w}: nothing scrolls sideways`).toEqual([]);
      expect(s.cap ?? '', `${slug} ${w}: the caption is the top card's own`).toBe(s.want);
      const was = BEFORE[slug][w];
      if (was) expect(s.card.h, `${slug} ${w}: no smaller than strip A's slide (${was} px tall)`).toBeGreaterThanOrEqual(was - 1);
    }
  }
});

test('a mouse drag of 30% springs back, 60% commits; nothing covers the caption @d1440 @wk390', async ({ page }) => {
  for (const [w, h] of widths()) {
    if (w !== 390) await page.setViewportSize({ width: w, height: h });
    for (const f of [0.3, 0.6]) {
      await land(page, 'crewmate');
      const s = await look(page);
      const x0 = s.card.l + s.card.w * 0.8;
      const y = s.card.t + s.card.h * 0.4;
      await page.mouse.move(x0, y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(x0 - (s.card.w * f * i) / 12, y);
      await page.waitForTimeout(80);
      const mid = await look(page);
      expect(mid.capHit, `${w} ${f}: mid-drag no card over the caption`).toBe(0);
      expect(mid.keysHit, `${w} ${f}: mid-drag no card over the keys`).toBe(0);
      await page.mouse.up();
      await page.waitForTimeout(800);
      const end = await look(page);
      expect(end.count, `${w} ${f}`).toBe(f < 0.4 ? `1 / ${s.n}` : `2 / ${s.n}`);
      expect(end.clips, `${w} ${f}: whole`).toEqual([]);
      expect(end.cap ?? '', `${w} ${f}: its caption`).toBe(end.want);
    }
  }
});

test('the keys and the arrow keys move one card; the ends are disabled @d1440 @wk390', async ({ page }) => {
  await land(page, 'crewmate');
  const box = page.locator(DECK).first();
  let s = await look(page);
  const n = s.n;
  expect([s.prev, s.next]).toEqual(['true', 'false']);
  for (let i = 2; i <= n; i++) {
    await box.getByTestId('strip-next').click();
    await expect.poll(async () => (await look(page)).count).toBe(`${i} / ${n}`);
  }
  await page.waitForTimeout(500);
  s = await look(page);
  expect([s.prev, s.next]).toEqual(['false', 'true']);
  expect(s.clips).toEqual([]);
  await box.getByTestId('strip-next').dispatchEvent('click');
  await page.waitForTimeout(400);
  expect((await look(page)).count, 'past the end: nothing').toBe(`${n} / ${n}`);
  await box.locator('.exp-media').focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await look(page)).count).toBe(`${n - 1} / ${n}`);
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await look(page)).count).toBe(`${n} / ${n}`);
});

test('a touch swipe commits; a vertical swipe over the deck scrolls @t390', async ({ page }) => {
  await land(page, 'crewmate');
  let s = await look(page);
  await touchGesture(page, { x: Math.round(s.card.l + s.card.w * 0.85), y: Math.round(s.card.t + s.card.h * 0.5), dx: Math.round(s.card.w * 0.6), dy: 0, speed: 600, fling: false });
  await page.waitForTimeout(900);
  s = await look(page);
  expect(s.count).toBe(`2 / ${s.n}`);
  expect(s.clips).toEqual([]);
  expect(s.x).toBe(0);
  const y0 = s.y;
  await touchGesture(page, { x: Math.round(s.card.l + s.card.w * 0.5), y: Math.round(s.card.t + s.card.h * 0.6), dx: 0, dy: 200, speed: 600, fling: false });
  await page.waitForTimeout(500);
  s = await look(page);
  expect(s.y - y0, 'the page scrolled').toBeGreaterThan(100);
  expect(s.count).toBe(`2 / ${s.n}`);
});

test('every caption shows whole and clear of the deck @d1440 @t390 @wk390', async ({ page }) => {
  test.setTimeout(150_000);
  for (const [w, h] of widths()) {
    if (w !== 390) await page.setViewportSize({ width: w, height: h });
    for (const slug of DECKS) {
      await land(page, slug);
      const n = (await look(page)).n;
      for (let i = 0; i < n; i++) {
        if (i) {
          await page.locator(DECK).first().getByTestId('strip-next').click();
          await page.waitForTimeout(600);
        }
        const s = await look(page);
        expect(s.capClipped, `${slug} ${w} card ${i + 1}: not clipped`).toBe(false);
        expect(s.capHit, `${slug} ${w} card ${i + 1}: no card within 8 px of the caption`).toBe(0);
        expect(s.keysHit, `${slug} ${w} card ${i + 1}: no card over the keys`).toBe(0);
      }
    }
  }
});

test('a trackpad or wheel gesture moves one card; at an end the wheel scrolls the screen @d1440', async ({ page }) => {
  await land(page, 'crewmate');
  const s = await look(page);
  await page.mouse.move(s.card.l + s.card.w / 2, s.card.t + s.card.h / 2);
  for (let i = 0; i < 30; i++) {
    await page.mouse.wheel(0, 24);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(400);
  expect((await look(page)).count, 'one gesture, one card').toBe(`2 / ${s.n}`);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(40, 0);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(400);
  expect((await look(page)).count, 'a sideways gesture, one card').toBe(`3 / ${s.n}`);
  // To the end, then the wheel scrolls the screen.
  for (let k = 3; k < s.n; k++) await page.locator(DECK).first().getByTestId('strip-next').click();
  await page.waitForTimeout(500);
  const y0 = (await look(page)).y;
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 80);
    await page.waitForTimeout(40);
  }
  await expect.poll(async () => (await look(page)).y, { message: 'at the end the wheel scrolls the screen' }).toBeGreaterThan(y0);
});

test('reduced motion: an instant swap @rm1440', async ({ page }) => {
  await land(page, 'crewmate');
  await page.locator(DECK).first().getByTestId('strip-next').click();
  const an = await page.locator(`${DECK} .exp-media`).first().evaluate((m) => m.getAnimations({ subtree: true }).length);
  expect(an).toBe(0);
  expect((await look(page)).count).toBe('2 / 5');
});

/**
 * At 390 no blank caption row (owner, Dec 10: handoff's first card, a scene with no caption, left ~70 px of nothing between
 * it and "1 / 4"): on every card the gap from the card's foot to the counter and keys is at most its caption's height and
 * 32 px; a caption that exists shows. The project decks and /experience/'s.
 */
test('at 390 the keys sit within a caption and 32 px of the card, on every card @t390 @wk390', async ({ page }) => {
  test.setTimeout(150_000);
  for (const [path, sel] of [
    ['/projects/handoff-graph/', DECK],
    ['/projects/crewmate/', DECK],
    ['/experience/#evals', 'article#evals .exp-strip'],
    ['/experience/#forge', 'article#forge .exp-strip'],
  ] as const) {
    await page.goto('about:blank');
    await page.goto(path);
    await engineOn(page);
    await page.waitForTimeout(500);
    const box = page.locator(sel).first();
    await box.scrollIntoViewIfNeeded();
    const n = await box.locator('.exp-media > .exp-slide').count();
    for (let i = 0; i < n; i++) {
      if (i) {
        await box.getByTestId('strip-next').click();
        await page.waitForTimeout(600);
      }
      const g = await box.evaluate((b) => {
        const top = b.querySelector('.exp-slide[data-d="0"]')!;
        const card = (top.querySelector('.dsl') ?? top).getBoundingClientRect();
        const cap = b.querySelector<HTMLElement>('.exp-caps > .exp-cap[data-on]')!;
        const keys = b.querySelector('.strip-keys')!.getBoundingClientRect();
        return { gap: keys.top - card.bottom, capH: cap.getBoundingClientRect().height, text: (cap.textContent ?? '').trim(), shown: getComputedStyle(cap).visibility === 'visible' && cap.getClientRects().length > 0 };
      });
      if (g.text) expect(g.shown, `${path} card ${i + 1}: its caption shows`).toBe(true);
      expect(g.gap, `${path} card ${i + 1}: keys ${g.gap.toFixed(0)} px under the card, caption ${g.capH.toFixed(0)} px`).toBeLessThanOrEqual((g.text ? g.capH : 0) + 32);
    }
  }
});
