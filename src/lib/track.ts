// GA events beyond page_view (owner, Dec 6): js_error, ask_sent, ask_deflected, starter_used, form_sent. Shared by the
// engine and React (separate bundles), so it reads the one global `window.gtag`, which `analytics.tsx` defines only on
// the production host: everywhere else every call here is a no-op. Params are closed sets only (route keys, indices,
// the FORM's topic names): never what a visitor typed, never an email address.

type Gtag = (...args: unknown[]) => void;
const gtag = (): Gtag | undefined => (typeof window === 'undefined' ? undefined : (window as { gtag?: Gtag }).gtag);

export type TrackEvent =
  | { name: 'ask_sent'; params: { topic: string } }
  | { name: 'ask_deflected'; params: { topic: string } }
  | { name: 'starter_used'; params: { k: number } }
  | { name: 'form_sent'; params: { topic: string } };

export function track<E extends TrackEvent>(name: E['name'], params: E['params']): void {
  gtag()?.('event', name, params);
}

/** A cap per page load, so a looping error can't flood GA. */
export const ERROR_CAP = 5;
const MAX = 150;
const EMAIL = /[^\s@<>"'()[\]]+@[^\s@<>"'()[\]]+\.[a-z]{2,}/gi;

/**
 * An error's message made safe to send: email-shaped strings and the current value of any field on the page (`typed`,
 * each ≥ 3 chars) are replaced by `[redacted]`, then it is cut to 150 chars.
 */
export function sanitizeMessage(msg: string, typed: string[]): string {
  let s = msg.replace(EMAIL, '[redacted]');
  for (const t of typed) {
    const v = t.trim();
    if (v.length >= 3) s = s.split(v).join('[redacted]');
  }
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > MAX ? s.slice(0, MAX - 1) + '…' : s;
}

/** A script URL as its file name only: no origin, no query, no hash. */
export function fileName(url: string | undefined): string {
  if (!url) return '';
  const path = url.split(/[?#]/)[0];
  return path.slice(path.lastIndexOf('/') + 1).slice(0, 80);
}

/** A rejection's reason, never stringified whole (an EmailJS rejection can carry the form's params). */
export function reasonText(reason: unknown): string {
  if (reason instanceof Error) return `${reason.name}: ${reason.message}`;
  if (reason === null) return 'rejection: null';
  return `rejection: ${typeof reason}`;
}

/** What a visitor has typed right now, so an error that quotes it can be redacted. */
function typedValues(doc: Document): string[] {
  return [...doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].map((el) => el.value);
}

/**
 * Sends `js_error` {message, path, file} for uncaught errors and unhandled rejections, at most `ERROR_CAP` per load.
 * `path` is the pathname only. Installed by `Analytics` after hydration, so errors before it are not reported.
 */
export function installErrorReporting(
  win: Window,
  send: (params: Record<string, string>) => void = (p) => gtag()?.('event', 'js_error', p),
): () => void {
  let n = 0;
  const report = (raw: string, file: string, line?: number, col?: number) => {
    if (n >= ERROR_CAP) return;
    n++;
    send({
      message: sanitizeMessage(raw, typedValues(win.document)),
      path: win.location.pathname,
      file: file ? `${file}:${line ?? 0}:${col ?? 0}` : '',
    });
  };
  const onError = (e: ErrorEvent) =>
    report(
      e.error instanceof Error ? reasonText(e.error) : e.message || 'error',
      fileName(e.filename),
      e.lineno,
      e.colno,
    );
  const onRejection = (e: PromiseRejectionEvent) => report(reasonText(e.reason), '');
  win.addEventListener('error', onError);
  win.addEventListener('unhandledrejection', onRejection);
  return () => {
    win.removeEventListener('error', onError);
    win.removeEventListener('unhandledrejection', onRejection);
  };
}
