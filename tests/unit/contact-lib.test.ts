import { vi } from 'vitest';
import { buildParams, sendMessage, type Fields, type SendLog } from '@/lib/contact';
import { validate as validateWith, isValid as isValidWith } from '@/lib/contact-valid';
import { site } from '@/content/site';

const ok = { name: 'Priya', email: 'p@x.io', message: 'hello there' };
const bad = site.contactUnit.invalid;
const validate = (f: Fields) => validateWith(f, bad);
const isValid = (f: Fields) => isValidWith(f, bad);

describe('validate (§7.6.6: the mockup rules, order and wording)', () => {
  it('names each problem in field order, trimming first', () => {
    const e = validate({ name: '   ', email: '', message: 'short' });
    expect(e).toEqual({ name: bad.name, email: bad.emailEmpty, message: bad.message });
    expect(Object.keys(e)).toEqual(['name', 'email', 'message']);
    expect(validate(ok)).toEqual({});
    expect(isValid(ok)).toBe(true);
    expect(isValid({ ...ok, message: '   short    ' })).toBe(false);
  });
  it('tells an empty email from an incomplete one; the domain ends in two letters or more', () => {
    expect(validate({ ...ok, email: '  ' }).email).toBe(bad.emailEmpty);
    for (const e of ['nope', 'a@b', 'a@b.c', 'a b@c.io', 'a@@b.io']) expect(validate({ ...ok, email: e }).email, e).toBe(bad.emailBad);
    for (const e of ['a@b.co', ' priya@example.com ']) expect(validate({ ...ok, email: e }).email, e).toBeUndefined();
  });
});

describe('buildParams', () => {
  it('carries the topic and subject, and keeps "[topic]" as the message first line', () => {
    const p = buildParams({ ...ok, name: ' Priya ' }, 'building agents');
    expect(p).toEqual({
      from_name: 'Priya',
      to_name: 'Aashish',
      reply_to: 'p@x.io',
      topic: 'building agents',
      subject: 'About building agents · Priya',
      message: '[building agents]\n\nName: Priya\nEmail: p@x.io\nMessage: hello there',
    });
  });
});

describe('sendMessage', () => {
  afterEach(() => vi.useRealTimers());
  const p = buildParams(ok, 'one of the projects');
  /** A fresh log per case: memory only. */
  const fresh = (): SendLog => {
    let t = 0;
    return { last: () => t, mark: (n) => void (t = n), clear: () => void (t = 0) };
  };
  it("reports sent and failed; the service's own 429 is a failure, not the client limit", async () => {
    expect(await sendMessage(p, { send: () => Promise.resolve(), log: fresh() })).toBe('sent');
    expect(await sendMessage(p, { send: () => Promise.reject(new Error('x')), log: fresh() })).toBe('failed');
    expect(await sendMessage(p, { send: () => Promise.reject({ status: 429, text: 'Too Many Requests' }), log: fresh() })).toBe('failed');
  });
  it('throttles a second send within 30 s without calling the sender; a failure leaves no stamp', async () => {
    const log = fresh();
    let calls = 0;
    const send = () => (++calls, Promise.resolve());
    expect(await sendMessage(p, { send, log })).toBe('sent');
    expect(await sendMessage(p, { send, log })).toBe('throttled');
    expect(calls).toBe(1);
    const log2 = fresh();
    expect(await sendMessage(p, { send: () => Promise.reject({ status: 429 }), log: log2 })).toBe('failed');
    expect(await sendMessage(p, { send, log: log2 })).toBe('sent');
  });
  it('gives up 10 seconds after the press with a timeout, not a failure', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    // The press was 3 s before the send could start (its chunks loading): the deadline is 7 s away.
    const since = performance.now();
    await vi.advanceTimersByTimeAsync(3_000);
    const r = sendMessage(p, { send: () => new Promise(() => {}), since, log: fresh() });
    let settled = false;
    void r.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(6_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(await r).toBe('timeout');
  });
});
