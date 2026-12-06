import type { Page } from '@playwright/test';
import type { ComposerGeom } from '@/lib/v3-events';
import { expect } from '../fixtures';
import { drive, engineOn, press, sec, stored } from '../lib';
import type { Ctx, Scenario } from './index';

/**
 * R9's scenarios (§11.3 R9, §7.6.1, §7.6.2). Each case lands with `/#projects`, so the hero is skipped. Desktop and
 * phone, real input (click or tap, `drive` for scrolling), so R20 reuses them on WebKit.
 */

/** The machine's own answer: a `v3:composer-request` from the page, answered with the current geometry (null: none). */
export const askGeom = (page: Page): Promise<ComposerGeom | null> =>
  page.evaluate(
    () =>
      new Promise<ComposerGeom | null>((resolve) => {
        const t = setTimeout(() => resolve(null), 1000);
        addEventListener(
          'v3:composer',
          (e) => {
            clearTimeout(t);
            resolve((e as CustomEvent<ComposerGeom>).detail);
          },
          { once: true },
        );
        dispatchEvent(new CustomEvent('v3:composer-request', { detail: {} }));
      }),
  );

/** What the machine shows now: the root's state and hide attributes, and its geometry answer. */
export async function composerNow(page: Page) {
  const attrs = await page.getByTestId('composer').evaluate((el) => ({
    state: el.getAttribute('data-state'),
    inert: el.hasAttribute('inert'),
    ariaHidden: el.getAttribute('aria-hidden'),
    hiddenBy: el.getAttribute('data-hidden-by'),
  }));
  return { ...attrs, geom: await askGeom(page) };
}

/** Waits until the machine shows `state` (visible: no hide attributes) and answers it. */
export async function expectState(page: Page, state: 'bar' | 'plate' | 'form') {
  await expect
    .poll(async () => {
      const c = await composerNow(page);
      return `${c.state} inert=${c.inert} hiddenBy=${c.hiddenBy} geom=${c.geom?.state ?? 'none'}`;
    })
    .toBe(`${state} inert=false hiddenBy=null geom=${state}`);
}

/** Lands on `/#projects` with the engine on. */
export async function land(page: Page, path = '/#projects') {
  await page.goto(path);
  await engineOn(page);
}

/**
 * The composer's controls are on (they mount with the engine; the trace is written once React has hydrated): the
 * trace holds its idle line, and the controls' own listeners (the visualViewport fit among them) are registered.
 */
export const controlsOn = (page: Page) => expect(page.getByTestId('trace')).not.toBeEmpty();

/** The composer at rest: none of its transitions running (the 450 ms morph, the trace's `--tv` fade). */
export const atRest = (page: Page) =>
  page.waitForFunction(
    () =>
      !document
        .querySelector('[data-testid=composer]')
        ?.getAnimations({ subtree: true })
        .some((a) => a instanceof CSSTransition && a.playState === 'running'),
  );

const plateStored = (page: Page) => stored(page, 'v3.plate');

/** BAR's height (§7.6.1): 48 px desktop, 44 px phone. */
const BAR_H = { desktop: 48, phone: 44 };

export const composerScenarios: Scenario[] = [
  {
    id: 'a new visitor gets BAR',
    criterion: 'R9',
    route: '/#projects',
    input: 'mouse',
    applies: ['desktop', 'phone'],
    async run(ctx) {
      const { page } = ctx;
      await land(page);
      await expectState(page, 'bar');
      const c = await composerNow(page);
      expect(c.ariaHidden).toBeNull();
      expect(c.geom!.height).toBe(BAR_H[ctx.viewport]);
      expect(await plateStored(page)).toBeNull();
    },
  },
  {
    id: 'focus opens PLATE transiently and stores nothing',
    criterion: 'R9',
    route: '/#projects',
    input: 'mouse',
    applies: ['desktop', 'phone'],
    async run(ctx) {
      const { page } = ctx;
      await land(page);
      await expectState(page, 'bar');
      await press(page.getByTestId('ask-field'));
      await expect(page.getByTestId('ask-field')).toBeFocused();
      await expectState(page, 'plate');
      expect(await plateStored(page)).toBeNull();
      await page.reload();
      await engineOn(page);
      await expectState(page, 'bar');
    },
  },
  {
    id: 'the knob stores PLATE across a reload; "–" stores BAR',
    criterion: 'R9',
    route: '/#projects',
    input: 'mouse',
    applies: ['desktop', 'phone'],
    async run(ctx) {
      const { page } = ctx;
      await land(page);
      await expectState(page, 'bar');
      await press(page.getByTestId('knob'));
      await expectState(page, 'plate');
      expect(await plateStored(page)).toBe('plate');
      await page.reload();
      await engineOn(page);
      await expectState(page, 'plate');
      await press(page.getByTestId('minimise'));
      await expectState(page, 'bar');
      expect(await plateStored(page)).toBe('bar');
      await page.reload();
      await engineOn(page);
      await expectState(page, 'bar');
    },
  },
  {
    id: "FORM opens at Contact only after the Contact beat's first answer is written",
    criterion: 'R9',
    route: '/#about',
    input: 'mouse',
    applies: ['desktop', 'phone'],
    async run(ctx) {
      const { page } = ctx;
      // From About, small steps (under a big move's .25 H, so no pass writes ahead of the beat): the zone is entered
      // while the Contact beat still plays, and every such sample must not be FORM (CP8 I2: 300 px steps wrote the
      // answer before the zone, so the order was never put to the test).
      await land(page, '/#about');
      const d = drive(page);
      const composer = page.getByTestId('composer');
      // The Contact beat's first answer: the first agent prose unit after its question.
      const answer = sec(page, 'contact').locator('.msg.tw[data-u]').first();
      let before = 0;
      for (let i = 0; i < 120 && (await composer.getAttribute('data-state')) !== 'form'; i++) {
        await d.scroll(60);
        await page.waitForTimeout(60);
        const s = await page.evaluate(() => {
          const c = document.querySelector('[data-testid=composer]')!;
          const a = document.querySelector('[data-sec=contact] .msg.tw[data-u]')!;
          return { zone: c.hasAttribute('data-inc'), state: c.getAttribute('data-state'), written: a.getAttribute('data-b') === 'written' };
        });
        if (s.zone && !s.written) {
          before++;
          expect(s.state, `step ${i}: FORM in the zone before the Contact beat's first answer`).not.toBe('form');
        }
      }
      expect(before, 'samples in the zone with the answer not yet written').toBeGreaterThan(0);
      expect(await answer.getAttribute('data-b')).toBe('written');
      await expectState(page, 'form');
    },
  },
  {
    id: 'a typed draft is never overwritten; a beat question reaching p = 1 with a draft is written at once without typing',
    criterion: 'R9',
    route: '/#projects',
    input: 'mouse',
    applies: ['desktop', 'phone'],
    async run(ctx) {
      const { page } = ctx;
      await land(page);
      const field = page.getByTestId('ask-field');
      await press(field);
      await field.pressSequentially('my own question');
      await expectState(page, 'plate');
      // The next section's question has not played yet; scroll until its beat has run, watching the overlay line.
      const q = sec(page, 'experience').locator('[data-u]').first();
      const d = drive(page);
      let typed = false;
      for (let i = 0; i < 120 && (await q.getAttribute('data-b')) !== 'written'; i++) {
        await d.scroll(200);
        await page.waitForTimeout(60);
        typed ||= ((await page.getByTestId('beat-line').textContent()) ?? '').trim().length > 0;
      }
      expect(await q.getAttribute('data-b'), 'the question was written').toBe('written');
      expect(typed, 'nothing typed into the overlay line while a draft exists').toBe(false);
      await expect(field).toHaveValue('my own question');
      await expectState(page, 'plate');
    },
  },
];
