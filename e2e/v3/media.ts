// Shared helpers for the moving media's specs (ev-scenes, ev-media-focus, r17-pause): where each one is met, and pixel checks.
import type { Locator, Page } from '@playwright/test';
import type { PAUSE_IDS } from '@/content/ids';
import { decode } from './pixels';

export type MediaId = (typeof PAUSE_IDS)[number];

/**
 * Where a reader meets each moving item with its pause control. Home's panels hold spark, the work log's three tiles, the
 * crewmate GIF and its replay (crew-run, also the detail's third slide); handoff, matching and backend live only on their detail
 * and reading-frame slides; crewmate-ask only on its detail.
 */
export const MEDIA_AT: Record<MediaId, string> = {
  handoff: '/projects/handoff-graph/',
  spark: '/projects/spark-lakehouse-etl/',
  streaming: '/experience/#streaming',
  voice: '/experience/#voice',
  evals: '/experience/#evals',
  matching: '/experience/#matching',
  backend: '/experience/#backend',
  'crew-run': '/projects/crewmate/',
  'crewmate-critique': '/projects/crewmate/',
  'crewmate-ask': '/projects/crewmate/',
};

/** The item's box: a scene's host, or a GIF's wrapper. The first one that has a box on the page. */
export const media = (page: Page, id: MediaId): Locator =>
  page
    .locator(`.scn[data-testid=scene-${id}], [data-gif-id=${id}]`)
    .filter({ visible: true })
    .first();

/** The share of pixels that differ (any channel by more than 24) between two same-size PNGs. */
export function diffShare(a: Buffer, b: Buffer): number {
  const x = decode(a);
  const y = decode(b);
  if (x.width !== y.width || x.height !== y.height) return 1;
  let n = 0;
  for (let i = 0; i < x.data.length; i += 4)
    if (Math.abs(x.data[i] - y.data[i]) > 24 || Math.abs(x.data[i + 1] - y.data[i + 1]) > 24 || Math.abs(x.data[i + 2] - y.data[i + 2]) > 24) n++;
  return n / (x.width * y.height);
}

/**
 * Every webfont the page asked for has arrived: a scene's mono text re-rendered in Plex after a late font swap changes its
 * pixels without the scene moving (the full run's load delays the font past the first screenshot).
 */
const fontsIn = (l: Locator) => l.page().evaluate(() => document.fonts.ready.then(() => undefined));

/**
 * The item's pixels, its pause control masked: the control is not the media (its focus ring's edge flickers by a pixel
 * after a keyboard press, measured in the full run), and §7.9 keeps it off the drawing.
 */
const shot = (l: Locator) => l.screenshot({ animations: 'allow', mask: [l.page().locator('button[data-testid^=pause-]')] });

/** Whether the item's pixels change within `ms` (polled: a loop may sit on its finished frame for a second or more). */
export async function moves(l: Locator, ms = 6000): Promise<boolean> {
  await fontsIn(l);
  const first = await shot(l);
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (diffShare(first, await shot(l)) > 0) return true;
  }
  return false;
}

/** Whether the item's pixels stay identical for `ms`. */
export async function still(l: Locator, ms = 1000): Promise<boolean> {
  await fontsIn(l);
  const first = await shot(l);
  const end = Date.now() + ms;
  while (Date.now() < end) if (diffShare(first, await shot(l)) > 0) return false;
  return true;
}

/**
 * A media deck's card (owner, Dec 10: the Experience and project decks) brought to the top: the deck's keys until the card
 * that holds `l` is on top (data-d 0). A card behind is inert and its face blank, so a reader meets it only there.
 */
export async function toTop(page: Page, l: Locator) {
  for (let i = 0; i < 8; i++) {
    const d = await l.evaluate((el) => el.closest('.exp-slide')?.getAttribute('data-d') ?? '0');
    if (d === '0') return;
    await l.evaluate((el, dir) => el.closest('.exp-strip')?.querySelector<HTMLElement>(`[data-testid=${dir}]`)?.click(), d === '-1' ? 'strip-prev' : 'strip-next');
    await page.waitForTimeout(450);
  }
}
