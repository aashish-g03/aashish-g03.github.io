import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { ROUTES, settled } from './lib';

/**
 * R16 (§11.3, §3.3): at 320×640 and at 200% zoom (720×450 at DSF 2), no route scrolls sideways, no control overlaps
 * another, every visible control can be hit, and Tab never lands on a control the chrome covers.
 */

/** Fixed chrome a page scrolls under: the composer, the phone top bar, the sticky header, the sidebar. */
const CHROME = '[data-testid=composer], .top, .secbar, .side, .drawer';

/** At the current scroll position: overlaps between controls of the same layer, and visible controls that miss a hit. */
const checkHere = (page: Page) =>
  page.evaluate((CHROME) => {
    const sel = 'a, button, input, textarea, summary, [tabindex]:not([tabindex="-1"])';
    const vw = innerWidth;
    const vh = innerHeight;
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.getAttribute('data-testid') ? `[${el.getAttribute('data-testid')}]` : ''} "${(el.textContent ?? '').trim().slice(0, 30)}"`;
    type C = { el: Element; layer: Element | null; rects: DOMRect[] };
    const cs: C[] = [];
    for (const el of document.querySelectorAll(sel)) {
      if (el.closest('[inert]')) continue;
      const st = getComputedStyle(el);
      if (st.visibility !== 'visible') continue;
      let op = 1;
      for (let n: Element | null = el; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity);
      if (op < 0.1) continue;
      // Each line box, clipped by the viewport and every overflow-clipping ancestor (a scrolled-away field is not visible).
      const rects: DOMRect[] = [];
      for (const r of el.getClientRects()) {
        let l = Math.max(r.left, 0),
          t = Math.max(r.top, 0),
          rt = Math.min(r.right, vw),
          bt = Math.min(r.bottom, vh);
        for (let p = el.parentElement; p; p = p.parentElement) {
          const ps = getComputedStyle(p);
          if (ps.overflowX !== 'visible' || ps.overflowY !== 'visible') {
            const c = p.getBoundingClientRect();
            if (ps.overflowX !== 'visible') {
              l = Math.max(l, c.left);
              rt = Math.min(rt, c.right);
            }
            if (ps.overflowY !== 'visible') {
              t = Math.max(t, c.top);
              bt = Math.min(bt, c.bottom);
            }
          }
        }
        if (rt - l > 1 && bt - t > 1) rects.push(new DOMRect(l, t, rt - l, bt - t));
      }
      if (rects.length) cs.push({ el, layer: el.closest(CHROME), rects });
    }
    const overlaps: string[] = [];
    for (let i = 0; i < cs.length; i++)
      for (let j = i + 1; j < cs.length; j++) {
        const a = cs[i];
        const b = cs[j];
        if (a.layer !== b.layer || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        for (const ra of a.rects)
          for (const rb of b.rects) {
            const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
            const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
            if (w > 1 && h > 1) overlaps.push(`${name(a.el)} × ${name(b.el)}`);
          }
      }
    const misses: string[] = [];
    for (const c of cs) {
      const r = c.rects.sort((x, y) => y.width * y.height - x.width * x.height)[0];
      const x = Math.min(Math.max(r.left + r.width / 2, 1), vw - 1);
      const y = Math.min(Math.max(r.top + r.height / 2, 1), vh - 1);
      const hit = document.elementFromPoint(x, y);
      if (!hit) continue;
      if (c.el === hit || c.el.contains(hit)) continue;
      // A page control passing under the fixed chrome is occluded by scrolling, not overlapped by layout.
      if (!c.layer && hit.closest(CHROME)) continue;
      misses.push(`${name(c.el)} → ${name(hit)}`);
    }
    return { scrollW: document.documentElement.scrollWidth, overlaps, misses };
  }, CHROME);

for (const r of ROUTES)
  test(`reflow and zoom: ${r} @w320 @z200`, async ({ page }) => {
    await page.goto(r);
    await page.waitForTimeout(300);
    const H = await page.evaluate(() => innerHeight);
    const W = await page.evaluate(() => innerWidth);
    const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    const problems: string[] = [];
    for (let y = 0; y <= max + H / 2; y += H / 2) {
      await page.evaluate((y) => scrollTo(0, y), y);
      await page.waitForTimeout(30);
      // A panel mid grow-in (its 560 ms liquid reveal, §7.4.1 item 7) is clipped by design: the layout check waits it out.
      await page.waitForFunction(() => !document.querySelector('[data-u=panel][data-b=playing]'));
      const s = await checkHere(page);
      if (s.scrollW > W) problems.push(`y=${y}: scrollWidth ${s.scrollW} > ${W}`);
      problems.push(...s.overlaps.map((o) => `y=${y}: overlap ${o}`), ...s.misses.map((m) => `y=${y}: miss ${m}`));
    }
    expect([...new Set(problems)]).toEqual([]);
  });

for (const r of ROUTES)
  test(`focus pass: Tab reaches only hit-testable, uncovered controls: ${r} @w320 @z200`, async ({ page }) => {
    await page.goto(r);
    const problems: string[] = [];
    let count = 0;
    let wrapped = false;
    // Up to 160 Tabs; the pass ends when focus comes back to the first control it reached (a full cycle).
    for (let i = 0; i < 160; i++) {
      await page.keyboard.press('Tab');
      // Focus in the BAR's field opens PLATE (§7.6.2), and a Tab into Contact can open the zone's FORM (§7.6.5): sample
      // the composer at rest, after its 450 ms morph, never mid-tween. Two frames first, so a state change in this Tab
      // has started its transitions; then the page's own scroll (the FORM glide) has stopped.
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.waitForFunction(
        () =>
          !document
            .querySelector('[data-testid=composer]')
            ?.getAnimations({ subtree: true })
            .some((a) => a instanceof CSSTransition && a.playState === 'running'),
        null,
        {
          timeout: 2000,
        },
      );
      await settled(page);
      // A Tab into a card brings its panel into the band, where it opens (Task 38): sample once panels are still.
      await page.waitForFunction(() => !document.querySelector('[data-p=opening], [data-p=closing]'), null, { timeout: 2000 });
      await settled(page);
      const f = await page.evaluate((CHROME) => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        // Visited controls are remembered by identity in the page, so look-alike controls (nine Close links) all count.
        const w = window as unknown as { __r16?: { seen: WeakSet<Element>; first: Element } };
        if (!w.__r16) w.__r16 = { seen: new WeakSet(), first: el };
        else if (el === w.__r16.first) return { wrapped: true } as const;
        const repeat = w.__r16.seen.has(el);
        w.__r16.seen.add(el);
        const id = `${el.tagName}|${el.getAttribute('data-testid') ?? ''}|${(el.textContent ?? '').trim().slice(0, 40)}`;
        const bad = !!el.closest('[inert]') || el.getAttribute('tabindex') === '-1';
        // The first line box, clipped by its overflow-clipping ancestors (a field scrolled inside the FORM).
        const r0 = el.getClientRects()[0] ?? el.getBoundingClientRect();
        let l = r0.left,
          t = r0.top,
          rt = r0.right,
          bt = r0.bottom;
        for (let p = el.parentElement; p; p = p.parentElement) {
          const ps = getComputedStyle(p);
          if (ps.overflowX !== 'visible' || ps.overflowY !== 'visible') {
            const c = p.getBoundingClientRect();
            if (ps.overflowX !== 'visible') {
              l = Math.max(l, c.left);
              rt = Math.min(rt, c.right);
            }
            if (ps.overflowY !== 'visible') {
              t = Math.max(t, c.top);
              bt = Math.min(bt, c.bottom);
            }
          }
        }
        if (rt - l < 1 || bt - t < 1) return { wrapped: false, repeat, id, bad, covered: 'clipped away', hitName: '' } as const;
        const hit = document.elementFromPoint((l + rt) / 2, (t + bt) / 2);
        const covered = !!hit && !(el === hit || el.contains(hit)) ? (hit.closest(CHROME) ? 'chrome' : 'other') : null;
        return {
          wrapped: false,
          repeat,
          id,
          bad,
          covered,
          hitName: hit ? hit.tagName.toLowerCase() + (hit.getAttribute('data-testid') ?? '') : '',
        } as const;
      }, CHROME);
      if (!f) continue;
      if (f.wrapped) {
        wrapped = true;
        break;
      }
      if (f.repeat) problems.push(`focus reached ${f.id} twice before the cycle closed`);
      else count++;
      if (f.bad) problems.push(`focus reached an inert or tabindex=-1 element: ${f.id}`);
      if (f.covered) problems.push(`${f.id} is covered (${f.covered}: ${f.hitName})`);
    }
    expect(wrapped, `the Tab cycle did not close within 160 presses (${count} controls reached)`).toBe(true);
    expect(count).toBeGreaterThanOrEqual(2); // the 404 has two: the skip link and Back home
    expect(problems).toEqual([]);
  });

test('SEND is reachable in FORM at 320 and at 200% zoom @w320 @z200', async ({ page }) => {
  await page.goto('/contact/');
  const composer = page.getByTestId('composer');
  await expect(composer).toHaveAttribute('data-state', 'form');
  const knob = page.getByTestId('knob');
  await expect(knob).toBeInViewport();
  const ok = await knob.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (hit === el || el.contains(hit));
  });
  expect(ok).toBe(true);
  for (const id of ['form-name', 'form-email', 'form-message']) await expect(page.getByTestId(id)).toBeInViewport();
});

// §3.3, §7.9: a phone target is at least 44 px; the pause glyph is 32 px, so its hit area must reach past it.
test('every pause control takes a tap 22 px from its centre on phones @t390 @w320', async ({ page }) => {
  await page.goto('/');
  // The conversation takes presses once it shows: after the engine is on, and a frame after each scroll (§7.2).
  await page.waitForSelector('html[data-engine=on]', { state: 'attached' });
  const pauses = page.locator('.pause');
  expect(await pauses.count()).toBeGreaterThan(0);
  const misses: string[] = [];
  for (const p of await pauses.all()) {
    // The panel is a card at rest (Task 38): bring it into the band and wait for it to open, then centre the control.
    const sec = p.locator('xpath=ancestor::*[@data-u="panel"]');
    // The panel the previous control sat in closes as this scroll leaves it, and the page above shrinks: this panel can
    // slide out of the band again and close (gate at a1f7ec6, t390 under load: spark card → open → closing → card). So
    // centre it again until it stays open, as a reader would.
    await expect
      .poll(
        async () => {
          await sec.evaluate((el) => el.scrollIntoView({ block: 'center' }));
          return sec.getAttribute('data-p');
        },
        { timeout: 15_000 },
      )
      .toBe('open');
    // Beats (Task 32): a panel that lands in the reading band is written after 100 ms there; sample it written.
    await expect(sec).toHaveAttribute('data-b', 'written');
    await expect(sec).toHaveAttribute('data-p', 'open');
    await p.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    misses.push(
      ...(await p.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const out: string[] = [];
        for (const [dx, dy] of [
          [-21.5, 0],
          [21.5, 0],
          [0, -21.5],
          [0, 21.5],
        ]) {
          const hit = document.elementFromPoint(cx + dx, cy + dy);
          if (!hit || !(hit === el || el.contains(hit))) out.push(`${el.getAttribute('data-testid')} at (${dx}, ${dy}) → ${hit?.tagName}`);
        }
        return out;
      })),
    );
  }
  expect(misses).toEqual([]);
});

// §3.3, WCAG 2.4.7: the ask field's own outline is unset, so keyboard focus must show on its recess (no JS needed).
test('the ask field shows a focus ring when Tab reaches it @d1440 @t390', async ({ page }) => {
  // Tab passes Contact's last link (a focus landing at the page end): the zone's FORM was closed with "–" this visit
  // (`v3.formClosed`, §7.6.5), so the composer stays out of FORM while the ring is read.
  await page.addInitScript(() => sessionStorage.setItem('v3.formClosed', '1'));
  await page.goto('/');
  const field = page.getByTestId('ask-field');
  const scr = page.locator('[data-testid=composer] .scr').first();
  const before = await scr.evaluate((el) => getComputedStyle(el).boxShadow);
  for (let i = 0; i < 160 && !(await field.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(field).toBeFocused();
  const after = await scr.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(after, 'the recess shows no ring').not.toBe(before);
});

// PB6 U40 (390, touch): the small controls take a 44 px tall touch target, and it never reaches a neighbour: a point
// 20 px above or below the middle of each (inside its 44 px) still hits it.
test('touch targets of the panel actions, Open and the hero ticks are 44 px tall @t390', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const ticks = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.hero-drum-tick')].flatMap((el) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      return [y - 20, y + 20].flatMap((v) => (el.contains(document.elementFromPoint(x, v)) ? [] : [`tick ${Math.round(v - y)}`]));
    }),
  );
  expect(ticks).toEqual([]);
  await page.goto('/#projects');
  await page.waitForTimeout(800);
  const misses = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('[data-art=handoff] .acts button, [data-art=handoff] button.open')) {
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      for (const v of [y - 20, y + 20]) if (!el.contains(document.elementFromPoint(x, v))) out.push(`${el.textContent?.trim()} ${Math.round(v - y)}`);
    }
    return out;
  });
  expect(misses).toEqual([]);
});

test('/contact/: the intro sits on the docked form, its last line 24 px above the plate (polish U54) @d1440 @d1024 @t768 @t390 @w320 @z200', async ({
  page,
}) => {
  await page.goto('/contact/');
  await page.waitForSelector('html[data-hydrated="1"]', { state: 'attached' });
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form');
  const m = await page.evaluate(() => {
    const h = document.querySelector('main .page-h')!;
    const line = [...document.querySelectorAll('main .page-line.js-only')].pop()!;
    const plate = document.querySelector('[data-testid=composer] .m')!;
    // The intro's height, and its highest place: under the phone top bar's padding, after the title's 40 px margin.
    const intro = line.getBoundingClientRect().bottom - h.getBoundingClientRect().top;
    const highest = parseFloat(getComputedStyle(document.querySelector('main')!).paddingTop) + 40;
    const room = plate.getBoundingClientRect().top - 24 - intro - highest >= 0;
    if (!room) scrollTo(0, document.documentElement.scrollHeight);
    return { room, gap: Math.round(plate.getBoundingClientRect().top - line.getBoundingClientRect().bottom) };
  });
  // Where the intro fits above the plate, it ends exactly 24 px above it; where it can't (200% zoom), never closer.
  if (m.room) expect(m.gap).toBe(24);
  else expect(m.gap).toBeGreaterThanOrEqual(24);
});

test("/projects/ above 1024: the title and lede start at the board's left edge, the lede at most 680 px (uiux U83) @d1440", async ({
  page,
}) => {
  await page.goto('/projects/');
  await page.waitForSelector('html[data-hydrated="1"]', { state: 'attached' });
  const m = await page.evaluate(() => {
    const x = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    return { h: x('main .page-h').left, line: x('main .page-line').left, lw: x('main .page-line').width, board: x('.board-panel').left };
  });
  expect(Math.abs(m.h - m.board)).toBeLessThanOrEqual(1);
  expect(Math.abs(m.line - m.board)).toBeLessThanOrEqual(1);
  expect(m.lw).toBeLessThanOrEqual(680);
});
