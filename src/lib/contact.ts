import type { contactUnit, emailjs } from '@/content/contact-unit';
import type { SafeStore } from '@/lib/safe-storage';

/**
 * The composer's FORM send (§7.6.6), on Home and on `/contact/`: the EmailJS params and sending (validation is
 * `contact-valid.ts`). The engine
 * loads it on first use (FORM opening or SEND), so it imports nothing at runtime: the copy and the keys come in as
 * arguments, and any shared import would split into a chunk the engine loads up front. `@emailjs/browser` loads only
 * inside the send.
 */
export type ContactParams = { from_name: string; to_name: 'Aashish'; reply_to: string; message: string };
export type Fields = { name: string; email: string; message: string };
export type FieldErrors = Partial<Record<keyof Fields, string>>;
/** A FORM topic (§7.6.3): one of `site.contactUnit.topics`. */
export type Topic = (typeof contactUnit.topics)[number];
export type SendResult = 'sent' | 'failed' | 'throttled' | 'timeout';
export type SendParams = ContactParams & { topic: string; subject: string };
/** The validation reasons (`site.contactUnit.invalid`). */
export type Reasons = typeof contactUnit.invalid;
/** The EmailJS keys (`site.emailjs`). */
export type Keys = typeof emailjs;

const trimmed = (f: Fields): Fields => ({ name: f.name.trim(), email: f.email.trim(), message: f.message.trim() });

/** The body Aashish receives. "[topic]" stays its first line, so the EmailJS template is unchanged. */
export function buildParams(fields: Fields, topic: Topic): SendParams {
  const f = trimmed(fields);
  const body = `Name: ${f.name}\nEmail: ${f.email}\nMessage: ${f.message}`;
  return {
    from_name: f.name,
    to_name: 'Aashish',
    reply_to: f.email,
    message: `[${topic}]\n\n${body}`,
    topic,
    subject: `About ${topic} · ${f.name}`,
  };
}

/** The client's own limit (§7.6.6): one send per 30 s. */
export const THROTTLE_MS = 30_000;
/** Its stamp in localStorage: the key EmailJS's own `limitRate` used, so a stamp it wrote still counts. */
const LIMIT_KEY = 'contact';

/** When the last send left, and its stamp's writes. Injectable, so a test starts with none. */
export type SendLog = { last(): number; mark(t: number): void; clear(): void };

/** The document's memory of the last send: the limit holds even where storage fails. */
let lastSent = 0;
/** The send log: memory, and `store` (localStorage, wrapped, from the engine) so the limit holds across a reload. */
export function sendLog(store?: SafeStore): SendLog {
  return {
    last: () => Math.max(lastSent, Number(store?.get(LIMIT_KEY)) || 0),
    mark(t) {
      lastSent = t;
      store?.set(LIMIT_KEY, String(t));
    },
    clear() {
      lastSent = 0;
      store?.remove(LIMIT_KEY);
    },
  };
}

const ENDPOINT = 'https://api.emailjs.com/api/v1.0/email/send';

/**
 * EmailJS's REST endpoint, for when the SDK can't load: its module reads `localStorage` as it is evaluated, so blocked
 * site data (the getter throws) rejects the import. The body is the SDK's own; the SDK's headless block is kept.
 */
async function restSend(params: SendParams, emailjs: Keys): Promise<void> {
  if (navigator.webdriver || !navigator.languages?.length) throw { status: 451, text: 'Unavailable For Headless Browser' };
  const r = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-type': 'application/json' },
    body: JSON.stringify({
      lib_version: '4.4.1',
      user_id: emailjs.publicKey,
      service_id: emailjs.serviceId,
      template_id: emailjs.templateId,
      template_params: params,
    }),
  });
  if (!r.ok) throw { status: r.status, text: await r.text() };
}

/**
 * EmailJS loads only when someone sends, so it stays off every page's critical path. No `limitRate`: the limit is the
 * client's own, checked before the send (`sendMessage`), so the SDK never reads storage.
 */
const emailjsSend = async (params: SendParams, emailjs: Keys): Promise<void> => {
  let sdk: typeof import('@emailjs/browser').default;
  try {
    sdk = (await import('@emailjs/browser')).default;
  } catch {
    return restSend(params, emailjs);
  }
  await sdk.send(emailjs.serviceId, emailjs.templateId, params, { publicKey: emailjs.publicKey, blockHeadless: true });
};

const TIMEOUT = Symbol('timeout');

export type SendOpts = {
  /** The EmailJS keys, for the real send. */
  keys?: Keys;
  /** The sender (a test's stand-in); EmailJS with `keys` when absent. */
  send?: (p: SendParams) => Promise<void>;
  /** The answer's deadline, from `since`. */
  timeoutMs?: number;
  /** `performance.now()` at the SEND press: the deadline counts from there, whatever loading came between. */
  since?: number;
  /** Memory only when absent. */
  log?: SendLog;
};

/**
 * `throttled`: a send left under 30 s ago, so nothing is sent (the client's limit, checked before the send).
 * `timeout` after `timeoutMs` without an answer: not a failure, since the request may still land (§7.6.6); its stamp
 * stays, so a retry can't send it twice. Any rejection is `failed`, the mail service's own 429 too: it delivered
 * nothing, so its stamp goes and the retry is sent.
 */
export async function sendMessage(params: SendParams, opts: SendOpts = {}): Promise<SendResult> {
  const { keys, timeoutMs = 10_000, since = performance.now(), log = sendLog() } = opts;
  const send = opts.send ?? ((p: SendParams) => emailjsSend(p, keys!));
  const now = Date.now();
  if (now - log.last() < THROTTLE_MS) return 'throttled';
  log.mark(now);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = await Promise.race([
      send(params),
      new Promise<typeof TIMEOUT>((resolve) => {
        timer = setTimeout(() => resolve(TIMEOUT), Math.max(0, since + timeoutMs - performance.now()));
      }),
    ]);
    return r === TIMEOUT ? 'timeout' : 'sent';
  } catch {
    log.clear();
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}
