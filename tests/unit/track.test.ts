import { vi } from 'vitest';
import { ERROR_CAP, installErrorReporting } from '@/lib/track';

// js_error is the one GA event whose payload isn't a closed set: what a visitor typed must never reach it.
// Failure modes: an error message that quotes a field's text or an email; a rejection object carrying the form's
// params; a script URL with a query; an error loop flooding GA.

const SECRET = 'zebra-quokka-417';
const MAIL = 'visitor.private@example.org';
let send: ReturnType<typeof vi.fn>;
let off: () => void;

beforeEach(() => {
  document.body.innerHTML = `<input value="${SECRET}"><textarea>${MAIL} hello</textarea>`;
  history.replaceState(null, '', '/contact/?q=' + SECRET + '#x');
  send = vi.fn();
  off = installErrorReporting(window, send);
});
afterEach(() => off());

const payloads = () => JSON.stringify(send.mock.calls);

it('redacts typed text and emails from an error, and sends only the pathname and the script file name', () => {
  window.dispatchEvent(
    new ErrorEvent('error', {
      message: `boom ${SECRET} for ${MAIL}`,
      filename: `https://www.aashishgupta.tech/_v3/main.abc.js?t=${SECRET}`,
      lineno: 3,
      colno: 9,
    }),
  );
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0]).toEqual({
    message: 'boom [redacted] for [redacted]',
    path: '/contact/',
    file: 'main.abc.js:3:9',
  });
  expect(payloads()).not.toContain(SECRET);
});

it('never stringifies a rejection reason that is not an Error', () => {
  const ev = new Event('unhandledrejection') as PromiseRejectionEvent;
  Object.defineProperty(ev, 'reason', {
    value: { status: 400, text: `bad ${MAIL}`, params: { message: SECRET } },
  });
  window.dispatchEvent(ev);
  expect(send.mock.calls[0][0].message).toBe('rejection: object');
  expect(payloads()).not.toContain(SECRET);
  expect(payloads()).not.toContain(MAIL);
});

it('cuts the message to 150 chars and stops after the cap', () => {
  for (let i = 0; i < ERROR_CAP + 3; i++) window.dispatchEvent(new ErrorEvent('error', { message: 'x'.repeat(400) }));
  expect(send).toHaveBeenCalledTimes(ERROR_CAP);
  expect(send.mock.calls[0][0].message.length).toBeLessThanOrEqual(150);
});
