import type { Page } from '@playwright/test';
import { expect } from '../fixtures';
import { drive, engineOn, settled, SECTIONS, watchConsole } from '../lib';
import { hp } from '../pixels';
import { answers } from '@/content/answers';
import { TEMPLATES } from '@/content/templates';
import { notWrittenThrough } from './boot';
import { tabKey, type Ctx, type Scenario } from './index';

/**
 * R3 (§11.3, §7.4.6): jumps land written, and the hash follows the section. Every clause is a scenario (R20 reuses
 * them). A landing is checked once its glide has stopped: everything through the target written, the hash the target's,
 * and 2.5 s later nothing typing.
 */

/** 2.5 s after landing: the bar's typing line is empty, no unit plays, and no section types or streams. */
export async function nothingTyping(page: Page) {
  await settled(page);
  await page.waitForTimeout(2500);
  const s = await page.evaluate(() => ({
    line: document.querySelector('[data-testid=beat-line]')?.textContent ?? '',
    playing: document.querySelectorAll('[data-b=playing]').length,
    typing: [...document.querySelectorAll('[data-beat=typing], [data-beat=stream]')].map((e) => e.getAttribute('data-sec')),
  }));
  expect(s, 'nothing typing 2.5 s after landing').toEqual({ line: '', playing: 0, typing: [] });
}

/** Everything through `sec` written, the hash `#sec`, and nothing typing 2.5 s later. */
async function landedWritten(page: Page, sec: string) {
  await settled(page);
  expect(await notWrittenThrough(page, sec), `everything through ${sec} written`).toEqual([]);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe(`#${sec}`);
  await nothingTyping(page);
  expect(await notWrittenThrough(page, sec), `still written through ${sec}`).toEqual([]);
  expect(await page.evaluate(() => location.hash)).toBe(`#${sec}`);
}

/** From the top, the visitor's own scroll past the hero (hp 1), so the index is live and the beats have started. */
async function pastHero(page: Page) {
  await page.goto('/');
  await engineOn(page);
  const d = drive(page);
  for (let i = 0; i < 40 && (await hp(page)) < 1; i++) {
    await d.scroll(250);
    await page.waitForTimeout(60);
  }
  expect(await hp(page)).toBe(1);
}

/** Counts popstate events in the page (ledger :238: Home's in-page jumps never fire one). */
const countPops = () => {
  const w = window as unknown as { __pops: number };
  w.__pops = 0;
  addEventListener('popstate', () => w.__pops++);
};

/** The index item for `sec`: the sidebar on desktop; on phones, the drawer's item once "Index" has opened it. */
async function indexItem(ctx: Ctx, sec: string) {
  const { page } = ctx;
  if (ctx.viewport === 'desktop') return page.getByTestId(`index-item-${sec}`).click();
  await page.getByTestId('index-button').tap();
  await expect(page.getByTestId('drawer')).toHaveAttribute('data-open', '');
  await page.locator(`[data-testid=drawer] a[data-for=${sec}]`).tap();
}

const indexScenarios: Scenario[] = SECTIONS.map((s) => ({
  id: `index item ${s} lands written`,
  criterion: 'R3: every index item lands on its section fully written, nothing typing 2.5 s later',
  route: '/',
  input: 'mouse',
  applies: ['desktop', 'phone'],
  async run(ctx) {
    const { page } = ctx;
    await page.addInitScript(countPops);
    await pastHero(page);
    await indexItem(ctx, s);
    await landedWritten(page, s);
    expect(await page.evaluate(() => (window as unknown as { __pops: number }).__pops), 'no popstate from an in-page jump').toBe(0);
    // The item stays active (§4.6), in the sidebar and the drawer alike.
    expect(await page.locator(`a[data-for=${s}][aria-current=true]`).count()).toBeGreaterThan(0);
    expect(await page.locator(`.idx a[aria-current]:not([data-for=${s}])`).count(), 'one active item').toBe(0);
  },
}));

const heroJumps: Scenario[] = (['projects', 'experience', 'contact'] as const).map((j) => ({
  id: `hero jump link to ${j} lands written`,
  criterion: 'R3: each hero jump link lands on its section fully written',
  route: '/',
  input: 'mouse',
  applies: ['desktop', 'phone'],
  async run({ page, viewport }) {
    await page.goto('/');
    await engineOn(page);
    const link = page.getByTestId('jump-links').locator(`a[href="#${j}"]`);
    if (viewport === 'phone') await link.tap();
    else await link.click();
    await landedWritten(page, j);
  },
}));

const skipLink: Scenario = {
  id: 'the skip link lands written',
  criterion: 'R3: the skip link lands on the Intro fully written',
  route: '/',
  input: 'keyboard',
  applies: ['desktop', 'phone'],
  async run({ page, browser }) {
    await page.goto('/');
    await engineOn(page);
    await page.keyboard.press(tabKey(browser));
    await expect(page.getByTestId('skip-link')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#intro-first')).toBeFocused();
    await landedWritten(page, 'intro');
  },
};

const deepLinks: Scenario[] = (['awards', 'experience', 'writing'] as const).map((h) => ({
  id: `deep link /#${h} lands written`,
  criterion: 'R3: the deep links land on their section fully written',
  route: `/#${h}`,
  input: 'mouse',
  applies: ['desktop', 'phone'],
  async run({ page }) {
    await page.goto(`/#${h}`);
    await engineOn(page);
    await landedWritten(page, h);
  },
}));

const hashFollows: Scenario = {
  id: 'the hash follows the section in view',
  criterion: 'R3: the hash follows the section (replaceState only when the active section changes)',
  route: '/',
  input: 'mouse',
  applies: ['desktop'],
  async run({ page }) {
    // Count only the replaceState calls that change the hash (Next writes its own state through it too, prep 35 ruling 13).
    await page.addInitScript(() => {
      const w = window as unknown as { __hashes: string[] };
      w.__hashes = [];
      const rs = history.replaceState.bind(history);
      history.replaceState = function (data: unknown, unused: string, url?: string | URL | null) {
        const before = location.hash;
        rs(data, unused, url);
        if (location.hash !== before) w.__hashes.push(location.hash);
      };
    });
    await page.goto('/#intro');
    await engineOn(page);
    const d = drive(page);
    const seen: string[] = [];
    for (let i = 0; i < 200 && seen.at(-1) !== '#contact'; i++) {
      await d.scroll(300);
      await page.waitForTimeout(80);
      const h = await page.evaluate(() => location.hash);
      if (h !== (seen.at(-1) ?? '#intro')) seen.push(h);
    }
    expect(seen, 'each section in order').toEqual(SECTIONS.slice(1).map((s) => `#${s}`));
    const writes = await page.evaluate(() => (window as unknown as { __hashes: string[] }).__hashes);
    expect(writes.length, 'one hash write per section change').toBeLessThanOrEqual(SECTIONS.length);
  },
};

/** Asks through real input: focus the field, type, press Enter. */
async function ask(page: Page, q: string) {
  await page.getByTestId('ask-field').focus();
  await page.keyboard.type(q);
  await page.keyboard.press('Enter');
}

/** After a cross-route landing: the pending ask is consumed, and the console has no errors. */
async function consumed(page: Page, errors: () => string[]) {
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('v3.pendingAsk'))).toBeNull();
  expect(errors()).toEqual([]);
}

const crossRoute: Scenario[] = [
  {
    id: 'on /experience/, "tell me about crewmate" → /projects/, lead slot, then /projects/crewmate/',
    criterion: 'R3 cross-route ask: a project',
    route: '/experience/',
    input: 'keyboard',
    applies: ['desktop', 'phone'],
    async run({ page, viewport }) {
      const errors = watchConsole(page);
      await page.goto('/experience/');
      await engineOn(page);
      await ask(page, 'tell me about crewmate');
      await page.waitForURL('**/projects/');
      await engineOn(page);
      const lead = page.getByTestId('lead-slot');
      await expect(lead).toContainText('tell me about crewmate');
      await expect(lead).toContainText(TEMPLATES.agentItem('projects', 'crewmate'));
      await expect(lead).toContainText(viewport === 'phone' ? answers.crewmate.shortPhone! : answers.crewmate.short!);
      await page.waitForURL('**/projects/crewmate/');
      await expect(page.locator('html')).toHaveAttribute('data-detail', 'crewmate');
      await consumed(page, errors);
    },
  },
  {
    id: `on /projects/, "anything you've won?" → /#awards answered in ask-slot-awards`,
    criterion: 'R3 cross-route ask: Awards on Home',
    route: '/projects/',
    input: 'keyboard',
    applies: ['desktop', 'phone'],
    async run({ page }) {
      const errors = watchConsole(page);
      await page.goto('/projects/');
      await engineOn(page);
      await ask(page, "anything you've won?");
      await page.waitForURL((u) => u.pathname === '/' && u.hash === '#awards');
      await engineOn(page);
      expect(await notWrittenThrough(page, 'awards')).toEqual([]);
      await expect(page.getByTestId('ask-slot-awards')).toContainText("anything you've won?");
      // The turn (Task 46's markup: no units) has completed: its agent line out of its route and work phases.
      const turn = page.getByTestId('ask-slot-awards').locator('[data-turn]').last();
      await expect(turn.getByTestId('agent-line')).toBeVisible();
      await expect(turn.getByTestId('agent-line')).not.toHaveAttribute('data-phase', /./, { timeout: 20_000 });
      await consumed(page, errors);
    },
  },
  {
    id: `on /experience/, "what's the weather tomorrow?" → /contact/ with the question in the message`,
    criterion: 'R3 cross-route ask: no owner',
    route: '/experience/',
    input: 'keyboard',
    applies: ['desktop', 'phone'],
    async run({ page }) {
      const errors = watchConsole(page);
      await page.goto('/experience/');
      await engineOn(page);
      await ask(page, "what's the weather tomorrow?");
      await page.waitForURL('**/contact/');
      await engineOn(page);
      await expect(page.getByTestId('form-message')).toHaveValue("what's the weather tomorrow?");
      await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form');
      await consumed(page, errors);
    },
  },
];

export const jumpScenarios: Scenario[] = [...indexScenarios, ...heroJumps, skipLink, ...deepLinks, hashFollows, ...crossRoute];
