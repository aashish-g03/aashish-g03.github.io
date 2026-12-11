import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { engineOn, PAUSE_IDS, scrollToBand, settled, touch } from './lib';
import { MEDIA_AT, media, moves, still, toTop, type MediaId } from './media';
import { contactUnit } from '@/content/contact-unit';

/**
 * R17 (§11.3, §7.9, §3.3 "Pause, stop, hide"): each scene and GIF that moves on its own has a pause control reachable by Tab;
 * after it is pressed, the media's pixels are unchanged across 1 s; Play resumes it. Under reduced motion every control starts
 * paused, and Play plays only that item. Release build, real input. Each item is met where a reader meets it with its control
 * (`MEDIA_AT`): the detail strips, the reading frame.
 */

const control = (page: Page, id: MediaId) => page.getByTestId(`pause-${id}`).filter({ visible: true }).first();

async function at(page: Page, id: MediaId) {
  await page.goto('about:blank');
  await page.goto(MEDIA_AT[id]);
  await engineOn(page);
  // A deck's card is met on top (a card behind is inert, its face blank).
  await toTop(page, page.getByTestId(`pause-${id}`).first());
  // The controller loads after `load`: the control names its state once it is wired.
  await expect(control(page, id)).toHaveAttribute('aria-label', /animation/);
  await media(page, id).scrollIntoViewIfNeeded();
}

/** Paused: pressed, named Play, and the media holds still across 1 s. Then Play: unpressed, named Pause, and it moves again. */
async function pauseAndPlay(page: Page, id: MediaId, press: () => Promise<void>) {
  const m = media(page, id);
  const b = control(page, id);
  // The item first takes the focus (a hover, or a tap clear of its control) and is seen moving: a Pause that did nothing on
  // a still item would otherwise pass (CP44c I6).
  if (touch()) await m.tap({ position: { x: 12, y: 12 } });
  else await m.hover({ position: { x: 12, y: 12 } });
  expect(await moves(m), `${id}: moving before Pause`).toBe(true);
  await expect(b).toHaveAttribute('aria-pressed', 'false');
  await expect(b).toHaveAttribute('aria-label', contactUnit.aria.pause);
  await press();
  await expect(b).toHaveAttribute('aria-pressed', 'true');
  await expect(b).toHaveAttribute('aria-label', contactUnit.aria.play);
  // A GIF's still replaces it once decoded (until then the browser keeps painting the GIF); then two frames to paint. And the
  // page's own finite transitions over or around the media (a focus ring, the strip's edge fades and cue) have ended.
  await m.evaluate(async (el) => {
    await el.querySelector('img')?.decode().catch(() => {});
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length))
    .toBe(0);
  expect(await still(m), `${id}: paused, its pixels hold across 1 s`).toBe(true);
  await press();
  await expect(b).toHaveAttribute('aria-pressed', 'false');
  await expect(b).toHaveAttribute('aria-label', contactUnit.aria.pause);
  expect(await moves(m), `${id}: Play resumes it`).toBe(true);
}

for (const id of PAUSE_IDS) {
  test(`${id}: the pause control is reachable by Tab and holds the media still @d1440`, async ({ page }) => {
    await at(page, id);
    const b = control(page, id);
    // Tab from the top of the page until the control has the focus.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    let reached = false;
    for (let i = 0; i < 120 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await b.evaluate((el) => el === document.activeElement);
    }
    expect(reached, 'reachable by Tab').toBe(true);
    await pauseAndPlay(page, id, () => page.keyboard.press('Space'));
  });

  test(`${id}: tap pauses @t390`, async ({ page }) => {
    await at(page, id);
    await pauseAndPlay(page, id, () => control(page, id).tap());
  });

  test(`${id}: click pauses @d1440`, async ({ page }) => {
    await at(page, id);
    await pauseAndPlay(page, id, () => control(page, id).click());
  });
}

test('reduced motion: every item starts paused; Play plays only that item @rm1440', async ({ page }) => {
  for (const id of PAUSE_IDS) {
    await at(page, id);
    const b = control(page, id);
    await expect(b).toHaveAttribute('aria-pressed', 'true');
    await expect(b).toHaveAttribute('aria-label', contactUnit.aria.play);
    expect(await still(media(page, id)), `${id}: starts still`).toBe(true);
  }
  // On the crewmate deck: Play on one GIF moves it, and the other stays on its still.
  await at(page, 'crewmate-ask');
  await control(page, 'crewmate-ask').click();
  await expect(control(page, 'crewmate-ask')).toHaveAttribute('aria-pressed', 'false');
  // What the slide paints: the detail's trimmed overlay while it plays, else the still.
  const painted = (id: MediaId) =>
    page.locator(`[data-gif-id=${id}]`).first().evaluate((el) => (el.querySelector<HTMLImageElement>('img.gplay[data-shown]') ?? el.querySelector<HTMLImageElement>('img')!).currentSrc);
  await expect.poll(() => painted('crewmate-ask')).toMatch(/-trim\.gif$/);
  expect(await moves(media(page, 'crewmate-ask')), 'the played GIF moves').toBe(true);
  // The other GIF (gone by, behind the deck's top card) stays on its still.
  await expect.poll(() => painted('crewmate-critique')).toMatch(/-last\.webp$/);
  // A scene too: Play moves it.
  await at(page, 'handoff');
  await control(page, 'handoff').click();
  expect(await moves(media(page, 'handoff')), 'the played scene moves').toBe(true);
});

// §7.9: the control sits at the media's bottom-right corner, inside its box, never over its text. Each scene keeps that corner
// clear in the composition a phone and a desktop slot show (Task 44c: at 390 it covered evals' "pass", handoff's "leads by
// 0.79", voice's TTS bar and matching's last resumes).
test('no pause control covers a scene\'s text, bars or pills @t390 @d1440', async ({ page }) => {
  for (const id of PAUSE_IDS.filter((x) => !x.startsWith('crewmate'))) {
    await at(page, id);
    const hits = await media(page, id).evaluate((el) => {
      const bt = el.parentElement!.querySelector('.pause')!.getBoundingClientRect();
      const svg = [...el.querySelectorAll('svg')].find((s) => s.getBoundingClientRect().width > 0)!;
      return [...svg.querySelectorAll('text, rect.sc-bar, rect.sc-pill, rect.sc-trk, line')]
        .filter((t) => {
          const r = t.getBoundingClientRect();
          return r.width > 0 && r.right > bt.left && r.left < bt.right && r.bottom > bt.top && r.top < bt.bottom;
        })
        .map((t) => t.textContent || t.getAttribute('class'));
    });
    expect(hits, `${id}: under its pause control`).toEqual([]);
  }
});

// U31/U32 (owner, 2026-12-03: "the pause buttons don't work"), by MOUSE (page.mouse at the button's centre). The control
// shows its item's real state: II only on the one moving, ▶ on every other; ▶ makes that item the moving one and stills the
// other; II stills it and starts nothing else while the pointer is on it. Its glyph changes with the state.
/** The glyph shown, once its 120 ms crossfade has settled (both paths' transitions done). */
const glyph = (b: import('@playwright/test').Locator) =>
  b.evaluate((el) => [...el.querySelectorAll('path')].filter((p) => getComputedStyle(p).display !== 'none' && getComputedStyle(p).opacity !== '0').map((p) => p.getAttribute('d')).join('|'));
async function mouseClick(page: Page, b: import('@playwright/test').Locator) {
  const r = (await b.boundingBox())!;
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.up();
}
/** Which of `els` change pixels over 1.5 s (each by its own element capture, every pause control masked). */
async function movingOf(els: import('@playwright/test').Locator[]) {
  return Promise.all(els.map((l) => moves(l, 1500)));
}

test('U31/U32 Home work log: ▶ on a still tile plays it and stills the other; II stills it and starts no other @d1440', async ({ page }) => {
  await page.goto('/#experience');
  await engineOn(page);
  const panel = page.locator('[data-u=panel][data-art=worklog]');
  await scrollToBand(page, panel);
  await expect(panel).toHaveAttribute('data-p', 'open');
  await scrollToBand(page, page.locator('[data-art=worklog] .wls'));
  await expect(panel).toHaveAttribute('data-p', 'open');
  // At rest first: a scroll after II gives the focus back to the centre (by design), so a late frame of the drive must not
  // land between the presses.
  await settled(page);
  await page.mouse.move(2, 2);
  const tiles = page.locator('[data-art=worklog] .scn[data-scene]');
  const ids = await tiles.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.scene!));
  const btn = (id: string) => page.locator(`[data-art=worklog] [data-testid=pause-${id}]`);
  const scene = (id: string) => page.locator(`[data-art=worklog] .scn[data-scene=${id}]`);
  // Exactly one moves; its control is II, every other ▶.
  await expect.poll(async () => (await movingOf(ids.map(scene))).filter(Boolean).length, { timeout: 15_000 }).toBe(1);
  const m0 = await movingOf(ids.map(scene));
  const on = ids[m0.indexOf(true)];
  // The tile before it in the row: the turn (owner 13:01: left to right) never passes to it while this test presses.
  const other = ids[(ids.indexOf(on) + ids.length - 1) % ids.length];
  await expect(btn(on)).toHaveAttribute('aria-pressed', 'false');
  await expect(btn(other)).toHaveAttribute('aria-pressed', 'true');
  await expect(btn(other)).toHaveAttribute('aria-label', contactUnit.aria.play);
  await expect.poll(async () => (await glyph(btn(on))) !== (await glyph(btn(other))), { message: 'II and ▶ differ' }).toBe(true);
  // ▶ on the still tile: it moves, the one that moved stills.
  await mouseClick(page, btn(other));
  await expect(btn(other)).toHaveAttribute('aria-pressed', 'false');
  await expect(btn(on)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await movingOf(ids.map(scene))).map((x, i) => (x ? ids[i] : null)).filter(Boolean), { timeout: 10_000 }).toEqual([other]);
  // II on it (the pointer still on its control): it stills, and nothing else starts.
  const where = () => page.evaluate(() => ({ y: Math.round(scrollY), panels: [...document.querySelectorAll('[data-u=panel]')].map((p) => `${(p as HTMLElement).dataset.art}:${p.getAttribute('data-p')}`).join(' '), tiles: [...document.querySelectorAll('[data-art=worklog] .scn[data-scene]')].map((t) => Math.round(t.getBoundingClientRect().top)).join(',') }));
  const before = await where();
  await mouseClick(page, btn(other));
  await expect(btn(other)).toHaveAttribute('aria-pressed', 'true');
  const after = await movingOf(ids.map(scene));
  // Diagnosis (kept): still moving a second later, or a one-time change?
  const again = after.some(Boolean) ? await movingOf(ids.map(scene)) : null;
  expect(after.filter(Boolean).length, `nothing moves after II (moving: ${ids.filter((_, i) => after[i])}, pressed then: ${other}, was: ${on}; a second later still moving: ${again && ids.filter((_, i) => again[i])}; page before ${JSON.stringify(before)} after ${JSON.stringify(await where())})`).toBe(0);
});

// U31/U32 on the deck (owner, Dec 10): only the top card's GIF plays; II stills it and nothing else starts; › brings the
// next GIF up, which plays, and the one gone by shows its still.
test("U31/U32 detail GIFs: the top GIF plays, II stills it, the next card's GIF plays once on top @d1440", async ({ page }) => {
  await page.goto('/projects/crewmate/');
  await engineOn(page);
  await page.mouse.move(2, 2);
  const ids = ['crewmate-critique', 'crewmate-ask'] as const;
  const btn = (id: string) => page.getByTestId(`pause-${id}`).first();
  const playing = (id: string) => page.locator(`[data-gif-id=${id}] img.gplay[data-shown]`).count();
  await expect.poll(() => playing(ids[0]), { timeout: 10_000 }).toBe(1);
  expect(await playing(ids[1]), 'the card behind is still').toBe(0);
  await expect(btn(ids[0])).toHaveAttribute('aria-pressed', 'false');
  await expect(btn(ids[1])).toHaveAttribute('aria-pressed', 'true');
  await mouseClick(page, btn(ids[0]));
  await expect(btn(ids[0])).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => playing(ids[0])).toBe(0);
  expect(await playing(ids[1]), 'nothing else starts').toBe(0);
  await page.getByTestId('detail').first().getByTestId('strip-next').click();
  await expect.poll(() => playing(ids[1]), { timeout: 10_000 }).toBe(1);
  await expect(btn(ids[1])).toHaveAttribute('aria-pressed', 'false');
  expect(await playing(ids[0]), 'the one gone by stays still').toBe(0);
});
