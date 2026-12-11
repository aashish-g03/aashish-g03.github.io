import type { Page } from '@playwright/test';
import { experience } from '@/content/experience';
import { test, expect } from './fixtures';
import { engineOn, hydrated, press } from './lib';

/**
 * U110 (owner point 6): Home's Forge Full view was the plate and one sentence and a link, ~70% of the sheet empty. It
 * now carries /experience/'s own Forge parts: "What I worked on", the stack line, the two approved links, and the strip of
 * its other two slides under the plate, a working deck (owner, Dec 10: the top card whole, the other behind it as an
 * edge, a focus stop, keys that page it, its caption row). The failure modes: a part missing or not visible in the sheet;
 * the deck not reachable by Tab (the engine's Tab-order handling dropped its tabindex); the card behind still reachable;
 * anything scrolling sideways; the keys not paging it.
 */
const forge = experience.find((x) => x.id === 'forge')!;

async function openFull(page: Page) {
  await page.goto('/');
  await engineOn(page);
  await hydrated(page);
  const panel = page.getByTestId('panel-forge');
  await panel.scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await press(panel.locator('.pv'));
  const sheet = page.locator('[data-testid=takeover][data-art=forge][data-open]');
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(700);
  return sheet;
}

for (const w of [1440, 1190, 390]) {
  test(`Forge's Full view shows the article's parts and a working strip at ${w} px @d1440 @t390 @wk390`, async ({ page }) => {
    const phone = !!test.info().project.use.isMobile || test.info().project.name === 'wk390';
    if (phone !== (w === 390)) test.skip();
    if (w === 1190) await page.setViewportSize({ width: 1190, height: 800 });
    const sheet = await openFull(page);
    for (const m of forge.worked!) await expect(sheet.getByText(m.what, { exact: true }), m.what).toBeVisible();
    await expect(sheet.getByText(forge.stack!, { exact: true })).toBeVisible();
    for (const t of ['MCP & A2A server', 'Forge MCP in Claude Code']) {
      const l = forge.links.find((x) => x.text === t)!;
      const a = sheet.locator(`.pfacts a[href="${l.href}"]`);
      await expect(a, t).toBeVisible();
      await expect(a).toContainText(t);
    }
    const media = sheet.locator('.exp-media');
    const geo = () =>
      media.evaluate((m) => {
        const [a, b] = [...m.children] as HTMLElement[];
        const cap = m.parentElement!.querySelector('.exp-caps .exp-cap[data-on]');
        return {
          tab: m.getAttribute('tabindex'),
          d: [a.dataset.d, b.dataset.d],
          inert: [a.hasAttribute('inert'), b.hasAttribute('inert')],
          // Any box around the deck that scrolls sideways and has more to scroll (the cards behind are turned past its
          // right edge, inside the sheet's padding: that overflow must reach no scroller).
          scroll: (() => {
            for (let el: Element | null = m.parentElement; el; el = el.parentElement) {
              const x = getComputedStyle(el).overflowX;
              if ((x === 'auto' || x === 'scroll' || el === document.documentElement) && el.scrollWidth > el.clientWidth + 1) return true;
            }
            return false;
          })(),
          count: m.parentElement!.querySelector<HTMLElement>('[data-testid=strip-count]')!.innerText.trim(),
          cap: (cap?.textContent ?? '').trim(),
        };
      });
    const g0 = await geo();
    expect(g0.tab, 'the deck is a focus stop').toBe('0');
    expect(g0.d, 'the first card on top, the second behind it').toEqual(['0', '1']);
    expect(g0.inert, 'the card behind is out of reach').toEqual([false, true]);
    expect(g0.scroll, 'nothing around the deck scrolls sideways').toBe(false);
    expect(g0.count).toBe('1 / 2');
    const caps = forge.slides.slice(1).map((s) => (typeof s.cap === 'string' ? s.cap : `${s.cap!.text} ↗`));
    expect(g0.cap).toBe(caps[0]);
    await media.scrollIntoViewIfNeeded();
    await press(sheet.getByTestId('strip-next'));
    await expect.poll(async () => (await geo()).count).toBe('2 / 2');
    await expect.poll(async () => (await geo()).cap).toBe(caps[1]);
    const g1 = await geo();
    expect(g1.d, 'the second card on top, the first gone by').toEqual(['-1', '0']);
    expect(g1.inert).toEqual([true, false]);
  });
}
