import type { Page } from '@playwright/test';
import type { Pose } from '@/engine/main';
import { decode, luma, type Pixels } from './pixels';

/**
 * R5's pixel-ink measure (§11.3 R5, §11.4 "Ink"): a screencast of the real scroll, each frame paired with the page's own
 * per-frame pose, against a fully written reference of the same scroll position from the test build (`__v3.pose`, §9.6).
 *
 * - `capture` records the frames (CDP `Page.startScreencast`, PNG, every frame, at the CSS viewport size).
 * - `poseLogger` is an init script for the driven page: every rAF it logs a `Logged` pose from shipped attributes only
 *   (the release build has no `__v3`).
 * - `pair` matches each frame with its pose; `Refs` makes and caches the references; `inkBlank` is the verdict per frame.
 */

export type Rect = { x: number; y: number; width: number; height: number };

/** A pose as the driven page logs it: the contract's `Pose`, plus what the measure needs from the same frame. */
export type Logged = Pose & {
  /** Hero progress (`--hp` on the hero root; 1 with no hero). */
  hp: number;
  /** A, the plate anchor's viewport top. */
  A: number;
  /** The reading band's top: below the phone top bar (56) at bp-drawer, else 0 (§5.3). */
  top: number;
  /** The reading column's x range: the transcript's box. */
  x0: number;
  x1: number;
  /** Fixed chrome over the column, masked out of the frame: the composer, the section bar and the strip when shown. */
  ex: Rect[];
  /** An optional probe element's rect (the blank control's hidden panel body). */
  probe: Rect | null;
};

/** One screencast frame: its PNG, its own scroll offset, its time on the page clock (ms), and `scale` = CSS px per image px (`metadata.deviceWidth / imageWidth`). */
export type Frame = { png: Buffer; y: number; t: number; scale: number };

/**
 * The per-frame pose log, run as an init script on the driven page (`page.addInitScript(poseLogger, probeSelector)`):
 * one pose per rendered frame, read after the frame's rAF callbacks. `t` is the rAF's own timestamp (the frame's begin
 * time on the performance.now() clock): the screencast stamps each frame with that same frame time, where a callback's
 * own performance.now() can be later than it.
 */
export function poseLogger(probe: string | null) {
  const log: unknown[] = [];
  (window as unknown as { __r5: unknown[] }).__r5 = log;
  const px = (cs: CSSStyleDeclaration, p: string) => parseFloat(cs.getPropertyValue(p)) || 0;
  const rect = (r: DOMRect) => ({ x: r.x, y: r.y, width: r.width, height: r.height });
  const shown = (el: Element | null): el is HTMLElement => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility === 'visible' && cs.display !== 'none' && Number(cs.opacity) > 0;
  };
  const read = (ts: number) => {
    const root = document.querySelector<HTMLElement>('[data-testid=composer]');
    const m = root?.querySelector<HTMLElement>('.m');
    const anchor = document.querySelector('[data-testid=plate-anchor]');
    const col = document.querySelector('[data-testid=transcript]');
    if (!root || !m || !anchor || !col) return;
    const cs = getComputedStyle(m);
    const hero = document.querySelector<HTMLElement>('[data-testid=hero]');
    const hpRaw = hero ? getComputedStyle(hero).getPropertyValue('--hp').trim() : '1';
    const running = root.getAnimations({ subtree: true }).some((a) => a.playState === 'running');
    const panels: Record<string, { p: string; h: number; e: number }> = {};
    for (const el of document.querySelectorAll<HTMLElement>('[data-u=panel][data-art]')) {
      // `data-p` and `--e` are shipped (Task 38): no data-p is a written page (open); an empty --e is the card's 0 or an
      // open panel's 1. Never `parseFloat(…) || …`: a real e = 0 on an opening frame must stay 0.
      const p = el.getAttribute('data-p') ?? 'open';
      const raw = el.style.getPropertyValue('--e').trim();
      const n = raw === '' ? NaN : Number(raw);
      panels[el.dataset.art!] = { p, h: el.offsetHeight, e: Number.isNaN(n) ? (p === 'card' ? 0 : 1) : n };
    }
    // The composer's painted extent: its box, and the full-width backdrop its ::after paints above it (desktop).
    const cr = root.getBoundingClientRect();
    const after = getComputedStyle(root, '::after');
    const lift = after.content !== 'none' ? Math.max(0, -(parseFloat(after.top) || 0)) : 0;
    const ex = [lift ? new DOMRect(0, cr.top - lift, innerWidth, cr.height + lift) : cr];
    for (const sel of ['[data-testid=secbar]', '[data-testid=strip]']) {
      const el = document.querySelector(sel);
      if (shown(el)) ex.push(el.getBoundingClientRect());
    }
    const c = col.getBoundingClientRect();
    const pr = probe ? document.querySelector(probe) : null;
    log.push({
      t: ts,
      y: scrollY,
      composer: {
        state: root.hasAttribute('data-hidden-by') ? 'hidden' : (root.getAttribute('data-state') ?? 'bar'),
        ph: px(cs, '--ph'),
        mw: px(cs, '--mw'),
        kh: px(cs, '--kh'),
        lblw: px(cs, '--lblw'),
        rest: !running && !root.hasAttribute('data-typing') && !root.hasAttribute('data-fly'),
      },
      panels,
      hp: hpRaw === '' ? 0 : Number(hpRaw),
      A: anchor.getBoundingClientRect().top,
      top: matchMedia('(max-width: 860px)').matches ? 56 : 0,
      x0: c.left,
      x1: c.right,
      ex: ex.map(rect),
      probe: pr ? rect(pr.getBoundingClientRect()) : null,
    });
  };
  // The engine writes in its own rAF callback, which runs after this one, so a pose read in the callback would describe
  // the frame before. It is read in a task posted from the callback instead: tasks run after the frame's rendering, so
  // it sees what that frame painted. One that runs after the next rAF has begun would mix two frames: it is skipped.
  let frame = 0;
  const ch = new MessageChannel();
  ch.port1.onmessage = (e: MessageEvent<[number, number]>) => {
    const [n, ts] = e.data;
    if (n === frame) read(ts);
  };
  const tick = (ts: number) => {
    requestAnimationFrame(tick);
    ch.port2.postMessage([++frame, ts]);
  };
  requestAnimationFrame(tick);
}

/** The driven page's pose log so far. */
export const poses = (page: Page) => page.evaluate(() => (window as unknown as { __r5: unknown[] }).__r5) as Promise<Logged[]>;

/**
 * Records a screencast while `drive` runs. Frames are stored and acknowledged at once (decoding later), so the
 * acknowledgement never waits and the compositor never skips frames on our account.
 */
export async function capture(page: Page, drive: () => Promise<void>): Promise<Frame[]> {
  const vp = page.viewportSize()!;
  const cdp = await page.context().newCDPSession(page);
  const raw: { data: string; y: number; ts: number; dw: number }[] = [];
  cdp.on('Page.screencastFrame', (f) => {
    raw.push({ data: f.data, y: f.metadata.scrollOffsetY, ts: f.metadata.timestamp ?? 0, dw: f.metadata.deviceWidth });
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: vp.width, maxHeight: vp.height });
  try {
    await drive();
    // The last input's frames: two more frames' worth.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  } finally {
    await cdp.send('Page.stopScreencast').catch(() => {});
    await cdp.detach().catch(() => {});
  }
  const origin = await page.evaluate(() => performance.timeOrigin);
  return raw.map((f) => {
    const png = Buffer.from(f.data, 'base64');
    return { png, y: f.y, t: f.ts * 1000 - origin, scale: f.dw / png.readUInt32BE(16) };
  });
}

/** The pairing limits (Task 33a): a frame's pose is at most 34 ms older than it, and its scrollY within 2 px of the frame's. */
export const MAX_AGE = 34;
export const MAX_DY = 2;
/**
 * The two clocks' tolerance: the screencast stamps frames on the wall clock, the poses use the page's monotonic clock
 * (joined through `performance.timeOrigin`), so a frame and its own rAF can read a few ms apart either way. A pose up
 * to half a 60 Hz frame after the frame's stamp is that frame's own pose.
 */
export const SKEW = 8;

export type Paired = { frame: Frame; pose: Logged };

/**
 * Pairs each frame with the latest pose at or before its time (within `SKEW`) whose `y` is within 2 px of the frame's
 * scroll offset, looking back no more than 34 ms. Compositor-driven scrolling (touch) can paint a frame at the previous rAF's offset,
 * so the latest pose alone would misjudge a consistent frame; the limits are unchanged. A frame with no such pose is
 * dropped and counted.
 */
export function pair(frames: Frame[], log: Logged[]): { paired: Paired[]; dropped: number; misses: number[][] } {
  const paired: Paired[] = [];
  const misses: number[][] = [];
  let dropped = 0;
  for (const frame of frames) {
    let k = -1;
    for (let i = 0; i < log.length && log[i].t <= frame.t + SKEW; i++) k = i;
    let hit: Logged | null = null;
    for (let i = k; i >= 0 && frame.t - log[i].t <= MAX_AGE; i--)
      if (Math.abs(log[i].y - frame.y) <= MAX_DY) {
        hit = log[i];
        break;
      }
    if (hit) paired.push({ frame, pose: hit });
    else {
      dropped++;
      // For the record: the frame's offset, and the latest pose's age and offset.
      misses.push([Math.round(frame.y), k < 0 ? -1 : Math.round(frame.t - log[k].t), k < 0 ? 0 : Math.round(log[k].y - frame.y)]);
    }
  }
  return { paired, dropped, misses };
}

/** The ink threshold from the tokens: a pixel is ink when its luma is at most bg − .18 × (bg − ink) (text at opacity ≥ .18). */
export function inkLevel(bg: string, ink: string): number {
  const l = (hex: string) => {
    const h = hex.trim().replace('#', '');
    const n = h.length === 3 ? h.replace(/./g, (c) => c + c) : h;
    const v = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16));
    return luma(Uint8Array.from(v), 0);
  };
  const b = l(bg);
  return b - 0.18 * (b - l(ink));
}

/** The page's `--bg` and `--ink` tokens. */
export const tokens = (page: Page) =>
  page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    return { bg: cs.getPropertyValue('--bg').trim(), ink: cs.getPropertyValue('--ink').trim() };
  });

/** The reading column of a pose (§0.3): the transcript's x range, from the band's top to A − 8. */
export const column = (p: Logged): Rect => ({ x: p.x0, y: p.top, width: p.x1 - p.x0, height: Math.max(0, p.A - 8 - p.top) });

/** A token's RGB. */
export function rgb(hex: string): [number, number, number] {
  const h = hex.trim().replace('#', '');
  const n = h.length === 3 ? h.replace(/./g, (c) => c + c) : h;
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16)) as [number, number, number];
}

/**
 * How blank the frame's reading column is against its reference, inside `col` and outside every `exclude` rect.
 * `blank` is R5's measure (lead ruling 2026-11-28; spec §0.3/§11.4; the mockup's qa-e/gate.mjs:314–362, which set the
 * 25%): the share of the column's rows that are inked in the reference but sit in a run of ≥ 72 rows with no ink in the
 * frame. A row is inked when one of its pixels is more than 40 off the ground (`bg`) in any channel: the mockup's test,
 * which is ink text at opacity .18 (.18 × (238 − 16) = 40). A row wholly inside the `exclude` rects (the section bar,
 * the desktop composer's backdrop band) is neither blank nor counted: it leaves the denominator and ends a run, as
 * gate.mjs's band starts below the section bar (CP7 I1; §11.3 R5 "excluded from both"). `pixels` (diagnostic, never
 * asserted) is the share of the reference's ink pixels (luma ≤ `level`) the frame lacks. Coordinates are CSS px; `px`
 * is each image's pixels per CSS px. `counted` is the denominator; `skip` marks the rows left out of it.
 */
export function inkBlank(
  frame: Pixels & { px?: number },
  ref: Pixels & { px?: number },
  col: Rect,
  exclude: Rect[],
  level: number,
  bg: [number, number, number],
): {
  blank: number;
  pixels: number;
  ink: number;
  y0: number;
  refRows: Uint8Array;
  frameRows: Uint8Array;
  skip: Uint8Array;
  counted: number;
} {
  const fs = frame.px ?? 1;
  const rs = ref.px ?? 1;
  const x0 = Math.max(0, Math.ceil(col.x));
  const y0 = Math.max(0, Math.ceil(col.y));
  const x1 = Math.min(Math.floor(col.x + col.width), Math.floor(frame.width / fs), Math.floor(ref.width / rs));
  const y1 = Math.min(Math.floor(col.y + col.height), Math.floor(frame.height / fs), Math.floor(ref.height / rs));
  const out = (x: number, y: number) => exclude.some((e) => x >= e.x && x < e.x + e.width && y >= e.y && y < e.y + e.height);
  const off = (d: Uint8Array, i: number) =>
    Math.abs(d[i] - bg[0]) > 40 || Math.abs(d[i + 1] - bg[1]) > 40 || Math.abs(d[i + 2] - bg[2]) > 40;
  const n = Math.max(0, y1 - y0);
  const fRow = new Uint8Array(n);
  const rRow = new Uint8Array(n);
  const skip = new Uint8Array(n).fill(1);
  let ink = 0;
  let missing = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      if (out(x, y)) continue;
      skip[y - y0] = 0;
      const fi = (Math.floor(y * fs) * frame.width + Math.floor(x * fs)) * 4;
      const ri = (Math.floor(y * rs) * ref.width + Math.floor(x * rs)) * 4;
      if (!fRow[y - y0] && off(frame.data, fi)) fRow[y - y0] = 1;
      if (!rRow[y - y0] && off(ref.data, ri)) rRow[y - y0] = 1;
      if (luma(ref.data, ri) > level) continue;
      ink++;
      if (luma(frame.data, fi) > level) missing++;
    }
  // The frame's blank runs (the mockup's `blankRows`): rows in a run of ≥ 72 rows with no ink.
  let rowsMissing = 0;
  for (let i = 0, s0 = -1; i <= n; i++) {
    if (i < n && !skip[i] && !fRow[i]) {
      if (s0 < 0) s0 = i;
    } else {
      if (s0 >= 0 && i - s0 >= 72) for (let k = s0; k < i; k++) rowsMissing += rRow[k];
      s0 = -1;
    }
  }
  const counted = n - skip.reduce((a, v) => a + v, 0);
  return {
    blank: counted ? rowsMissing / counted : 0,
    pixels: ink ? missing / ink : 0,
    ink,
    y0,
    refRows: rRow,
    frameRows: fRow,
    skip,
    counted,
  };
}

/** Fixed chrome hidden on the reference page (Task 33a ruling 6): the column shows only the transcript. */
const HIDE_CHROME = '[data-testid=composer],[data-testid=secbar],[data-testid=strip],.side,.top{visibility:hidden!important}';

/** The reference's cache key: the composer state (and morph values when it is mid-morph), each panel's state, height and e (to .01). */
const keyOf = (p: Pose) => {
  const c = p.composer;
  const morph = c.rest ? '' : `:${c.ph}/${c.mw}/${c.kh}/${c.lblw}`;
  const panels = Object.entries(p.panels)
    .map(([a, v]) => `${a}=${v!.p}/${v!.h}/${Math.round(v!.e * 100) / 100}`)
    .join(',');
  return `${c.state}${morph}|${panels}`;
};

/**
 * The references: a test-build page (REF) frozen and posed written, with the fixed chrome hidden. Each one is a viewport
 * screenshot taken with the posed page scrolled to the frame's own offset, cached by (pose key, y). A viewport shot at
 * that offset is the full-document reference cropped at y without a full-page capture, which resizes the viewport and
 * would re-lay out every svh and fixed box (Task 33a ruling, ledgered).
 */
export class Refs {
  private cache = new Map<string, Pixels & { px: number; at: number; png: Buffer }>();
  constructor(private page: Page) {}

  /** Opens `url` on the reference page, waits for the engine, freezes it and hides the chrome. */
  async open(url: string) {
    await this.page.goto(url);
    await this.page.waitForSelector('html[data-engine=on]', { state: 'attached' });
    await this.page.evaluate(() => document.fonts.ready);
    await this.page.evaluate(() => (window as unknown as { __v3: { freeze(): void } }).__v3.freeze());
    await this.page.addStyleTag({ content: HIDE_CHROME });
  }

  /** The reference for a frame's pose at the frame's own scroll offset `y`. */
  async get(p: Pose, y: number): Promise<Pixels & { px: number; at: number; png: Buffer }> {
    const key = keyOf(p);
    const ck = `${key}@${y}`;
    const hit = this.cache.get(ck);
    if (hit) return hit;
    const at = await this.page.evaluate(
      ({ p, y }) => {
        (window as unknown as { __v3: { pose(p: unknown): void } }).__v3.pose({ ...p, y });
        return scrollY;
      },
      { p, y },
    );
    // Two frames: the scroll and the posed attributes painted.
    await this.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const png = await this.page.screenshot({ scale: 'css' });
    const img = { ...decode(png), px: 1, at, png };
    this.cache.set(ck, img);
    return img;
  }
}
