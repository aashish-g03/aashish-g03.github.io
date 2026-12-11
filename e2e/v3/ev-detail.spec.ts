import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { touch, touchGesture } from './lib';
import { moves, still } from './media';
import { atBoard, card, expectOpen, layer, row } from './scenarios/board';

/**
 * The project detail screen's behaviour (§7.13.4, §7.13.1, §7.15; Task 42), on the release build with real input: the
 * label under an open detail, the media strip (drag, wheel, swipe, fades, pinch), the entrance, the scroll cue,
 * "Read another" and a resize while read.
 */

/** Reads `slug` from /projects/: a press on its card (≥ bp-list) or a tap on its row (phones). */
async function openFromProjects(page: Page, slug = 'crewmate') {
  await atBoard(page, 'projects');
  if (touch()) await row(page, slug).tap();
  else await card(page, slug).click();
  await expectOpen(page, slug);
}

// U87 (coord, Dec 5; reverses U26's item name): the bar's label never goes blank under an open detail; it is the
// section's name, "Projects", as on the page behind it and on a direct load.
test('the bar label names the section under an open detail @d1440 @t390', async ({ page }) => {
  await openFromProjects(page, 'spark-lakehouse-etl');
  const label = page.getByTestId('bar-label');
  await expect(label).toBeVisible();
  await expect.poll(() => label.textContent()).toBe('Projects');
  await page.goto('/projects/crewmate/');
  await page.waitForSelector('html[data-hydrated="1"]');
  await expect.poll(() => page.getByTestId('bar-label').textContent()).toBe('Projects');
});

// Item 1 (owner, 2026-11-29): no empty media area, ever. Every project's detail strip holds at least one painted media
// box the size of one 16:10 slide at the strip's height (spark's one scene slide is the floor), on a direct load,
// at every size (a read renders the same Detail).
for (const tag of ['@d1440', '@d1024', '@t390'])
  test(`every project's strip has a painted media box ${tag}`, async ({ page }) => {
    for (const slug of ['handoff-graph', 'crewmate', 'spark-lakehouse-etl', 'resume-forge']) {
      await page.goto(`/projects/${slug}/`);
      await page.waitForSelector('html[data-hydrated="1"]');
      const d = page.getByTestId('detail');
      if (slug === 'resume-forge') {
        // U112 / U111d: its media is the real scoring test as text, a box sized by its lines (no 16:10 slide).
        const t = await d.evaluate((el) => {
          const f = el.querySelector<HTMLElement>('.dsc-sbox > .dtest');
          return f ? { h: f.getBoundingClientRect().height, text: f.innerText } : null;
        });
        expect(t, `${slug}: the test's box`).not.toBeNull();
        expect(t!.text, `${slug}: real text`).toContain('computeMatch(sampleResume, jdWeightTest)');
        expect(t!.h, `${slug}: tall`).toBeGreaterThan(120);
        continue;
      }
      const box = await d.evaluate((el) => {
        const strip = el.querySelector('.dsc-sbox > .exp-strip > .exp-media, .dsc-strip');
        const s = strip?.querySelector('.exp-slide[data-d="0"] .dsl, .dsl');
        if (!strip || !s) return null;
        const r = s.getBoundingClientRect();
        // Painted: an image with pixels, an SVG drawing, or a scene.
        const img = s.querySelector('img');
        const painted = !!s.querySelector('svg') || (!!img && img.naturalWidth > 0) || !!img?.getAttribute('data-defer-src');
        return { w: r.width, h: r.height, painted, sh: strip.getBoundingClientRect().height };
      });
      expect(box, `${slug}: a strip with a slide`).not.toBeNull();
      expect(box!.painted, `${slug}: painted`).toBe(true);
      expect(box!.w, `${slug}: 16:10 wide`).toBeGreaterThanOrEqual(box!.h * 1.6 - 2);
      expect(box!.h, `${slug}: tall`).toBeGreaterThan(120);
    }
  });

// U18 and the recording's 0b/0c/0e: the layer's first frame already holds the media (no blank sheet, no fade of the
// strip), revealed by the liquid edge; the title enters letter by letter; on close the
// same node plays out with its media still painted.
test('a read: the media is in the layer\'s first frame, the title letter by letter, the close keeps the media @d1440', async ({ page }) => {
  await atBoard(page, 'projects');
  await page.evaluate(() => {
    const w = window as unknown as { __first: unknown; __mid: unknown };
    w.__first = null;
    w.__mid = null;
    const look = (l: Element) => {
      const strip = l.querySelector('.dsc-sbox > .exp-strip > .exp-media, .dsc-strip')!;
      const img = strip.querySelector<HTMLImageElement>('.exp-slide[data-d="0"] img, img');
      const letters = [...l.querySelectorAll('.dsc-t .l')].map((x) => Number(getComputedStyle(x).opacity));
      return {
        strip: Number(getComputedStyle(strip).opacity),
        img: !!img && img.complete && img.naturalWidth > 0,
        clip: l.getAnimations().some((a) => String((a.effect as KeyframeEffect).getKeyframes()[0]?.clipPath ?? '').startsWith('polygon')),
        letters,
      };
    };
    new MutationObserver((_, mo) => {
      const l = document.querySelector('[data-testid=detail-layer]');
      if (!l) return;
      mo.disconnect();
      (l as unknown as { __mark: boolean }).__mark = true;
      requestAnimationFrame(() => {
        w.__first = look(l);
        // ~200 ms into the entrance by its own clock (the liquid edge's currentTime): an animation made in a frame starts
        // at the next one, so a wall-clock 200 ms from the first frame landed either side of a frame boundary (the first
        // letter at .87 or > .9, in the full run).
        const edge = l.getAnimations().find((a) => String((a.effect as KeyframeEffect).getKeyframes()[0]?.clipPath ?? '').startsWith('polygon'));
        const at = () => {
          if (!edge || Number(edge.currentTime ?? 0) >= 200) w.__mid = look(l);
          else requestAnimationFrame(at);
        };
        requestAnimationFrame(at);
      });
    }).observe(document.body, { childList: true, subtree: true });
  });
  await card(page).click();
  await expectOpen(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __mid: unknown }).__mid)).not.toBeNull();
  type Look = { strip: number; img: boolean; clip: boolean; letters: number[] };
  const { first, mid } = await page.evaluate(() => {
    const w = window as unknown as { __first: Look; __mid: Look };
    return { first: w.__first, mid: w.__mid };
  });
  expect(first.strip, 'the strip at full opacity in the first frame').toBe(1);
  expect(first.img, 'the first slide decoded in the first frame').toBe(true);
  expect(first.clip, 'the liquid edge reveals the layer').toBe(true);
  expect(first.letters.length, 'one span per letter').toBe('crewmate'.length);
  expect(Math.max(...first.letters), 'no letter shown before the copy time').toBeLessThan(0.05);
  // Letter by letter: ~200 ms in, the first letters are in while the last are still entering.
  expect(mid.letters[0], 'the first letter').toBeGreaterThan(0.9);
  expect(mid.letters.at(-1)!, 'the last letter').toBeLessThan(mid.letters[0]);
  // Close: the same node plays out, its media still painted.
  await page.keyboard.press('Escape');
  const leaving = page.getByTestId('detail-leaving');
  await expect(leaving).toHaveCount(1);
  const kept = await leaving.evaluate((l) => {
    const img = l.querySelector('.exp-slide[data-d="0"] img') as HTMLImageElement | null;
    return { same: !!(l as unknown as { __mark?: boolean }).__mark, img: !!img && img.complete && img.naturalWidth > 0, strip: Number(getComputedStyle(l.querySelector('.dsc-sbox > .exp-strip > .exp-media')!).opacity) };
  });
  expect(kept, 'the closing layer').toEqual({ same: true, img: true, strip: 1 });
  await expect(leaving).toHaveCount(0, { timeout: 3000 });
});

// Owner, 4 Dec (recording 8.46.29 PM): on close the copy faded, the media row held alone ~0.7 s, then the screen went
// in one frame. The close is the entrance reversed. Sampled every frame from the close: no stretch of more than 100 ms
// where the title is gone and the screen has not moved (the media alone, holding); and the screen is never removed while
// still mostly shown (the frame before it goes has opacity < .3). With the scan (1440: ×, Escape and Back) and with the
// cross-fade (the list at 390).
const watchClose = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __close: { t: number; on: boolean; op: number; k: number; title: number }[] };
    w.__close = [];
    const t0 = performance.now();
    const tick = () => {
      const l = document.querySelector('[data-testid=detail-leaving]');
      if (l) {
        const cs = getComputedStyle(l);
        const m = new DOMMatrix(cs.transform === 'none' ? undefined : cs.transform);
        const ls = [...l.querySelectorAll('.dsc-first .dsc-t .l')].map((x) => Number(getComputedStyle(x).opacity));
        w.__close.push({ t: performance.now() - t0, on: true, op: Number(cs.opacity), k: Math.hypot(m.a, m.b), title: Math.max(0, ...ls) });
      } else w.__close.push({ t: performance.now() - t0, on: false, op: 0, k: 0, title: 0 });
      if (performance.now() - t0 < 2500) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
async function expectExit(page: Page) {
  await page.waitForTimeout(2600);
  const f = await page.evaluate(() => (window as unknown as { __close: { t: number; on: boolean; op: number; k: number; title: number }[] }).__close);
  const shown = f.filter((x) => x.on);
  expect(shown.length, 'the closing screen plays over several frames').toBeGreaterThan(5);
  const last = shown.at(-1)!;
  expect(last.op, 'the frame before the screen goes: its opacity').toBeLessThan(0.3);
  let hold = 0;
  let from = -1;
  for (const x of shown) {
    if (x.title < 0.05 && x.k > 0.999 && x.op > 0.99) {
      if (from < 0) from = x.t;
      hold = Math.max(hold, x.t - from);
    } else from = -1;
  }
  expect(hold, 'ms the media held alone, unmoved').toBeLessThanOrEqual(100);
  expect(f.at(-1)!.on, 'gone at the end').toBe(false);
}

for (const how of ['×', 'Escape', 'Back'] as const)
  test(`the close plays the entrance reversed, never the media alone then gone in a frame (${how}) @d1440`, async ({ page }) => {
    await atBoard(page, 'projects');
    await card(page).click();
    await expectOpen(page);
    await page.waitForTimeout(1500);
    await watchClose(page);
    if (how === '×') await layer(page).getByTestId('detail-close').click();
    else if (how === 'Escape') await page.keyboard.press('Escape');
    else await page.goBack();
    await expectExit(page);
  });

test('the list: a read closes with a cross-fade, never in one frame @t390', async ({ page }) => {
  await atBoard(page, 'projects');
  await row(page).tap();
  await expect(layer(page)).toBeVisible();
  await page.waitForTimeout(800);
  await watchClose(page);
  await layer(page).getByTestId('detail-close').tap();
  await expectExit(page);
});

// ---- the media deck (§7.13.4; owner, Dec 10: the Experience deck, lib/strip/deck.ts, replacing strip A's scroller) ----

type StripState = {
  /** The cards' places, data-d, in order (0 on top). */
  ds: string[];
  screen: number;
  count: string;
  keys: boolean[];
  /** Cards behind the top one that show (blank edges). */
  cards: number;
  /** Anything around the deck that scrolls sideways. */
  sideways: boolean;
};
/** The deck's places, the screen's own scroll, its counter, keys (aria-disabled) and edges. */
const stripState = (page: Page, scope = '[data-testid=detail]') =>
  page.locator(scope).first().evaluate((d): StripState => {
    const box = d.querySelector<HTMLElement>('.dsc-sbox > .exp-strip')!;
    const cards = [...box.querySelectorAll<HTMLElement>('.exp-media > .exp-slide')];
    let sideways = false;
    for (let el: Element | null = box; el; el = el.parentElement) {
      const ox = getComputedStyle(el).overflowX;
      if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 1) sideways = true;
    }
    return {
      ds: cards.map((c) => c.dataset.d ?? ''),
      screen: (d.closest('.dsc') as HTMLElement | null)?.scrollTop ?? (d as HTMLElement).scrollTop ?? scrollY,
      count: (box.querySelector<HTMLElement>('[data-testid=strip-count]')?.innerText ?? '').trim(),
      keys: [...box.querySelectorAll('[data-testid=strip-prev], [data-testid=strip-next]')].map((k) => k.getAttribute('aria-disabled') === 'true'),
      cards: cards.filter((c) => ['1', '2'].includes(c.dataset.d ?? '') && getComputedStyle(c).visibility !== 'hidden').length,
      sideways,
    };
  });
const stripOf = (page: Page) => page.getByTestId('detail').first().locator('.dsc-sbox > .exp-strip > .exp-media');

/** A finger swipe over the deck (CDP touch gesture at its centre), `dy` px up the screen, `dx` px to the left. */
async function swipeStrip(page: Page, dy: number, dx = 0) {
  const b = (await stripOf(page).boundingBox())!;
  await touchGesture(page, { x: Math.round(b.x + b.width * (dx ? 0.85 : 0.5)), y: Math.round(b.y + b.height / 2), dx, dy, speed: 800, fling: false });
}

async function wheelStrip(page: Page, dy: number, times = 1) {
  const b = (await stripOf(page).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  for (let i = 0; i < times; i++) {
    await page.mouse.wheel(0, dy);
    await page.waitForTimeout(40);
  }
}

/**
 * The read's liquid edge has revealed the whole layer: until then a press outside the edge lands on the board under it
 * (measured: a drag started 25–30 ms after the open hit the board's list row, the strip never moved).
 */
const revealed = (page: Page) =>
  expect
    .poll(() =>
      page.getByTestId('detail-layer').evaluate((l) =>
        l.getAnimations().filter((a) => a.playState === 'running' && String((a.effect as KeyframeEffect).getKeyframes()[0]?.clipPath ?? '').startsWith('polygon')).length,
      ),
    )
    .toBe(0);

/**
 * The deck in the poster layer: one whole card, two blank edges behind it, "1 / 5" and the keys; nothing scrolls sideways.
 * A mouse drag past 40% takes the top card off; a vertical wheel gesture steps it a card and, at its end, scrolls the
 * screen; the keys step it and stop at an end.
 */
async function stripWorks(page: Page) {
  if (await page.getByTestId('detail-layer').count()) await revealed(page);
  const s0 = await stripState(page);
  expect(s0.ds, 'the first card on top').toEqual(['0', '1', '2', '3', '3']);
  expect(s0.count).toBe('1 / 5');
  expect(s0.keys).toEqual([true, false]);
  expect(s0.cards, 'two edges behind').toBe(2);
  expect(s0.sideways, 'nothing scrolls sideways').toBe(false);
  // A mouse drag of 60% of the card commits.
  const b = (await stripOf(page).boundingBox())!;
  const y = b.y + b.height / 2;
  const x0 = b.x + b.width * 0.8;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x0 - (b.width * 0.6 * i) / 12, y);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await expect.poll(async () => (await stripState(page)).count).toBe('2 / 5');
  expect((await stripState(page)).ds).toEqual(['-1', '0', '1', '2', '3']);
  // A vertical wheel gesture steps it a card and leaves the screen where it is…
  await page.waitForTimeout(300);
  await wheelStrip(page, 120, 2);
  await expect.poll(async () => (await stripState(page)).count).toBe('3 / 5');
  await page.waitForTimeout(400);
  await wheelStrip(page, 120, 2);
  await expect.poll(async () => (await stripState(page)).count).toBe('4 / 5');
  await page.waitForTimeout(400);
  await wheelStrip(page, 120, 2);
  await expect.poll(async () => (await stripState(page)).count).toBe('5 / 5');
  const s3 = await stripState(page);
  expect(s3.screen, 'the screen did not scroll').toBe(s0.screen);
  expect(s3.keys, 'next at the end').toEqual([false, true]);
  expect(s3.cards, 'no edge behind the last card').toBe(0);
  // …the keys step it back and forth…
  await layerOrPage(page).getByTestId('strip-prev').click();
  await expect.poll(async () => (await stripState(page)).count).toBe('4 / 5');
  await layerOrPage(page).getByTestId('strip-next').click();
  await expect.poll(async () => (await stripState(page)).count).toBe('5 / 5');
  // …and at its end the wheel scrolls the screen.
  await page.waitForTimeout(400);
  await wheelStrip(page, 200, 2);
  await expect.poll(async () => (await stripState(page)).screen, { message: 'at the end the wheel scrolls the screen' }).toBeGreaterThan(s0.screen);
}
const layerOrPage = (page: Page) => page.getByTestId('detail').first();

// U88 on the deck: only the top card's media plays; the cards behind show ▶. After ›, the new top card's plays. A direct
// load at 1440 and a read opened from the board.
test('only the top card plays; the next one plays once it is on top @d1440', async ({ page }) => {
  const order = () =>
    page.getByTestId('detail').first().evaluate((d) => [...d.querySelectorAll('.dsc-sbox > .exp-strip button[data-testid^=pause-]')].slice(0, 2).map((b) => b.getAttribute('aria-pressed')));
  await page.goto('/projects/crewmate/');
  await page.waitForSelector('html[data-engine=on][data-hydrated="1"]');
  await expect.poll(order, { timeout: 8000 }).toEqual(['false', 'true']);
  await page.getByTestId('detail').first().getByTestId('strip-next').click();
  await expect.poll(order, { timeout: 8000 }).toEqual(['true', 'false']);
  await openFromProjects(page);
  await expect.poll(order, { timeout: 8000 }).toEqual(['false', 'true']);
});

test('the deck moves by drag, by wheel and by its keys @d1440', async ({ page }) => {
  await openFromProjects(page);
  await stripWorks(page);
});

// U38 on the deck: at 390 one whole card the column wide ("1 / 5", 44 × 44 keys), nothing scrolls sideways; a sideways
// swipe takes the top card off, an upward swipe over it scrolls the screen.
test('at 390 a sideways swipe moves the deck a card, an upward swipe over it scrolls the screen @t390', async ({ page }) => {
  await openFromProjects(page);
  await revealed(page);
  const box = await stripOf(page).evaluate((m) => {
    const c = m.querySelector('.exp-slide[data-d="0"] .dsl')!.getBoundingClientRect();
    return { w: m.getBoundingClientRect().width, cw: c.width, ch: c.height };
  });
  expect(Math.abs(box.cw / box.ch - 1.6), 'a 16:10 card').toBeLessThan(0.02);
  expect(box.cw, 'the card is the deck wide').toBeGreaterThan(box.w - 1);
  const s0 = await stripState(page);
  expect(s0.count).toBe('1 / 5');
  expect(s0.keys).toEqual([true, false]);
  expect(s0.sideways).toBe(false);
  for (const k of await layer(page).locator('.strip-key').all()) {
    const kb = (await k.boundingBox())!;
    expect(Math.min(kb.width, kb.height), 'a 44 × 44 touch target').toBeGreaterThanOrEqual(44);
  }
  await swipeStrip(page, 0, Math.round(box.w * 0.6));
  await expect.poll(async () => (await stripState(page)).count, { message: 'the sideways swipe moved the deck a card' }).toBe('2 / 5');
  const s1 = await stripState(page);
  expect(s1.screen, 'not the screen').toBe(s0.screen);
  await swipeStrip(page, 220);
  await expect.poll(async () => (await stripState(page)).screen, { message: 'an upward swipe over the deck scrolls the screen' }).toBeGreaterThan(s0.screen + 80);
  expect((await stripState(page)).count).toBe('2 / 5');
});

// U94 (uiux Pass 18): below 1024 the detail's keys page the strip, by touch and by mouse, and stay there: Next moves it a
// slide and Prev back (it used to land and spring back to slide 1: the snap stayed on through the key's move, since the
// rule that turns it off was the less specific one). At 390 and 768: the t390/t768 phones (taps), and a mouse at both.
for (const vp of [null, { width: 390, height: 844 }, { width: 768, height: 1024 }] as const)
  test(`U94: the detail's keys page the deck below 1024${vp ? ` with a mouse at ${vp.width}` : ' by tap'} @${vp ? 'd1440' : 't390 @t768'}`, async ({ page }) => {
    if (vp) await page.setViewportSize(vp);
    await page.goto('/projects/crewmate/');
    await page.waitForSelector('html[data-engine=on][data-hydrated="1"]');
    const d = page.getByTestId('detail').first();
    const next = d.getByTestId('strip-next');
    const prev = d.getByTestId('strip-prev');
    await next.scrollIntoViewIfNeeded();
    await expect.poll(async () => (await stripState(page)).count).toBe('1 / 5');
    const hit = vp ? (l: typeof next) => l.click() : (l: typeof next) => l.tap();
    const top = async () => (await stripState(page)).ds.indexOf('0');
    await hit(next);
    await page.waitForTimeout(700);
    let s = await stripState(page);
    expect([s.count, await top()], 'Next moved it a card and it stayed').toEqual(['2 / 5', 1]);
    await hit(next);
    await page.waitForTimeout(700);
    s = await stripState(page);
    expect([s.count, await top()], 'Next again').toEqual(['3 / 5', 2]);
    await hit(prev);
    await page.waitForTimeout(700);
    s = await stripState(page);
    expect([s.count, await top()], 'Prev back a card').toEqual(['2 / 5', 1]);
  });

// Pass 18 nit on the deck: nothing of the cards behind shows above the top card (their turn lifts a corner there): the
// deck clips everything above its top edge.
test('the deck never shows above the card it sits behind @d1440', async ({ page }) => {
  await page.goto('/projects/crewmate/');
  await page.waitForSelector('html[data-engine=on][data-hydrated="1"]');
  await page.waitForTimeout(800);
  const r = await stripOf(page).evaluate((m) => ({ clip: getComputedStyle(m).clipPath, top: m.getBoundingClientRect().top, card: m.querySelector('.exp-slide[data-d="0"]')!.getBoundingClientRect().top }));
  expect(r.clip, 'clipped at the top').toMatch(/^inset\(0px /);
  expect(Math.abs(r.card - r.top), 'the top card at the deck\'s top').toBeLessThanOrEqual(1);
});

// rstrip I-2: "Read another" fades the deck and the counter/keys row with the media, out and in: in no frame does a blank
// deck or a counter row stand while the strip it belongs to has faded (or before it has come in).
// rstrip minor 4: a trackpad's inertial flick (a stream of small wheel events, no pause) steps the strip one slide, not
// one per 340 ms move: the next gesture starts after a quiet moment.
test('one trackpad flick steps the detail deck one card @d1440', async ({ page }) => {
  await openFromProjects(page);
  await revealed(page);
  await expect.poll(async () => (await stripState(page)).count).toBe('1 / 5');
  const b = (await stripOf(page).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  for (let i = 0; i < 60; i++) {
    await page.mouse.wheel(0, 24);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(600);
  expect((await stripState(page)).count, 'one card for the one flick').toBe('2 / 5');
  // A second flick, after a pause, steps it again.
  for (let i = 0; i < 10; i++) {
    await page.mouse.wheel(0, 24);
    await page.waitForTimeout(16);
  }
  await expect.poll(async () => (await stripState(page)).count).toBe('3 / 5');
});

test('"Read another": the caption row and the keys fade with the deck, out and in @d1440', async ({ page }) => {
  await openFromProjects(page);
  await page.evaluate(() => {
    const w = window as unknown as { __sw: string[]; __swOn: boolean };
    w.__sw = [];
    w.__swOn = true;
    const op = (el: Element | null) => {
      if (!el || getComputedStyle(el).display === 'none') return null;
      let o = 1;
      for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
      return o;
    };
    const tick = () => {
      if (!w.__swOn) return;
      const d = document.querySelector('[data-testid=detail-layer] [data-testid=detail]');
      const strip = op(d?.querySelector('.dsc-sbox > .exp-strip > .exp-media') ?? null);
      if (strip !== null)
        for (const [name, sel] of [
          ['caption', '.exp-caps'],
          ['keys', '.strip-keys'],
        ] as const) {
          const o = op(d!.querySelector(sel));
          if (o !== null && o - strip > 0.15) w.__sw.push(`${d!.getAttribute('data-slug')} ${name} ${o.toFixed(2)} over strip ${strip.toFixed(2)}`);
        }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const link = layer(page).getByTestId('read-another-handoff-graph');
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(layer(page).getByTestId('detail')).toHaveAttribute('data-slug', 'handoff-graph');
  await page.waitForTimeout(1200);
  const bad = await page.evaluate(() => {
    const w = window as unknown as { __sw: string[]; __swOn: boolean };
    w.__swOn = false;
    return w.__sw;
  });
  expect(bad.slice(0, 6), `${bad.length} frames with the deck or keys standing over a faded strip`).toEqual([]);
});

test('"Read another" swaps the card @d1440 @t390', async ({ page }) => {
  await openFromProjects(page);
  const len = await page.evaluate(() => history.length);
  const link = layer(page).getByTestId('read-another-spark-lakehouse-etl');
  await link.scrollIntoViewIfNeeded();
  if (touch()) await link.tap();
  else await link.click();
  const d = layer(page).getByTestId('detail');
  await expect(d).toHaveAttribute('data-slug', 'spark-lakehouse-etl');
  await expect(layer(page).locator('.dsc-t')).toHaveText('spark-lakehouse-etl');
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-detail'))).toBe('spark-lakehouse-etl');
  await expect(page).toHaveURL(/\/projects\/spark-lakehouse-etl\/$/);
  expect(await page.evaluate(() => history.length), 'the entry is replaced, not pushed').toBe(len);
  // The screen from its top; the label stays the section's name (U87).
  await expect.poll(() => d.evaluate((el) => (el as HTMLElement).scrollTop)).toBe(0);
  await expect.poll(() => page.getByTestId('bar-label').textContent()).toBe('Projects');
  if (!touch()) {
    const seat = await card(page, 'spark-lakehouse-etl').evaluate((c) => c.style.transform);
    expect(seat, 'the new card seated').toContain('scale(');
  }
  // One Back (×) closes it, back at /projects/.
  await layer(page).getByTestId('detail-close').click();
  await expect(layer(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/projects\/$/);
});

// CP44c B-I2/I3: the detail's scenes are React's, keyed by the item. "Read another" between two scene-first items, both ways:
// the new item's scene moves, its pause control holds it and Play moves it again, and the old item's runtime is gone (its
// detached drawing, kept by the test, is never written again).
for (const [from, to, a, b] of [
  ['handoff-graph', 'spark-lakehouse-etl', 'handoff', 'spark'],
  ['spark-lakehouse-etl', 'handoff-graph', 'spark', 'handoff'],
] as const)
  test(`"Read another" ${a} → ${b}: the new scene moves and pauses, the old runtime is gone @d1440`, async ({ page }) => {
    await openFromProjects(page, from);
    const sceneOf = (id: string) => layer(page).locator(`.scn[data-testid=scene-${id}]`);
    await expect(sceneOf(a)).toBeVisible();
    await sceneOf(a).hover({ position: { x: 12, y: 12 } });
    expect(await moves(sceneOf(a)), `${a} moves before the swap`).toBe(true);
    // Keep the old drawing, then swap.
    await sceneOf(a).evaluate((el) => {
      (window as unknown as { __old: Element }).__old = [...el.querySelectorAll('svg')].find((s) => s.getBoundingClientRect().width > 0)!;
    });
    const link = layer(page).getByTestId(`read-another-${to}`);
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(layer(page).getByTestId('detail')).toHaveAttribute('data-slug', to);
    const scene = sceneOf(b);
    await scene.scrollIntoViewIfNeeded();
    // The swap's own entrance (the strip's cross-fade, the copy) has ended, so the pixels that change are the scene's: the
    // fade alone read as "moves" while the read's 2 s media hold still held the scene, and the presses below then fell inside
    // that hold (Play could not start it: the full run, 4 of 8 under load).
    await expect
      .poll(() => layer(page).evaluate((l) => l.getAnimations({ subtree: true }).filter((x) => x.playState === 'running').length), { timeout: 10_000 })
      .toBe(0);
    await scene.hover({ position: { x: 12, y: 12 } });
    expect(await moves(scene, 8000), `${b} moves after the swap`).toBe(true);
    // Moving means its runtime runs: its control shows II.
    await expect(layer(page).getByTestId(`pause-${b}`)).toHaveAttribute('aria-pressed', 'false');
    // The old runtime writes nothing more to its detached drawing.
    const snap = () => page.evaluate(() => (window as unknown as { __old: Element }).__old.innerHTML + String((window as unknown as { __old: Element }).__old.getAttribute('opacity')));
    const s0 = await snap();
    await page.evaluate(() => new Promise((r) => setTimeout(r, 1500)));
    expect(await snap(), `the ${a} runtime is disposed`).toBe(s0);
    expect(await page.evaluate(() => (window as unknown as { __old: Element }).__old.isConnected)).toBe(false);
    // Its pause control holds it; Play moves it again.
    const btn = layer(page).getByTestId(`pause-${b}`);
    await btn.click();
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(await still(scene), `${b} paused`).toBe(true);
    await btn.click();
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(await moves(scene), `${b} plays again`).toBe(true);
  });

/** The strip's bottom against the copy band's top (U25: ≥ 24 px). Resume Forge has no strip: its scoring test's box. */
const stripGap = (page: Page) =>
  page.getByTestId('detail').first().evaluate((d) => {
    const st = (d.querySelector('.dsc-sbox > .exp-strip') ?? d.querySelector('.dsc-strip') ?? d.querySelector('.dsc-first > .dsc-sbox'))!.getBoundingClientRect();
    const copy = [...d.querySelectorAll('.dsc-first .dsc-t, .dsc-first .dsc-sum, .dsc-first .dsc-pills, .dsc-first .dsc-figs')].map((e) => e.getBoundingClientRect().top);
    return Math.min(...copy) - st.bottom;
  });

test('resize while a card is read keeps it seated @d1440', async ({ page }) => {
  await openFromProjects(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  const slot = page.getByTestId('scanner').locator('.slot');
  await expect
    .poll(async () => {
      const [a, b] = await Promise.all([card(page).boundingBox(), slot.boundingBox()]);
      return Math.hypot(a!.x + a!.width / 2 - (b!.x + b!.width / 2), a!.y + a!.height / 2 - (b!.y + b!.height / 2));
    }, { message: 'seated in the moved slot' })
    .toBeLessThanOrEqual(2);
  // The screen re-fits: the strip stays 24 px clear of the copy band (U25).
  await expect.poll(() => stripGap(page)).toBeGreaterThanOrEqual(24);
});

// U25: at 1024×768 the figures hit the media strip; the strip now leaves the copy band at least 24 px.
test('every detail\'s strip clears its copy band by 24 px @d1024', async ({ page }) => {
  for (const slug of ['handoff-graph', 'crewmate', 'spark-lakehouse-etl', 'resume-forge']) {
    await page.goto(`/projects/${slug}/`);
    await page.waitForSelector('html[data-hydrated="1"]');
    await expect.poll(() => stripGap(page), { message: slug }).toBeGreaterThanOrEqual(24);
  }
});

test('the scroll cue fades after 40 px and returns at the top @d1440', async ({ page }) => {
  await openFromProjects(page);
  const screen = layer(page).locator('.dsc');
  const cue = layer(page).getByTestId('scroll-cue');
  await expect(cue).toHaveCSS('opacity', '1');
  await expect(cue).toContainText('scroll for more ↓');
  await screen.evaluate((d) => d.scrollTo({ top: 60 }));
  await expect(cue).toHaveCSS('opacity', '0');
  await screen.evaluate((d) => d.scrollTo({ top: 20 }));
  await page.waitForTimeout(250);
  await expect(cue, 'still away below the top').toHaveCSS('opacity', '0');
  await screen.evaluate((d) => d.scrollTo({ top: 0 }));
  await expect(cue).toHaveCSS('opacity', '1');
});

test('on a direct load of /projects/<slug>/: ×, Escape and the strip work the same @d1440 @t390', async ({ page }) => {
  await page.goto('/projects/crewmate/');
  await page.waitForSelector('html[data-engine=on][data-hydrated="1"]');
  await page.locator('[data-testid=board][data-ready="1"]').waitFor({ state: 'attached' });
  if (touch()) {
    await stripOf(page).scrollIntoViewIfNeeded();
    const w = (await stripOf(page).boundingBox())!.width;
    await swipeStrip(page, 0, Math.round(w * 0.6));
    await expect.poll(async () => (await stripState(page)).count).toBe('2 / 5');
  } else await stripWorks(page);
  // Escape from inside the detail (its strip focused) and × are the link to /projects/ (§4.2).
  await stripOf(page).focus();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/projects\/$/);
  await page.goto('/projects/crewmate/');
  await page.waitForSelector('html[data-hydrated="1"]');
  await page.getByTestId('detail-close').first().click();
  await expect(page).toHaveURL(/\/projects\/$/);
});

// U51 (§11 R12 "a direct load of /projects/<slug>/ shows the detail"): at and below bp-drawer the detail lies in the page
// under the board; a shared link must land on it, its top at the header + 16 px (as U28's deep links), not on the board.
for (const tag of ['@t768', '@t390'])
  for (const slug of ['handoff-graph', 'crewmate', 'spark-lakehouse-etl', 'resume-forge'])
    test(`a shared link to ${slug} lands on its detail ${tag}`, async ({ page }) => {
      await page.goto(`/projects/${slug}/`);
      await page.waitForSelector('html[data-hydrated="1"]', { state: 'attached' });
      const d = page.getByTestId('detail').first();
      const top = () => d.evaluate((el) => el.getBoundingClientRect().top);
      const pad = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
      await expect.poll(top, { timeout: 5000, message: `${slug}: the detail's top` }).toBeLessThanOrEqual(pad + 2);
      // Settled there after load (lazy images above it never push it away).
      await page.waitForFunction(() => document.readyState === 'complete');
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const t = await top();
      expect(t, `${slug}: the detail's top after load`).toBeGreaterThanOrEqual(pad - 2);
      expect(t).toBeLessThanOrEqual(pad + 2);
    });
