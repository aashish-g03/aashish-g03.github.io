import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, hydrated, press, touchGesture } from './lib';

/**
 * The Experience media deck (owner, Dec 10; replaces strip A's sideways scroller): a real stack of cards. In the owner's
 * window (Dia, ~1190 px) the strip rested with slide 1 cut on the left and slide 2 cut on the right, and its caption sat on
 * the deck's edge shadow with its descenders clipped. The failure modes: the top card cut by any clipping box or the
 * viewport; a drag that leaves it between two cards or commits too early; the caption row or counter under a card (or a
 * card's edge) mid-drag or at rest; a clipped caption; keys or arrow keys that skip or pass an end; a touch swipe that
 * doesn't commit, or a vertical swipe over the deck that no longer scrolls the page; movement under reduced motion.
 */

const FORGE = 'article#forge .exp-strip';
const FULL = '[data-testid=takeover][data-art=forge][data-open] .exp-strip';

async function forge(page: Page) {
  // A fresh load each time (a goto to the same URL and hash would keep the page and its deck where it was).
  await page.goto('about:blank');
  await page.goto('/experience/#forge');
  await engineOn(page);
  await page.waitForSelector('article#forge[data-selected]', { state: 'attached' });
  await page.waitForTimeout(400);
}

async function openFull(page: Page) {
  await page.goto('/');
  await engineOn(page);
  await hydrated(page);
  const panel = page.getByTestId('panel-forge');
  await panel.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await press(panel.locator('.pv'));
  await expect(page.locator('[data-testid=takeover][data-art=forge][data-open]')).toBeVisible();
  await page.waitForTimeout(700);
  await page.locator(FULL).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
}

/**
 * The deck's state, whatever its implementation: the top card is the slide the counter names. `cards` are every painted
 * card box (slides and any drawn edges), as axis-aligned boxes (a rotated card's full extent).
 */
const look = (page: Page, sel: string) =>
  page.locator(sel).evaluate((box) => {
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
    // The top card's box against every box that clips it, and the viewport.
    const card = r(top.querySelector('.dsl') ?? top);
    const clips: string[] = [];
    for (let el = top.parentElement; el && el !== document.documentElement; el = el.parentElement) {
      const cs = getComputedStyle(el);
      const clipX = cs.overflowX !== 'visible';
      const clipY = cs.overflowY !== 'visible';
      if (!clipX && !clipY && cs.clipPath === 'none') continue;
      const b = el.getBoundingClientRect();
      // A scroller clips at its padding box: its client box.
      const l = b.left + el.clientLeft;
      const t = b.top + el.clientTop;
      const rr = l + (el.clientWidth || b.width);
      const bb = t + (el.clientHeight || b.height);
      const name = `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`;
      if (clipX && (card.l < l - 0.5 || card.r > rr + 0.5)) clips.push(`${name} x: card ${card.l.toFixed(1)}–${card.r.toFixed(1)} in ${l.toFixed(1)}–${rr.toFixed(1)}`);
      if (clipY && (card.t < t - 0.5 || card.b > bb + 0.5)) clips.push(`${name} y: card ${card.t.toFixed(1)}–${card.b.toFixed(1)} in ${t.toFixed(1)}–${bb.toFixed(1)}`);
    }
    if (card.l < -0.5 || card.r > innerWidth + 0.5) clips.push(`viewport x: card ${card.l.toFixed(1)}–${card.r.toFixed(1)} in 0–${innerWidth}`);
    // Any other slide's part inside the top card's box but outside its own: a fragment beside it, not an edge behind.
    const cardBoxes = [
      ...slides.filter(painted).map((s) => ({ s, b: r(s.querySelector('.dsl') ?? s) })),
      ...[...box.querySelectorAll('.exp-deck > i')].filter(painted).map((s) => ({ s, b: r(s) })),
    ];
    const vis = [...box.querySelectorAll<HTMLElement>('.exp-caps > .exp-cap')].filter(painted);
    const cap = vis[0] ?? null;
    const capR = cap ? r(cap) : null;
    const keysEl = box.querySelector<HTMLElement>('.strip-keys');
    const keys = keysEl ? r(keysEl) : null;
    const hits = (x: { l: number; t: number; r: number; b: number } | null, pad = 0) =>
      x ? cardBoxes.filter(({ b }) => b.l < x.r && b.r > x.l && b.t < x.b + 0 && b.b + pad > x.t).length : 0;
    return {
      count,
      n: slides.length,
      clips,
      card,
      cap: cap ? (cap.textContent ?? '').trim() : null,
      capClipped: cap ? cap.scrollHeight > cap.clientHeight + 0.5 : false,
      capRow: box.querySelector<HTMLElement>('.exp-caps') ? box.querySelector<HTMLElement>('.exp-caps')!.scrollHeight > box.querySelector<HTMLElement>('.exp-caps')!.clientHeight + 0.5 : false,
      // A card (or edge) over the caption, or within 8 px above it.
      capHit: hits(capR, 8),
      keysHit: hits(keys),
      prev: box.querySelector('[data-testid=strip-prev]')?.getAttribute('aria-disabled'),
      next: box.querySelector('[data-testid=strip-next]')?.getAttribute('aria-disabled'),
      x: window.scrollX,
      y: window.scrollY,
    };
  });

const capOf = (page: Page, i: number) =>
  page.evaluate(async (i) => {
    const d = new DOMParser().parseFromString(await (await fetch('/experience/')).text(), 'text/html');
    return (d.querySelectorAll('article#forge .exp-media > .exp-slide')[i].querySelector('.exp-cap')?.textContent ?? '').trim();
  }, i);

/** A mouse drag of `frac` of the top card's width to the left; checks the caption row and counter mid-drag. */
async function mouseDrag(page: Page, sel: string, frac: number, label: string) {
  const s = await look(page, sel);
  const x0 = s.card.l + s.card.w * 0.8;
  const y = s.card.t + s.card.h * 0.4;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(x0 - (s.card.w * frac * i) / 12, y);
  await page.waitForTimeout(80);
  const mid = await look(page, sel);
  expect(mid.capHit, `${label} mid-drag: no card over the caption`).toBe(0);
  expect(mid.keysHit, `${label} mid-drag: no card over the counter and keys`).toBe(0);
  await page.mouse.up();
  await page.waitForTimeout(800);
  return look(page, sel);
}

const desktopWidths = [1440, 1190, 1470];
const sizes = () => (test.info().project.name === 'd1440' ? desktopWidths : [390]);

test('at rest the top card is whole, on /experience/ and in Home\'s Forge Full view @d1440 @wk390 @t390', async ({ page }) => {
  for (const w of sizes()) {
    if (w !== 390) await page.setViewportSize({ width: w, height: w === 1190 ? 800 : 900 });
    await forge(page);
    const s = await look(page, FORGE);
    expect(s.count, `${w}: counter`).toBe('1 / 3');
    expect(s.clips, `${w} /experience/: the top card is cut by nothing`).toEqual([]);
    expect(s.x, `${w}: no sideways page scroll`).toBe(0);
    await openFull(page);
    const f = await look(page, FULL);
    expect(f.count, `${w} Home: counter`).toBe('1 / 2');
    expect(f.clips, `${w} Home Full view: the top card is cut by nothing`).toEqual([]);
  }
});

test('a mouse drag of 30% springs back, 60% commits, and nothing covers the caption row @d1440 @wk390', async ({ page }) => {
  const c2 = await (async () => {
    await forge(page);
    return capOf(page, 1);
  })();
  for (const w of sizes()) {
    if (w !== 390) await page.setViewportSize({ width: w, height: w === 1190 ? 800 : 900 });
    await forge(page);
    const back = await mouseDrag(page, FORGE, 0.3, `${w} 30%`);
    expect(back.count, `${w} 30%: springs back`).toBe('1 / 3');
    expect(back.clips, `${w} 30%: whole again`).toEqual([]);
    const on = await mouseDrag(page, FORGE, 0.6, `${w} 60%`);
    expect(on.count, `${w} 60%: commits`).toBe('2 / 3');
    expect(on.cap, `${w} 60%: slide 2's caption`).toBe(c2);
    expect(on.clips, `${w} 60%: the new top card is whole`).toEqual([]);
    expect(on.capHit, `${w}: no card over the caption at rest`).toBe(0);
  }
});

test('the keys and the arrow keys move one card; the ends are disabled @d1440 @wk390', async ({ page }) => {
  await forge(page);
  const next = page.locator(`${FORGE} [data-testid=strip-next]`);
  const prev = page.locator(`${FORGE} [data-testid=strip-prev]`);
  let s = await look(page, FORGE);
  expect([s.prev, s.next]).toEqual(['true', 'false']);
  await press(next);
  await expect.poll(async () => (await look(page, FORGE)).count).toBe('2 / 3');
  await press(next);
  await expect.poll(async () => (await look(page, FORGE)).count).toBe('3 / 3');
  await page.waitForTimeout(500);
  s = await look(page, FORGE);
  expect([s.prev, s.next]).toEqual(['false', 'true']);
  expect(s.clips, 'the last card is whole').toEqual([]);
  await next.dispatchEvent('click');
  await page.waitForTimeout(400);
  expect((await look(page, FORGE)).count, 'past the end: nothing').toBe('3 / 3');
  await press(prev);
  await expect.poll(async () => (await look(page, FORGE)).count).toBe('2 / 3');
  await page.locator(`${FORGE} .exp-media`).focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await look(page, FORGE)).count).toBe('1 / 3');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(400);
  s = await look(page, FORGE);
  expect(s.count, 'before the start: nothing').toBe('1 / 3');
  expect([s.prev, s.next]).toEqual(['true', 'false']);
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await look(page, FORGE)).count).toBe('2 / 3');
  await page.waitForTimeout(500);
  expect((await look(page, FORGE)).clips).toEqual([]);
});

test('a touch swipe commits; a vertical swipe over the deck scrolls the page @t390', async ({ page }) => {
  await forge(page);
  await page.locator(FORGE).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  let s = await look(page, FORGE);
  await touchGesture(page, { x: Math.round(s.card.l + s.card.w * 0.85), y: Math.round(s.card.t + s.card.h * 0.5), dx: Math.round(s.card.w * 0.6), dy: 0, speed: 600, fling: false });
  await page.waitForTimeout(900);
  s = await look(page, FORGE);
  expect(s.count, 'the swipe commits').toBe('2 / 3');
  expect(s.clips, 'the new top card is whole').toEqual([]);
  expect(s.x, 'no sideways page scroll').toBe(0);
  const y0 = s.y;
  await touchGesture(page, { x: Math.round(s.card.l + s.card.w * 0.5), y: Math.round(s.card.t + s.card.h * 0.6), dx: 0, dy: 200, speed: 600, fling: false });
  await page.waitForTimeout(500);
  s = await look(page, FORGE);
  expect(s.y - y0, 'the page scrolled down').toBeGreaterThan(100);
  expect(s.count, 'and the deck stayed').toBe('2 / 3');
});

test('the caption is never clipped and no card covers it @d1440 @wk390 @t390', async ({ page }) => {
  for (const w of sizes()) {
    if (w !== 390) await page.setViewportSize({ width: w, height: w === 1190 ? 800 : 900 });
    await forge(page);
    for (let i = 0; i < 3; i++) {
      if (i) {
        await page.locator(`${FORGE} [data-testid=strip-next]`).click();
        await page.waitForTimeout(600);
      }
      const s = await look(page, FORGE);
      expect(s.cap, `${w} card ${i + 1}: a caption shows`).toBeTruthy();
      expect(s.capClipped, `${w} card ${i + 1}: its descenders show`).toBe(false);
      expect(s.capRow, `${w} card ${i + 1}: the caption row holds its tallest caption`).toBe(false);
      expect(s.capHit, `${w} card ${i + 1}: no card or edge over the caption, or within 8 px above it`).toBe(0);
      expect(s.keysHit, `${w} card ${i + 1}: no card over the counter and keys`).toBe(0);
    }
  }
});

test('reduced motion: an instant swap, nothing moves or fades (U115) @rm1440', async ({ page }) => {
  await forge(page);
  await page.locator(`${FORGE} [data-testid=strip-next]`).click();
  const an = await page.locator(`${FORGE} .exp-media`).evaluate((m) => m.getAnimations({ subtree: true }).length);
  expect(an, 'no transition or animation').toBe(0);
  const s = await look(page, FORGE);
  expect(s.count).toBe('2 / 3');
  expect(s.clips).toEqual([]);
});

test.describe("the owner's window (1190 × 800, DPR 2)", () => {
  test.use({ viewport: { width: 1190, height: 800 }, deviceScaleFactor: 2 });
  test('at rest and after each key the top card is whole @d1440', async ({ page }) => {
    await forge(page);
    for (let i = 0; i < 3; i++) {
      if (i) {
        await page.locator(`${FORGE} [data-testid=strip-next]`).click();
        await page.waitForTimeout(700);
      }
      const s = await look(page, FORGE);
      expect(s.count).toBe(`${i + 1} / 3`);
      expect(s.clips, `card ${i + 1}: cut by nothing`).toEqual([]);
      expect(s.capHit, `card ${i + 1}: no card or edge over the caption`).toBe(0);
    }
  });
});

test('nothing around the deck scrolls sideways, and nothing of a card shows above the top one @d1440', async ({ page }) => {
  for (const [w, h] of [[1440, 900], [1190, 800], [1024, 768], [390, 844], [360, 640], [320, 640]]) {
    await page.setViewportSize({ width: w, height: h });
    await forge(page);
    const r = await page.locator(FORGE).evaluate((box) => {
      const media = box.querySelector<HTMLElement>('.exp-media')!;
      const over: string[] = [];
      for (let el: Element | null = media.parentElement; el; el = el.parentElement) {
        const x = getComputedStyle(el).overflowX;
        if ((x === 'auto' || x === 'scroll' || el === document.documentElement) && el.scrollWidth > el.clientWidth + 1)
          over.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')}: ${el.scrollWidth} > ${el.clientWidth}`);
      }
      // The deck's clip: everything above the top card's top edge is cut.
      const clip = getComputedStyle(media).clipPath;
      return { over, clip };
    });
    expect(r.over, `${w}: no sideways scroll`).toEqual([]);
    expect(r.clip, `${w}: the deck is clipped at the top card's top`).toMatch(/^inset\(0px /);
  }
});

test('a trackpad swipe moves one card per gesture; a vertical wheel scrolls the frame @d1440', async ({ page }) => {
  await forge(page);
  const s = await look(page, FORGE);
  await page.mouse.move(s.card.l + s.card.w / 2, s.card.t + s.card.h / 2);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(40, 0);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(400);
  expect((await look(page, FORGE)).count, 'one gesture, one card').toBe('2 / 3');
  await page.mouse.wheel(-40, 0);
  await page.waitForTimeout(400);
  expect((await look(page, FORGE)).count, 'back').toBe('1 / 3');
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.getByTestId('reading-frame').evaluate((f) => f.scrollTop)).toBeGreaterThan(100);
  expect((await look(page, FORGE)).count).toBe('1 / 3');
});

/**
 * The uiux deck backlog (U115–U120). U115: the card going by double-exposed on top of the new one for ~300 ms. U116: at
 * 1920 the deck left over half the frame empty. U117: a one-slide item's media was bigger than a deck's (609 vs 520 px at
 * 1440) and had no card edge. U118: at 390 the caption shared its row with the keys. U119: Evals said "In Leena's product"
 * twice. U120: Home's Full view deck edges came within 3–5 px of the text column.
 */
test('U115: the card going by is under the new one and gone within 120 ms @d1440', async ({ page }) => {
  await forge(page);
  const r = await page.locator(`${FORGE} .exp-media`).evaluate(
    (m) =>
      new Promise<{ z: number[]; at60: number; at140: number }>((resolve) => {
        const [a, b] = [...m.children] as HTMLElement[];
        m.parentElement!.querySelector<HTMLElement>('[data-testid=strip-next]')!.click();
        const t0 = performance.now();
        let at60 = -1;
        const tick = () => {
          const t = performance.now() - t0;
          if (at60 < 0 && t >= 60) at60 = Number(getComputedStyle(a).opacity);
          if (t >= 140) return resolve({ z: [Number(getComputedStyle(a).zIndex), Number(getComputedStyle(b).zIndex)], at60, at140: Number(getComputedStyle(a).opacity) });
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
  expect(r.z[0], 'the card going by sits under the new top card').toBeLessThan(r.z[1]);
  expect(r.at60, 'fading by 60 ms').toBeLessThan(0.9);
  expect(r.at140, 'gone by 140 ms').toBeLessThanOrEqual(0.01);
});

const ITEMS = ['forge', 'streaming', 'voice', 'evals', 'matching', 'backend', 'forms'];
test('U117: a one-slide item has a deck card\'s edge and size; U116: at 1920 the deck fills the frame @d1440', async ({ page }) => {
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: h });
    const sizes: Record<string, number> = {};
    for (const id of ITEMS) {
      await page.goto('about:blank');
      await page.goto(`/experience/#${id}`);
      await engineOn(page);
      await page.waitForTimeout(500);
      const r = await page.locator(`article#${id}`).evaluate((a) => {
        const d = a.querySelector<HTMLElement>('.exp-slide[data-d="0"] .dsl') ?? a.querySelector<HTMLElement>('.exp-media .dsl')!;
        const f = a.closest('.exp-frame')!.getBoundingClientRect();
        return { w: d.getBoundingClientRect().width, edge: getComputedStyle(d).boxShadow, share: (d.getBoundingClientRect().right - f.left) / f.width };
      });
      sizes[id] = Math.round(r.w);
      expect(r.edge, `${w} ${id}: the card's hairline edge`).toContain('0px 0px 0px 1px');
      if (w === 1920) expect(r.share, `${w} ${id}: the card reaches 70% of the frame`).toBeGreaterThanOrEqual(0.7);
    }
    expect(new Set(Object.values(sizes)).size, `${w}: one card size for every item ${JSON.stringify(sizes)}`).toBe(1);
  }
});

test('U118: at 390 the caption has its own line, the counter and keys under it @t390 @wk390', async ({ page }) => {
  await forge(page);
  const r = await page.locator(FORGE).evaluate((box) => {
    const cap = box.querySelector('.exp-caps')!.getBoundingClientRect();
    const keys = box.querySelector('.strip-keys')!.getBoundingClientRect();
    const strip = box.getBoundingClientRect();
    return { capW: cap.width, stripW: strip.width, below: keys.top - cap.bottom, pretty: getComputedStyle(box.querySelector('.exp-caps > .exp-cap')!).getPropertyValue('text-wrap') };
  });
  expect(Math.abs(r.capW - r.stripW), 'the caption spans the deck').toBeLessThanOrEqual(1);
  expect(r.below, 'the counter and keys under the caption').toBeGreaterThanOrEqual(0);
});

test('U119: Evals says "In Leena\'s product" once @d1440', async ({ page }) => {
  await page.goto('/experience/#evals');
  await engineOn(page);
  const n = await page.locator('article#evals .exp-strip').evaluate((box) => {
    const caps = [...box.querySelectorAll('.exp-caps > .exp-cap')].filter((c) => (c.textContent ?? '').includes("In Leena's product")).length;
    const drawn = [...box.querySelectorAll('.exp-slide')[0].querySelectorAll('svg text')].filter((t) => t.getBoundingClientRect().width > 0 && (t.textContent ?? '').includes("In Leena's product")).length;
    return caps + drawn;
  });
  expect(n).toBe(1);
});

test("U120: the Full view deck's back edges keep 16 px from the text column @d1440", async ({ page }) => {
  for (const [w, h] of [[1920, 1080], [1440, 900], [1190, 800], [1024, 768]]) {
    await page.setViewportSize({ width: w, height: h });
    await openFull(page);
    const gap = await page.locator('[data-testid=takeover][data-art=forge][data-open]').evaluate((t) => {
      const cards = [...t.querySelectorAll('.exp-strip .exp-slide')].filter((c) => getComputedStyle(c).visibility !== 'hidden' && Number(getComputedStyle(c).opacity) > 0.02);
      const right = Math.max(...cards.map((c) => c.getBoundingClientRect().right));
      const text = [...t.querySelectorAll('.body > *')].filter((e) => !e.matches('.pcol, .shot') && e.getBoundingClientRect().width > 0);
      return Math.min(...text.map((e) => e.getBoundingClientRect().left)) - right;
    });
    expect(gap, `${w}: gap to the text column`).toBeGreaterThanOrEqual(16);
  }
});

test('E2: at 1920 the drawing fills 90% or more of its card (no wide empty margin), on /experience/ and Home @d1440', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const fill = (sel: string) =>
    page.locator(sel).first().evaluate((d) => {
      const art = [...d.querySelectorAll('svg, img')].find((s) => s.getBoundingClientRect().width > 0)!;
      return art.getBoundingClientRect().width / d.clientWidth;
    });
  for (const id of ['forge', 'evals', 'streaming']) {
    await page.goto('about:blank');
    await page.goto(`/experience/#${id}`);
    await engineOn(page);
    await page.waitForTimeout(500);
    expect(await fill(`article#${id} .exp-slide[data-d="0"] .dsl`), id).toBeGreaterThanOrEqual(0.9);
  }
  await openFull(page);
  expect(await fill(`${FULL} .exp-slide[data-d="0"] .dsl`), 'Home Full view').toBeGreaterThanOrEqual(0.9);
});

test('the drawing sits centred in its card @d1440', async ({ page }) => {
  for (const [w, h] of [[1920, 1080], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const id of ['forge', 'evals', 'streaming']) {
      await page.goto('about:blank');
      await page.goto(`/experience/#${id}`);
      await engineOn(page);
      await page.waitForTimeout(500);
      const g = await page.locator(`article#${id} .exp-slide[data-d="0"] .dsl`).evaluate((d) => {
        const c = d.getBoundingClientRect();
        const a = [...d.querySelectorAll('svg, img')].find((s) => s.getBoundingClientRect().width > 0)!.getBoundingClientRect();
        return { x: Math.abs(a.left - c.left - (c.right - a.right)), y: Math.abs(a.top - c.top - (c.bottom - a.bottom)) };
      });
      expect(g.x, `${w} ${id}: left and right gaps`).toBeLessThanOrEqual(2);
      expect(g.y, `${w} ${id}: top and bottom gaps`).toBeLessThanOrEqual(2);
    }
  }
});

test("the drawing sits centred in Home's Full view deck at 1920 @d1440", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openFull(page);
  const x = await page.locator(`${FULL} .exp-slide[data-d="0"] .dsl`).evaluate((d) => {
    const c = d.getBoundingClientRect();
    const a = [...d.querySelectorAll('svg, img')].find((s) => s.getBoundingClientRect().width > 0)!.getBoundingClientRect();
    return Math.abs(a.left - c.left - (c.right - a.right));
  });
  expect(x, 'left and right gaps').toBeLessThanOrEqual(2);
});
