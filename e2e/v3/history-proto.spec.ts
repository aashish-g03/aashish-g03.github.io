import type { Page, Request } from '@playwright/test';
import { test, expect } from './fixtures';
import { ARTS, delayRoute, engineOn, hydrated, watchConsole } from './lib';

/**
 * §9.4's prototype check (step 3): under the Next 15 App Router in a static export, the history adapter's pushState to
 * /projects/<slug>/ makes no document or RSC request and no React commit, and Back to /projects/ makes no request and
 * only Next's own traverse commit. The requests are emitted as `v3:history` events, the board's public channel (not a
 * test hook); React commits are counted by a stub DevTools hook, which only observes.
 */

/** Every document or RSC request from now on. */
function watchRequests(page: Page): () => string[] {
  const seen: string[] = [];
  const onReq = (r: Request) => {
    if (r.resourceType() === 'document' || /[?&]_rsc=/.test(r.url()) || r.headers()['rsc'] === '1') seen.push(`${r.method()} ${r.url()}`);
  };
  page.on('request', onReq);
  return () => seen;
}

async function ready(page: Page, url: string) {
  await page.goto(url);
  await hydrated(page);
  await engineOn(page);
}

/** Records the v3:pop, v3:history-done and v3:route events, in order, into window.__log. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const log: unknown[] = ((window as unknown as { __log: unknown[] }).__log = []);
    addEventListener('v3:pop', (e) => log.push({ pop: (e as CustomEvent).detail.state }));
    addEventListener('v3:history-done', (e) => log.push({ done: (e as CustomEvent).detail.id }));
    addEventListener('v3:route', (e) => log.push({ route: (e as CustomEvent).detail.path }));
  });
const log = (page: Page) => page.evaluate(() => (window as unknown as { __log: Record<string, unknown>[] }).__log);

test('pushState to /projects/<slug>/ makes no request and keeps the board node; Back returns with none @d1440 @wk1440', async ({
  page,
}) => {
  const errors = watchConsole(page);
  await ready(page, '/projects/');
  await page.evaluate(() => {
    (window as unknown as { __node: Element | null }).__node = document.querySelector('[data-testid=board]');
  });
  await listen(page);
  const requests = watchRequests(page);

  await page.evaluate(() =>
    dispatchEvent(
      new CustomEvent('v3:history', { detail: { op: 'push', state: { kind: 'detail', slug: 'crewmate' }, url: '/projects/crewmate/' } }),
    ),
  );
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/projects/crewmate/');
  await page.waitForTimeout(800); // room for any late fetch or re-render
  expect(requests(), 'after the push').toEqual([]);
  const afterPush = await page.evaluate(() => ({
    same: (window as unknown as { __node: Element }).__node === document.querySelector('[data-testid=board]'),
    connected: (window as unknown as { __node: Element }).__node.isConnected,
    state: history.state?.__v3,
    na: history.state?.__NA, // Next reloads on a popstate to an entry without it
  }));
  expect(afterPush).toEqual({ same: true, connected: true, state: { kind: 'detail', slug: 'crewmate' }, na: true });

  await page.goBack();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/projects/');
  await page.waitForTimeout(800);
  expect(requests(), 'after Back').toEqual([]);
  expect(
    await page.evaluate(() => (window as unknown as { __node: Element }).__node === document.querySelector('[data-testid=board]')),
  ).toBe(true);
  expect(await log(page)).toEqual([{ route: '/projects/crewmate/' }, { pop: null }, { route: '/projects/' }]);
  expect(errors()).toEqual([]);
});

test('Forward to a closed detail opens nothing: the entry becomes null at /projects/, with no request @d1440 @wk1440', async ({ page }) => {
  await ready(page, '/projects/');
  const node = () =>
    page.evaluate(() => (window as unknown as { __node: Element }).__node === document.querySelector('[data-testid=board]'));
  await page.evaluate(() => {
    (window as unknown as { __node: Element | null }).__node = document.querySelector('[data-testid=board]');
  });
  await page.evaluate(() =>
    dispatchEvent(
      new CustomEvent('v3:history', { detail: { op: 'push', state: { kind: 'detail', slug: 'crewmate' }, url: '/projects/crewmate/' } }),
    ),
  );
  await page.goBack();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/projects/');
  await listen(page);
  const requests = watchRequests(page);
  await page.goForward();
  await expect.poll(() => log(page)).toContainEqual({ pop: { kind: 'detail', slug: 'crewmate' } });
  await page.waitForTimeout(800); // room for Next's own late replaceState, a fetch or a re-render
  expect(await page.evaluate(() => [location.pathname, history.state?.__v3, history.state?.__NA])).toEqual(['/projects/', null, true]);
  expect(requests()).toEqual([]);
  expect(await node()).toBe(true);
  expect(await log(page)).toEqual([{ pop: { kind: 'detail', slug: 'crewmate' } }]); // no v3:route: the path never settled
});

test('back answers v3:history-done only after its pop has been dispatched @d1440', async ({ page }) => {
  await ready(page, '/projects/');
  await page.evaluate(() =>
    dispatchEvent(
      new CustomEvent('v3:history', { detail: { op: 'push', state: { kind: 'detail', slug: 'crewmate' }, url: '/projects/crewmate/' } }),
    ),
  );
  await listen(page);
  await page.evaluate(() => dispatchEvent(new CustomEvent('v3:history', { detail: { op: 'back', id: 7 } })));
  await expect.poll(() => log(page)).toContainEqual({ done: 7 });
  const order = (await log(page))
    .filter((e) => 'pop' in e || 'done' in e)
    .map((e) => ('pop' in e ? 'v3:pop' : `v3:history-done:${e.done}`));
  expect(order).toEqual(['v3:pop', 'v3:history-done:7']);
});

test('a detail push on Home posts v3:route /projects/<slug>/ and keeps the URL / @d1440', async ({ page }) => {
  await ready(page, '/#projects');
  await listen(page);
  await page.evaluate(() =>
    dispatchEvent(new CustomEvent('v3:history', { detail: { op: 'push', state: { kind: 'detail', slug: 'crewmate' } } })),
  );
  expect(await page.evaluate(() => [location.pathname, location.hash, history.state?.__v3])).toEqual([
    '/',
    '#projects',
    { kind: 'detail', slug: 'crewmate' },
  ]);
  expect(await log(page)).toEqual([{ route: '/projects/crewmate/' }]);
});

const ask = (page: Page, detail: Record<string, unknown>) =>
  page.evaluate((d) => dispatchEvent(new CustomEvent('v3:history', { detail: d })), detail);
/** A marker on this document: it is gone after any reload. */
const markDoc = (page: Page) => page.evaluate(() => ((window as unknown as { __doc: number }).__doc = 1));
const sameDoc = (page: Page) => page.evaluate(() => (window as unknown as { __doc?: number }).__doc === 1);

test('writes before hydration leave no entry Next reloads on: Back and Forward make no request @d1440 @wk1440', async ({ page }) => {
  await delayRoute(page, '**/_next/static/chunks/**', 1500); // Next hydrates (and patches history) late
  await page.goto('/projects/', { waitUntil: 'commit' });
  await engineOn(page);
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-hydrated')), 'still before hydration').toBe(false);
  await page.evaluate(() => document.documentElement.setAttribute('data-detail', 'crewmate')); // the board's open detail (§9.4)
  await ask(page, { op: 'replace' });
  await ask(page, { op: 'push', state: { kind: 'detail', slug: 'crewmate' }, url: '/projects/crewmate/' });
  await hydrated(page);
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/projects/crewmate/');
  await markDoc(page);
  const requests = watchRequests(page);

  await page.goBack();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/projects/');
  await page.waitForTimeout(800); // room for a reload
  expect(requests(), 'after Back').toEqual([]);
  expect(await sameDoc(page), 'no reload on Back').toBe(true);

  await page.goForward();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/projects/crewmate/');
  await page.waitForTimeout(800);
  expect(requests(), 'after Forward').toEqual([]);
  expect(await sameDoc(page), 'no reload on Forward').toBe(true);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('a layer state that survived a reload is closed after one Back @d1440', async ({ page }) => {
  const take = { kind: 'take', art: ARTS[0] };
  await ready(page, '/');
  await ask(page, { op: 'push', state: take });
  await page.reload();
  await hydrated(page);
  await engineOn(page);
  await ask(page, { op: 'push', state: take });
  await listen(page);
  await page.goBack();
  await expect.poll(async () => (await log(page)).length).toBeGreaterThan(0);
  await page.waitForTimeout(300); // room for a second pop, which must not come
  expect(await log(page)).toEqual([{ pop: null }]); // the reloaded entry names no open layer
  expect(await page.evaluate(() => history.state?.__v3)).toBeNull();
});

/**
 * A stub React DevTools hook (an init script, so it is in place before React loads): production React reports every
 * commit to it. It observes only.
 */
function countCommits() {
  type Fiber = { tag: number; child: Fiber | null; sibling: Fiber | null; stateNode: unknown; memoizedProps: unknown };
  const w = window as unknown as {
    __commits: number;
    __boardRenders: number;
    __boardNodes: number;
    __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown;
  };
  w.__commits = 0;
  w.__boardRenders = 0;
  w.__boardNodes = 0;
  // The board's subtree is server-rendered host elements (List is a server component), so a re-render of it shows as
  // new props on a host fiber: each DOM node's props are kept from the last commit and compared.
  const seen = new WeakMap<object, unknown>();
  const find = (f: Fiber | null): Fiber | null => {
    for (let c = f; c; c = c.sibling) {
      if (c.tag === 5 && (c.stateNode as Element)?.getAttribute?.('data-testid') === 'board') return c;
      const hit = find(c.child);
      if (hit) return hit;
    }
    return null;
  };
  const visit = (f: Fiber | null, out: { nodes: number; changed: number }) => {
    for (let c = f; c; c = c.sibling) {
      if (c.tag === 5 && c.stateNode) {
        const node = c.stateNode as object;
        out.nodes++;
        if (seen.has(node) && seen.get(node) !== c.memoizedProps) out.changed++;
        seen.set(node, c.memoizedProps);
      }
      visit(c.child, out);
    }
  };
  w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    inject: () => 1,
    onCommitFiberRoot: (_id: number, root: { current: Fiber }) => {
      w.__commits++;
      const board = find(root.current.child);
      if (!board) return;
      const out = { nodes: 0, changed: 0 };
      visit(board, out);
      w.__boardNodes = out.nodes;
      w.__boardRenders += out.changed;
    },
    onCommitFiberUnmount: () => {},
    onPostCommitFiberRoot: () => {},
    checkDCE: () => {},
  };
}
const commits = (page: Page) => page.evaluate(() => (window as unknown as { __commits: number }).__commits);
/** The React commits `act` causes, with room for a late transition. */
async function commitsOf(page: Page, act: () => Promise<unknown>): Promise<number> {
  const before = await commits(page);
  await act();
  await page.waitForTimeout(800);
  return (await commits(page)) - before;
}

test("a detail push makes no React commit; Back makes only Next's traverse commit; a hash replace makes none @d1440 @wk1440", async ({
  page,
}) => {
  await page.addInitScript(countCommits);
  await ready(page, '/projects/');
  await page.waitForTimeout(500);
  expect(await commits(page), 'the hook sees React commits').toBeGreaterThan(0);
  const pushed = await commitsOf(page, () =>
    ask(page, { op: 'push', state: { kind: 'detail', slug: 'crewmate' }, url: '/projects/crewmate/' }),
  );
  expect(await page.evaluate(() => location.pathname)).toBe('/projects/crewmate/');
  expect(pushed, 'commits after the push').toBe(0);
  // Next answers every pop to an entry it owns with one traverse transition (app-router.js onPopState), on any entry shape.
  const requests = watchRequests(page);
  type Board = { __boardRenders: number; __boardNodes: number };
  const board = () => page.evaluate(() => ({ ...(window as unknown as Board) }) as Board).then((b) => [b.__boardNodes, b.__boardRenders]);
  const [nodes, rendersBefore] = await board();
  expect(nodes, 'the hook sees the board subtree').toBeGreaterThan(10);
  expect(await commitsOf(page, () => page.goBack()), 'commits after Back').toBe(1);
  expect(requests(), 'requests after Back').toEqual([]);
  expect((await board())[1], 'no host node under the board got new props on Back').toBe(rendersBefore);

  await ready(page, '/#projects');
  await page.waitForTimeout(500);
  expect(await commitsOf(page, () => ask(page, { op: 'replace', url: '#awards' })), 'commits after a hash replace').toBe(0);
  expect(await page.evaluate(() => location.hash)).toBe('#awards');
});

test('a hash replace survives a detail push and Back: Next never restores a stale URL @d1440 @wk1440', async ({ page }) => {
  await ready(page, '/#projects');
  await ask(page, { op: 'replace', url: '#awards' });
  await ask(page, { op: 'push', state: { kind: 'detail', slug: 'crewmate' } });
  await page.goBack();
  await page.waitForTimeout(800); // Next's traverse and its HistoryUpdater replaceState
  expect(await page.evaluate(() => [location.pathname, location.hash, history.state?.__v3, history.state?.__NA])).toEqual([
    '/',
    '#awards',
    null,
    true,
  ]);
  // And later: another hash, another pushed layer, another Back.
  await ask(page, { op: 'replace', url: '#contact' });
  await ask(page, { op: 'push', state: { kind: 'detail', slug: 'crewmate' } });
  await page.goBack();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => location.pathname + location.hash)).toBe('/#contact');
});

test('Forward sanitation holds when Next hydrated before the engine mounted @d1440 @wk1440', async ({ page }) => {
  await delayRoute(page, '**/_v3/engine.*.js', 1500); // Next's popstate listener is registered first
  await page.goto('/projects/');
  await hydrated(page);
  await engineOn(page);
  await ask(page, { op: 'push', state: { kind: 'detail', slug: 'crewmate' }, url: '/projects/crewmate/' });
  await page.goBack();
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe('/projects/');
  await page.goForward();
  await page.waitForTimeout(800); // Next's traverse commit and its HistoryUpdater write
  expect(await page.evaluate(() => [location.pathname, history.state?.__v3, history.state?.__NA])).toEqual(['/projects/', null, true]);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
