import { site } from '@/content/site';
import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import { abortLazyChunks, engineOn, holdLazyChunks, hydrated, press, watchConsole } from './lib';
import { atRest, expectState } from './scenarios/composer';
import { register } from './scenarios/index';
import { PRIYA, fillAndSend, openContact, trace, traceSeen } from './scenarios/send';
import { sendScenarios } from './scenarios/send';

/**
 * R10 (§11.3, §7.6.6): the send on `/contact/`, through the T1 guard (no run reaches EmailJS or opens a mail handler).
 * The scenarios are R10's clauses; the plain tests are Review Focus and the extra results (timeout, throttled).
 */

register(sendScenarios, 'chromium');

const cu = site.contactUnit;

/** Marks the next SEND press in the page: `performance.now()` at the knob's pointerdown or key press (A3). */
const markPress = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __pressAt?: number };
    delete w.__pressAt;
    const knob = document.querySelector('[data-testid=knob]')!;
    const at = () => void (w.__pressAt ??= performance.now());
    knob.addEventListener('pointerdown', at, { once: true, capture: true });
    knob.addEventListener('keydown', at, { once: true, capture: true });
  });

test.describe('a stalled mail service', () => {
  test.use({ sendReply: 'stall' });

  test('a timeout is not reported as a failure: still sending 8 s after the press, timed out by 10 s @d1440', async ({ page, sends }) => {
    test.setTimeout(45_000);
    await openContact(page);
    for (const k of ['form-name', 'form-email', 'form-message'] as const)
      await page.getByTestId(k).fill(PRIYA[k.slice(5) as keyof typeof PRIYA]);
    await markPress(page);
    await press(page.getByTestId('knob'));
    await expect.poll(async () => (await sends.requests()).length).toBe(1);
    // Measured from the press, in the page: the trace 8 s after it, and when the result came. Neither depends on how long
    // the send's chunks took to load.
    const at8 = await page.evaluate(async () => {
      const t0 = (window as unknown as { __pressAt: number }).__pressAt;
      await new Promise((r) => setTimeout(r, Math.max(0, t0 + 8_000 - performance.now())));
      return { text: document.querySelector('[data-testid=trace]')!.textContent, after: performance.now() - t0 };
    });
    expect(at8.after).toBeLessThan(9_500);
    expect(at8.text).toBe(cu.trace.sending);
    const doneAfter = await page.evaluate(async () => {
      const t0 = (window as unknown as { __pressAt: number }).__pressAt;
      const root = document.querySelector('[data-testid=composer]')!;
      await new Promise<void>((resolve) => {
        if (root.getAttribute('data-send') === 'timeout') return resolve();
        new MutationObserver((_, mo) => {
          if (root.getAttribute('data-send') !== 'timeout') return;
          mo.disconnect();
          resolve();
        }).observe(root, { attributes: true, attributeFilter: ['data-send'] });
      });
      return performance.now() - t0;
    });
    expect(doneAfter).toBeGreaterThanOrEqual(10_000);
    expect(doneAfter).toBeLessThan(10_600);
    await expect(trace(page)).toHaveText(cu.trace.timedOut(site.email));
    await expect(trace(page)).not.toContainText('not sent');
    await traceSeen(page);
    // The draft stays.
    await expect(page.getByTestId('form-name')).toHaveValue(PRIYA.name);
    await expect(page.getByTestId('form-email')).toHaveValue(PRIYA.email);
    await expect(page.getByTestId('form-message')).toHaveValue(PRIYA.message);
  });

  // Review Focus 2: SEND while sending is ignored, by every input.
  test('a second SEND while sending makes no second request @d1440 @t390', async ({ page, sends }) => {
    await openContact(page);
    await fillAndSend(page);
    await expect(page.getByTestId('composer')).toHaveAttribute('data-send', 'sending');
    const knob = page.getByTestId('knob');
    await press(knob);
    await knob.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press(' ');
    await page.waitForTimeout(1_000);
    expect(await sends.requests()).toHaveLength(1);
    await expect(trace(page)).toHaveText(cu.trace.sending);
  });
});

test.describe('a failing mail service', () => {
  test.use({ sendReply: 'failed' });
  // A failed send delivered nothing: the retry must not read "sent a moment ago".
  test('a retry after a failed send is sent again, not throttled @d1440', async ({ page, sends }) => {
    await openContact(page);
    await fillAndSend(page);
    await expect(page.getByTestId('composer')).toHaveAttribute('data-send', 'failed');
    await page.getByTestId('knob').click();
    await expect.poll(async () => (await sends.requests()).length).toBe(2);
    await expect(trace(page)).toHaveText(cu.trace.failed(site.email));
  });
});

// Checkpoint 6, A2: the client's own 30 s limit is told apart from the mail service's 429.
test('a second send within 30 s is throttled by the client: one request in all, the draft kept @d1440 @t390', async ({ page, sends }) => {
  await openContact(page);
  await fillAndSend(page);
  await expect(trace(page)).toHaveText(cu.trace.sent(PRIYA.email));
  await fillAndSend(page);
  await expect(page.getByTestId('composer')).toHaveAttribute('data-send', 'throttled');
  await expect(trace(page)).toHaveText(cu.trace.throttled);
  await traceSeen(page);
  expect(await sends.requests()).toHaveLength(1);
  await expect(page.getByTestId('form-message')).toHaveValue(PRIYA.message);
});

test.describe("the mail service's own rate limit", () => {
  test.use({ sendReply: 'throttled' });
  test('a 429 from the service is a failure: the draft stays, the address is offered, and a retry is sent @d1440 @t390', async ({
    page,
    sends,
  }) => {
    await openContact(page);
    await fillAndSend(page);
    await expect.poll(async () => (await sends.requests()).length).toBe(1);
    await expect(page.getByTestId('composer')).toHaveAttribute('data-send', 'failed');
    await expect(trace(page)).toHaveText(cu.trace.failed(site.email));
    await expect(page.getByTestId('form-message')).toHaveValue(PRIYA.message);
    // The 429 left no stamp: the retry goes out.
    await press(page.getByTestId('knob'));
    await expect.poll(async () => (await sends.requests()).length).toBe(2);
  });
});

// The send path loads on FORM opening or SEND; a SEND made before it arrives is checked at the press and, if valid,
// sent once as it stood, however often it is pressed meanwhile.
test('SEND pressed right after load with the fields valid makes exactly one request @d1440 @t390', async ({ page, sends }) => {
  const send = await holdLazyChunks(page);
  await page.goto('/contact/');
  await engineOn(page);
  await hydrated(page);
  await expectState(page, 'form');
  for (const k of ['name', 'email', 'message'] as const) await page.getByTestId(`form-${k}`).fill(PRIYA[k]);
  await expect(page.getByTestId('knob')).toHaveAttribute('data-armed', '');
  await press(page.getByTestId('knob'));
  await press(page.getByTestId('knob'));
  await page.getByTestId('knob').focus();
  await page.keyboard.press('Enter');
  // The send path is still held: "› sending" shows at once, nothing has gone out.
  expect(send.held(), 'the send chunk was asked for and is held').toBeGreaterThan(0);
  await expect(page.getByTestId('composer')).toHaveAttribute('data-send', 'sending');
  await expect(trace(page)).toHaveText(cu.trace.sending);
  expect(await sends.requests()).toHaveLength(0);
  send.release();
  await expect(trace(page)).toHaveText(cu.trace.sent(PRIYA.email), { timeout: 15_000 });
  await page.waitForTimeout(500);
  expect(await sends.requests()).toHaveLength(1);
});

// The replay bug this replaces: an invalid SEND made before the send path arrived later sent a half-typed message.
test('an invalid SEND before the send path arrives is marked at once and never sends later @d1440', async ({ page, sends }) => {
  const send = await holdLazyChunks(page);
  await page.goto('/contact/');
  await engineOn(page);
  await hydrated(page);
  await expectState(page, 'form');
  await page.getByTestId('form-name').fill(PRIYA.name);
  await page.getByTestId('form-email').fill(PRIYA.email);
  await press(page.getByTestId('knob'));
  // Marked and focused in the press's own task, with the send path still held.
  await expect(page.getByTestId('form-message')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('form-message')).toBeFocused();
  await page.keyboard.type('half a mess');
  send.release();
  await page.waitForTimeout(1_500);
  expect(await sends.requests()).toHaveLength(0);
  await expect(page.getByTestId('form-message')).toHaveValue('half a mess');
  expect(await page.getByTestId('composer').getAttribute('data-send')).not.toBe('sending');
});

// The lazy send's failure: a failed chunk degrades nothing (§9.1 rule 5) and the SEND reads "not sent" with the address.
test('the send chunk fails to load: SEND reads "not sent" with the address, and nothing degrades @d1440 @t390', async ({ page, sends }) => {
  const crashes: string[] = [];
  page.on('pageerror', (e) => crashes.push(e.message));
  await abortLazyChunks(page);
  await openContact(page);
  for (const k of ['name', 'email', 'message'] as const) await page.getByTestId(`form-${k}`).fill(PRIYA[k]);
  await press(page.getByTestId('knob'));
  await expect(page.getByTestId('composer')).toHaveAttribute('data-send', 'failed');
  await expect(trace(page)).toHaveText(cu.trace.failed(site.email));
  await traceSeen(page);
  expect(await sends.requests()).toHaveLength(0);
  // Nothing degraded: the engine is on, the page is not written, the form and its draft stay.
  expect(
    await page.evaluate(() => [
      document.documentElement.getAttribute('data-engine'),
      document.documentElement.getAttribute('data-written'),
    ]),
  ).toEqual(['on', null]);
  await expectState(page, 'form');
  await expect(page.getByTestId('form-message')).toHaveValue(PRIYA.message);
  expect(crashes).toEqual([]);
});

// §10.3 (`contact-unit.spec.ts`'s hydration-mismatch check, moved here).
test('/contact/ hydrates without a mismatch (no React #418) @d1440', async ({ page }) => {
  const errors = watchConsole(page);
  const all: string[] = [];
  page.on('console', (m) => all.push(m.text()));
  await openContact(page);
  await page.waitForTimeout(1_500);
  expect(all.filter((t) => /418|hydrat/i.test(t))).toEqual([]);
  expect(errors()).toEqual([]);
});

/**
 * §7.6.4: FORM sizes from its content and is capped (caps win). Wide (composer ≥ 640): 290–300 px, ≤ 40% of the
 * viewport height. Narrow: 340–360 px, ≤ 50%, field text ≥ 16 px. Under the cap the message shrinks to 88 px, then the
 * screen pane scrolls; the metal never scrolls and SEND stays in view.
 */
const formBox = (page: Page) =>
  page.getByTestId('composer').evaluate((root) => {
    const r = (sel: string) => root.querySelector(sel)!.getBoundingClientRect();
    const cf = root.querySelector('.cf')!;
    const metal = r('.metal');
    return {
      width: root.getBoundingClientRect().width,
      plate: r('.m').height,
      message: r('[data-testid=form-message]').height,
      cfScrolls: cf.scrollHeight > cf.clientHeight + 1 && getComputedStyle(cf).overflowY === 'auto',
      metalScrolls: (() => {
        const m = root.querySelector('.metal')!;
        return m.scrollHeight > m.clientHeight + 1 && getComputedStyle(m).overflowY !== 'hidden';
      })(),
      metalInView: metal.top >= 0 && metal.bottom <= innerHeight && metal.left >= 0 && metal.right <= innerWidth,
      fontSizes: ['form-name', 'form-email', 'form-message'].map((id) =>
        parseFloat(getComputedStyle(root.querySelector(`[data-testid=${id}]`)!).fontSize),
      ),
    };
  });

/** Resizes, then waits two frames (the morph's vh-driven `--ph` starts tweening) and for the composer at rest. */
async function resize(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await atRest(page);
}

test('FORM wide: 290–300 px at 1440×900; capped at 40% of the height, the message at 88 px and the pane scrolling @d1440', async ({
  page,
}) => {
  await openContact(page);
  const at900 = await formBox(page);
  expect(at900.width).toBeGreaterThanOrEqual(640);
  expect(at900.plate).toBeGreaterThanOrEqual(290);
  expect(at900.plate).toBeLessThanOrEqual(300);
  expect(at900.cfScrolls).toBe(false);
  for (const h of [680, 500]) {
    await resize(page, 1440, h);
    const b = await formBox(page);
    expect(b.plate, `${h}: the 40% cap`).toBeLessThanOrEqual(0.4 * h + 0.5);
    expect(b.message, `${h}: the message floor`).toBeGreaterThanOrEqual(88);
    expect(b.metalInView, `${h}: the metal in view`).toBe(true);
    expect(b.metalScrolls).toBe(false);
    if (h === 500) expect(b.cfScrolls, '500: the screen pane scrolls').toBe(true);
    await expect(page.getByTestId('knob')).toBeInViewport({ ratio: 1 });
  }
});

test('FORM narrow: 340–360 px at 390×844 with 16 px field text; capped at 50%, the message at 88 px and the pane scrolling @t390', async ({
  page,
}) => {
  await openContact(page);
  const at844 = await formBox(page);
  expect(at844.width).toBeLessThan(640);
  expect(at844.plate).toBeGreaterThanOrEqual(340);
  expect(at844.plate).toBeLessThanOrEqual(360);
  for (const fs of at844.fontSizes) expect(fs).toBeGreaterThanOrEqual(16);
  await resize(page, 390, 600);
  const b = await formBox(page);
  expect(b.plate, 'the 50% cap').toBeLessThanOrEqual(300.5);
  expect(b.message, 'the message floor').toBeGreaterThanOrEqual(88);
  expect(b.cfScrolls, 'the screen pane scrolls').toBe(true);
  expect(b.metalInView).toBe(true);
  expect(b.metalScrolls).toBe(false);
  await expect(page.getByTestId('knob')).toBeInViewport({ ratio: 1 });
  // The last field is reachable: a wheel over the screen pane scrolls the pane (Chromium's phone emulation does not
  // scroll a focused field into view until a keyboard shows, so focus() alone proves nothing here).
  const cf = await page.locator('[data-testid=composer] .cf').boundingBox();
  await page.mouse.move(cf!.x + cf!.width / 2, cf!.y + cf!.height / 2);
  await page.mouse.wheel(0, 200);
  await expect(page.getByTestId('form-message')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('knob')).toBeInViewport({ ratio: 1 });
});

// PB6 U62 (bug): a mistyped email + SEND slid the whole form 192 px sideways: the nowrap error (490 px) overflowed the
// 442 px form, which scrolled on x. Name and the topic left view and the error was cut at its left. The error wraps under
// the Email field and the form never scrolls sideways.
test('a mistyped email and SEND keep the form in place: Name and the whole error in view (PB6 U62) @d1440 @t390', async ({ page }) => {
  await page.goto('/contact/');
  await engineOn(page);
  await hydrated(page);
  await expectState(page, 'form');
  await page.getByTestId('form-name').fill(PRIYA.name);
  await page.getByTestId('form-email').fill('priya@');
  await page.getByTestId('form-message').fill('hello');
  await press(page.getByTestId('knob'));
  await expect(page.locator('.composer .cerr')).toHaveText(cu.invalid.emailBad);
  const g = await page.evaluate(() => {
    const cf = document.querySelector<HTMLElement>('.composer .cf')!;
    const box = cf.getBoundingClientRect();
    const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const name = r('[data-testid=form-name]');
    const err = r('.composer .cerr');
    return { left: cf.scrollLeft, box: [box.left, box.right], name: [name.left, name.right], err: [err.left, err.right] };
  });
  expect(g.left, 'the form scrolled sideways').toBe(0);
  expect(g.name[0], 'Name in view').toBeGreaterThanOrEqual(g.box[0] - 1);
  expect(g.err[0], 'the error starts in view').toBeGreaterThanOrEqual(g.box[0] - 1);
  expect(g.err[1], 'the error ends in view').toBeLessThanOrEqual(g.box[1] + 1);
});
