import { test as base, expect, type BrowserContext, type Route } from '@playwright/test';

/**
 * T1 (spec §7.6.6, §11.2): no run reaches EmailJS or opens a mail handler. Every spec imports `test` and `expect`
 * from here. The guard is installed on the test's own context and on every context a test creates itself.
 */
/** `throttled` is the mail service's own 429, not the client's 30 s limit (that one sends nothing). */
export type SendReply = 'sent' | 'failed' | 'throttled' | 'stall';

export type Sends = {
  /** The params of each intercepted EmailJS request, in order (`template_params` when present, else the body). */
  requests(): Promise<Record<string, string>[]>;
  /** Every recorded and cancelled mailto activation, in order. */
  mailtos(): Promise<string[]>;
};

type Log = { requests: Record<string, string>[]; mailtos: string[]; stalled: Route[] };

const STATUS: Record<Exclude<SendReply, 'stall'>, number> = { sent: 200, failed: 500, throttled: 429 };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };

/** Runs in every document of a guarded context, before any page script. */
function pageGuard() {
  Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true });
  const record = (href: string) => (window as unknown as { __t1mailto: (h: string) => void }).__t1mailto(href);
  const isMailto = (a: HTMLAnchorElement) => /^mailto:/i.test(a.getAttribute('href') ?? '');
  const onClick = (e: MouseEvent) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (a && isMailto(a)) {
      e.preventDefault();
      record(a.getAttribute('href')!);
    }
  };
  window.addEventListener('click', onClick, true);
  // document.open() (setContent, document.write) erases every listener on the window and document, but not a
  // MutationObserver on the document: it re-adds the listener (a repeat add of the same listener is a no-op).
  new MutationObserver(() => window.addEventListener('click', onClick, true)).observe(document, { childList: true, subtree: true });
  // An anchor clicked while detached never reaches the document listener.
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (!this.isConnected && isMailto(this)) return record(this.getAttribute('href')!);
    return click.call(this);
  };
}

function flatten(body: string | null): Record<string, string> {
  if (!body) return {};
  try {
    const json = JSON.parse(body) as Record<string, unknown>;
    const params = (json.template_params ?? json) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(params).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  } catch {
    return Object.fromEntries(new URLSearchParams(body));
  }
}

/**
 * V3_CLASSIC_SCROLLBAR=1: every document lays out a classic 15 px scrollbar, as a Windows visitor's Chromium does;
 * macOS overlays it, and CI's headless Linux Chromium hides it (yet reserves a scrollbar-gutter: stable). Injected
 * before any page script, and again after a document.open(); playwright.config.ts drops --hide-scrollbars under the same
 * switch. On macOS it does not model the root's scrollbar-gutter under overflow: hidden (a fixed inset: 0 box keeps the
 * full width): the lock specs need it on Linux (the Playwright image), where it is the faithful Windows model.
 */
const CLASSIC_SCROLLBAR = !!process.env.V3_CLASSIC_SCROLLBAR;
function classicScrollbar() {
  const css =
    '::-webkit-scrollbar{width:15px;height:15px}::-webkit-scrollbar-track{background:#f1f1f1}::-webkit-scrollbar-thumb{background:#c1c1c1}';
  const add = () => {
    if (!document.documentElement || document.getElementById('__classic-scrollbar')) return;
    const style = document.createElement('style');
    style.id = '__classic-scrollbar';
    style.textContent = css;
    document.documentElement.appendChild(style);
  };
  add();
  new MutationObserver(add).observe(document, { childList: true, subtree: true });
}

/**
 * The hero gates out software WebGL (§3.2, `hero-load.ts` `webgl2()`): the flat mark stays. CI's Ubuntu runners have no
 * GPU, so their Chromium renders WebGL on SwiftShader, and every spec that reads the reveal would see only the flat mark.
 * Every document therefore sees a hardware-looking renderer: the performance-caveat attribute is dropped and the
 * renderer-info extension is hidden (the plain RENDERER string names no rasteriser), and OffscreenCanvas is removed, so
 * the probe runs on the page, where this reaches it (an init script never runs in the probe's worker). On a GPU this
 * changes nothing. The gate's own specs (ev-hero-reveal, "a software renderer") spoof after this one, or launch a
 * browser of their own without it (`keepWorker`: the same spoof, OffscreenCanvas kept).
 */
export function hardwareGL(keepWorker?: boolean) {
  if (!keepWorker) delete (window as { OffscreenCanvas?: unknown }).OffscreenCanvas;
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, attrs?: unknown) {
    const a = /webgl/.test(kind) && attrs && typeof attrs === 'object' ? { ...attrs, failIfMajorPerformanceCaveat: false } : attrs;
    return (get as (...x: unknown[]) => unknown).call(this, kind, a);
  } as typeof get;
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    const ext = C.prototype.getExtension;
    C.prototype.getExtension = function (this: WebGLRenderingContext, name: string) {
      return name === 'WEBGL_debug_renderer_info' ? null : (ext as (n: string) => unknown).call(this, name);
    } as typeof ext;
  }
}

const guarded = new WeakSet<BrowserContext>();

/** Idempotent: Playwright's own context may come through the patched newContext and the context fixture both. */
async function install(context: BrowserContext, log: Log, reply: () => SendReply) {
  if (guarded.has(context)) return;
  guarded.add(context);
  await context.exposeBinding('__t1mailto', (_src, href: string) => void log.mailtos.push(href));
  await context.addInitScript(pageGuard);
  await context.addInitScript(hardwareGL);
  if (CLASSIC_SCROLLBAR) await context.addInitScript(classicScrollbar);
  await context.route('**/api.emailjs.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    log.requests.push(flatten(req.postData()));
    const r = reply();
    if (r === 'stall') return void log.stalled.push(route);
    return route.fulfill({ status: STATUS[r], headers: CORS, contentType: 'text/plain', body: r === 'sent' ? 'OK' : r });
  });
}

export const test = base.extend<{ sendReply: SendReply; sends: Sends; t1: Log; guard: void }>({
  sendReply: ['sent', { option: true }],
  t1: async ({}, use) => {
    const log: Log = { requests: [], mailtos: [], stalled: [] };
    await use(log);
    await Promise.all(log.stalled.map((r) => r.abort().catch(() => {})));
  },
  // Automatic: every context a test creates itself (browser.newContext or browser.newPage) is guarded, even when the
  // test asks only for `browser`.
  guard: [
    async ({ browser, t1, sendReply }, use) => {
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (...args) => {
        const c = await newContext(...args);
        await install(c, t1, () => sendReply);
        return c;
      };
      await use();
      browser.newContext = newContext;
    },
    { auto: true },
  ],
  // The test's own context: created by Playwright's fixture, so it is guarded here.
  context: async ({ context, t1, sendReply }, use) => {
    await install(context, t1, () => sendReply);
    await use(context);
  },
  sends: async ({ t1 }, use) => {
    await use({ requests: async () => [...t1.requests], mailtos: async () => [...t1.mailtos] });
  },
});

export { expect };
