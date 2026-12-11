import fs from 'node:fs';
import { test, expect } from './fixtures';
import { ARTS, EXP_IDS, ROUTES, SLUGS } from './lib';
import { answers } from '@/content/answers';
import { home, panels } from '@/content/conversation';
import { experience } from '@/content/experience';
import { OWN_SCENE_IDS } from '@/content/ids';
import { plain } from '@/content/text';
import { crewRunScene, handoffScene, projects, sparkRunScene } from '@/content/work';
import { posts } from '@/content/writing';
import * as routerIndex from '@/content/router-index';
import { site } from '@/content/site';
import type { PanelBlock, RichText } from '@/content/types';

/** R1 (§11.3, §3.5): every route exports its full content, readable with JavaScript off. */

test('the export has every route @d1440', () => {
  for (const f of [
    'index.html',
    'projects/index.html',
    'projects/handoff-graph/index.html',
    'projects/crewmate/index.html',
    'projects/spark-lakehouse-etl/index.html',
    'projects/resume-forge/index.html',
    'experience/index.html',
    'contact/index.html',
    '404.html',
  ])
    expect(fs.existsSync(`out/${f}`), f).toBe(true);
});

test('every answer is prerendered as a template, with a separate question node @d1440', async ({ page }) => {
  await page.setContent(fs.readFileSync('out/index.html', 'utf8'));
  const keys = [...Object.keys(answers), 'lead'];
  const found = await page.evaluate((keys) => {
    const out: Record<string, string> = {};
    for (const k of keys) {
      const t = document.querySelector<HTMLTemplateElement>(`template[data-answer="${k}"]`);
      if (!t) {
        out[k] = 'missing';
        continue;
      }
      const q = t.content.querySelectorAll('[data-q]');
      const qt = t.content.querySelectorAll('[data-q] [data-q-text]');
      const ql = t.content.querySelectorAll('[data-q] [data-q-label]');
      const rm = t.content.querySelectorAll('[data-q] [data-act=remove]');
      out[k] =
        q.length === 1 && qt.length === 1 && ql.length === 1 && rm.length === 1 && qt[0].textContent === '' && !!t.content.querySelector('[data-turn]')
          ? 'ok'
          : `q${q.length} text${qt.length} label${ql.length} remove${rm.length}`;
    }
    return out;
  }, keys);
  expect(found).toEqual(Object.fromEntries(keys.map((k) => [k, 'ok'])));
});

test.describe('JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('no GET form anywhere @d1440 @t390', async ({ page }) => {
    for (const r of ROUTES) {
      await page.goto(r);
      const get = await page.evaluate(() => [...document.forms].filter((f) => (f.getAttribute('method') ?? 'get').toLowerCase() === 'get').length);
      expect(get, r).toBe(0);
    }
  });

  /** A paragraph's longest plain run: cite marks add a marker and a popover, so whole-paragraph text never matches. */
  const longestRun = (rt: RichText) =>
    rt
      .filter((i): i is string => typeof i === 'string')
      .map((x) => x.trim())
      .sort((a, b) => b.length - a.length)[0] ?? plain(rt);

  test('Home: every section written @d1440 @t390', async ({ page }, testInfo) => {
    const phone = testInfo.project.name === 't390';
    await page.goto('/');
    const main = page.locator('main');
    for (const it of home) {
      const texts =
        it.kind === 'heading'
          ? [it.text, it.sub]
          : it.kind === 'prose'
            ? [longestRun(phone && it.phoneText ? it.phoneText : it.text)]
            : it.kind === 'rows'
              ? it.rows.map((r) => r.label)
              : it.kind === 'question'
                ? [it.text]
                : [];
      for (const t of texts) await expect(main.getByText(t, { exact: false }).first(), t).toBeVisible();
    }
    expect(await page.locator('[data-b]').count()).toBe(0);
  });

  test('Home: every block of every panel body shows in full @d1440 @t390', async ({ page }) => {
    await page.goto('/');
    const blockTexts = (b: PanelBlock): string[] => {
      switch (b.kind) {
        case 'prose':
          // Handoff's caveat carries a source marker (repetition cuts): its longest plain run, as the sections' prose.
          return [longestRun(b.text)];
        case 'kicker':
        case 'lede':
          return [b.text];
        case 'bullets':
          return b.items.map(plain);
        case 'compare':
          return [b.heading, ...b.rows.map((r) => r.label)];
        case 'fig':
          return [b.value, b.label];
        case 'metricTiles':
          return b.groups.flatMap((g) => [g.title, ...g.tiles.flatMap((t) => [t.value, t.label])]);
        case 'sceneTiles':
          return b.tiles.flatMap((t) => [t.title, t.line]);
        case 'links':
          return b.links.map((l) => l.text);
        case 'shot':
        case 'gif':
          return b.media.caption ? [plain(b.media.caption)] : [];
        case 'scene':
          return b.media.caption ? [plain(b.media.caption)] : [];
        default:
          return [];
      }
    };
    for (const art of ARTS) {
      const panel = page.getByTestId(`panel-${art}`);
      await expect(panel).toBeVisible();
      for (const b of panels[art].body) {
        for (const t of blockTexts(b)) await expect(panel.getByText(t, { exact: false }).filter({ visible: true }).first(), `${art}: ${t}`).toBeVisible();
        if (b.kind === 'shot' || b.kind === 'gif') await expect(panel.locator(`img[alt="${b.media.alt.replace(/"/g, '\\"')}"]`).first()).toBeAttached();
      }
    }
  });

  // Mockup .pj .body (chat-mockup.html:239, :669, :591): from 600 px the text column on the left and the media beside it,
  // top-aligned; phones stack the media under the text. At 1440 the spark scene's body text renders at 11–16 px (§7.9;
  // at 1024 the 6fr column gives ~9.8 px, the same width the old cap gave).
  test('Home: crewmate and spark put the media beside the text column, below it on phones @d1440 @d1024 @t768 @t390', async ({ page }) => {
    await page.goto('/');
    const wide = page.viewportSize()!.width >= 600;
    for (const art of ['crewmate', 'spark'] as const) {
      await expect(page.getByTestId(`panel-${art}`)).toBeVisible();
      const r = await page.getByTestId(`panel-${art}`).evaluate((el) => {
        const box = (s: string) => el.querySelector(s)!.getBoundingClientRect();
        // The text column's first block and the figure's frame (U72: above bp-drawer crewmate's column and figure lay out
        // nothing themselves, so their own boxes are empty).
        const t = box('.body > .pjt');
        const k = box('.body > .pjt > :first-child');
        const h = box('.pjt .pl');
        const m = box('.body > figure > .im');
        const svg = el.querySelector('.body > figure svg');
        const vb = svg?.getAttribute('viewBox')?.split(/\s+/).map(Number);
        const b = svg?.querySelector('.sc-m');
        const font = svg && vb && b ? (parseFloat(getComputedStyle(b).fontSize) * svg.getBoundingClientRect().width) / vb[2] : null;
        return { tl: k.left, tt: k.top, tb: t.bottom, hr: h.right, ht: h.top, ml: m.left, mt: m.top, font };
      });
      if (wide) {
        expect(r.ml, `${art}: the media starts right of the title`).toBeGreaterThan(r.hr);
        expect(Math.abs(r.mt - r.tt), `${art}: the media is top-aligned with the text column`).toBeLessThanOrEqual(1);
        expect(r.mt, `${art}: the media starts in the title's row`).toBeLessThan(r.ht + 40);
      } else {
        expect(r.mt, `${art}: the media sits below the text`).toBeGreaterThanOrEqual(r.tb - 1);
        expect(Math.abs(r.ml - r.tl), `${art}: one column`).toBeLessThanOrEqual(1);
      }
      if (art === 'spark' && page.viewportSize()!.width >= 1440) {
        expect(r.font, 'the spark scene has a .sc-m line').not.toBeNull();
        expect(r.font!, 'spark scene body text, rendered px').toBeGreaterThanOrEqual(11);
        expect(r.font!, 'spark scene body text, rendered px').toBeLessThanOrEqual(16);
      }
    }
  });

  test('Home: the composer is a mailto link @d1440 @t390', async ({ page }) => {
    await page.goto('/');
    const mail = page.getByTestId('composer-mailto');
    await expect(mail).toBeVisible();
    await expect(mail).toHaveAttribute('href', `mailto:${site.email}`);
    await expect(page.getByTestId('composer')).not.toBeVisible();
  });

  test('/projects/ and slugs: the list at every width, each deep section @d1440 @t390', async ({ page }) => {
    await page.goto('/projects/');
    for (const slug of SLUGS) {
      const row = page.getByTestId(`list-row-${slug}`);
      await expect(row).toBeVisible();
      await expect(row.locator('a')).toHaveAttribute('href', `/projects/${slug}/`);
    }
    expect(await page.locator('[data-testid^=board-card-]').count()).toBe(0);
    for (const p of projects) {
      await page.goto(`/projects/${p.slug}/`);
      for (const d of p.deep) await expect(page.getByRole('heading', { name: d.title }).first(), `${p.slug}: ${d.title}`).toBeVisible();
      const back = page.getByRole('link', { name: 'Back to the projects' });
      await expect(back).toBeVisible();
      await expect(back).toHaveAttribute('href', '/projects/');
    }
  });

  test('/experience/: the list, then all nine details stacked in list order @d1440 @t390', async ({ page }) => {
    await page.goto('/experience/');
    const order = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Experience"]');
      const arts = [...document.querySelectorAll('main article[id]')];
      return {
        navFirst: !!nav && arts.every((a) => nav.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING),
        ids: arts.map((a) => a.id),
        links: nav ? [...nav.querySelectorAll('a')].map((a) => a.getAttribute('href')) : [],
      };
    });
    expect(order.navFirst).toBe(true);
    expect(order.ids).toEqual([...EXP_IDS]);
    expect(order.links).toEqual(EXP_IDS.map((id) => `#${id}`));
    for (const x of experience) await expect(page.locator(`article#${x.id}`).getByText(x.title, { exact: false }).first()).toBeVisible();
  });

  test('/contact/: its line and the mailto link @d1440 @t390', async ({ page }) => {
    await page.goto('/contact/');
    // With no form on the page, the line must not point at one (it points at the email link instead).
    await expect(page.getByText(site.contactUnit.pageLineNoJs, { exact: true })).toBeVisible();
    await expect(page.getByText(site.contactUnit.pageLine, { exact: true })).toBeHidden();
    await expect(page.getByTestId('composer-mailto')).toBeVisible();
  });
});

test('/experience/ at 390 with JS: the articles sit after their items in the grid @t390', async ({ page }) => {
  await page.goto('/experience/');
  // The state Task 43's engine sets: every article hidden but the selected one.
  await page.evaluate(() => document.querySelectorAll('main article[id]').forEach((a) => ((a as HTMLElement).hidden = a.id !== 'voice')));
  const box = (sel: string) => page.locator(sel).evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
  const voice = await box('article#voice');
  const item = await box('[data-testid=exp-item-voice]');
  const next = await box('[data-testid=exp-item-matching]');
  expect(voice.height).toBeGreaterThan(200);
  expect(voice.top).toBeGreaterThanOrEqual(item.bottom - 1);
  expect(voice.bottom).toBeLessThanOrEqual(next.top + 1);
});

// Owner, 2026-11-29 (captions): "illustrative" reads as fake, so no rendered text says it. Every exported page's text,
// its <template>s and its aria-label/alt/title values, and every string the shipped JS carries (the engine's chunks
// and Next's), case-insensitively. Only the data flag itself (`illustrative: true|false`, minified `!0|!1`) is exempt.
test('no rendered text says "illustrative" in the export @d1440', () => {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = `${d}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (/\.(html|js|txt)$/.test(e.name)) files.push(p);
    }
  };
  walk('out');
  const hits: string[] = [];
  for (const f of files) {
    let s = fs.readFileSync(f, 'utf8');
    // The flag's key, as data or a JS object key; everything else that says it is text a visitor or a reader meets.
    // Case-sensitive and tied to the flag's boolean value, so "Illustrative: …" (the old label form) is still caught.
    s = s.replace(/\\?["']?illustrative\\?["']?\s*:\s*(?:!0|!1|true|false)/g, '');
    for (const m of s.matchAll(/.{0,40}illustrative.{0,40}/gis)) hits.push(`${f}: …${m[0].replace(/\s+/g, ' ')}…`);
  }
  expect(hits).toEqual([]);
});

// Task 44d (§7.9 scale): the site's own Experience stills keep their designed scale, so every line of their text renders at
// 11–16 px from the 316 px slide at 1024 to the 732 px one at 1440 (a stretched drawing set it at 19–26 px, a phone one at 9),
// while the drawing fills 85–100% of the slot's width (coordinator: a 448 px drawing in the 732 px slot read as a placeholder).
test("/experience/: the site's own stills set their text at 11–16 px @d1440 @d1024 @t390", async ({ page }) => {
  for (const x of experience.filter((e) => e.slides.some((s) => s.kind === 'scene' && (OWN_SCENE_IDS as readonly string[]).includes(s.scene)))) {
    await page.goto(`/experience/#${x.id}`);
    const own = page.locator(`article#${x.id} .scn[data-own]`);
    // Laid out (a deck's card behind the top one keeps its size, its drawing hidden under the blank face).
    await expect(own.first()).toBeAttached();
    await expect.poll(() => own.first().evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(0);
    const sizes = await own.evaluateAll((els) =>
      els.flatMap((el) => {
        // Both compositions are in the HTML; the slot's container query shows one (the other is display: none).
        const svg = [...el.querySelectorAll('svg')].find((s) => s.getBoundingClientRect().width > 0)!;
        // Layout widths, not boxes: a deck's cards behind the top one are turned (a wider box, the same drawing).
        const sw = parseFloat(getComputedStyle(svg).width);
        const k = sw / svg.viewBox.baseVal.width;
        const fill = (el as HTMLElement).offsetWidth;
        return [...svg.querySelectorAll('text')].map((t) => ({ t: t.textContent, px: parseFloat(getComputedStyle(t).fontSize) * k, fill: sw / fill }));
      }),
    );
    expect(sizes.length, x.id).toBeGreaterThan(0);
    for (const s of sizes) {
      expect(s.px, `${x.id}: "${s.t}"`).toBeGreaterThanOrEqual(11);
      expect(s.px, `${x.id}: "${s.t}"`).toBeLessThanOrEqual(16);
      expect(s.fill, `${x.id}: the drawing fills 85-100% of its slot's width`).toBeGreaterThanOrEqual(0.85);
    }
  }
});

// Task 44a (§7.9 scale, §6.2): the mockup's six scenes, in every slot a reader meets them (Home's panels as the no-JS page lays
// them out, the detail strips, the reading frame), set their text at 11–16 px and their labels at ≤ 13 px; a stretched drawing
// set it at 16–22 px at 1440, a phone at 8.3–9.3 and Home's work-log tiles at 1024 at 5.1. One slot is excepted: the spark
// strip at 1024×768 is 162 px tall (Task 42's floor under the copy band), so its one slide is 259 px wide (ruling, Task 44a).
test.describe('the mockup scenes set their text at 11-16 px', () => {
  test.use({ javaScriptEnabled: false });
  test('in every slot @d1440 @d1024 @t390', async ({ page }) => {
    await everySlot(page);
  });
  // U29: the laptop widths where Home's work log sits one per row (its scenes 388–545 px wide there).
  for (const w of [1100, 1280, 1366]) {
    test(`in every slot at ${w} px @d1440`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 900 });
      await everySlot(page);
    });
  }
});

async function everySlot(page: import('@playwright/test').Page) {
  {
    const routes = ['/', '/projects/handoff-graph/', '/projects/spark-lakehouse-etl/', ...EXP_IDS.map((id) => `/experience/#${id}`)];
    const vw = page.viewportSize()!.width;
    let seen = 0;
    for (const r of routes) {
      if (r === '/projects/spark-lakehouse-etl/' && vw === 1024) continue;
      await page.goto(r);
      const got = await page.locator('.scn[data-testid^=scene-]:not([data-own])').evaluateAll((els) =>
        els.flatMap((el) => {
          const svg = [...el.querySelectorAll('svg')].find((s) => s.getBoundingClientRect().width > 0);
          if (!svg) return [];
          const k = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
          return [...svg.querySelectorAll('text')].map((t) => ({
            id: (el as HTMLElement).dataset.scene,
            t: t.textContent,
            label: !!t.closest('.sc-lbl') || t.classList.contains('sc-k'),
            px: parseFloat(getComputedStyle(t).fontSize) * k,
          }));
        }),
      );
      seen += got.length;
      for (const s of got) {
        const at = `${r} ${s.id}: "${s.t}" ${s.px.toFixed(1)} px`;
        expect(s.px, at).toBeLessThanOrEqual(s.label ? 13 : 16);
        if (!s.label) expect(s.px, at).toBeGreaterThanOrEqual(11);
      }
    }
    expect(seen).toBeGreaterThan(0);
  }
}

// CP44c B-I1 (the diagram rules, §8.1, "never invent content"): every word a mockup scene renders is the copy's, verbatim
// (case aside), from src/content; a percentage is one of the handoff data's. Read from the export, every page a scene is on.
test('every word in a mockup scene is the copy\'s @d1440', async ({ page }) => {
  const corpus = [JSON.stringify({ projects, handoffScene, crewRunScene, sparkRunScene, experience, answers, home, panels, posts, routerIndex })].join(' ').toLowerCase();
  const pcts = handoffScene.bars.map((b) => `${b.pct}%`);
  const seen = new Set<string>();
  for (const r of ['/', '/projects/handoff-graph/', '/projects/spark-lakehouse-etl/', '/experience/']) {
    const html = fs.readFileSync(`out${r}index.html`, 'utf8');
    await page.setContent(html.replace(/<script[\s\S]*?<\/script>/g, ''));
    for (const t of await page.locator('.scn:not([data-own]) svg text').evaluateAll((els) => els.map((e) => (e.textContent ?? '').trim())))
      if (t) seen.add(t);
  }
  expect(seen.size).toBeGreaterThan(0);
  const unsourced = [...seen].filter((t) => !pcts.includes(t) && !corpus.includes(t.toLowerCase()));
  expect(unsourced).toEqual([]);
});
