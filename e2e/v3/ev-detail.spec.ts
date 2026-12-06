import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { touch, touchGesture } from './lib';
import { moves, still } from './media';
import { capture, decode } from './pixels';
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
      const box = await d.evaluate((el) => {
        const strip = el.querySelector('.dsc-strip');
        const s = strip?.querySelector('.dsl');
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
      const strip = l.querySelector('.dsc-strip')!;
      const img = strip.querySelector('img');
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
    const img = l.querySelector('.dsc-strip img') as HTMLImageElement | null;
    return { same: !!(l as unknown as { __mark?: boolean }).__mark, img: !!img && img.complete && img.naturalWidth > 0, strip: Number(getComputedStyle(l.querySelector('.dsc-strip')!).opacity) };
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

// ---- the media strip (§7.13.4, §7.15) ----

type StripState = {
  left: number;
  top: number;
  max: number;
  fl: boolean;
  fr: boolean;
  wl: number;
  wr: number;
  cue: boolean;
  scales: number[];
  screen: number;
  count: string;
  keys: boolean[];
  cards: number;
  bits: string[];
};
/** The strip's scroll position, its fades, each slide's pinch, the screen's own scroll, and strip A's counter, keys
 * (aria-disabled), deck edges and any fragment of a slide not wholly in view. */
const stripState = (page: Page, scope = '[data-testid=detail]') =>
  page.locator(scope).first().evaluate((d): StripState => {
    const st = d.querySelector<HTMLElement>('.dsc-strip')!;
    const vert = getComputedStyle(st).overflowY === 'auto';
    const f = (s: string) => d.querySelector<HTMLElement>(s)!;
    const scaleY = (el: Element) => new DOMMatrix(getComputedStyle(el).transform === 'none' ? undefined : getComputedStyle(el).transform).d;
    return {
      left: st.scrollLeft,
      top: st.scrollTop,
      max: vert ? st.scrollHeight - st.clientHeight : st.scrollWidth - st.clientWidth,
      fl: getComputedStyle(f('.dsc-fade.l')).opacity === '1' || f('.dsc-fade.l').hasAttribute('data-on'),
      fr: f('.dsc-fade.r').hasAttribute('data-on'),
      wl: parseFloat(f('.dsc-fade.l').style.getPropertyValue('--w')) || 0,
      wr: parseFloat(f('.dsc-fade.r').style.getPropertyValue('--w')) || 0,
      cue: !!d.querySelector('.dsc-drag'),
      scales: [...st.querySelectorAll('.dsl')].map(scaleY),
      screen: (d.closest('.dsc') as HTMLElement | null)?.scrollTop ?? d.scrollTop,
      count: (d.querySelector<HTMLElement>('[data-testid=strip-count]')?.innerText ?? '').trim(),
      keys: [...d.querySelectorAll('[data-testid=strip-prev], [data-testid=strip-next]')].map((k) => k.getAttribute('aria-disabled') === 'true'),
      cards: [...d.querySelectorAll('.dsc-deck > i')].filter((i) => getComputedStyle(i).display !== 'none').length,
      bits: (() => {
        const r = st.getBoundingClientRect();
        return [...st.querySelectorAll<HTMLElement>('.dsi')].flatMap((x, i) => {
          const b = x.getBoundingClientRect();
          const w = Math.min(b.right, r.right) - Math.max(b.left, r.left);
          return w > 0.5 && w < b.width - 0.5 ? [`slide ${i + 1}: ${w.toFixed(1)} of ${b.width.toFixed(1)} px`] : [];
        });
      })(),
    };
  });
const stripOf = (page: Page) => page.getByTestId('detail').first().locator('.dsc-strip');

/** A mouse drag across the strip by `dx`. */
async function dragStrip(page: Page, dx: number) {
  const b = (await stripOf(page).boundingBox())!;
  const y = b.y + b.height / 2;
  const x0 = b.x + b.width * 0.6;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x0 + (dx * i) / 12, y);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
}

/** A finger swipe over the strip (CDP touch gesture at its centre), `dy` px up the screen, `dx` px to the left. */
async function swipeStrip(page: Page, dy: number, dx = 0) {
  const b = (await stripOf(page).boundingBox())!;
  await touchGesture(page, { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2), dx, dy, speed: 800, fling: false });
}

async function wheelStrip(page: Page, dy: number, times = 1) {
  const b = (await stripOf(page).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  for (let i = 0; i < times; i++) {
    await page.mouse.wheel(0, dy);
    await page.waitForTimeout(40);
  }
}

/** The horizontal strip: drag and wheel move it; fades only toward off-screen content, ≤ 48 px; the pinch never at an end. */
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
 * Strip A (owner, research 2 A; replaces the peek): two whole slides above bp-drawer and nothing of the rest, a deck of
 * blank edges behind the second, "1–2 / 4" and the keys; no "drag →" and no fade at rest. A mouse drag moves it (the
 * slides pinch while it moves) and it settles on a whole slide; a vertical wheel steps it a slide at a time and, at its
 * end, scrolls the screen; the keys step it and stop at an end.
 */
async function stripWorks(page: Page) {
  if (await page.getByTestId('detail-layer').count()) await revealed(page);
  const s0 = await stripState(page);
  expect(s0.left, 'at the start').toBe(0);
  expect(s0.cue, '"drag →" is gone').toBe(false);
  expect(s0.fl || s0.fr, 'no fade at rest: nothing is clipped').toBe(false);
  expect(s0.bits, 'no fragment of a slide').toEqual([]);
  expect(s0.count).toBe('1–2 / 4');
  expect(s0.keys).toEqual([true, false]);
  expect(s0.cards, 'two edges for the two slides to come').toBe(2);
  expect(s0.scales[0], 'no pinch at the true start').toBeGreaterThan(0.999);
  // Every slide fully in view at rest is unpinched (§7.15 "never over a slide fully in view"; rstrip I-1: the second of
  // two in view sat at scaleY ≈ 0.98).
  expect(await restPinch(page), 'no pinch on a slide fully in view at rest').toEqual([]);
  // A mouse drag: mid-way the slides pinch toward the edge with more content, by at most 12%; let go, a whole slide.
  const b = (await stripOf(page).boundingBox())!;
  const y = b.y + b.height / 2;
  const x0 = b.x + b.width * 0.6;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x0 - (400 * i) / 12, y);
    await page.waitForTimeout(16);
  }
  const mid = await stripState(page);
  expect(mid.left, 'a mouse drag scrolls it').toBeGreaterThan(150);
  expect(Math.min(...mid.scales), 'a pinch toward an edge').toBeLessThan(0.995);
  expect(Math.min(...mid.scales), 'at most ~12%').toBeGreaterThanOrEqual(0.875);
  await page.mouse.up();
  await expect.poll(async () => (await stripState(page)).count).toBe('2–3 / 4');
  await expect.poll(async () => (await stripState(page)).bits).toEqual([]);
  expect((await stripState(page)).cards).toBe(1);
  await expect.poll(() => restPinch(page), { message: 'unpinched once it rests on 2–3' }).toEqual([]);
  // A vertical wheel over it steps it a slide and leaves the screen where it is…
  await wheelStrip(page, 120, 2);
  await expect.poll(async () => (await stripState(page)).count).toBe('3–4 / 4');
  await expect.poll(async () => (await stripState(page)).bits).toEqual([]);
  const s3 = await stripState(page);
  expect(s3.screen, 'the screen did not scroll').toBe(s0.screen);
  expect(s3.keys, 'next at the end').toEqual([false, true]);
  expect(s3.cards, 'no edge behind the last slide').toBe(0);
  // …the keys step it back and forth…
  await layerOrPage(page).getByTestId('strip-prev').click();
  await expect.poll(async () => (await stripState(page)).count).toBe('2–3 / 4');
  await layerOrPage(page).getByTestId('strip-next').click();
  await expect.poll(async () => (await stripState(page)).count).toBe('3–4 / 4');
  // …and at its end the wheel scrolls the screen.
  await page.waitForTimeout(400);
  await wheelStrip(page, 200, 2);
  await expect.poll(async () => (await stripState(page)).screen, { message: 'at the end the wheel scrolls the screen' }).toBeGreaterThan(s0.screen);
}
const layerOrPage = (page: Page) => page.getByTestId('detail').first();
/** The slides fully in view whose picture is pinched (scaleY < .999), as "slide k: scale". */
const restPinch = (page: Page) =>
  stripOf(page).evaluate((st) => {
    const r = st.getBoundingClientRect();
    return [...st.querySelectorAll<HTMLElement>('.dsi')].flatMap((x, i) => {
      const b = x.getBoundingClientRect();
      if (b.left < r.left - 1 || b.right > r.right + 1) return [];
      const pic = x.querySelector('.dsl') ?? x;
      const t = getComputedStyle(pic).transform;
      const d = new DOMMatrix(t === 'none' ? undefined : t).d;
      return d < 0.999 ? [`slide ${i + 1}: ${d.toFixed(4)}`] : [];
    });
  });

// U88 (strip A): with two whole slides in view, the first one moves first (reading order), never the second; the other
// shows ▶. A direct load at 1440 and a read opened from the board.
test('the first of two slides in view is the one that plays @d1440', async ({ page }) => {
  const order = () =>
    page.getByTestId('detail').first().evaluate((d) => [...d.querySelectorAll('.dsc-strip button[data-testid^=pause-]')].slice(0, 2).map((b) => b.getAttribute('aria-pressed')));
  await page.goto('/projects/crewmate/');
  await page.waitForSelector('html[data-engine=on][data-hydrated="1"]');
  await expect.poll(order, { timeout: 8000 }).toEqual(['false', 'true']);
  await openFromProjects(page);
  await expect.poll(order, { timeout: 8000 }).toEqual(['false', 'true']);
});

test('the strip scrolls by drag and by wheel; edge fades follow the scroll position @d1440', async ({ page }) => {
  await openFromProjects(page);
  await stripWorks(page);
});

// U38 (§7.13.4 amended): at 390 the strip is the desktop's horizontal strip, never a scroll box inside the page. One
// whole slide shows (strip A: nothing of the next, "1 / 4", 44 × 44 keys); a sideways swipe moves it a slide, an upward
// swipe over it scrolls the screen.
test('at 390 the strip is horizontal: a sideways swipe moves it, an upward swipe over it scrolls the screen @t390', async ({ page }) => {
  await openFromProjects(page);
  await revealed(page);
  const box = await stripOf(page).evaluate((st) => {
    const r = st.getBoundingClientRect();
    const s = [...st.querySelectorAll('.dsl')].map((e) => e.getBoundingClientRect());
    return { vOver: st.scrollHeight - st.clientHeight, w: r.width, right: r.right, s0: s[0], s1: s[1] };
  });
  expect(box.vOver, 'no vertical scroll box').toBeLessThanOrEqual(1);
  expect(Math.abs(box.s0.width / box.s0.height - 1.6), 'a 16:10 slide').toBeLessThan(0.02);
  expect(box.s0.width, 'one slide the strip wide').toBeGreaterThan(box.w - 1);
  expect(box.s1.left, 'nothing of the next slide').toBeGreaterThanOrEqual(box.right);
  const s0 = await stripState(page);
  expect(s0.cue, '"drag →" is gone').toBe(false);
  expect(s0.count).toBe('1 / 4');
  expect(s0.keys).toEqual([true, false]);
  for (const k of await layer(page).locator('.strip-key').all()) {
    const kb = (await k.boundingBox())!;
    expect(Math.min(kb.width, kb.height), 'a 44 × 44 touch target').toBeGreaterThanOrEqual(44);
  }
  await swipeStrip(page, 0, 220);
  await expect.poll(async () => (await stripState(page)).count, { message: 'the sideways swipe moved the strip a slide' }).toBe('2 / 4');
  await expect.poll(async () => (await stripState(page)).bits).toEqual([]);
  const s1 = await stripState(page);
  expect(s1.screen, 'not the screen').toBe(s0.screen);
  await swipeStrip(page, 220);
  await expect.poll(async () => (await stripState(page)).screen, { message: 'an upward swipe over the strip scrolls the screen' }).toBeGreaterThan(s0.screen + 80);
  expect((await stripState(page)).top, 'the strip itself never scrolls vertically').toBe(0);
});

// U94 (uiux Pass 18): below 1024 the detail's keys page the strip, by touch and by mouse, and stay there: Next moves it a
// slide and Prev back (it used to land and spring back to slide 1: the snap stayed on through the key's move, since the
// rule that turns it off was the less specific one). At 390 and 768: the t390/t768 phones (taps), and a mouse at both.
for (const vp of [null, { width: 390, height: 844 }, { width: 768, height: 1024 }] as const)
  test(`U94: the detail's keys page the strip below 1024${vp ? ` with a mouse at ${vp.width}` : ' by tap'} @${vp ? 'd1440' : 't390 @t768'}`, async ({ page }) => {
    if (vp) await page.setViewportSize(vp);
    await page.goto('/projects/crewmate/');
    await page.waitForSelector('html[data-engine=on][data-hydrated="1"]');
    const d = page.getByTestId('detail').first();
    const next = d.getByTestId('strip-next');
    const prev = d.getByTestId('strip-prev');
    await next.scrollIntoViewIfNeeded();
    await expect.poll(async () => (await stripState(page)).count).toBe('1 / 4');
    const at = await stripOf(page).evaluate((st) => [...st.querySelectorAll<HTMLElement>('.dsi')].map((x) => x.offsetLeft));
    // Where the strip sits: the slide whose start it is at (within a px), or -1.
    const on = (left: number) => at.findIndex((x) => Math.abs(x - left) <= 1);
    const hit = vp ? (l: typeof next) => l.click() : (l: typeof next) => l.tap();
    await hit(next);
    await page.waitForTimeout(700);
    let s = await stripState(page);
    expect([s.count, on(s.left)], 'Next moved it a slide and it stayed').toEqual(['2 / 4', 1]);
    await hit(next);
    await page.waitForTimeout(700);
    s = await stripState(page);
    expect([s.count, on(s.left)], 'Next again').toEqual(['3 / 4', 2]);
    await hit(prev);
    await page.waitForTimeout(700);
    s = await stripState(page);
    expect([s.count, on(s.left)], 'Prev back a slide').toEqual(['2 / 4', 1]);
    expect(s.bits, 'no fragment of a slide').toEqual([]);
  });

// Pass 18 nit: the deck's blank edges sit behind and below the slide, never above it: the 4 rows over the deck's box read
// as the ground of the rows just above them (a rotated card's top-left corner used to peek ~90 × 2 px over the slide).
test('the deck never shows above the slide it sits behind @d1440', async ({ page }) => {
  await page.goto('/projects/crewmate/');
  await page.waitForSelector('html[data-engine=on][data-hydrated="1"]');
  await page.waitForTimeout(1200);
  const r = await page.getByTestId('detail').first().locator('.dsc-deck').evaluate((e) => {
    const b = e.getBoundingClientRect();
    return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width) };
  });
  expect(r.w, 'the deck is shown at 1440').toBeGreaterThan(100);
  const px = decode(await capture(page, { x: r.x, y: r.y - 12, width: Math.min(200, r.w), height: 12 }));
  const W = px.width;
  const H = px.height;
  const row = (y: number) => y * W * 4;
  const bad: string[] = [];
  // Rows above the deck's top (the last 4 of the 12), against the top row of the capture (8 px higher: the ground).
  const scale = H / 12;
  for (let y = Math.round(8 * scale); y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = row(y) + x * 4;
      const g = row(0) + x * 4;
      const d = Math.max(...[0, 1, 2].map((c) => Math.abs(px.data[i + c] - px.data[g + c])));
      if (d > 6) bad.push(`(${x}, ${y})`);
    }
  expect(bad.slice(0, 8), `${bad.length} pixels above the deck differ from the ground`).toEqual([]);
});

// rstrip I-2: "Read another" fades the deck and the counter/keys row with the media, out and in: in no frame does a blank
// deck or a counter row stand while the strip it belongs to has faded (or before it has come in).
// rstrip minor 4: a trackpad's inertial flick (a stream of small wheel events, no pause) steps the strip one slide, not
// one per 340 ms move: the next gesture starts after a quiet moment.
test('one trackpad flick steps the detail strip one slide @d1440', async ({ page }) => {
  await openFromProjects(page);
  await revealed(page);
  await expect.poll(async () => (await stripState(page)).count).toBe('1–2 / 4');
  const b = (await stripOf(page).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  for (let i = 0; i < 60; i++) {
    await page.mouse.wheel(0, 24);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(600);
  expect((await stripState(page)).count, 'one slide for the one flick').toBe('2–3 / 4');
  // A second flick, after a pause, steps it again.
  for (let i = 0; i < 10; i++) {
    await page.mouse.wheel(0, 24);
    await page.waitForTimeout(16);
  }
  await expect.poll(async () => (await stripState(page)).count).toBe('3–4 / 4');
});

// The owner's ruling (controller, batch D): where every slide is already in view (two on the detail above bp-drawer), there
// is nothing to page: no counter, no keys, no deck, as for a one-slide item. No item has exactly two slides today, so the
// crewmate read is cut to its first two (test-only) and re-laid out; at 390, where one shows, they stay.
test('a detail whose slides all show has no counter, keys or deck; where one shows it pages @d1440 @t390', async ({ page }) => {
  await page.goto('/projects/crewmate/');
  await page.waitForSelector('html[data-engine=on][data-hydrated="1"]');
  const d = page.getByTestId('detail').first();
  await d.evaluate((el) => {
    [...el.querySelectorAll('.dsc-track > .dsi')].slice(2).forEach((x) => x.remove());
    dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(300);
  const shownOf = (sel: string) => d.locator(sel).evaluate((e) => getComputedStyle(e).display !== 'none' && (e as HTMLElement).offsetWidth > 0);
  if (touch()) {
    expect(await shownOf('.strip-keys'), 'one slide at a time at 390: the keys show').toBe(true);
    return;
  }
  expect(await shownOf('.strip-keys'), 'no counter or keys').toBe(false);
  expect(await shownOf('.dsc-deck'), 'no deck').toBe(false);
});

test('"Read another": the deck and the keys row fade with the strip, out and in @d1440', async ({ page }) => {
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
      const strip = op(d?.querySelector('.dsc-strip') ?? null);
      if (strip !== null)
        for (const [name, sel] of [
          ['deck', '.dsc-deck'],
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

/** The strip's bottom against the copy band's top (U25: ≥ 24 px). */
const stripGap = (page: Page) =>
  page.getByTestId('detail').first().evaluate((d) => {
    const st = d.querySelector('.dsc-strip')!.getBoundingClientRect();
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
    await swipeStrip(page, 0, 220);
    await expect.poll(async () => (await stripState(page)).left).toBeGreaterThan(80);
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
