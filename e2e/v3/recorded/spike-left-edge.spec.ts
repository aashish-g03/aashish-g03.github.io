import fs from 'node:fs';
import path from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { test, expect } from '../fixtures';
import { REF, engineOn, needRef, record } from '../lib';
import { site } from '@/content/site';

/**
 * Task 27, the left-edge spike (§5.1 "The left-edge spike", §13 Q10). Not a release test: it renders Home's Projects
 * and Experience sections and the composer in BAR, PLATE and FORM, the default beside each candidate at the same
 * scroll positions, tiles the shots into docs/superpowers/mockup-v3/spike-left-edge-{1440,1024,390}.jpg, and records
 * the four checks per layout. The layer (src/app/layout-edge.css) is in the build but dormant: layout.tsx sets no
 * data-layout (Task 30b's edge-720 was reverted to the mockup's centred column), and the spike sets it per variant.
 * The spike sets data-state itself (allowed here only, never in a release test). It also proves the layer is dormant:
 * with no attribute, deleting the layer's rules from the page moves no box on `/`.
 */

const OUT = path.join(process.cwd(), 'docs/superpowers/mockup-v3');

type Variant = { id: string; label: string; layout?: string; gap?: string };
const VARIANTS: Variant[] = [
  { id: 'default', label: 'Default: centred column (mockup)' },
  { id: 'edge-w', label: 'Edge · composer W wide', layout: 'edge-w' },
  { id: 'edge-720', label: 'Edge · composer 720 on the left edge', layout: 'edge-720' },
  { id: 'edge-w-tight', label: 'Edge · composer W · topic gap 80 / 56', layout: 'edge-w', gap: 'tight' },
];
type Size = { name: string; width: number; height: number; phone?: boolean; scale: number };
const SIZES: Size[] = [
  { name: '1440', width: 1440, height: 900, scale: 0.45 },
  { name: '1024', width: 1024, height: 768, scale: 0.55 },
  { name: '390', width: 390, height: 844, phone: true, scale: 0.75 },
];
type State = 'bar' | 'plate' | 'form';
/** `mid`: the section's top sits at 40% of the viewport, so the topic gap above it (96 / 72 against 80 / 56) shows. */
const ROWS: { sec: string; state: State; label: string; mid?: boolean }[] = [
  { sec: 'projects', state: 'bar', label: 'Projects · BAR' },
  { sec: 'experience', state: 'bar', label: 'Experience · BAR (its top at 40%)', mid: true },
  { sec: 'projects', state: 'plate', label: 'Projects · PLATE' },
  { sec: 'projects', state: 'form', label: 'Projects · FORM' },
];
const SECS = ['projects', 'experience'];

async function open(browser: Browser, s: Size, opts: { reducedMotion?: 'reduce' } = {}) {
  const context = await browser.newContext({
    viewport: { width: s.width, height: s.height },
    deviceScaleFactor: 1,
    ...(s.phone ? { isMobile: true, hasTouch: true } : {}),
    ...opts,
  });
  const page = await context.newPage();
  await page.goto(`${REF}/`);
  await engineOn(page);
  // Past the hero (hp 1): the jump link ends the hero and lands on Projects.
  const work = page.getByTestId('jump-links').getByRole('link', { name: site.hero.jumps[0].text, exact: true });
  if (s.phone) await work.tap();
  else await work.click();
  await expect(page.getByTestId('hero')).toBeHidden();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#projects');
  await page.waitForTimeout(800);
  // The landing offset: where the jump puts the section's top. Every shot anchors each section there.
  const offset = await page.locator('[data-sec=projects]').evaluate((el) => Math.round(el.getBoundingClientRect().top));
  return { context, page, offset };
}

const settle = (page: Page, ms = 150) =>
  page.evaluate((ms) => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, ms)))), ms);

async function apply(page: Page, v: Variant) {
  await page.evaluate(({ layout, gap }) => {
    const h = document.documentElement;
    if (layout) h.setAttribute('data-layout', layout);
    else h.removeAttribute('data-layout');
    if (gap) h.setAttribute('data-gap', gap);
    else h.removeAttribute('data-gap');
  }, v);
  await settle(page);
}

async function anchor(page: Page, sec: string, offset: number) {
  await page.evaluate(
    ({ sec, offset }) => {
      const t = document.querySelector(`[data-sec="${sec}"]`)!.getBoundingClientRect().top;
      window.scrollTo({ top: window.scrollY + t - offset, behavior: 'instant' });
    },
    { sec, offset },
  );
  await settle(page);
}

async function end(page: Page) {
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await settle(page);
}

/** The composer's state, set directly (the machine is Task 28). FORM's panes show after a 0.45 s visibility delay. */
async function state(page: Page, s: State) {
  await page.getByTestId('composer').evaluate((el, s) => el.setAttribute('data-state', s), s);
  await settle(page, 600);
}

/** Checks 1–3: geometry only, so they do not depend on the scroll position. */
const geometry = (page: Page) =>
  page.evaluate((SECS) => {
    /** Line boxes of the text under `root`: text-node rects merged by vertical overlap. */
    const lines = (root: Element) => {
      const rects: DOMRect[] = [];
      const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (!n.textContent?.trim()) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        for (const q of r.getClientRects()) if (q.width > 0 && q.height > 0) rects.push(q);
      }
      rects.sort((a, b) => a.top - b.top || a.left - b.left);
      const out: { top: number; bottom: number; left: number; right: number }[] = [];
      for (const q of rects) {
        const mid = (q.top + q.bottom) / 2;
        const l = out.find((l) => mid > l.top && mid < l.bottom);
        if (l) {
          l.left = Math.min(l.left, q.left);
          l.right = Math.max(l.right, q.right);
        } else out.push({ top: q.top, bottom: q.bottom, left: q.left, right: q.right });
      }
      return out;
    };
    const shown = (el: Element) => el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0;
    const r1 = (n: number) => Math.round(n * 10) / 10;

    const panels: { art: string; panelX: number; proseX: number; dx: number }[] = [];
    const scenes: { scene: string; n: number; min: number; max: number }[] = [];
    let proseMax = 0;
    let proseLines = 0;
    for (const id of SECS) {
      const sec = document.querySelector(`[data-sec="${id}"]`)!;
      // 1. Each panel's left x against the first prose line above it.
      for (const p of sec.querySelectorAll(':scope > .art')) {
        let prev = p.previousElementSibling;
        while (prev && !(prev.matches('.msg.tw') && shown(prev))) prev = prev.previousElementSibling;
        if (!prev) continue;
        const proseX = lines(prev)[0].left;
        const panelX = p.getBoundingClientRect().left;
        panels.push({ art: p.getAttribute('data-art')!, panelX: r1(panelX), proseX: r1(proseX), dx: r1(panelX - proseX) });
      }
      // 2. Scene text as rendered: its font size times the SVG's scale on screen.
      for (const s of sec.querySelectorAll('.scn:not([data-still])')) {
        if (!shown(s)) continue;
        const px: number[] = [];
        for (const t of s.querySelectorAll('svg text')) {
          if (!t.getClientRects().length) continue;
          const ctm = (t as SVGTextElement).getScreenCTM();
          if (ctm) px.push(parseFloat(getComputedStyle(t).fontSize) * Math.hypot(ctm.a, ctm.b));
        }
        if (px.length)
          scenes.push({ scene: s.getAttribute('data-scene')!, n: px.length, min: r1(Math.min(...px)), max: r1(Math.max(...px)) });
      }
      // 3. The widest prose line (answer paragraphs and the rows).
      for (const el of sec.querySelectorAll('.msg.tw, .rows li')) {
        if (!shown(el)) continue;
        for (const l of lines(el)) {
          proseLines++;
          proseMax = Math.max(proseMax, l.right - l.left);
        }
      }
    }
    const block = document.querySelector('main .col')!.getBoundingClientRect();
    return { panels, scenes, proseMax: r1(proseMax), proseLines, block: { x: r1(block.left), w: r1(block.width) } };
  }, SECS);

/** Check 4, at the current scroll position and composer state. */
const composerHere = (page: Page, sec?: string) =>
  page.evaluate((sec) => {
    const c = document.querySelector('[data-testid=composer]')!;
    const m = c.querySelector('.m')!.getBoundingClientRect();
    const A = m.top;
    // Text line rects in main outside the composer, inside the viewport.
    const covered: string[] = [];
    let lastBottom = -Infinity;
    const tw = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (!n.textContent?.trim() || n.parentElement?.closest('[data-testid=composer]')) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      for (const q of r.getClientRects()) {
        if (q.width <= 0 || q.height <= 0 || q.bottom <= 0 || q.top >= innerHeight) continue;
        lastBottom = Math.max(lastBottom, q.bottom);
        const hit = q.right > m.left && q.left < m.right && q.bottom > m.top && q.top < m.bottom;
        if (hit) covered.push(n.textContent.trim().slice(0, 40));
      }
    }
    // At a landing: the landed section's heading and first answer line sit in the reading band (above A − 8).
    let landing: { heading: number; prose: number; clear: boolean } | null = null;
    if (sec) {
      const s = document.querySelector(`[data-sec="${sec}"]`)!;
      const h = s.querySelector('.sech')!.getBoundingClientRect().bottom;
      const p = [...s.querySelectorAll('.msg.tw')].find((e) => e.getClientRects().length)!.getBoundingClientRect().top + 30;
      landing = { heading: Math.round(h), prose: Math.round(p), clear: h <= A - 8 && p <= A - 8 };
    }
    // SEND (the knob, FORM's send control) is hit-testable at its centre.
    const k = c.querySelector('[data-testid=knob]')!;
    const kr = k.getBoundingClientRect();
    const hitEl = document.elementFromPoint(kr.left + kr.width / 2, kr.top + kr.height / 2);
    const send = !!hitEl && (hitEl === k || k.contains(hitEl));
    return {
      composer: { x: Math.round(m.left), w: Math.round(m.width), top: Math.round(A), h: Math.round(m.height) },
      covered: covered.length,
      coveredSample: covered.slice(0, 3),
      lastTextBottom: Math.round(lastBottom),
      landing,
      send,
    };
  }, sec);

/** Tiles one size's shots (rows × variants) into a jpg through a plain page. */
async function sheet(browser: Browser, s: Size, shots: Buffer[][], note: string, file: string, variants: Variant[] = VARIANTS) {
  const tw = Math.round(s.width * s.scale);
  const th = Math.round(s.height * s.scale);
  const gap = 16;
  const lw = 150;
  const width = lw + variants.length * (tw + gap) + gap;
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const head = variants.map((v) => `<div class="h">${esc(v.label)}</div>`).join('');
  const body = ROWS.map(
    (r, i) =>
      `<div class="r">${esc(r.label)}</div>` +
      shots[i].map((b) => `<img src="data:image/jpeg;base64,${b.toString('base64')}" width="${tw}" height="${th}">`).join(''),
  ).join('');
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:${gap}px;background:#d9dee4;font:500 15px/1.35 system-ui,sans-serif;color:#101317}
    h1{margin:0 0 4px;font-size:20px}p{margin:0 0 ${gap}px;font:400 13px/1.45 ui-monospace,monospace;color:#3d4550;max-width:${width - 2 * gap}px}
    .g{display:grid;grid-template-columns:${lw - gap}px repeat(${variants.length},${tw}px);gap:${gap}px;align-items:start}
    .h{font-weight:600}.r{font:400 13px/1.4 ui-monospace,monospace;color:#3d4550;padding-top:4px}
    img{display:block;box-shadow:0 0 0 1px #9aa3ad;background:#fff}
  </style><h1>Left-edge spike · ${s.width}×${s.height}</h1><p>${esc(note)}</p><div class="g"><div></div>${head}${body}</div>`;
  const ctx = await browser.newContext({ viewport: { width, height: 400 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.setContent(html);
  await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  await p.screenshot({ path: file, type: 'jpeg', quality: 80, fullPage: true });
  await ctx.close();
  return fs.statSync(file).size;
}

test('left-edge spike: the sheets, the four checks, and the one switch @rec', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'rec-d1440', 'one run makes all three sheets');
  needRef();
  test.setTimeout(600_000);

  // The one-switch proof: with the data-layout attribute removed, the layer's rules change no box on `/`. Past the
  // hero, every element's box (document coordinates, every line box of the page) and the composer fade's computed
  // left and right are read three times: the attribute removed, again (the control pair), and after every rule that
  // names data-layout is deleted from the page's sheets. Boxes, not pixels: deleting a rule re-rasters the images,
  // which moves a few anti-aliased pixels at their rounded clips (70–138 px at 1440) while no box moves.
  for (const s of [SIZES[0], SIZES[2]]) {
    const { context, page: p } = await open(browser, s, { reducedMotion: 'reduce' });
    await apply(p, VARIANTS[0]);
    await p.waitForLoadState('networkidle');
    const boxes = () =>
      p.evaluate(() => {
        const f = (n: number) => Math.round(n * 100) / 100;
        const out: string[] = [];
        for (const [i, el] of [...document.body.querySelectorAll('*')].entries()) {
          for (const r of el.getClientRects())
            out.push(`${i}:${el.tagName}:${f(r.left + scrollX)},${f(r.top + scrollY)},${f(r.width)},${f(r.height)}`);
        }
        const fade = getComputedStyle(document.querySelector('.composer')!, '::after');
        out.push(`fade:${fade.left},${fade.right}`);
        return out;
      });
    const a = await boxes();
    const control = await boxes();
    const deleted = await p.evaluate(() => {
      let n = 0;
      const prune = (owner: CSSStyleSheet | CSSGroupingRule) => {
        for (let i = owner.cssRules.length - 1; i >= 0; i--) {
          const r = owner.cssRules[i];
          if (r instanceof CSSStyleRule && r.selectorText.includes('data-layout')) {
            owner.deleteRule(i);
            n++;
          } else if (r instanceof CSSGroupingRule) prune(r);
        }
      };
      for (const sh of document.styleSheets) prune(sh);
      return n;
    });
    await settle(p);
    const b = await boxes();
    const differ = (x: string[], y: string[]) => x.filter((v, i) => v !== y[i]).length + Math.abs(x.length - y.length);
    const noise = differ(a, control);
    const diff = differ(a, b);
    await record(testInfo, `one switch ${s.name}`, {
      width: s.width,
      boxes: a.length,
      deletedRules: deleted,
      controlBoxes: noise,
      diffBoxes: diff,
    });
    expect(deleted, 'the layer is in the page').toBeGreaterThan(0);
    expect(noise, `control pair at ${s.name}`).toBe(0);
    expect(diff, `boxes the layer moves with the attribute removed, at ${s.name}`).toBe(0);
    await context.close();
  }

  for (const s of SIZES) {
    const { context, page: p, offset } = await open(browser, s);
    const shots: Buffer[][] = ROWS.map(() => []);
    const blocks: Record<string, { x: number; w: number }> = {};
    for (const v of VARIANTS) {
      await apply(p, v);
      await state(p, 'bar');
      const geo = await geometry(p);
      blocks[v.id] = geo.block;
      const at: Record<string, unknown> = {};
      for (const [i, r] of ROWS.entries()) {
        await anchor(p, r.sec, r.mid ? Math.round(s.height * 0.4) : offset);
        await state(p, r.state);
        at[`${r.sec}.${r.state}`] = await composerHere(p, r.mid ? undefined : r.sec);
        shots[i].push(await p.screenshot({ type: 'jpeg', quality: 90 }));
      }
      // At rest at the end of the transcript, in each state.
      await end(p);
      for (const st of ['bar', 'plate', 'form'] as const) {
        await state(p, st);
        at[`end.${st}`] = await composerHere(p);
      }
      await state(p, 'bar');
      const c = (k: string) => at[k] as Awaited<ReturnType<typeof composerHere>>;
      const checks = {
        panelEdge: geo.panels.length > 0 && geo.panels.every((x) => Math.abs(x.dx) <= 1),
        sceneText: geo.scenes.every((x) => x.min >= 11 && x.max <= 16),
        prose720: geo.proseMax <= 720.5,
        composer:
          ['projects.bar', 'projects.plate'].every((k) => c(k).landing!.clear) &&
          ['end.bar', 'end.plate'].every((k) => c(k).covered === 0) &&
          c('projects.form').send &&
          c('end.form').send,
      };
      await record(testInfo, `checks ${s.name} ${v.id}`, { size: s.name, variant: v.id, checks, ...geo, at });
    }
    const w = blocks['edge-w'];
    const notes: string[] = [
      `Same scroll positions in every column: Projects' top at y=${offset} px (where the Projects jump lands), Experience's top at 40% of the viewport.`,
    ];
    notes.push(`Block here: default prose column x=${blocks.default.x} w=${blocks.default.w}; edge block x=${w.x} w=${w.w}.`);
    if (w.w <= 720) notes.push('W ≤ 720 px at this size, so the two composer candidates (W wide, 720 on the edge) coincide.');
    if (Math.abs(w.w - blocks.default.w) < 1 && Math.abs(w.x - blocks.default.x) < 1)
      notes.push('W equals the default column here (16 px gutters), so the edge columns match the default except for the topic gap.');
    const file = path.join(OUT, `spike-left-edge-${s.name}.jpg`);
    const bytes = await sheet(browser, s, shots, notes.join(' '), file);
    await record(testInfo, `sheet ${s.name}`, { file: path.relative(process.cwd(), file), bytes, notes });
    expect(bytes).toBeLessThan(1_600_000);
    await context.close();
  }
});

/** Every section's document top, and every panel's (`art:<id>`: the worklog sits inside Experience), to 0.1 px. */
const sectionTops = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[data-sec], [data-art]')].map((el) => [
        el.hasAttribute('data-sec') ? el.getAttribute('data-sec')! : `art:${el.getAttribute('data-art')}`,
        Math.round((el.getBoundingClientRect().top + window.scrollY) * 10) / 10,
      ]),
    ),
  );

/**
 * The owner's follow-up: the default and the edge-720 candidate (default gaps) at 1920×1080 and 1280×800, in the same
 * rows, and every section's document top in both layouts at 1440 and 1920 (awards and the worklog above all), so a
 * reader can see whether the candidate moves anything down the page.
 */
test('left-edge spike: 1920 and 1280 sheets, and the section tops @rec', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'rec-d1440', 'one run makes both sheets');
  needRef();
  test.setTimeout(300_000);
  const pair = VARIANTS.filter((v) => v.id === 'default' || v.id === 'edge-720');
  const BIG: Size[] = [
    { name: '1920', width: 1920, height: 1080, scale: 0.4 },
    { name: '1280', width: 1280, height: 800, scale: 0.5 },
  ];
  for (const s of BIG) {
    const { context, page: p, offset } = await open(browser, s);
    const shots: Buffer[][] = ROWS.map(() => []);
    for (const v of pair) {
      await apply(p, v);
      await state(p, 'bar');
      for (const [i, r] of ROWS.entries()) {
        await anchor(p, r.sec, r.mid ? Math.round(s.height * 0.4) : offset);
        await state(p, r.state);
        shots[i].push(await p.screenshot({ type: 'jpeg', quality: 90 }));
      }
      await state(p, 'bar');
    }
    const note = `Default against the edge-720 candidate (default topic gaps), same scroll positions: Projects' top at y=${offset} px, Experience's top at 40% of the viewport.`;
    const file = path.join(OUT, `spike-left-edge-${s.name}.jpg`);
    const bytes = await sheet(browser, s, shots, note, file, pair);
    await record(testInfo, `sheet ${s.name}`, { file: path.relative(process.cwd(), file), bytes });
    expect(bytes).toBeLessThan(1_600_000);
    await context.close();
  }

  for (const s of [SIZES[0], BIG[0]]) {
    const { context, page: p } = await open(browser, s);
    const tops: Record<string, Record<string, number>> = {};
    for (const v of pair) {
      await apply(p, v);
      await state(p, 'bar');
      await settle(p, 300);
      tops[v.id] = await sectionTops(p);
    }
    const ids = Object.keys(tops.default);
    const rows = ids.map((id) => ({
      id,
      default: tops.default[id],
      edge720: tops['edge-720'][id],
      dy: Math.round((tops['edge-720'][id] - tops.default[id]) * 10) / 10,
    }));
    await record(testInfo, `section tops ${s.name}`, { width: s.width, rows, match: rows.every((r) => Math.abs(r.dy) <= 0.5) });
    await context.close();
  }
});
