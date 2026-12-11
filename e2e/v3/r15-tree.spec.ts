import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { ARTS, EXP_IDS, engineOn } from './lib';
import { home, panels } from '@/content/conversation';
import { expById } from '@/content/experience';
import { plain } from '@/content/text';
import type { PanelBlock, RichText } from '@/content/types';
import { projectBySlug } from '@/content/work';
import { site } from '@/content/site';

/** R15 (§11.3, §3.3): the accessibility tree holds the page's text at load, written or not. */

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const firstWords = (s: string, n = 6) => norm(s).split(' ').slice(0, n).join(' ');
/** The longest plain run of a RichText (marks render with their own structure in the tree). */
const run = (rt: RichText) =>
  rt
    .filter((i): i is string => typeof i === 'string')
    .map((x) => x.trim())
    .sort((a, b) => b.length - a.length)[0] ?? plain(rt);

function blockFirst(b: PanelBlock): string | null {
  switch (b.kind) {
    case 'kicker':
    case 'lede':
      return b.text;
    case 'prose':
      return run(b.text);
    case 'bullets':
      return run(b.items[0]);
    case 'compare':
      return b.heading;
    case 'fig':
      return b.label;
    case 'metricTiles':
      return b.groups[0].title;
    case 'sceneTiles':
      return b.tiles[0].title;
    case 'links':
      return b.links[0].text;
    case 'shot':
    case 'gif':
      return b.media.alt;
    case 'video':
      return b.media.alt;
    case 'scene':
      return b.media.caption ? run(b.media.caption) : null;
    case 'drawing':
      return b.label;
    case 'board':
    case 'expStrip': // the Full view's only (U110), out of the tree while the panel shows in the band
    case 'expFacts':
      return null;
  }
}

/** The ARIA snapshot is YAML: single-quoted strings double their apostrophes. */
async function tree(page: Page) {
  return norm((await page.locator('main').ariaSnapshot()).replace(/''/g, "'"));
}

async function homeChecks(page: Page) {
  const t = await tree(page);
  const missing: string[] = [];
  for (const it of home) {
    if (it.kind === 'heading' && !t.includes(it.text)) missing.push(`heading: ${it.text}`);
    if (it.kind === 'prose') {
      const w = firstWords(run(it.text));
      if (!t.includes(w)) missing.push(`prose: ${w}`);
    }
  }
  for (const art of ARTS)
    for (const b of panels[art].body) {
      const f = blockFirst(b);
      if (f && !t.includes(firstWords(f))) missing.push(`${art} ${b.kind}: ${firstWords(f)}`);
    }
  return missing;
}

test('Home at load: the tree holds every heading, answer paragraph and every block of every panel body @d1440', async ({ page }) => {
  await page.goto('/');
  expect(await homeChecks(page)).toEqual([]);
});

/** Each listed detail's full text that is missing from the tree. */
async function expMissing(page: Page, ids: readonly (typeof EXP_IDS)[number][]) {
  const t = await tree(page);
  const missing: string[] = [];
  for (const id of ids) {
    const x = expById(id);
    const want = [
      x.title,
      x.roleLine,
      firstWords(run(x.body)),
      ...(x.context ?? []).map((c) => firstWords(run(c.body))),
      ...(x.figs ?? []).map((f) => firstWords(f.label)),
      ...(x.pills ?? []).map((p) => p.text),
      ...(x.worked ?? []).map((m) => m.what),
      ...x.links.map((l) => l.text),
      // The section the "What I worked on" mock list was built from shows only in its sentence variant.
      ...x.deep.filter((d) => d.title !== x.workedFrom).flatMap((d) => [
        d.title,
        ...d.body
          .map((b) => (b.kind === 'er' ? b.text : blockFirst(b)))
          .filter((f): f is string => !!f)
          .map((f) => firstWords(f)),
      ]),
    ];
    for (const s of want) if (!t.includes(norm(s))) missing.push(`${id}: ${s}`);
  }
  return missing;
}

// Task 43: with the engine on, the eight unselected details are `hidden` (§7.14, §9.2), so the tree holds the selected
// detail's full text, as R15 reads; with no engine (Task 19's case), all nine.
test('/experience/#voice with the engine: the selected detail full text is in the tree @d1440', async ({ page }) => {
  await page.goto('/experience/#voice');
  await engineOn(page);
  await page.waitForSelector('article#voice[data-selected]', { state: 'attached' });
  expect(await expMissing(page, ['voice'])).toEqual([]);
});

test.describe('no engine', () => {
  test.use({ javaScriptEnabled: false });
  test('/experience/#voice with no JS: every detail full text is in the tree (the selected one and the eight beside it) @d1440', async ({
    page,
  }) => {
    await page.goto('/experience/#voice');
    expect(await expMissing(page, EXP_IDS)).toEqual([]);
  });
});

test('/projects/handoff-graph/: the deep section is in the tree @d1440', async ({ page }) => {
  await page.goto('/projects/handoff-graph/');
  const t = await tree(page);
  for (const d of projectBySlug('handoff-graph').deep) expect(t, d.title).toContain(d.title);
});

test('Home with the engine on, before any scroll: the same tree @d1440', async ({ page }) => {
  await page.goto('/');
  await engineOn(page);
  expect(await homeChecks(page)).toEqual([]);
});

// §7.6.1, WCAG 2.5.3: in FORM the "–" control shows "Close form", so its name must say so too.
test('/contact/ loads in FORM: "–" is named Close form and is expanded @d1440', async ({ page }) => {
  await page.goto('/contact/');
  const minb = page.getByTestId('minimise');
  await expect(minb).toHaveAccessibleName(site.contactUnit.aria.closeForm);
  await expect(minb).toHaveAttribute('aria-expanded', 'true');
});
