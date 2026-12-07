import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { delayRoute, drive, engineOn, hydrated, scrollToBand, watchConsole } from './lib';
import { register } from './scenarios';
import { atBoard, boardScenarios, card, cardLink, expectClosed, expectOpen, layer, v3State, watchRequests } from './scenarios/board';

/**
 * R12 (§11.3): the board. The criterion's clauses are the scenarios (`scenarios/board.ts`, which R20 re-registers on
 * WebKit); the tests below are the channel's extras (§9.4): Forward, no engine, the handshake, and the beats and panels
 * holding while a detail is open.
 */
register(boardScenarios, 'chromium');

test('Forward after a closed detail on /projects/ reopens nothing and returns the URL to /projects/ @d1440', async ({ page }) => {
  await atBoard(page, 'projects');
  await card(page).click();
  await expectOpen(page);
  await page.keyboard.press('Escape');
  await expectClosed(page, cardLink(page));
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/projects/');
  const requests = watchRequests(page);
  await page.goForward();
  await page.waitForTimeout(800);
  await expect(layer(page)).toHaveCount(0);
  expect(await page.evaluate(() => [location.pathname, document.documentElement.getAttribute('data-detail')])).toEqual(['/projects/', null]);
  expect(await v3State(page)).toBeNull();
  expect(requests()).toEqual([]);
});

// The card's link is its title stretched over a box the drag holds (SEO T6): a modified click is still the link's own
// (a new tab), never captured by the drag and never a read here.
test('a Ctrl/Cmd-click on a card opens its page in a new tab and reads nothing here @d1440', async ({ page, context }) => {
  await atBoard(page, 'projects');
  const opened = context.waitForEvent('page');
  await card(page).click({ modifiers: ['ControlOrMeta'] });
  const tab = await opened;
  await tab.waitForLoadState('domcontentloaded');
  expect(new URL(tab.url()).pathname).toBe('/projects/crewmate/');
  await page.waitForTimeout(400);
  await expect(layer(page)).toHaveCount(0);
  expect(await page.evaluate(() => [location.pathname, document.documentElement.getAttribute('data-detail')])).toEqual(['/projects/', null]);
});

test('no engine (failsafe): the board still opens and closes a detail locally @d1440', async ({ page }) => {
  const errors = watchConsole(page, { allow: [/_v3\/engine\./, /404/] });
  await page.route('**/_v3/engine.*.js', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('/projects/');
  await hydrated(page);
  await page.locator('[data-testid=board][data-ready="1"]').waitFor({ state: 'attached' });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-engine'))).toBeNull();
  const len = await page.evaluate(() => history.length);
  for (const close of [() => page.keyboard.press('Escape'), () => layer(page).getByTestId('detail-close').click()]) {
    await card(page).click();
    await expectOpen(page);
    expect(await page.evaluate(() => [location.pathname, history.length]), 'no URL change and no entry').toEqual(['/projects/', len]);
    await close();
    await expectClosed(page, cardLink(page));
    expect(await page.evaluate(() => location.pathname)).toBe('/projects/');
  }
  expect(errors()).toEqual([]);
});

test('a v3:open posted before the board mounts is played at mount @d1440', async ({ page }) => {
  await delayRoute(page, '**/_next/static/chunks/**', 3000); // React hydrates (and the board mounts) late
  await page.goto('/projects/', { waitUntil: 'commit' });
  await engineOn(page);
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-hydrated')), 'before hydration').toBeNull();
  // As the engine's `post` does: queued while no drainer is live, and emitted.
  await page.evaluate(() => {
    const w = window as unknown as { __v3q?: { live: Record<string, number>; 'v3:open'?: unknown[] } };
    const q = (w.__v3q ??= { live: {} });
    if (!q.live['v3:open']) (q['v3:open'] ??= []).push({ slug: 'crewmate' });
    dispatchEvent(new CustomEvent('v3:open', { detail: { slug: 'crewmate' } }));
  });
  await hydrated(page);
  await expect(layer(page).getByTestId('detail')).toHaveAttribute('data-slug', 'crewmate');
  // Its entry was written once Next patched history: × consumes it.
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/projects/crewmate/');
  await layer(page).getByTestId('detail-close').click();
  await expect(layer(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/projects/');
  expect(await v3State(page)).toBeNull();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

const panelsP = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('[data-u=panel][data-art]')].map((p) => `${p.getAttribute('data-art')}:${p.getAttribute('data-p')}`));

test('a detail opened while a beat plays: the beat is written at once, panels hold, and both resume after the close @d1440', async ({
  page,
}) => {
  const errors = watchConsole(page);
  await page.goto('/#projects');
  await engineOn(page);
  await hydrated(page);
  await page.locator('[data-testid=board][data-ready="1"]').waitFor({ state: 'attached' });
  // Slow real scroll until the Experience beat plays below the board panel, with a board card still on screen.
  const d = drive(page);
  let ok = false;
  for (let i = 0; i < 160 && !ok; i++) {
    ok = await page.evaluate(() => {
      const playing = !!document.querySelector('[data-sec=experience] [data-b=playing], [data-sec=experience][data-beat]');
      const c = document.querySelector('[data-testid=board-card-crewmate]')?.getBoundingClientRect();
      return playing && !!c && c.top > 60 && c.bottom < innerHeight * 0.6;
    });
    if (!ok) {
      await d.scroll(60);
      await page.waitForTimeout(90);
    }
  }
  expect(ok, 'the Experience beat plays with the board card on screen').toBe(true);
  await card(page).click();
  // Within one frame of the open: nothing plays.
  const playing = await page.evaluate(
    () => new Promise<number>((r) => requestAnimationFrame(() => r(document.querySelectorAll('[data-b=playing]').length))),
  );
  expect(playing, 'the playing beat is written at once').toBe(0);
  await expectOpen(page);
  const held = await panelsP(page);
  await page.waitForTimeout(1500);
  expect(await panelsP(page), 'panels hold while the detail is open').toEqual(held);
  await page.keyboard.press('Escape');
  await expectClosed(page, cardLink(page));
  // Both resume: scrolling on, the Experience panels below play and settle open in the band.
  const forge = page.getByTestId('panel-forge');
  await scrollToBand(page, forge);
  await expect(forge).toHaveAttribute('data-p', 'open', { timeout: 8000 });
  expect(errors()).toEqual([]);
});

test('a detail inside a takeover holds panels too, and the close releases them @d1440', async ({ page }) => {
  await atBoard(page, 'home');
  const held = await panelsP(page);
  await page.getByTestId('panel-open-board').click();
  const take = page.locator('[data-testid=takeover][data-art=board]');
  await expect(take).toHaveAttribute('data-open', '');
  await take.locator('[data-testid=board-card-crewmate]').click();
  await expectOpen(page);
  await page.waitForTimeout(1200);
  expect(await panelsP(page), 'held under the detail').toEqual(held);
  await page.keyboard.press('Escape');
  await expect(layer(page)).toHaveCount(0);
  expect(await panelsP(page), 'still held under the takeover').toEqual(held);
  await page.keyboard.press('Escape');
  await expect(take).not.toHaveAttribute('data-open', '');
  // Released: the visitor's scroll moves panels again.
  const forge = page.getByTestId('panel-forge');
  await scrollToBand(page, forge);
  await expect(forge).toHaveAttribute('data-p', 'open', { timeout: 8000 });
});

test("Back from a board detail on /projects/ costs Next's one traverse commit and keeps the board's state @d1440", async ({ page }) => {
  // A stub React DevTools hook counts commits (observes only), as history-proto's commit test does.
  await page.addInitScript(() => {
    const w = window as unknown as { __commits: number; __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown };
    w.__commits = 0;
    w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true,
      inject: () => 1,
      onCommitFiberRoot: () => void w.__commits++,
      onCommitFiberUnmount: () => {},
      onPostCommitFiberRoot: () => {},
      checkDCE: () => {},
    };
  });
  await atBoard(page, 'projects');
  await card(page).click();
  await expectOpen(page);
  await page.waitForTimeout(500);
  const before = await page.evaluate(() => (window as unknown as { __commits: number }).__commits);
  const requests = watchRequests(page);
  await page.goBack();
  await expect(layer(page)).toHaveCount(0);
  await page.waitForTimeout(800);
  const after = await page.evaluate(() => (window as unknown as { __commits: number }).__commits);
  // Next's traverse commit, and the board's own close render.
  expect(after - before, 'commits on Back').toBeLessThanOrEqual(2);
  expect(requests()).toEqual([]);
  await expect(page.locator('[data-testid=board][data-mode=cards]')).toHaveCount(1);
  await expect(cardLink(page)).toBeFocused();
});

test('a direct load at 390: the detail is in the page (no dialog), and a list row still goes to its project @t390', async ({ page }) => {
  await page.goto('/projects/crewmate/');
  await engineOn(page);
  await hydrated(page);
  await page.locator('[data-testid=board][data-ready="1"]').waitFor({ state: 'attached' });
  const l = layer(page);
  await expect(l.getByTestId('detail')).toBeVisible();
  await expect(l).not.toHaveAttribute('role', /./);
  await expect(l).not.toHaveAttribute('aria-modal', /./);
  await expect(l).not.toHaveAttribute('data-layer', /./);
  await page.getByTestId('list-row-handoff-graph').tap();
  await page.waitForURL('**/projects/handoff-graph/');
  await expect(page.getByTestId('detail')).toHaveAttribute('data-slug', 'handoff-graph');
});

// CP9 I1: a direct load owns no entry, so no same-document pop closes its detail (§4.1, §4.2).
test('a direct load at 390: the skip link, then Back, keeps the detail @t390', async ({ page }) => {
  await page.goto('/projects/crewmate/');
  await engineOn(page);
  await hydrated(page);
  await page.locator('[data-testid=board][data-ready="1"]').waitFor({ state: 'attached' });
  await page.getByTestId('skip-link').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#content');
  await page.goBack();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => location.pathname)).toBe('/projects/crewmate/');
  await expect(page.getByTestId('detail')).toBeVisible();
  await expect(page.getByTestId('detail')).toHaveAttribute('data-slug', 'crewmate');
});

// Owner report (CP9 round 2): the detail's first screen fits its frame — the poster title and the figures are wholly
// inside the screen's visible box at load (the rest is reached by scrolling inside it; mockup .dsc-first height 100%).
test('the detail first screen fits its frame: the title and the figures are inside it @d1440 @d1024', async ({ page }) => {
  for (const url of ['/projects/crewmate/', '/projects/handoff-graph/']) {
    await page.goto(url);
    await hydrated(page);
    await page.locator('[data-testid=board][data-ready="1"]').waitFor({ state: 'attached' });
    await page.waitForTimeout(300);
    const g = await page.evaluate(() => {
      const dsc = document.querySelector('[data-testid=detail-layer] .dsc')!.getBoundingClientRect();
      const box = (sel: string) => {
        const r = document.querySelector(`[data-testid=detail-layer] ${sel}`)?.getBoundingClientRect();
        return r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right } : null;
      };
      return { dsc: { top: dsc.top, bottom: dsc.bottom, left: dsc.left, right: dsc.right }, t: box('.dsc-t'), figs: box('.dsc-figs') };
    });
    for (const k of ['t', 'figs'] as const) {
      const r = g[k];
      if (!r) continue;
      expect(r.top, `${url} ${k} top`).toBeGreaterThanOrEqual(g.dsc.top);
      expect(r.bottom, `${url} ${k} bottom`).toBeLessThanOrEqual(g.dsc.bottom);
      expect(r.right, `${url} ${k} right`).toBeLessThanOrEqual(g.dsc.right);
    }
  }
});
