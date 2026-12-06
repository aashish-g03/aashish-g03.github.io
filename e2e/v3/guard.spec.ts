import { test, expect } from './fixtures';
import { openMailto } from '@/lib/mailto';

/** T1 self-test (§7.6.6): the guard records and cancels every mailto and answers every EmailJS request itself. */
const TAGS = '@d1440 @t390 @wk1440';
const SEND_URL = 'https://api.emailjs.com/api/v1.0/email/send';

test(`an attached mailto click is recorded and cancelled ${TAGS}`, async ({ page, sends }) => {
  await page.setContent('<a href="mailto:x@y.z">write</a>');
  await page.evaluate(() => window.addEventListener('click', (e) => ((window as unknown as { prevented: boolean }).prevented = e.defaultPrevented)));
  await page.getByText('write').click();
  await page.waitForTimeout(200);
  expect(await sends.mailtos()).toEqual(['mailto:x@y.z']);
  // Cancelled: the default action (handing the URL to the mail handler) was prevented.
  expect(await page.evaluate(() => (window as unknown as { prevented: boolean }).prevented)).toBe(true);
});

test(`a detached mailto click (openMailto) is recorded and cancelled ${TAGS}`, async ({ page, sends }) => {
  await page.setContent('<p>page</p>');
  await page.addScriptTag({ content: `window.openMailto = ${openMailto.toString()}` });
  await page.evaluate(() => {
    window.addEventListener('click', (e) => ((window as unknown as { prevented: boolean }).prevented = e.defaultPrevented));
    (window as unknown as { openMailto: (a: string) => void }).openMailto('x@y.z');
  });
  // An anchor clicked before it is ever attached: the click never runs, so no listener on it fires.
  const fired = await page.evaluate(() => {
    const a = document.createElement('a');
    a.href = 'mailto:never@attached.z';
    let fired = false;
    a.addEventListener('click', () => (fired = true));
    a.click();
    return fired;
  });
  await page.waitForTimeout(200);
  expect(await sends.mailtos()).toEqual(['mailto:x@y.z', 'mailto:never@attached.z']);
  expect(await page.evaluate(() => (window as unknown as { prevented: boolean }).prevented)).toBe(true);
  expect(fired).toBe(false);
});

const STATUS = { sent: 200, failed: 500, throttled: 429 } as const;
for (const reply of ['sent', 'failed', 'throttled'] as const) {
  test.describe(`reply ${reply}`, () => {
    test.use({ sendReply: reply });
    test(`EmailJS answers ${reply} ${TAGS}`, async ({ page, sends }) => {
      await page.setContent('<p>page</p>');
      const status = await page.evaluate(async (url) => {
        const r = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ service_id: 's', template_id: 't', template_params: { topic: 'Hiring', message: 'hi' } }),
        });
        return r.status;
      }, SEND_URL);
      expect(status).toBe(STATUS[reply]);
      const reqs = await sends.requests();
      expect(reqs).toHaveLength(1);
      expect(reqs[0]).toMatchObject({ topic: 'Hiring', message: 'hi' });
    });
  });
}

test.describe('reply stall', () => {
  test.use({ sendReply: 'stall' });
  test(`a stalled EmailJS request never answers ${TAGS}`, async ({ page, sends }) => {
    await page.setContent('<p>page</p>');
    const { outcome, ms } = await page.evaluate(async (url) => {
      const t0 = performance.now();
      try {
        await fetch(url, { method: 'POST', body: '{}', signal: AbortSignal.timeout(1500) });
        return { outcome: 'answered', ms: performance.now() - t0 };
      } catch (e) {
        return { outcome: (e as Error).name, ms: performance.now() - t0 };
      }
    }, SEND_URL);
    expect(ms).toBeGreaterThanOrEqual(1400); // it stalled; it did not fail fast
    // Chromium names the timeout's rejection TimeoutError, WebKit AbortError: either way it never answered.
    expect(['TimeoutError', 'AbortError']).toContain(outcome);
    expect(await sends.requests()).toHaveLength(1);
  });
});

test(`a page opened later in the context is guarded too ${TAGS}`, async ({ context, sends }) => {
  const late = await context.newPage();
  await late.setContent('<a href="mailto:late@y.z">write</a>');
  const before = late.url();
  await late.getByText('write').click();
  await late.waitForTimeout(200);
  expect(await sends.mailtos()).toEqual(['mailto:late@y.z']);
  expect(late.url()).toBe(before);
});

test(`a context the test creates from the browser alone is guarded too ${TAGS}`, async ({ browser, sends }) => {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.setContent('<a href="mailto:own@y.z">write</a>');
  await p.getByText('write').click();
  await p.waitForTimeout(200);
  expect(await sends.mailtos()).toEqual(['mailto:own@y.z']);
  const status = await p.evaluate(async (url) => (await fetch(url, { method: 'POST', body: '{}' })).status, SEND_URL);
  expect(status).toBe(200);
  expect(await sends.requests()).toHaveLength(1);
  await ctx.close();
});
