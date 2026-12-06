import type { Page } from '@playwright/test';
import { site } from '@/content/site';
import { test, expect } from './fixtures';
import { capture, decode } from './pixels';

/**
 * The proof drum under the hero sentence (§7.1, wow-hero). Its failure modes:
 * - the first proof is missing from the no-JS HTML, or another proof shows there;
 * - the rotation loops, or ends on a proof other than the first (§7.1 "nothing loops", WCAG 2.2.2);
 * - reduced motion still rolls it;
 * - hover or keyboard focus does not pause it;
 * - the segmented rule (the rotation hint, design D) does not follow the proof at the front, or its inactive segments
 *   read under 3:1 on the ground;
 * - touch and keyboard users have no way to stop it (WCAG 2.2.2), or its ticks are under 24 px (2.5.8);
 * - mid-roll a line shows at a steep angle (Chrome rasterizes its glyphs skewed);
 * - a screen reader misses a proof, or hears the rolling copy;
 * - a rolled-in proof becomes the LCP element in place of `p.hero-proof`.
 */

const { proofsLabel } = site.hero;
const proofs = site.hero.proofs.map((p) => `${p.lead} ${p.rest}`);
/** The screen-reader list reads each lead and its rest as one sentence, with a colon between. */
const spoken = site.hero.proofs.map((p) => `${p.lead}: ${p.rest}`);
const drum = (page: Page) => page.getByTestId('proof-drum');
/**
 * Holds the real reveal's idle sweep at the window (its `v3:idle` holds the loop's clock, and whether it runs depends on
 * the reveal), so a test that needs a turn gets one on the loop's own clock (CP10 I4, M11). Events a test dispatches itself
 * carry `t` and pass.
 */
const noSweep = (page: Page) =>
  page.addInitScript(() => addEventListener('v3:idle', (e) => void (!(e as Event & { t?: 1 }).t && e.stopImmediatePropagation()), true));
/** The loop has turned to proof 2 and the roll has settled: only that face shows. */
async function onSecond(page: Page) {
  await expect.poll(() => drum(page).getAttribute('data-drum-at'), { timeout: 9000 }).toBe('1');
  await expect.poll(async () => (await readDrum(page)).shown).toEqual([1]);
}

/** The drum's one CSS animation, or null: name, play state, duration and iterations. */
const anim = (page: Page) =>
  page.evaluate(() => {
    const wheel = document.querySelector('.hero-drum-wheel');
    const a = wheel?.getAnimations()[0] as CSSAnimation | undefined;
    if (!a) return null;
    const t = a.effect!.getComputedTiming();
    return { name: a.animationName, state: a.playState, duration: Number(t.duration), iterations: t.iterations };
  });

/** `lit`: the segments filled in full; `part`: the one filling (design D). */
type Drum = { front: number; shown: number[]; lit: number[]; part: number[] };

/**
 * The drum as it shows: the face turned to the front (from the wheel's angle), the faces shown (opacity 1) and the lit
 * ticks. With `seek`, every animation in the drum (the wheel, the faces' fades, the ticks: one clock) is first paused
 * at that time.
 */
const readDrum = (page: Page, seek?: number): Promise<Drum> =>
  page.evaluate((at) => {
    const root = document.querySelector<HTMLElement>('[data-testid=proof-drum]')!;
    if (at !== null)
      for (const a of root.getAnimations({ subtree: true })) {
        a.pause();
        if (at >= Number(a.effect!.getComputedTiming().endTime)) a.finish();
        else a.currentTime = at;
      }
    const m = new DOMMatrix(getComputedStyle(root.querySelector('.hero-drum-wheel')!).transform);
    const deg = (Math.atan2(m.m23, m.m22) * 180) / Math.PI;
    const shown = [...root.querySelectorAll('.hero-drum-face')].flatMap((f, i) => (getComputedStyle(f).opacity === '1' ? [i] : []));
    const fill = [...root.querySelectorAll('.hero-drum-tick')].map((t) => {
      const tr = getComputedStyle(t, '::after').transform;
      return tr === 'none' ? 1 : new DOMMatrix(tr).a;
    });
    return {
      front: (((Math.round(-deg / 90) % 4) + 4) % 4) as number,
      shown,
      lit: fill.flatMap((x, i) => (x > 0.999 ? [i] : [])),
      part: fill.flatMap((x, i) => (x > 0.001 && x <= 0.999 ? [i] : [])),
    };
  }, seek ?? null);
const frontAt = (page: Page, ms: number) => readDrum(page, ms);

/** Waits for the drum to settle after a stop (the 500 ms turn) and returns it, twice 1 s apart: it must not move. */
async function settledTwice(page: Page): Promise<[Drum, Drum, string, string]> {
  await page.waitForTimeout(800);
  const t1 = await page.locator('.hero-drum-wheel').evaluate((w) => getComputedStyle(w).transform);
  const a = await readDrum(page);
  await page.waitForTimeout(4500); // longer than a hold: a running cycle would have rolled
  const t2 = await page.locator('.hero-drum-wheel').evaluate((w) => getComputedStyle(w).transform);
  return [a, await readDrum(page), t1, t2];
}

test.describe('no JS', () => {
  test.use({ javaScriptEnabled: false });

  test('the drum shows the first proof, static; the others are hidden @d1440 @t390', async ({ page }) => {
    await page.goto('/');
    const faces = drum(page).locator('.hero-drum-face');
    await expect(faces).toHaveCount(proofs.length);
    await expect(faces.nth(0)).toHaveText(proofs[0]);
    await expect(faces.nth(0)).toBeVisible();
    await expect(faces.nth(0)).toBeInViewport();
    for (let i = 1; i < proofs.length; i++) await expect(faces.nth(i)).toBeHidden();
    await expect(drum(page).locator('.hero-drum-ticks')).toBeHidden();
    expect(await anim(page)).toBeNull();
  });
});

test('screen readers get every proof as one plain list; the rolling copy is hidden from them @d1440', async ({ page }) => {
  await page.goto('/');
  const list = page.getByTestId('hero-copy').getByRole('list', { name: proofsLabel });
  await expect(list.getByRole('listitem')).toHaveText(spoken);
  await expect(drum(page).locator('.hero-drum-view')).toHaveAttribute('aria-hidden', 'true');
  await expect(drum(page).locator('[aria-live], [role=status], [role=alert]')).toHaveCount(0);
});

test('?loop=0: the drum rolls through each proof once and rests on the first @d1440 @t390', async ({ page }) => {
  await page.goto('/?loop=0');
  const a = (await anim(page))!;
  expect(a, 'the drum animates').not.toBeNull();
  expect(a.iterations).toBe(1);
  expect(a.duration).toBeGreaterThanOrEqual(proofs.length * 3500);
  expect(a.duration).toBeLessThanOrEqual(proofs.length * 4500);
  const step = a.duration / proofs.length;
  // Mid-hold of each proof: that face is at the front and alone shows; the segments before it are full and its own fills.
  for (let i = 0; i < proofs.length; i++)
    expect(await frontAt(page, step * i + step / 2), `proof ${i + 1} at ${step * i + step / 2} ms`).toEqual({
      front: i,
      shown: [i],
      lit: [...Array(i).keys()],
      part: [i],
    });
  // The cycle's end: the rest state, the first proof and its segment full.
  expect(await frontAt(page, a.duration + 1000)).toEqual({ front: 0, shown: [0], lit: [0], part: [] });
  expect((await anim(page))?.state ?? 'finished').toBe('finished');
});

test('mid-roll, one face shows at a time and none at a steep angle (sampled every 4 ms) @d1440 @t390', async ({ page }) => {
  await page.goto('/?loop=0');
  const step = (await anim(page))!.duration / proofs.length;
  const sample = (ms: number) =>
    page.evaluate((t) => {
      const root = document.querySelector<HTMLElement>('[data-testid=proof-drum]')!;
      for (const a of root.getAnimations({ subtree: true })) {
        a.pause();
        a.currentTime = t;
      }
      const m = new DOMMatrix(getComputedStyle(root.querySelector('.hero-drum-wheel')!).transform);
      const wheel = (Math.atan2(m.m23, m.m22) * 180) / Math.PI;
      // Each visible face's own angle to the viewer: its rotateX (k · 90) plus the wheel's.
      return [...root.querySelectorAll('.hero-drum-face')].flatMap((f, k) => {
        const op = Number(getComputedStyle(f).opacity);
        const tilt = Math.abs((((k * 90 + wheel + 180) % 360) + 360) % 360 - 180);
        return op > 0.1 ? [{ k, op: +op.toFixed(2), tilt: +tilt.toFixed(1) }] : [];
      });
    }, ms);
  for (let r = 1; r <= proofs.length; r++) {
    const roll = step * r - 500; // roll r: the last 500 ms of proof r's share
    for (let t = roll - 8; t <= roll + 508; t += 4) {
      const seen = await sample(t);
      const at = `roll ${r}, +${t - roll} ms: ${JSON.stringify(seen)}`;
      expect(seen.length, at).toBeLessThanOrEqual(1);
      for (const f of seen) expect(f.tilt, at).toBeLessThan(65);
    }
  }
});

test('a tap on a tick jumps to that proof and stops the drum for good @t390', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  const ticks = drum(page).getByRole('group', { name: proofsLabel }).getByRole('button');
  await expect(ticks).toHaveCount(proofs.length);
  await ticks.nth(2).tap();
  const [a, b, t1, t2] = await settledTwice(page);
  expect(a).toEqual({ front: 2, shown: [2], lit: [2], part: [] });
  expect(b).toEqual(a);
  expect(t2).toBe(t1);
  await ticks.nth(0).tap();
  await page.waitForTimeout(800);
  expect(await readDrum(page)).toEqual({ front: 0, shown: [0], lit: [0], part: [] });
});

test('a tap on the line stops the drum on the proof in front @t390', async ({ page }) => {
  await noSweep(page);
  await page.goto('/');
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  // Into the second proof's hold, then a tap on the line.
  await onSecond(page);
  await drum(page).locator('.hero-drum-view').tap();
  const [a, b, t1, t2] = await settledTwice(page);
  expect(a).toEqual({ front: 1, shown: [1], lit: [1], part: [] });
  expect(b).toEqual(a);
  expect(t2).toBe(t1);
});

test('keyboard: Enter on a tick jumps to that proof and stops the drum @d1440', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  const tick = drum(page).getByRole('button', { name: `${proofsLabel} 4 of 4`, exact: true });
  await tick.focus();
  await page.keyboard.press('Enter');
  await page.locator('body').click({ position: { x: 4, y: 4 } }); // focus out: no focus-within pause holds it
  const [a, b, t1, t2] = await settledTwice(page);
  expect(a).toEqual({ front: 3, shown: [3], lit: [3], part: [] });
  expect(b).toEqual(a);
  expect(t2).toBe(t1);
});

test('each segment is a 24 px target or more, named "Proof N of 4" @d1440 @t390', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  const ticks = drum(page).getByRole('button');
  for (let i = 0; i < proofs.length; i++) {
    await expect(ticks.nth(i)).toHaveAccessibleName(`${proofsLabel} ${i + 1} of ${proofs.length}`);
    const r = (await ticks.nth(i).boundingBox())!;
    expect(r.width, `tick ${i + 1}`).toBeGreaterThanOrEqual(24);
    expect(r.height, `tick ${i + 1}`).toBeGreaterThanOrEqual(24);
  }
});

test('?loop=0: hover and keyboard focus pause the pass @d1440', async ({ page }) => {
  await page.goto('/?loop=0');
  expect((await anim(page))!.state).toBe('running');
  await drum(page).locator('.hero-drum-view').hover();
  await expect.poll(async () => (await anim(page))!.state).toBe('paused');
  await page.mouse.move(4, 4);
  await expect.poll(async () => (await anim(page))!.state).toBe('running');
  await page.getByTestId('hero-copy').getByRole('link', { name: site.hero.links[0].text, exact: true }).focus();
  await expect.poll(async () => (await anim(page))!.state).toBe('paused');
});

test('reduced motion: the drum never rolls; only the first proof shows @rm1440', async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(500);
  expect(await anim(page)).toBeNull();
  const faces = drum(page).locator('.hero-drum-face');
  await expect(faces.nth(0)).toBeVisible();
  for (let i = 1; i < proofs.length; i++) await expect(faces.nth(i)).toBeHidden();
  await expect(drum(page).locator('.hero-drum-ticks')).toBeHidden();
});

test('the LCP stays the hero sentence after the first roll @d1440 @t390', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __lcp: string[] };
    w.__lcp = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { element: Element | null })[])
        w.__lcp.push(e.element ? `${e.element.tagName.toLowerCase()}.${String(e.element.className)}` : 'null');
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  await noSweep(page);
  await page.goto('/');
  // Past the first roll and into the second proof's hold, with no input: a turn that really happened, then its paint.
  await onSecond(page);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const seen = await page.evaluate(() => (window as unknown as { __lcp: string[] }).__lcp);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.filter((s) => s.includes('hero-drum')), `LCP entries: ${seen.join(', ')}`).toEqual([]);
  expect(seen.at(-1)).toBe('p.hero-proof');
});

test('the drum overlaps no hero link and not the cue, at every size @d1440 @d1024 @t768 @t390 @w320 @z200', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const hits = await page.evaluate(() => {
    const v = document.querySelector('.hero-drum-view')!.getBoundingClientRect();
    if (!v.height) return [];
    return [...document.querySelectorAll('[data-testid=hero-copy] :is(.hero-lk a, .hero-jl a, .hero-cue, .hero-proof)')].flatMap((el) => {
      const r = el.getBoundingClientRect();
      const w = Math.min(v.right, r.right) - Math.max(v.left, r.left);
      const h = Math.min(v.bottom, r.bottom) - Math.max(v.top, r.top);
      return w > 0 && h > 0 ? [`${el.className || el.tagName} "${(el.textContent ?? '').trim().slice(0, 20)}"`] : [];
    });
  });
  expect(hits).toEqual([]);
  // Below 620 px tall on a phone layout (z200's 450) there is no room, so the rolling view is not shown at all.
  const { width, height } = page.viewportSize()!;
  const face = drum(page).locator('.hero-drum-face').first();
  if (width <= 860 && height <= 620) await expect(face).toBeHidden();
  else await expect(face).toBeInViewport({ ratio: 0.98 });
});

test.describe('the loop (the default)', () => {
  /** The proof the module has the drum on, or null while the CSS cycle owns it. */
  const at = (page: Page) => drum(page).getAttribute('data-drum-at');
  const open = async (page: Page) => {
    await page.goto('/');
    await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
    await expect(drum(page)).toHaveAttribute('data-drum-loop', '');
  };

  test('a hidden tab turns nothing; shown again, it turns on @d1440', async ({ page }) => {
    await open(page);
    await expect.poll(() => at(page), { timeout: 9000 }).toBe('1');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(5500);
    expect(await at(page)).toBe('1');
    await expect(drum(page)).toHaveAttribute('data-drum-hold', '');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(() => at(page), { timeout: 6000 }).toBe('2');
  });

  test('it keeps turning past the last proof back to the first, and past it @d1440', async ({ page }) => {
    test.setTimeout(45_000);
    await open(page);
    await expect.poll(() => at(page), { timeout: 22_000, intervals: [250] }).toBe('0');
    await expect.poll(() => at(page), { timeout: 6000, intervals: [250] }).toBe('1');
    await page.waitForTimeout(700); // the 500 ms turn settles
    // Looping, the rule shows progress: the segments before the proof in front full, its own filling.
    expect(await readDrum(page)).toEqual({ front: 1, shown: [1], lit: [0], part: [1] });
  });

  test('?loop=0 keeps the one CSS pass: the module does not take over @d1440', async ({ page }) => {
    await page.goto('/?loop=0');
    await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
    await expect(drum(page)).not.toHaveAttribute('data-drum-loop');
    expect((await anim(page))?.state).toBe('running');
  });

  test('a pointer over the drum holds the loop, its segment fill with it @d1440', async ({ page }) => {
    await open(page);
    await drum(page).locator('.hero-drum-view').hover();
    await expect(drum(page)).toHaveAttribute('data-drum-hold', '');
    const before = await at(page);
    const fill = () => drum(page).locator('.hero-drum-tick').nth(Number(before)).evaluate((t) => new DOMMatrix(getComputedStyle(t, '::after').transform).a);
    const f1 = await fill();
    await page.waitForTimeout(4500);
    expect(await at(page)).toBe(before);
    expect(await fill()).toBeCloseTo(f1, 2);
    await page.mouse.move(4, 4);
    await expect(drum(page)).not.toHaveAttribute('data-drum-hold');
  });

  test('scrolled off the top (hp > 0), it turns nothing @d1440', async ({ page }) => {
    await open(page);
    const before = await at(page);
    await page.mouse.move(700, 700);
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(5500);
    expect(await at(page)).toBe(before);
  });

  test('the idle sweep holds the loop: no turn while it runs, the turn after it @d1440', async ({ page }) => {
    // The test's own idle events only: the real reveal's (its own sweep, armed 2.5 s after input) are held at the window.
    await noSweep(page);
    const idle = (page: Page, on: boolean) =>
      page.evaluate((v) => {
        const e = Object.assign(new CustomEvent('v3:idle', { detail: v, bubbles: true }), { t: 1 });
        document.querySelector('[data-testid=hero]')!.dispatchEvent(e);
      }, on);
    await open(page);
    await idle(page, true);
    const held = await at(page);
    await page.waitForTimeout(5000);
    expect(await at(page)).toBe(held);
    await idle(page, false);
    // The clock resumes where the sweep held it: what was left of the 3.5 s hold, and 600 ms after the sweep.
    await expect.poll(() => at(page), { timeout: 5500, intervals: [200] }).not.toBe(held);
  });

  test('a tap on a tick still stops it for good @t390', async ({ page }) => {
    // The sweep held off, so the 5 s below would have turned a running loop.
    await noSweep(page);
    await open(page);
    await drum(page).getByRole('button', { name: `${proofsLabel} 3 of 4`, exact: true }).tap();
    await page.waitForTimeout(5000);
    expect(await at(page)).toBe('2');
    expect(await readDrum(page)).toEqual({ front: 2, shown: [2], lit: [2], part: [] });
  });
});

test('every proof and the tick row are centred under the sentence; the drum keeps one size @d1440 @d1024 @t390', async ({ page }) => {
  await page.goto('/?loop=0');
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  const step = (await anim(page))!.duration / proofs.length;
  const boxes: string[] = [];
  for (let i = 0; i < proofs.length; i++) {
    await readDrum(page, step * i + step / 2);
    const m = await page.evaluate((k) => {
      const mid = (r: DOMRect) => r.left + r.width / 2;
      const root = document.querySelector('[data-testid=proof-drum]')!;
      // The face's text as drawn: the union of its glyph boxes, not its grid cell.
      const range = document.createRange();
      range.selectNodeContents(root.querySelectorAll('.hero-drum-face')[k]);
      const text = range.getBoundingClientRect();
      const d = root.getBoundingClientRect();
      return {
        sentence: mid(document.querySelector('.hero-proof')!.getBoundingClientRect()),
        text: mid(text),
        ticks: mid(root.querySelector('.hero-drum-ticks')!.getBoundingClientRect()),
        box: `${Math.round(d.width)}×${Math.round(d.height)}`,
      };
    }, i);
    expect(Math.abs(m.text - m.sentence), `proof ${i + 1}: text centre ${m.text} against ${m.sentence}`).toBeLessThanOrEqual(2);
    expect(Math.abs(m.ticks - m.sentence), `ticks under proof ${i + 1}`).toBeLessThanOrEqual(2);
    boxes.push(m.box);
  }
  expect(new Set(boxes).size, `drum box per proof: ${boxes.join(', ')}`).toBe(1);
});

test('the inactive segments read at 3:1 or more on the ground @d1440 @t390', async ({ page }) => {
  await page.goto('/');
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  // At rest (the drum held still), with the reveal's canvas and the chrome out of the read: the ground alone behind.
  await page.addStyleTag({
    content:
      '.hero-drum-wheel, .hero-drum-face, .hero-drum-tick::after { animation: none !important; } .hero-art, .side, .top, .secbar, [data-testid=composer] { visibility: hidden !important; }',
  });
  await page.waitForTimeout(100);
  const seg = drum(page).locator('.hero-drum-tick').nth(2);
  const b = (await seg.boundingBox())!;
  const px = decode(await capture(page, { x: b.x + 8, y: b.y + 8, width: b.width - 16, height: b.height - 16 }));
  const lum = (i: number) =>
    [0, 1, 2]
      .map((k) => px.data[i + k] / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((acc, c, k) => acc + c * [0.2126, 0.7152, 0.0722][k], 0);
  let darkest = 1;
  for (let i = 0; i < px.data.length; i += 4) darkest = Math.min(darkest, lum(i));
  const ground = 0.8762; // #EEF1F4
  expect((ground + 0.05) / (darkest + 0.05), 'the inactive track against the ground').toBeGreaterThanOrEqual(3);
});

// Ticks design D under the loop (coordinator, merged strip turn 4 → 1): during proof N, segment N fills over the turn and
// the earlier segments read done (full); the wrap to proof 1 empties every segment at once (no drain) as segment 1 starts.
test('loop: during proof N its segment fills and the earlier ones are full; the wrap empties all at once @d1440', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await page.mouse.move(1430, 890); // off the drum: hover would hold it
  await drum(page).and(page.locator('[data-drum-loop]')).waitFor({ state: 'attached' });
  const ticks = () =>
    page.evaluate(() => {
      const root = document.querySelector('[data-testid=proof-drum]')!;
      const at = Number(root.getAttribute('data-drum-at'));
      const s = [...root.querySelectorAll('.hero-drum-tick')].map((t) => {
        const m = getComputedStyle(t, '::after').transform;
        return m === 'none' ? 1 : Number(m.slice(7).split(',')[0]);
      });
      return { at, s };
    });
  const bad: string[] = [];
  let prev = (await ticks()).at;
  for (let turn = 0; turn < 5; turn++) {
    await page.waitForFunction((p) => Number(document.querySelector('[data-testid=proof-drum]')!.getAttribute('data-drum-at')) !== p, prev, { timeout: 8000 });
    // Right after the turn (a frame or two), and mid-turn.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const a = await ticks();
    await page.waitForTimeout(1800);
    const b = await ticks();
    prev = a.at;
    a.s.forEach((v, i) => {
      if (i < a.at && v < 0.99) bad.push(`turn ${turn} → proof ${a.at + 1}: done segment ${i + 1} at ${v.toFixed(2)}`);
      if (i > a.at && v > 0.01) bad.push(`turn ${turn} → proof ${a.at + 1}: later segment ${i + 1} at ${v.toFixed(2)}`);
    });
    if (a.s[a.at] > 0.3) bad.push(`turn ${turn} → proof ${a.at + 1}: its segment starts at ${a.s[a.at].toFixed(2)}`);
    // It advances (the reveal's idle sweep may hold the turn's clock and its fill for a while, by design).
    if (!(b.s[b.at] > a.s[a.at] + 0.05)) bad.push(`turn ${turn} → proof ${a.at + 1}: its segment ${a.s[a.at].toFixed(2)} → ${b.s[b.at].toFixed(2)} mid-turn`);
  }
  expect(bad).toEqual([]);
});
