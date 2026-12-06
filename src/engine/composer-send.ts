// The composer's FORM send (§7.6.6): the send and its result. The engine checks the form at the press (its marks and
// focus are eager) and loads this on first use (FORM opening, or a valid SEND), so EmailJS is off the engine's eager
// path. Like `contact.ts` it imports nothing at runtime that the engine also imports: the copy, the keys and every DOM
// write come in through `SendCtx`.
import type { contactUnit } from '@/content/contact-unit';
import { buildParams, sendLog, sendMessage, type Fields, type Keys, type SendResult, type Topic } from '@/lib/contact';
import type { SafeStore } from '@/lib/safe-storage';

export type SendState = 'idle' | 'sending' | SendResult;
type FieldEl = HTMLInputElement | HTMLTextAreaElement;

export type SendCtx = {
  /** The FORM's three fields: cleared once the send is confirmed. */
  els: Record<keyof Fields, FieldEl | null>;
  cu: typeof contactUnit;
  /** The owner's address, offered on a failure or a timeout. */
  email: string;
  keys: Keys;
  /** localStorage, wrapped (`safe-storage.ts`): where the 30 s limit's stamp outlives a reload. */
  store: SafeStore;
  topic: Topic;
  /** `performance.now()` at the SEND press: the 10 s deadline counts from there. */
  since: number;
  /** The mount's: once aborted, a late result writes nothing. */
  signal: AbortSignal;
  trace(text: string): void;
  setSend(v: SendState): void;
  /** The send was confirmed: the machine's `sent`. */
  sent(): void;
};

/**
 * Sends a valid form's fields as they stood at the press (`f`; the engine has validated them and shows "› sending").
 * Resolves once the result is shown.
 */
export function send(c: SendCtx, f: Fields): Promise<void> {
  return sendMessage(buildParams(f, c.topic), { keys: c.keys, since: c.since, log: sendLog(c.store) }).then((result) => {
    if (c.signal.aborted) return;
    c.setSend(result);
    const t = c.cu.trace;
    if (result === 'sent') {
      for (const el of Object.values(c.els)) if (el) el.value = '';
      c.sent();
      c.trace(t.sent(f.email.trim()));
    } else if (result === 'throttled') c.trace(t.throttled);
    else if (result === 'timeout') c.trace(t.timedOut(c.email));
    else c.trace(t.failed(c.email));
  });
}
