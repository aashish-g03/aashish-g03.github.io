import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { delayRoute, engineOn, hydrated, press, touch, watchConsole } from './lib';
import { answers } from '@/content/answers';
import { contactUnit } from '@/content/contact-unit';

/**
 * Asking off Home (§4.4, §7.11.3, §7.6.1 `v3.pendingAsk`): the pending key's freshness and shape, a key consumed before
 * React hydrates, the close-then-open protocol on /projects/, the in-place select on /experience/, the lead slot's ×,
 * the "asking a human" announcement under FORM, and the Experience frame staying clear of the composer as the lead slot
 * resizes. R3's cross-route clauses are scenarios (scenarios/jumps.ts). Release build, real input.
 */

const KEY = 'v3.pendingAsk';
const lead = (page: Page) => page.getByTestId('lead-slot');
const field = (page: Page) => page.getByTestId('ask-field');
const pendingNow = (page: Page) => page.evaluate((k) => sessionStorage.getItem(k), KEY);

/** Asks through real input: a press on the field, the question typed, Enter. */
async function ask(page: Page, q: string) {
  await press(field(page));
  await page.keyboard.type(q);
  await page.keyboard.press('Enter');
}

/** Loads `path`, writes `value` as the pending key, and loads it again (the key is read at the engine's mount). */
async function withPending(page: Page, path: string, value: string) {
  await page.goto(path);
  await engineOn(page);
  await page.evaluate(([k, v]) => sessionStorage.setItem(k, v), [KEY, value] as const);
  await page.reload();
  await engineOn(page);
}

/** Nothing more loads: the page has hydrated and its network is idle. */
async function quiet(page: Page) {
  await hydrated(page);
  await page.waitForLoadState('networkidle');
}

test('a stale pendingAsk (> 60 s) is dropped @d1440', async ({ page }) => {
  const errors = watchConsole(page);
  await withPending(page, '/projects/', JSON.stringify({ q: 'tell me about crewmate', at: Date.now() - 61_000, from: '/experience/' }));
  await expect.poll(() => pendingNow(page)).toBeNull();
  await quiet(page);
  await expect(lead(page)).toBeEmpty();
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-detail'))).toBe(false);
  expect(errors()).toEqual([]);
});

test('a malformed pendingAsk is dropped without an error @d1440', async ({ page }) => {
  const errors = watchConsole(page);
  for (const bad of ['not json', JSON.stringify({ at: 1 }), JSON.stringify({ q: 5, at: Date.now() }), 'null']) {
    await withPending(page, '/projects/', bad);
    await expect.poll(() => pendingNow(page), bad).toBeNull();
    await quiet(page);
    await expect(lead(page), bad).toBeEmpty();
  }
  expect(errors()).toEqual([]);
});

test('a pendingAsk that arrives before React hydrates still opens the project @d1440 @t390', async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto('/projects/');
  await engineOn(page);
  await page.evaluate((k) => sessionStorage.setItem(k, JSON.stringify({ q: 'tell me about crewmate', at: Date.now(), from: '/experience/' })), KEY);
  // React's chunks held 3 s: the engine mounts and consumes the key long before hydration.
  await delayRoute(page, '**/_next/static/chunks/**', 3000);
  await page.reload({ waitUntil: 'commit' });
  await engineOn(page);
  await expect.poll(() => pendingNow(page)).toBeNull();
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-hydrated')), 'consumed before hydration').not.toBe('1');
  // The slot is React's: it fills once hydrated (a fill before it is React's #418), then the board plays the open.
  await hydrated(page);
  await expect(lead(page)).toContainText('tell me about crewmate');
  await expect(lead(page)).toContainText(touch() ? answers.crewmate.shortPhone! : answers.crewmate.short!);
  await expect(page.locator('html')).toHaveAttribute('data-detail', 'crewmate', { timeout: 10_000 });
  await page.waitForURL('**/projects/crewmate/');
  expect(errors()).toEqual([]);
});

test('on /projects/ with a detail open, an in-place ask closes it, fills the lead slot, then opens the asked project @d1440', async ({
  page,
}) => {
  const errors = watchConsole(page);
  await page.goto('/projects/');
  await engineOn(page);
  await hydrated(page);
  await page.evaluate(() => ((window as unknown as { __doc: number }).__doc = 1));
  const before = await page.evaluate(() => history.length);
  await page.locator('[data-testid=board] .pc[data-slug=crewmate]').click();
  await page.waitForURL('**/projects/crewmate/');
  await expect(page.locator('html')).toHaveAttribute('data-detail', 'crewmate');
  // Every v3:detail the board says, in order: the close must come before the new open.
  await page.evaluate(() => {
    const w = window as unknown as { __details: (string | null)[] };
    w.__details = [];
    addEventListener('v3:detail', (e) => w.__details.push((e as CustomEvent<{ slug: string | null }>).detail.slug));
  });
  await ask(page, 'tell me about handoff graph');
  await expect(lead(page)).toContainText('tell me about handoff graph');
  await expect(lead(page)).toContainText(answers['handoff-graph'].short!);
  await expect(page.locator('html')).toHaveAttribute('data-detail', 'handoff-graph', { timeout: 10_000 });
  await page.waitForURL('**/projects/handoff-graph/');
  expect(await page.evaluate(() => (window as unknown as { __details: (string | null)[] }).__details)).toEqual([null, 'handoff-graph']);
  expect(await page.evaluate(() => history.length), 'one entry: the new detail').toBe(before + 1);
  // Back closes the new detail only: /projects/, same document, the lead slot kept.
  await page.goBack();
  await page.waitForURL((u) => u.pathname === '/projects/');
  await expect(page.locator('html')).not.toHaveAttribute('data-detail');
  expect(await page.evaluate(() => (window as unknown as { __doc?: number }).__doc)).toBe(1);
  await expect(lead(page)).toContainText('tell me about handoff graph');
  expect(errors()).toEqual([]);
});

test('on /experience/, an experience question selects the item in place @d1440 @t390', async ({ page }) => {
  const errors = watchConsole(page);
  await page.goto('/experience/');
  await engineOn(page);
  await hydrated(page);
  await page.evaluate(() => ((window as unknown as { __doc: number }).__doc = 1));
  await ask(page, 'tell me about voice');
  await expect(lead(page)).toContainText('tell me about voice');
  await expect(lead(page)).toContainText(answers.voice.short!);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#voice');
  await expect(page.locator('.exp-list a[href="#voice"]')).toHaveAttribute('aria-current', 'true');
  expect(await page.evaluate(() => [location.pathname, (window as unknown as { __doc?: number }).__doc])).toEqual(['/experience/', 1]);
  expect(await pendingNow(page)).toBeNull();
  expect(errors()).toEqual([]);
});

/** A question each page answers in place, opening nothing over the slot. */
const IN_PLACE = [
  ['/projects/', 'show me your projects'],
  ['/experience/', 'tell me about evals'],
] as const;

test('the lead slot × empties it: click, tap, Enter, on /projects/ and /experience/ @d1440 @t390', async ({ page }) => {
  for (const [path, q] of IN_PLACE) {
    await page.goto(path);
    await engineOn(page);
    await hydrated(page);
    for (const way of touch() ? (['tap'] as const) : (['click', 'Enter'] as const)) {
      await ask(page, q);
      await expect(lead(page), path).toContainText(q);
      const x = lead(page).locator('[data-act=remove]');
      if (way === 'Enter') {
        await x.focus();
        await page.keyboard.press('Enter');
      } else await press(x);
      await expect(lead(page), `${path} ${way}`).toBeEmpty();
      await expect(field(page), `${path} ${way}: focus back to the field`).toBeFocused();
    }
  }
});

test('the agent line in the lead slot discloses the route: click, tap, Enter, on /projects/ and /experience/ @d1440 @t390', async ({
  page,
}) => {
  for (const [path, q] of IN_PLACE)
    for (const way of touch() ? (['tap'] as const) : (['click', 'Enter'] as const)) {
      await page.goto(path);
      await engineOn(page);
      await hydrated(page);
      await ask(page, q);
      const line = lead(page).getByTestId('agent-line');
      const summary = line.locator('summary');
      if (way === 'Enter') {
        await summary.focus();
        await page.keyboard.press('Enter');
      } else await press(summary);
      await expect(line, `${path} ${way}`).toHaveAttribute('open', '');
      await expect(line.locator('ol.scores li'), `${path} ${way}`).toHaveCount(3);
    }
});

test('a question no agent owns, carried to /contact/, is heard once as "asking a human" with the composer in FORM @d1440', async ({
  page,
}) => {
  const errors = watchConsole(page);
  await page.goto('/experience/');
  await engineOn(page);
  await hydrated(page);
  await ask(page, "what's the weather tomorrow?");
  await page.waitForURL('**/contact/');
  await engineOn(page);
  await hydrated(page);
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form');
  await expect(page.getByTestId('form-message')).toHaveValue("what's the weather tomorrow?");
  await expect(page.getByTestId('announce')).toHaveText(contactUnit.trace.noOwner);
  expect(errors()).toEqual([]);
});

test('on Home, a question no agent owns is heard once as "asking a human" when FORM opens @d1440', async ({ page }) => {
  await page.goto('/#projects');
  await engineOn(page);
  await hydrated(page);
  await ask(page, "what's the weather tomorrow?");
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form', { timeout: 10_000 });
  await expect(page.getByTestId('announce')).toHaveText(contactUnit.trace.noOwner);
});

test('the Experience frame stays 16 px above the composer as the lead slot fills, the window resizes and × empties it @d1440', async ({
  page,
}) => {
  await page.goto('/experience/');
  await engineOn(page);
  await hydrated(page);
  /** The frame's bottom against the composer's top (BAR), both in the viewport, at the page's top. */
  const gap = () =>
    page.evaluate(async () => {
      scrollTo(0, 0);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const f = document.querySelector('.exp-frame')!.getBoundingClientRect();
      const c = document.querySelector('[data-testid=composer]')!.getBoundingClientRect();
      return Math.round(c.top - f.bottom);
    });
  const frameTop = () => page.locator('.exp-frame').evaluate((el) => el.getBoundingClientRect().top + scrollY);
  expect(await gap(), 'at load').toBe(16);
  const top0 = await frameTop();
  await ask(page, 'tell me about evals');
  await expect(lead(page)).toContainText(answers.evals.short!);
  await expect.poll(frameTop, 'the lead slot pushes the frame down').toBeGreaterThan(top0);
  await expect.poll(gap, 'with the lead answer').toBe(16);
  await page.setViewportSize({ width: 1100, height: 760 });
  await expect.poll(gap, 'after a resize, the answer still there').toBe(16);
  await press(lead(page).locator('[data-act=remove]'));
  await expect(lead(page)).toBeEmpty();
  await expect.poll(gap, 'after × empties the slot').toBe(16);
});

test('on /contact/ with the form closed, a question no agent owns reopens FORM with it in the message and focus in the form @d1440 @t390', async ({
  page,
}) => {
  await page.goto('/contact/');
  await engineOn(page);
  await hydrated(page);
  await press(page.getByTestId('minimise'));
  await expect(page.getByTestId('composer')).not.toHaveAttribute('data-state', 'form');
  await ask(page, "what's the weather tomorrow?");
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form');
  await expect(page.getByTestId('form-message')).toHaveValue("what's the weather tomorrow?");
  await expect(page.getByTestId('form-name'), 'focus out of the hidden ask field').toBeFocused();
  await expect(page.getByTestId('announce')).toHaveText(contactUnit.trace.noOwner);
});

test('a carried question whose router fails to load goes on to /contact/ with it in the message, never dropped (I2) @d1440', async ({
  page,
}) => {
  await page.goto('/projects/');
  await engineOn(page);
  await page.evaluate((k) => sessionStorage.setItem(k, JSON.stringify({ q: 'tell me about crewmate', at: Date.now(), from: '/experience/' })), KEY);
  // The router chunk fails once, on /projects/: the soft-failure path, then the human path to /contact/.
  let failed = 0;
  await page.route('**/_v3/router.*.js', (route) => (failed++ ? route.continue() : route.abort()));
  await page.reload();
  await page.waitForURL('**/contact/');
  expect(failed, 'the router failed on /projects/').toBeGreaterThanOrEqual(1);
  await engineOn(page);
  await hydrated(page);
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form');
  await expect(page.getByTestId('form-message')).toHaveValue('tell me about crewmate');
  expect(await pendingNow(page)).toBeNull();
});
