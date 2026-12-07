import { execSync } from 'node:child_process';
import { test, expect } from './fixtures';
import { exportUnits, ROUTES } from './lib';
import { contentUnits } from '@/content/text';
import { engineStrings } from '@/content/engine-strings';
import { metricViolations, TILES } from '../../scripts/metric-rule.mjs';
import { scanForbidden } from '../../scripts/denylist.mjs';

/** R18 (§11.3): the §8.5 metric wording everywhere, and no denylisted term, in content, engine strings and the export. */

test('engine-written strings keep the metric wording and pass the denylist @d1440', () => {
  const s = engineStrings();
  expect(s.length).toBeGreaterThan(50);
  expect(metricViolations(s.map((text) => ({ kind: 'sentence' as const, text })))).toEqual([]);
  expect(s.flatMap((x) => scanForbidden(`<p>${x}</p>`))).toEqual([]);
});

test('content modules keep the metric wording @d1440', () => {
  const units = contentUnits();
  expect(units.length).toBeGreaterThan(200);
  expect(metricViolations(units)).toEqual([]);
});

test('the rule reads tiles whole and catches a bad sentence @d1440', () => {
  // Positive and negative controls.
  expect(metricViolations([{ kind: 'tile', value: TILES[0].value, label: TILES[0].label }])).toEqual([]);
  expect(metricViolations([{ kind: 'tile', value: '85%', label: 'accuracy' }])).not.toEqual([]);
  expect(metricViolations([{ kind: 'sentence', text: 'It reached 85% accuracy.' }])).not.toEqual([]);
});

test.describe('the export, with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });
  test('the export keeps the metric wording and npm run denylist passes @d1440', async ({ page }) => {
    const units = [];
    for (const r of ROUTES) {
      await page.goto(r);
      units.push(...(await exportUnits(page)));
    }
    expect(units.length).toBeGreaterThan(200);
    expect(metricViolations(units)).toEqual([]);
    execSync('npm run denylist', { stdio: 'pipe' });
  });
});

// G16 (polish batch 6 U49): each award card keeps its own height, ≤ 24 px blank under its link row. The rows' order and
// geometry are the next test's (owner, 2026-12-07: list rows replace the Dec 5 tops-aligned grid).
test('each award card keeps its own height, no hole under its last line @d1440 @t390', async ({ page }) => {
  await page.goto('/#awards');
  await page.locator('.awards').scrollIntoViewIfNeeded();
  const g = await page.$$eval('.aw', (cards) =>
    cards.map((c) => {
      const r = c.getBoundingClientRect();
      return { top: Math.round(r.top), hole: Math.round(r.bottom - c.querySelector('.aw-l')!.getBoundingClientRect().bottom) };
    }),
  );
  for (const c of g) expect(c.hole, `blank under the link row: ${g.map((x) => x.hole)}`).toBeLessThanOrEqual(24);
});

// Owner, 2026-12-07 (the advisor's pick): from 600 px the awards are list rows, newest first, one under the other in the
// column, each with its picture (804 × 549) left of its text, and Football's two links on one line; no sideways scroll.
test('award rows: newest first, the picture left of the text, Football links on one line @d1440 @d1024 @t768', async ({ page }) => {
  await page.goto('/#awards');
  await page.locator('.awards').scrollIntoViewIfNeeded();
  const rows = await page.$$eval('.aw', (cards) =>
    cards.map((c) => {
      const r = c.getBoundingClientRect();
      const m = c.querySelector('.aw-m')!.getBoundingClientRect();
      const t = c.querySelector('.aw-t')!.getBoundingClientRect();
      return {
        title: c.querySelector('.aw-t > b')!.textContent,
        left: Math.round(r.left),
        width: Math.round(r.width),
        top: r.top,
        bottom: r.bottom,
        frame: { left: m.left - r.left, top: m.top - r.top, right: m.right, w: m.width, h: m.height },
        textLeft: t.left,
        links: [...c.querySelectorAll('.aw-l a')].map((a) => Math.round(a.getBoundingClientRect().top)),
      };
    }),
  );
  expect(rows.map((r) => r.title)).toEqual(['HackerRank Orchestrate', 'AWS Agentic AI Football Cup', 'We Are Customer Obsessed']);
  expect(new Set(rows.map((r) => r.left)).size, `row lefts ${rows.map((r) => r.left)}`).toBe(1);
  expect(new Set(rows.map((r) => r.width)).size, `row widths ${rows.map((r) => r.width)}`).toBe(1);
  for (let i = 1; i < rows.length; i++) expect(rows[i].top, `row ${i} under row ${i - 1}`).toBeGreaterThanOrEqual(rows[i - 1].bottom);
  for (const r of rows) {
    expect(Math.abs(r.frame.left) + Math.abs(r.frame.top), `${r.title}: frame at the row's top left`).toBeLessThanOrEqual(1);
    expect(Math.abs(r.frame.w / r.frame.h - 804 / 549), `${r.title}: frame ${r.frame.w} × ${r.frame.h}`).toBeLessThanOrEqual(0.02);
    expect(r.textLeft, `${r.title}: text right of the picture`).toBeGreaterThanOrEqual(r.frame.right - 0.5);
  }
  expect(rows[1].links.length).toBe(2);
  expect(new Set(rows[1].links).size, `Football's link tops ${rows[1].links}`).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

// A2b (uiux, coord-approved): on phones the football award shows its own tall crop, cover fit, with no word of the
// scoreboard cut ("Leena United" to "AISensy United" span x 20–478 of the crop's 498), and the HackerRank certificate
// shows whole (contain); desktop keeps the card's own picture.
test('phone award thumbnails: the football crop keeps its words whole, the certificate shows whole @t390 @w320 @t768 @d1440', async ({ page }) => {
  const phone = page.viewportSize()!.width < 600;
  await page.goto('/#awards');
  await page.locator('.awards').scrollIntoViewIfNeeded();
  await page.$$eval('.awards img', (is) => is.forEach((i) => ((i as HTMLImageElement).loading = 'eager')));
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.awards img')].every((i) => i.complete && i.naturalWidth));
  const [hr, fb] = await page.$$eval('.aw-m img', (is) =>
    (is as HTMLImageElement[]).map((i) => {
      const r = i.getBoundingClientRect();
      return { src: i.currentSrc, fit: getComputedStyle(i).objectFit, w: r.width, h: r.height, nw: i.naturalWidth, nh: i.naturalHeight };
    }),
  );
  if (!phone) {
    expect(fb.src).toMatch(/award-football-thumb(@2x|-\d+w)?\.webp$/);
    expect(hr.fit).toBe('cover');
    return;
  }
  expect(fb.src).toMatch(/award-football-phone(@2x|-\d+w)?\.webp$/);
  expect(fb.fit).toBe('cover');
  // Cover, centred across, anchored at the top: the crop's columns and rows that show, in the crop's own 498 × 1320
  // pixels (natural sizes are density-scaled under a w-descriptor srcset). The words sit in rows ~300–520.
  const k = Math.max(fb.w / fb.nw, fb.h / fb.nh);
  const cols = (fb.w / k / fb.nw) * 498,
    rows = (fb.h / k / fb.nh) * 1320;
  expect(cols, `crop columns shown ${cols.toFixed(0)} of 498`).toBeGreaterThanOrEqual(458);
  expect(rows, `crop rows shown from the top ${rows.toFixed(0)} of 1320`).toBeGreaterThanOrEqual(530);
  // The picture never sets the card's height: no more than 24 px blank under its links (G16).
  const hole = await page.$$eval('.aw', (cards) => cards.map((c) => Math.round(c.getBoundingClientRect().bottom - c.querySelector('.aw-l')!.getBoundingClientRect().bottom)));
  for (const h of hole) expect(h, `blank under the link rows: ${hole}`).toBeLessThanOrEqual(24);
  expect(hr.fit).toBe('contain');
});

// uiux Pass 15 (batch C 1): on desktop the certificate's frame is its siblings' height (the rows' 804 × 549 box); the
// certificate still shows whole (contain, at least 8 px of the frame's black on every side).
test('desktop award frames are one height and the certificate shows whole inside its frame @d1440', async ({ page }) => {
  await page.goto('/#awards');
  await page.locator('.awards').scrollIntoViewIfNeeded();
  const f = await page.$$eval('.aw', (cards) =>
    cards.map((c) => {
      const m = c.querySelector('.aw-m')!.getBoundingClientRect();
      const i = c.querySelector<HTMLImageElement>('.aw-m img')!;
      const s = getComputedStyle(i);
      const r = i.getBoundingClientRect();
      const pad = parseFloat(s.paddingTop);
      // The painted picture under contain: the content box scaled to the picture's own ratio, centred.
      const cw = r.width - 2 * pad,
        ch = r.height - 2 * pad,
        k = Math.min(cw / 800, ch / 609);
      const pw = 800 * k,
        ph = 609 * k;
      return {
        h: Math.round(m.height),
        fit: s.objectFit,
        margins: [r.left + pad + (cw - pw) / 2 - m.left, r.top + pad + (ch - ph) / 2 - m.top, m.right - (r.left + pad + (cw + pw) / 2), m.bottom - (r.top + pad + (ch + ph) / 2)].map((x) => Math.round(x * 10) / 10),
      };
    }),
  );
  expect(new Set(f.map((x) => x.h)).size, `frame heights ${f.map((x) => x.h)}`).toBe(1);
  const cert = f[2];
  expect(cert.fit).toBe('contain');
  for (const m of cert.margins) expect(m, `certificate margins ${cert.margins}`).toBeGreaterThanOrEqual(7.5);
});

// P1 (owner, 2026-12-07; was uiux Pass 19 pick (b), 360 px and under): at every phone width the football's and the
// HackerRank certificate's frames are their pictures' own heights (128 × 262; 128 × ~88, the certificate's 800 × 548),
// top-aligned on the card's paper, so no black field stands above or below a picture; the football crop's words stay
// whole. A card's links follow its text, so any paper a tall thumbnail leaves sits under the links (the card is then
// the frame's height), never between the text and its links. Nothing scrolls sideways. 599 is the widest phone width.
test('at every phone width the football and certificate frames are their pictures, top-aligned, no black field @w320', async ({ page }) => {
  for (const w of [320, 360, 390, 430, 480, 599]) {
    await page.setViewportSize({ width: w, height: 640 });
    await page.goto('/#awards');
    await page.locator('.awards').scrollIntoViewIfNeeded();
    await page.$$eval('.awards img', (is) => is.forEach((i) => ((i as HTMLImageElement).loading = 'eager')));
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.awards img')].every((i) => i.complete && i.naturalWidth));
    const frames = await page.$$eval('.aw-m[data-phone-crop], .aw-m[data-phone-fit]', (ms) =>
      ms.map((m) => {
        const card = m.closest('.aw')!;
        const c = card.getBoundingClientRect();
        const r = m.getBoundingClientRect();
        const img = m.querySelector('img')!;
        const i = img.getBoundingClientRect();
        const s = getComputedStyle(img);
        // The painted picture: cover fills the box; contain scales the picture's own ratio into it.
        const k = s.objectFit === 'contain' ? Math.min(i.width / img.naturalWidth, i.height / img.naturalHeight) : 0;
        const ph = k ? img.naturalHeight * k : i.height;
        const links = card.querySelector('.aw-l')!;
        const prev = links.previousElementSibling!.getBoundingClientRect();
        return {
          name: m.hasAttribute('data-phone-crop') ? 'football' : 'certificate',
          card: c.top,
          cardBottom: c.bottom,
          top: r.top,
          bottom: r.bottom,
          h: r.height,
          w: r.width,
          it: i.top,
          ih: i.height,
          ph,
          gapAbove: links.getBoundingClientRect().top - prev.bottom,
          under: c.bottom - links.getBoundingClientRect().bottom,
          alt: img.alt,
        };
      }),
    );
    expect(frames.map((f) => f.name)).toEqual(['certificate', 'football']);
    for (const f of frames) {
      const at = `${w} ${f.name}`;
      expect(Math.abs(f.top - f.card), `${at}: frame top on the card's top`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(f.it - f.top), `${at}: picture at the frame's top (no field above it)`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(f.ih - f.h), `${at}: picture box ${f.ih} fills the frame ${f.h}`).toBeLessThanOrEqual(1);
      expect(Math.abs(f.ph - f.h), `${at}: painted picture ${f.ph.toFixed(1)} is the frame's height ${f.h}`).toBeLessThanOrEqual(1);
      expect(Math.abs(f.h - (f.name === 'football' ? 262 : (128 * 548) / 800)), `${at}: frame ${f.w} × ${f.h}`).toBeLessThanOrEqual(1);
      // The links follow the text (the 4 px gap and nothing more); under them ≤ 24 px, or the frame sets the card's height.
      expect(f.gapAbove, `${at}: blank between the text and its links`).toBeLessThanOrEqual(5);
      if (f.under > 24) expect(Math.abs(f.bottom - f.cardBottom), `${at}: ${f.under} px under the links, so the frame sets the height`).toBeLessThanOrEqual(1);
      expect(f.alt.length).toBeGreaterThan(10);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${w}: sideways scroll`).toBe(0);
  }
});
