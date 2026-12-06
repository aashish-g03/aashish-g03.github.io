import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { hydrated, press } from './lib';
import { expectState, land } from './scenarios/composer';
import { openContact } from './scenarios/send';

/**
 * GA events (owner, Dec 6): ask_sent, ask_deflected, starter_used, form_sent and js_error go out with closed-set params,
 * never what the visitor typed. GA only loads on the production host, so a capturing `gtag` is installed before the page
 * runs (Analytics then reports errors too). Real input through the release build; EmailJS is the fixtures' stub.
 */

const SENTINEL = 'zebraquokka';
const MAIL = `${SENTINEL}@example.org`;

type Hit = [string, string, Record<string, unknown>];
const hits = (page: Page) =>
  page.evaluate(() => (window as unknown as { __ga: Hit[] }).__ga.filter((h) => h[0] === 'event'));
const named = async (page: Page, n: string) => (await hits(page)).filter((h) => h[1] === n).map((h) => h[2]);

async function capture(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __ga: unknown[];
      gtag: (...a: unknown[]) => void;
    };
    w.__ga = [];
    w.gtag = (...a: unknown[]) => void w.__ga.push(JSON.parse(JSON.stringify(a)));
  });
}

async function ask(page: Page, q: string) {
  await press(page.getByTestId('ask-field'));
  await page.keyboard.type(q);
  await page.keyboard.press('Enter');
}

test('ask, deflect, starter, form and error events carry no typed text or email @d1440', async ({ page }) => {
  await capture(page);
  await land(page);
  await hydrated(page);

  // A starter key: starter_used {k}, nothing asked.
  await press(page.getByTestId('knob'));
  await expectState(page, 'plate');
  await press(page.locator('[data-testid=composer] [data-starter]:not([hidden])').first());
  await expect.poll(() => named(page, 'starter_used')).toEqual([{ k: 1 }]);
  await page.getByTestId('ask-field').fill('');

  await ask(page, `tell me about crewmate ${SENTINEL}`);
  await expect.poll(async () => (await named(page, 'ask_sent')).length).toBe(1);
  expect(await named(page, 'ask_deflected')).toEqual([]);
  await ask(page, `are you looking for a new job ${SENTINEL} ${MAIL}`);
  await expect.poll(() => named(page, 'ask_deflected')).toEqual([{ topic: 'human' }]);
  expect((await named(page, 'ask_sent')).map((p) => p.topic)).toEqual(['crewmate', 'human']);

  // An uncaught error quoting the typed text: the message is redacted.
  await page.getByTestId('ask-field').fill(`${SENTINEL} draft`);
  await page.evaluate(
    (s) =>
      setTimeout(() => {
        throw new Error(`boom ${s} draft`);
      }),
    SENTINEL,
  );
  await expect.poll(async () => (await named(page, 'js_error')).length).toBe(1);
  expect((await named(page, 'js_error'))[0]).toMatchObject({
    message: 'Error: boom [redacted]',
    path: '/',
  }); // the hash is never sent
  const home = JSON.stringify(await hits(page));

  // The contact form: form_sent {topic}, the topic's name only.
  await capture(page);
  await openContact(page);
  for (const [id, v] of [
    ['form-name', SENTINEL],
    ['form-email', MAIL],
    ['form-message', `hello ${SENTINEL}`],
  ] as const) {
    await press(page.getByTestId(id));
    await page.keyboard.type(v);
  }
  await press(page.getByTestId('knob'));
  await expect.poll(() => named(page, 'form_sent')).toEqual([{ topic: 'building agents' }]);
  const contact = JSON.stringify(await hits(page));

  for (const all of [home, contact]) {
    expect(all).not.toContain(SENTINEL);
    expect(all).not.toContain('example.org');
  }
});
