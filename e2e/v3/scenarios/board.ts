import type { Locator, Page, Request } from '@playwright/test';
import { expect } from '../fixtures';
import { engineOn, hydrated, scrollToBand, touchFlick, watchConsole } from '../lib';
import type { Ctx, Scenario } from './index';

/**
 * R12 (§11.3, §7.13.1–§7.13.2, §9.4): the board. Every clause is a scenario (R20 reuses them): cards at 1440, the list
 * at 390t. Release build, real input. The board is React's; it talks to the engine only through the v3:* channel.
 */

export type Where = 'home' | 'projects';
const SLUG = 'crewmate';

export const board = (page: Page) => page.getByTestId('board');
export const card = (page: Page, slug = SLUG) => page.getByTestId(`board-card-${slug}`);
export const row = (page: Page, slug = SLUG) => page.getByTestId(`list-row-${slug}`);
/** A card's link (its title, stretched over the card, List.tsx): what takes focus; the card box is what moves. */
export const cardLink = (page: Page, slug = SLUG) => card(page, slug).locator('a');
/** The open detail layer (the board's; a direct load's is server-rendered in place). */
export const layer = (page: Page) => page.getByTestId('detail-layer');
export const v3State = (page: Page) => page.evaluate(() => (history.state as { __v3?: unknown } | null)?.__v3 ?? null);
const htmlDetail = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-detail'));

/** Every document or RSC request from now on. */
export function watchRequests(page: Page): () => string[] {
  const seen: string[] = [];
  page.on('request', (r: Request) => {
    if (r.resourceType() === 'document' || /[?&]_rsc=/.test(r.url()) || r.headers()['rsc'] === '1') seen.push(`${r.method()} ${r.url()}`);
  });
  return () => seen;
}

/** The board ready (the handshake) and in view: on Home, its panel grown in the band. */
export async function atBoard(page: Page, where: Where) {
  await page.goto(where === 'home' ? '/#projects' : '/projects/');
  await engineOn(page);
  await hydrated(page);
  await page.locator('[data-testid=board][data-ready="1"]').waitFor({ state: 'attached' });
  if (where === 'home') {
    // Pre-existing (panels engine, Task 38; the same at 84162c7): on a phone, the board panel can open while a panel
    // above closes, and that close's compensation carries it out of the band again. A second approach finds it open.
    const panel = page.getByTestId('panel-board');
    for (let k = 0; ; k++) {
      await scrollToBand(page, panel);
      try {
        await expect(panel).toHaveAttribute('data-p', 'open', { timeout: 4000 });
        break;
      } catch (e) {
        if (k === 2) throw e;
      }
    }
  }
}

/** A detail open for `slug`, as every opener must leave it: the layer up and top, `data-detail`, focus on ×. */
export async function expectOpen(page: Page, slug = SLUG) {
  const l = layer(page);
  await expect(l).toBeVisible();
  await expect(l.getByTestId('detail')).toHaveAttribute('data-slug', slug);
  await expect(l).toHaveAttribute('data-layer', /\d/);
  await expect(l).toHaveAttribute('role', 'dialog');
  expect(await htmlDetail(page)).toBe(slug);
  await expect(l.getByTestId('detail-close')).toBeFocused();
}

/** Closed: no layer, no `data-detail`, focus back on what opened it. */
export async function expectClosed(page: Page, opener: Locator) {
  await expect(layer(page)).toHaveCount(0);
  expect(await htmlDetail(page)).toBeNull();
  await expect(opener, 'focus back on the opener').toBeFocused();
}

/** An element's centre, in viewport px. */
export const centre = (l: Locator) =>
  l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });

/** A real mouse drag of `l` from its centre to `to`, in steps; resolves at release with the page's release time. */
export async function dragTo(page: Page, l: Locator, to: { x: number; y: number }, steps = 24): Promise<number> {
  const from = await centre(l);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(120); // the magnet's latch (180 ms back-out) and the follow settle
  await page.mouse.up();
  return page.evaluate(() => performance.now());
}

const where = (w: Where) => (w === 'home' ? '/' : '/projects/');

/** The cards (≥ bp-list): four, rotated −5, 4, −3, 5°, ≤ 252 px wide, none overlapping (as rotated rectangles). */
async function cardsLaidOut(page: Page) {
  const g = await board(page).evaluate((b) =>
    [...b.querySelectorAll<HTMLElement>('[data-testid^=board-card-]')].map((c) => {
      const r = c.getBoundingClientRect();
      const m = new DOMMatrix(getComputedStyle(c).transform);
      return { w: c.offsetWidth, h: c.offsetHeight, cx: r.left + r.width / 2, cy: r.top + r.height / 2, deg: Math.round((Math.atan2(m.b, m.a) * 180) / Math.PI) };
    }),
  );
  expect(g.map((c) => c.deg)).toEqual([-5, 4, -3, 5]);
  for (const c of g) expect(c.w).toBeLessThanOrEqual(252);
  // Separating axes on the four corners of each rotated rectangle.
  const corners = (c: (typeof g)[number]) => {
    const a = (c.deg * Math.PI) / 180;
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([sx, sy]) => {
      const x = (sx * c.w) / 2;
      const y = (sy * c.h) / 2;
      return [c.cx + x * Math.cos(a) - y * Math.sin(a), c.cy + x * Math.sin(a) + y * Math.cos(a)];
    });
  };
  const overlap = (p: number[][], q: number[][]) => {
    for (const poly of [p, q])
      for (let i = 0; i < 4; i++) {
        const [x1, y1] = poly[i];
        const [x2, y2] = poly[(i + 1) % 4];
        const ax = y2 - y1;
        const ay = x1 - x2;
        const proj = (s: number[][]) => s.map(([x, y]) => x * ax + y * ay);
        const a = proj(p);
        const b = proj(q);
        if (Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a)) return false;
      }
    return true;
  };
  for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) expect(overlap(corners(g[i]), corners(g[j])), `cards ${i} and ${j} overlap`).toBe(false);
}

const cardScenarios = (w: Where): Scenario[] => [
  {
    id: `${w}: a press reads the card`,
    criterion: 'R12',
    route: where(w),
    input: 'mouse',
    applies: ['desktop'],
    async run({ page }: Ctx) {
      const errors = watchConsole(page);
      await atBoard(page, w);
      await cardsLaidOut(page);
      await card(page).click();
      await expectOpen(page);
      expect(errors()).toEqual([]);
    },
  },
  {
    id: `${w}: Enter on a focused card reads it`,
    criterion: 'R12',
    route: where(w),
    input: 'keyboard',
    applies: ['desktop'],
    async run({ page }: Ctx) {
      await atBoard(page, w);
      await cardLink(page).focus();
      await page.keyboard.press('Enter');
      await expectOpen(page);
    },
  },
  {
    id: `${w}: Escape, × and Back each close the detail`,
    criterion: 'R12',
    route: where(w),
    input: 'keyboard',
    applies: ['desktop'],
    async run({ page }: Ctx) {
      const errors = watchConsole(page);
      await atBoard(page, w);
      const closers: [string, () => Promise<unknown>][] = [
        ['Escape', () => page.keyboard.press('Escape')],
        ['×', () => layer(page).getByTestId('detail-close').click()],
        ['Back', () => page.goBack()],
      ];
      for (const [name, close] of closers) {
        await card(page).click();
        await expectOpen(page);
        expect(await v3State(page), `${name}: its entry`).toEqual({ kind: 'detail', slug: SLUG });
        // Where the board is on screen (a panel above that the detail held may close after it, compensated: scrollY may
        // change, the board may not move).
        const at = () => board(page).evaluate((b) => Math.round(b.getBoundingClientRect().top));
        const y0 = await at();
        await close();
        await expectClosed(page, cardLink(page));
        // Its own entry consumed (one Back's worth), the page where it was, and focus kept through Next's commit.
        await expect.poll(() => v3State(page), `${name}: back on the entry before`).toBeNull();
        expect(await page.evaluate(() => location.pathname), `${name}: the URL`).toBe(where(w));
        await page.waitForTimeout(600);
        expect(Math.abs((await at()) - y0), `${name}: the board where it was`).toBeLessThanOrEqual(2);
        await expect(cardLink(page), `${name}: focus still on the card`).toBeFocused();
      }
      expect(errors()).toEqual([]);
    },
  },
];

const listScenarios = (w: Where): Scenario[] => [
  {
    id: `${w}: a list-row tap opens the project`,
    criterion: 'R12',
    route: where(w),
    input: 'touch',
    applies: ['phone'],
    async run({ page }: Ctx) {
      const errors = watchConsole(page);
      await atBoard(page, w);
      expect(await page.locator('[data-testid^=board-card-]').count(), 'no cards below bp-list').toBe(0);
      await row(page).tap();
      await expectOpen(page);
      expect(await page.evaluate(() => location.pathname), 'opened in place').toBe(w === 'projects' ? `/projects/${SLUG}/` : '/');
      expect(errors()).toEqual([]);
    },
  },
  {
    id: `${w}: × and Back close it`,
    criterion: 'R12',
    route: where(w),
    input: 'touch',
    applies: ['phone'],
    async run({ page }: Ctx) {
      await atBoard(page, w);
      for (const [name, close] of [
        ['×', () => layer(page).getByTestId('detail-close').tap()],
        ['Back', () => page.goBack()],
      ] as const) {
        await row(page).tap();
        await expectOpen(page);
        await close();
        await expect(layer(page), name).toHaveCount(0);
        expect(await htmlDetail(page)).toBeNull();
        await expect.poll(() => v3State(page), `${name}: back on the entry before`).toBeNull();
        expect(await page.evaluate(() => location.pathname)).toBe(where(w));
      }
    },
  },
  {
    id: `${w}: a drag never lifts a row`,
    criterion: 'R12',
    route: where(w),
    input: 'touch',
    applies: ['phone'],
    async run({ page, browser }: Ctx) {
      await atBoard(page, w);
      const r = row(page);
      await r.scrollIntoViewIfNeeded();
      const box = (await r.boundingBox())!;
      const pose = () =>
        r.evaluate((a) => {
          const li = a.parentElement!.getBoundingClientRect();
          const me = a.getBoundingClientRect();
          return { dx: Math.round(me.left - li.left), dy: Math.round(me.top - li.top), t: getComputedStyle(a).transform };
        });
      const rest = await pose();
      const poses: (typeof rest)[] = [];
      const sample = (async () => {
        for (let i = 0; i < 12; i++) {
          poses.push(await pose());
          await page.waitForTimeout(40);
        }
      })();
      if (browser === 'chromium') {
        // A sideways-and-down finger drag that starts on the row (CDP touch; the page may scroll, the row never moves).
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await touchFlick(page, { dy: 120, pxPerS: 400, momentum: false });
      } else {
        await page.mouse.move(box.x + 40, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + 140, box.y + box.height / 2 + 60, { steps: 8 });
        await page.mouse.up();
      }
      await sample;
      for (const p of poses) expect(p, 'the row stays in its place').toEqual(rest);
      await page.waitForTimeout(300);
      await expect(layer(page), 'a drag is not a tap').toHaveCount(0);
    },
  },
];

export const boardScenarios: Scenario[] = [
  ...cardScenarios('home'),
  ...cardScenarios('projects'),
  ...listScenarios('home'),
  ...listScenarios('projects'),
  {
    id: '/projects/: the URL becomes /projects/<slug>/ and Back returns to /projects/ with no document request',
    criterion: 'R12',
    route: '/projects/',
    input: 'mouse',
    applies: ['desktop'],
    async run({ page }: Ctx) {
      await atBoard(page, 'projects');
      const node = await board(page).evaluateHandle((b) => b);
      const requests = watchRequests(page);
      await card(page).click();
      await expectOpen(page);
      await expect.poll(() => page.evaluate(() => location.pathname)).toBe(`/projects/${SLUG}/`);
      await page.goBack();
      await expect(layer(page)).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/projects/');
      await page.waitForTimeout(800);
      expect(requests()).toEqual([]);
      expect(await node.evaluate((n) => n.isConnected && n === document.querySelector('[data-testid=board]')), 'the same board').toBe(true);
    },
  },
  {
    id: 'takeover + detail: Escape closes the detail only, the next Escape the takeover; Back does the same, one layer per step',
    criterion: 'R12',
    route: '/',
    input: 'keyboard',
    applies: ['desktop'],
    async run({ page }: Ctx) {
      const errors = watchConsole(page);
      await atBoard(page, 'home');
      const take = page.locator('[data-testid=takeover][data-art=board]');
      const open = page.getByTestId('panel-open-board');
      for (const [name, step] of [
        ['Escape', () => page.keyboard.press('Escape')],
        ['Back', () => page.goBack()],
      ] as const) {
        await open.click();
        await expect(take).toHaveAttribute('data-open', '');
        await expect(page.getByTestId('takeover-close-board')).toBeFocused();
        await take.locator(`[data-testid=board-card-${SLUG}]`).click();
        await expectOpen(page);
        expect(await v3State(page)).toEqual({ kind: 'detail', slug: SLUG, take: 'board' });
        await step();
        await expect(layer(page), `${name} 1: the detail closes`).toHaveCount(0);
        await expect(take, `${name} 1: the takeover stays`).toHaveAttribute('data-open', '');
        await expect.poll(() => v3State(page)).toEqual({ kind: 'take', art: 'board' });
        await expect(take.locator(`[data-testid=board-card-${SLUG}] a`), `${name} 1: focus back on the card`).toBeFocused();
        await step();
        await expect(take, `${name} 2: the takeover closes`).not.toHaveAttribute('data-open', '');
        await expect.poll(() => v3State(page)).toBeNull();
      }
      expect(errors()).toEqual([]);
    },
  },
  ...(['home', 'projects'] as const).map(
    (w): Scenario => ({
      id: `${w}: a drop into the scanner reads it; a miss stays where dropped`,
      criterion: 'R12',
      route: where(w),
      input: 'mouse',
      applies: ['desktop'],
      async run({ page }: Ctx) {
        const errors = watchConsole(page);
        await atBoard(page, w);
        // A drop: the crewmate card into the slot reads it.
        await dragTo(page, card(page), await centre(page.getByTestId('scanner').locator('.slot')));
        await expectOpen(page);
        await page.keyboard.press('Escape');
        await expectClosed(page, cardLink(page));
        await expect.poll(() => v3State(page)).toBeNull();
        // A miss: Handoff Graph moved a little on the board stays where it was dropped (no spring back).
        const h = card(page, 'handoff-graph');
        await expect.poll(() => h.evaluate((el) => el.getAnimations().length)).toBe(0);
        const c0 = await centre(h);
        await dragTo(page, h, { x: c0.x + 40, y: c0.y + 30 });
        await page.waitForTimeout(1000);
        const c1 = await centre(h);
        expect(Math.abs(c1.x - (c0.x + 40)), 'x where dropped').toBeLessThanOrEqual(2);
        expect(Math.abs(c1.y - (c0.y + 30)), 'y where dropped').toBeLessThanOrEqual(2);
        await expect(layer(page), 'a miss reads nothing').toHaveCount(0);
        expect(errors()).toEqual([]);
      },
    }),
  ),
  {
    id: 'a direct load of /projects/<slug>/ shows the detail; × goes to /projects/',
    criterion: 'R12',
    route: `/projects/${SLUG}/`,
    input: 'mouse',
    applies: ['desktop', 'phone'],
    async run({ page, viewport }: Ctx) {
      for (const how of ['×', 'Escape'] as const) {
        await page.goto(`/projects/${SLUG}/`);
        await hydrated(page);
        await page.locator('[data-testid=board][data-ready="1"]').waitFor({ state: 'attached' });
        const d = page.getByTestId('detail');
        await expect(d).toBeVisible();
        await expect(d).toHaveAttribute('data-slug', SLUG);
        // Above bp-drawer the detail is the screen, over the board; at and below it, it is in the page under the list
        // (Task 40 ruling: its vertical strip's deferred slides must not paint as the LCP).
        if (viewport === 'desktop') {
          const top = await page.evaluate(() => document.elementFromPoint(innerWidth / 2, 40)?.closest('[data-testid=detail-layer]') != null);
          expect(top, 'the detail layer is on top').toBe(true);
        }
        if (how === '×') {
          const x = d.getByTestId('detail-close');
          await (viewport === 'phone' ? x.tap() : x.click());
        } else {
          // At and below bp-drawer the detail is page content: Escape from inside it (its media strip focused).
          if (viewport === 'phone') await d.locator('.dsc-sbox > .exp-strip > .exp-media, .dsc-strip').first().focus();
          await page.keyboard.press('Escape');
        }
        await page.waitForURL('**/projects/');
        await expect(page.getByTestId('detail')).toHaveCount(0);
      }
    },
  },
];
