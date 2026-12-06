import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { Page } from '@playwright/test';

/**
 * Shared helpers for the specs that read pixels or hero progress (r02, r06, ev-hero, ev-hero-reveal, scenarios/boot):
 * one retrying capture, one PNG decode, one luma test, one `hp()` reader, the shipped phone mode, and the six-frame
 * wait after the engine comes on.
 */

export type Clip = { x: number; y: number; width: number; height: number };
/** A decoded image: `data` is RGBA, row-major, 4 bytes a pixel. */
export type Pixels = { width: number; height: number; data: Uint8Array };

/**
 * A clipped screenshot that survives Chromium's "Unable to capture screenshot". On the headless SwiftShader path the
 * browser's compositor and every page's WebGL share one CPU-bound GPU process, so while another page's reveal is
 * still rendering a capture can time out. That is a capture fault, never a verdict: wait and capture again (up to
 * about 8 s).
 */
export async function capture(page: Page, clip: Clip): Promise<Buffer> {
  for (let i = 0; ; i++) {
    try {
      return await page.screenshot({ clip });
    } catch (err) {
      if (i >= 8 || !/Unable to capture screenshot/.test(String(err))) throw err;
      await page.waitForTimeout(1000);
    }
  }
}

/** Decodes the PNGs Chromium and WebKit capture: 8-bit truecolour (RGB or RGBA), not interlaced. */
export function decode(png: Buffer): Pixels {
  if (png.readUInt32BE(0) !== 0x89504e47) throw new Error('decode: not a PNG');
  let width = 0,
    height = 0,
    channels = 0;
  const idat: Buffer[] = [];
  for (let at = 8; at < png.length; ) {
    const len = png.readUInt32BE(at);
    const type = png.toString('ascii', at + 4, at + 8);
    const body = png.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const [depth, colour, , , interlace] = body.subarray(8, 13);
      if (depth !== 8 || interlace !== 0 || (colour !== 2 && colour !== 6))
        throw new Error(`decode: unsupported PNG (${depth}-bit, type ${colour})`);
      channels = colour === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const out = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? rows[out + x - channels] : 0;
      const b = y > 0 ? rows[out - stride + x] : 0;
      const c = x >= channels && y > 0 ? rows[out - stride + x - channels] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c,
          pa = Math.abs(p - a),
          pb = Math.abs(p - b),
          pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      rows[out + x] = v & 0xff;
    }
  }
  if (channels === 4) return { width, height, data: rows };
  const data = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < rows.length; i += 3, j += 4) {
    data[j] = rows[i];
    data[j + 1] = rows[i + 1];
    data[j + 2] = rows[i + 2];
    data[j + 3] = 255;
  }
  return { width, height, data };
}

/** Luma (Rec. 709 weights) of the pixel at byte offset `i`, 0–255. */
export const luma = (d: Uint8Array, i: number) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
/** The luma test: a pixel below this is the obsidian reveal (dark), never the light ground or its ink. */
export const DARK = 60;
export const isDark = (d: Uint8Array, i: number) => luma(d, i) < DARK;

/** Hero progress as the page shows it: `--hp` on the hero root (raw, 0 → 1). */
export const hp = (page: Page) => page.getByTestId('hero').evaluate((el) => Number(getComputedStyle(el).getPropertyValue('--hp') || 0));

/**
 * The phone mode the build ships (the engine build's own rule: `V3_PHONE_FLAT`, else `scripts/hero-mode.json`). In
 * the flat mode a phone gets no reveal (§3.2).
 */
export const phoneFlat: boolean = process.env.V3_PHONE_FLAT
  ? process.env.V3_PHONE_FLAT === '1'
  : (JSON.parse(fs.readFileSync(path.resolve('scripts/hero-mode.json'), 'utf8')) as { phoneFlat: boolean }).phoneFlat;

/**
 * Waits until R2's frame recorder (`recordBoot`) holds at least `n` frames after the engine came on (5 s ceiling),
 * not a fixed window: under a parallel run on SwiftShader a long task (the reveal's first present) can leave a fixed
 * 400 ms window nearly frameless.
 */
export const framesAfterEngine = (page: Page, n = 6) =>
  page.waitForFunction(
    (n) => {
      const b = (window as unknown as { __boot: { engine: number | null; frames: { t: number }[] } }).__boot;
      return b.engine !== null && b.frames.filter((f) => f.t >= b.engine!).length >= n;
    },
    n,
    { timeout: 5000 },
  );
