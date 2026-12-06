import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { drive, engineOn, press, settled, stored } from './lib';
import { hp } from './pixels';
import { site } from '@/content/site';
import { register } from './scenarios';
import { askGeom, atRest, composerNow, composerScenarios, expectState, land } from './scenarios/composer';

/**
 * R9 (§11.3, §7.6): the composer's states. The criterion's clauses are scenarios (R20 reuses them); the plain tests
 * below are the machine's own rules outside the criterion text (§7.6.1, §7.6.2).
 */

register(composerScenarios, 'chromium');

test('a transient empty PLATE returns to BAR after 200 px of visitor scroll, blurring the field @d1440 @t390', async ({ page }) => {
  await land(page);
  await expectState(page, 'bar');
  const field = page.getByTestId('ask-field');
  await press(field);
  await expectState(page, 'plate');
  const y0 = await settled(page);
  const d = drive(page);
  // Under 200 px: still PLATE, once the scroll has stopped.
  await d.scroll(100);
  const y1 = await settled(page);
  expect(Math.abs(y1 - y0), 'the scroll stayed under 200 px').toBeGreaterThan(20);
  expect(Math.abs(y1 - y0), 'the scroll stayed under 200 px').toBeLessThan(190);
  expect((await composerNow(page)).state).toBe('plate');
  // Past 200 px from where it opened: BAR, the field blurred.
  for (let i = 0; i < 10 && Math.abs((await page.evaluate(() => scrollY)) - y0) <= 220; i++) await d.scroll(150);
  await expectState(page, 'bar');
  await expect(field).not.toBeFocused();
});

test('a draft keeps PLATE through a scroll @d1440 @t390', async ({ page }) => {
  await land(page);
  const field = page.getByTestId('ask-field');
  await press(field);
  await field.pressSequentially('a draft');
  await expectState(page, 'plate');
  const y0 = await page.evaluate(() => scrollY);
  const d = drive(page);
  for (let i = 0; i < 10 && Math.abs((await page.evaluate(() => scrollY)) - y0) <= 400; i++) await d.scroll(150);
  await settled(page);
  await expectState(page, 'plate');
  await expect(field).toHaveValue('a draft');
});

test('/contact/ is FORM from load and after a reload, and stores nothing @d1440 @t390', async ({ page }) => {
  await land(page, '/contact/');
  await expectState(page, 'form');
  // Close form gives PLATE and writes nothing (v3.formClosed is never written on /contact/).
  await press(page.getByTestId('minimise'));
  await expectState(page, 'plate');
  expect(await page.evaluate(() => [sessionStorage.getItem('v3.formClosed'), localStorage.getItem('v3.plate')])).toEqual([null, null]);
  // "Write a message" shows outside FORM on /contact/ and reopens it.
  const wm = page.getByRole('button', { name: 'Write a message' });
  await expect(wm).toBeVisible();
  await press(wm);
  await expectState(page, 'form');
  await page.reload();
  await engineOn(page);
  await expectState(page, 'form');
});

test('no morph on first paint: a stored PLATE loads as PLATE with no tween; a later change tweens @d1440', async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('v3.plate', 'plate');
    } catch {}
    // Every tween of the plate's registered properties, from the start of the page.
    const w = window as unknown as { __tweens: string[] };
    w.__tweens = [];
    addEventListener('transitionrun', (e) => {
      const t = e as TransitionEvent;
      if ((t.target as Element).matches?.('[data-testid=plate-anchor]') && t.propertyName.startsWith('--')) w.__tweens.push(t.propertyName);
    });
  });
  const tweens = () => page.evaluate(() => (window as unknown as { __tweens: string[] }).__tweens);
  await land(page);
  await expectState(page, 'plate');
  await page.waitForTimeout(300);
  expect(await tweens()).toEqual([]);
  // After the first frame the morph is on: "–" tweens the plate to BAR.
  await expect(page.getByTestId('composer')).toHaveClass(/\bmorph\b/);
  await page.getByTestId('minimise').click();
  await expectState(page, 'bar');
  await expect.poll(tweens).toContain('--ph');
});

test('the geometry event: A is the plate top in the target state, published on every change @d1440 @t390', async ({ page }) => {
  await land(page);
  await expectState(page, 'bar');
  const seen = page.evaluate(
    () =>
      new Promise<{ state: string; top: number; height: number }[]>((resolve) => {
        const out: { state: string; top: number; height: number }[] = [];
        addEventListener('v3:composer', (e) => out.push((e as CustomEvent).detail));
        setTimeout(() => resolve(out), 1500);
      }),
  );
  const phone = !!test.info().project.use.hasTouch;
  await press(page.getByTestId('knob'));
  const events = await seen;
  // One event for the change, at once, carrying the target geometry, not a frame of the 450 ms tween.
  expect(events.length).toBeGreaterThanOrEqual(1);
  expect(events[0].state).toBe('plate');
  await atRest(page);
  const rest = await page.getByTestId('plate-anchor').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), height: Math.round(r.height) };
  });
  expect(Math.abs(events[0].top - rest.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(events[0].height - rest.height)).toBeLessThanOrEqual(1);
  // PLATE is 166 px desktop / 208 px phone (§7.6.1; the phone's starter keys' 44 px row and its 8 px, ask bar A item 5;
  // was 156).
  expect(rest.height).toBe(phone ? 208 : 166);
  expect((await askGeom(page))!.top).toBe(events.at(-1)!.top);
  // The root carries the target sizes for readers under its own names, never the plate's registered ones (B9).
  const names = await page.getByTestId('composer').evaluate((el) => {
    const st = (el as HTMLElement).style;
    const plate = getComputedStyle(el.querySelector('.m')!).getPropertyValue('--ph').trim();
    return {
      a: st.getPropertyValue('--a-ph') === plate && !!plate,
      own: ['--ph', '--mw', '--kh', '--lblw'].filter((p) => st.getPropertyValue(p)),
    };
  });
  expect(names).toEqual({ a: true, own: [] });
});

// ---- The Contact zone reopens (owner, 2026-11-29; §7.6.5): FORM on every entry, unless closed with "–" or sent ----

const zoneOn = async (page: Page) => (await page.getByTestId('composer').getAttribute('data-inc')) !== null;
const stateNow = (page: Page) => page.getByTestId('composer').getAttribute('data-state');

/** From /#about, real scrolling down until the zone's FORM is open. */
async function reachZoneForm(page: Page) {
  await page.goto('/#about');
  await engineOn(page);
  const d = drive(page);
  for (let i = 0; i < 80 && (await stateNow(page)) !== 'form'; i++) {
    await d.scroll(300);
    await page.waitForTimeout(80);
  }
  await expectState(page, 'form');
  return d;
}
/** Real scrolling up until the zone is left, then the composer at rest. */
async function leaveZone(page: Page, d: ReturnType<typeof drive>) {
  for (let i = 0; i < 60 && (await zoneOn(page)); i++) {
    await d.scroll(-300);
    await page.waitForTimeout(80);
  }
  expect(await zoneOn(page), 'the zone was left').toBe(false);
  await atRest(page);
}
/** Real scrolling down until the zone is entered again, then waits for the composer to settle. */
async function reenterZone(page: Page, d: ReturnType<typeof drive>) {
  for (let i = 0; i < 60 && !(await zoneOn(page)); i++) {
    await d.scroll(300);
    await page.waitForTimeout(80);
  }
  expect(await zoneOn(page), 'the zone was entered again').toBe(true);
  await page.waitForTimeout(300);
  await atRest(page);
  await settled(page);
}

test('the Contact zone reopens FORM on every entry, a reload included @d1440 @t390', async ({ page }) => {
  const d = await reachZoneForm(page);
  await leaveZone(page, d);
  await expectState(page, 'bar');
  await reenterZone(page, d);
  await expectState(page, 'form');
  await page.reload();
  await engineOn(page);
  const d2 = drive(page);
  for (let i = 0; i < 80 && (await stateNow(page)) !== 'form'; i++) {
    await d2.scroll(300);
    await page.waitForTimeout(80);
  }
  await expectState(page, 'form');
});

test('"Close form" in the zone keeps it closed: leaving and coming back, or a reload, stays BAR @d1440 @t390', async ({ page }) => {
  const d = await reachZoneForm(page);
  await press(page.getByTestId('minimise'));
  await expectState(page, 'plate');
  expect(await stored(page, 'v3.formClosed', 'session')).toBe('1');
  await leaveZone(page, d);
  await reenterZone(page, d);
  expect(await stateNow(page)).not.toBe('form');
  await page.reload();
  await engineOn(page);
  const d2 = drive(page);
  for (let i = 0; i < 60 && !(await zoneOn(page)); i++) await d2.scroll(300);
  await page.waitForTimeout(800);
  expect(await stateNow(page)).not.toBe('form');
});

test('after a confirmed send in the zone, coming back does not reopen FORM @d1440 @t390', async ({ page, sends }) => {
  const d = await reachZoneForm(page);
  for (const [id, v] of [
    ['form-name', 'Priya'],
    ['form-email', 'priya@example.com'],
    ['form-message', 'I would like to talk about agents.'],
  ] as const) {
    await press(page.getByTestId(id));
    await page.keyboard.type(v);
  }
  await press(page.getByTestId('knob'));
  await expect.poll(async () => (await sends.requests()).length).toBe(1);
  await expect(page.getByTestId('trace')).toHaveText(site.contactUnit.trace.sent('priya@example.com'));
  await leaveZone(page, d);
  await reenterZone(page, d);
  expect(await stateNow(page)).not.toBe('form');
});

test('a typed draft in the zone FORM survives leaving and coming back @d1440 @t390', async ({ page }) => {
  const d = await reachZoneForm(page);
  await press(page.getByTestId('form-name'));
  await page.keyboard.type('Priya');
  await press(page.getByTestId('form-message'));
  await page.keyboard.type('half a thought');
  await leaveZone(page, d);
  await expectState(page, 'bar');
  await reenterZone(page, d);
  await expectState(page, 'form');
  await expect(page.getByTestId('form-name')).toHaveValue('Priya');
  await expect(page.getByTestId('form-message')).toHaveValue('half a thought');
});

/** The focused element's centre is not under the composer, the top bar, the sticky header or the sidebar. */
const focusClear = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return 'none';
    const r = el.getClientRects()[0] ?? el.getBoundingClientRect();
    const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    if (!hit) return `off screen: ${el.tagName} ${Math.round(r.top)}`;
    if (el === hit || el.contains(hit)) return 'clear';
    const by = hit.closest('[data-testid=composer], .top, .secbar, .side');
    return by ? `covered by ${by.className}` : 'clear';
  });

test('Tab out of the zone and back: the focused control is never hidden, and FORM reopens @d1440', async ({ page }) => {
  await reachZoneForm(page);
  await atRest(page);
  // Contact's first control (its address; the agent line is a plain line since batch F item 2), by keyboard: Shift+Tab
  // walks up out of the zone, Tab walks back into it.
  await page.locator('[data-sec=contact] a[href^="mailto:"]').first().focus();
  const step = async (key: string) => {
    await page.keyboard.press(key);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await atRest(page);
    await settled(page);
    expect(await focusClear(page), `after ${key}`).toBe('clear');
  };
  for (let i = 0; i < 20 && (await zoneOn(page)); i++) await step('Shift+Tab');
  expect(await zoneOn(page), 'Shift+Tab left the zone').toBe(false);
  for (let i = 0; i < 20 && !(await page.evaluate(() => !!document.activeElement?.closest('[data-sec=contact]'))); i++) await step('Tab');
  await page.waitForTimeout(400);
  await atRest(page);
  await settled(page);
  expect(await focusClear(page), 'back in Contact').toBe('clear');
  await expectState(page, 'form');
});

test('hovering around the zone lines with small moves never loops the glide @t390', async ({ page }) => {
  const d = await reachZoneForm(page);
  await atRest(page);
  await settled(page);
  // Small moves up and down around the .58 / .78 lines (out of the zone and back), then stop.
  for (let i = 0; i < 6; i++) {
    await d.scroll(i % 2 ? 120 : -120);
    await page.waitForTimeout(150);
  }
  await atRest(page);
  await settled(page);
  // Once the visitor stops, nothing moves by itself: no glide, no state change, for 1.5 s.
  const quiet = await page.evaluate(
    () =>
      new Promise<{ moved: number; changes: number }>((resolve) => {
        const root = document.querySelector('[data-testid=composer]')!;
        const y0 = scrollY;
        let changes = 0;
        const mo = new MutationObserver(() => changes++);
        mo.observe(root, { attributes: true, attributeFilter: ['data-state'] });
        setTimeout(() => {
          mo.disconnect();
          resolve({ moved: Math.abs(scrollY - y0), changes });
        }, 1500);
      }),
  );
  expect(quiet).toEqual({ moved: 0, changes: 0 });
});

/** Scrolls with real input in `step` px moves until `done(hp)` (at most 60 moves). */
async function scrollUntilHp(page: Page, step: number, done: (p: number) => boolean) {
  const d = drive(page);
  for (let i = 0; i < 60 && !done(await hp(page)); i++) {
    await d.scroll(step);
    await page.waitForTimeout(60);
  }
  expect(done(await hp(page)), `hp ${await hp(page)}`).toBe(true);
}

/** On the hero's closing half, with the composer shown: a press on the field opens a transient PLATE. */
async function transientOverHero(page: Page, at: (p: number) => boolean = (p) => p >= 0.6 && p < 0.9, step = 40) {
  await page.goto('/');
  await engineOn(page);
  await scrollUntilHp(page, step, at);
  await expectState(page, 'bar');
  const field = page.getByTestId('ask-field');
  await press(field);
  await expectState(page, 'plate');
}

// Task 28 review, item 1: the hero's hide ends a transient PLATE, so the hero unhides into the stored state.
test('back on the hero, a transient PLATE ends: the composer unhides as BAR @d1440 @t390', async ({ page }) => {
  await transientOverHero(page);
  const y0 = await page.evaluate(() => scrollY);
  await scrollUntilHp(page, -40, (p) => p < 0.45);
  await expect.poll(async () => (await composerNow(page)).hiddenBy).toBe('hero');
  await scrollUntilHp(page, 40, (p) => p >= 0.6);
  // Under 200 px from where the plate opened: only the hide can have ended it.
  expect(Math.abs((await page.evaluate(() => scrollY)) - y0)).toBeLessThan(200);
  await expectState(page, 'bar');
});

// Task 28 review, item 2: the hero's own scroll (the skip link ends the hero) is not the visitor's.
test('the hero ending by the skip link keeps a transient PLATE: the hero scroll is not the visitor @d1440 @t390', async ({ page }) => {
  // Just past hp .5, so the hero's own scroll to its end is well over 200 px.
  await transientOverHero(page, (p) => p >= 0.5 && p < 0.56, 15);
  const y0 = await page.evaluate(() => scrollY);
  await page.getByTestId('skip-link').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => hp(page)).toBe(1);
  const moved = Math.abs((await page.evaluate(() => scrollY)) - y0);
  expect(moved, 'the hero scrolled more than 200 px').toBeGreaterThan(220);
  await page.waitForTimeout(300);
  await expectState(page, 'plate');
});

// Task 28 review, item 3: a "Write a message" FORM on Home belongs to the Contact zone; without the fix it would stay
// FORM after the zone is left.
test('on Home, a "Write a message" FORM closes when the Contact zone is left @d1440 @t390', async ({ page }) => {
  await page.goto('/#about');
  await engineOn(page);
  const d = drive(page);
  const write = page.getByRole('button', { name: site.contactUnit.writeMessage, exact: true });
  for (let i = 0; i < 60 && !(await write.isVisible()); i++) {
    await d.scroll(200);
    await page.waitForTimeout(80);
  }
  await press(write);
  await expectState(page, 'form');
  // Back up, out of the zone: the stored state (BAR for a new visitor).
  for (let i = 0; i < 60 && (await page.getByTestId('composer').getAttribute('data-inc')) !== null; i++) {
    await d.scroll(-300);
    await page.waitForTimeout(80);
  }
  await expectState(page, 'bar');
});

test("the transcript's bottom padding follows the composer: PLATE at the page end keeps the last line above it (§5.3) @d1440 @t390 @rm1440", async ({
  page,
}) => {
  // The zone's FORM was closed with "–" this visit (`v3.formClosed`, §7.6.5): the page end stays BAR/PLATE.
  await page.addInitScript(() => sessionStorage.setItem('v3.formClosed', '1'));
  await land(page, '/#about');
  await expectState(page, 'bar');
  const end = async () => {
    for (let i = 0; i < 4; i++) {
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await settled(page);
    }
  };
  /** The last section's lowest visible box against the plate's top, and how far the page sits from its end. */
  const clear = () =>
    page.evaluate(() => {
      const t = document.querySelector<HTMLElement>('[data-testid=transcript]')!;
      const last = [...t.querySelectorAll<HTMLElement>('[data-sec]')].pop()!;
      const bottom = [...last.querySelectorAll('*')]
        .filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
        .reduce((a, e) => Math.max(a, e.getBoundingClientRect().bottom), 0);
      const top = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
      // About's pad (§4.5) is page below the transcript that PLATE's taller padding absorbs: a BAR gap that includes it
      // shrinks by what the pad gives up, never by the growth.
      const pad = document.querySelector<HTMLElement>('[data-about-pad]')?.offsetHeight ?? 0;
      return { gap: top - bottom, pad, fromEnd: document.documentElement.scrollHeight - innerHeight - scrollY };
    });
  await end();
  const bar = await clear();
  expect(bar.gap, 'BAR: the last line clears the composer').toBeGreaterThanOrEqual(0);
  // The knob: a stored PLATE, taller than BAR. The page rides its end through the tween.
  await press(page.getByTestId('knob'));
  await expectState(page, 'plate');
  await expect.poll(async () => (await clear()).gap, { message: 'PLATE: the last line clears the composer' }).toBeGreaterThanOrEqual(0);
  // The poll can pass mid-morph; the gap is compared once the tween has ended and the page has stopped.
  await atRest(page);
  await settled(page);
  const plate = await clear();
  expect(plate.fromEnd, 'the page stayed at its end').toBeLessThanOrEqual(1);
  // Why the pad is in the floor (Pass 9 I2; §5.3): at the page end the gap is the transcript's padding plus About's pad
  // (§4.5) less the composer, so gap(PLATE) − gap(BAR) = (padding's change − the composer's growth) + the pad's change.
  // The pad is refit on the morph, and since U72's shorter Home it is non-zero at the end at 1440 (BAR 10 → PLATE 0).
  // Taking the measured pad change out leaves exactly "the padding grew by the growth" (± 2), whatever the pad does:
  // a pad that shrinks cannot hide padding that did not follow. Shown red on a build with the padding frozen at BAR's
  // 88 px under PLATE and the pad forced 10 → 0 (PLATE gap −93.7 against a floor of 18.3). Whether the pad itself is
  // right is About's reach (§4.5), R3's to check.
  expect(plate.gap, 'the gap is the BAR one, not the BAR one less the growth').toBeGreaterThanOrEqual(bar.gap - (bar.pad - plate.pad) - 2);
  // And back: "–" returns BAR, the page still at its end, nothing hidden.
  await press(page.getByTestId('minimise'));
  await expectState(page, 'bar');
  await expect.poll(async () => (await clear()).gap).toBeGreaterThanOrEqual(0);
  // A transient PLATE (the field pressed) survives the page's own ride to its end: it is not the visitor's scroll.
  await end();
  await press(page.getByTestId('ask-field'));
  await expectState(page, 'plate');
  await expect.poll(async () => (await clear()).gap).toBeGreaterThanOrEqual(0);
  await settled(page);
  await expectState(page, 'plate');
});
