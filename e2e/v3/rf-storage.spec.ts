import { test, expect } from './fixtures';
import { drive, engineOn, press, watchConsole } from './lib';
import { site } from '@/content/site';
import { composerNow, expectState } from './scenarios/composer';
import { PRIYA, fillAndSend, openContact, trace } from './scenarios/send';

/**
 * Review Focus 1 (§7.6.1: storage failure means the defaults): with `getItem`, `setItem` and `removeItem` throwing
 * (Safari private mode, blocked site data), the site works exactly as for a new visitor, with no console error.
 */
test('storage throws: the site still works as a new visitor @d1440 @t390', async ({ page }) => {
  await page.addInitScript(() => {
    for (const k of ['getItem', 'setItem', 'removeItem'] as const)
      Object.defineProperty(Storage.prototype, k, {
        configurable: true,
        value() {
          throw new DOMException('The operation is insecure.', 'SecurityError');
        },
      });
  });
  const errors = watchConsole(page);

  await page.goto('/');
  await engineOn(page);
  // Under the hero: hidden by it.
  await expect.poll(async () => (await composerNow(page)).hiddenBy).toBe('hero');
  // Past the hero: BAR, a new visitor's state.
  const d = drive(page);
  for (let i = 0; i < 30 && (await composerNow(page)).hiddenBy; i++) {
    await d.scroll(200);
    await page.waitForTimeout(80);
  }
  await expectState(page, 'bar');
  await press(page.getByTestId('knob'));
  await expectState(page, 'plate');

  await page.goto('/contact/');
  await engineOn(page);
  await expectState(page, 'form');
  expect(errors()).toEqual([]);
});

/**
 * Checkpoint 6, A1: a storage failure means the defaults, so the form still sends. Two faults: the Storage methods
 * throwing (EmailJS's SDK loads and sends), and the `localStorage` getter throwing too (blocked site data: the SDK's own
 * import throws, so the send goes to EmailJS's REST endpoint). Either way one intercepted request and "› sent to Aashish…".
 */
for (const getter of [false, true])
  test(`storage throws${getter ? ', the localStorage getter too' : ''}: a valid SEND still sends @d1440 @t390`, async ({ page, sends }) => {
    await page.addInitScript((getter) => {
      const fail = () => {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      };
      for (const k of ['getItem', 'setItem', 'removeItem'] as const)
        Object.defineProperty(Storage.prototype, k, { configurable: true, value: fail });
      if (getter) for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { configurable: true, get: fail });
    }, getter);
    const errors = watchConsole(page);
    await openContact(page);
    await fillAndSend(page);
    await expect(trace(page)).toHaveText(site.contactUnit.trace.sent(PRIYA.email));
    expect(await sends.requests()).toHaveLength(1);
    expect((await sends.requests())[0].from_name).toBe(PRIYA.name);
    expect(errors()).toEqual([]);
  });
