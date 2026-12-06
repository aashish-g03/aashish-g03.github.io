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

// G16 again (polish batch 6 U49, reverting the owner's 2026-11-29 one-height row): each award card keeps its own height,
// ≤ 24 px blank under its link row, tops aligned on desktop.
test('each award card keeps its own height, no hole under its last line, tops aligned on desktop @d1440 @t390', async ({ page }) => {
  await page.goto('/#awards');
  await page.locator('.awards').scrollIntoViewIfNeeded();
  const g = await page.$$eval('.aw', (cards) =>
    cards.map((c) => {
      const r = c.getBoundingClientRect();
      return { top: Math.round(r.top), hole: Math.round(r.bottom - c.querySelector('.aw-l')!.getBoundingClientRect().bottom) };
    }),
  );
  for (const c of g) expect(c.hole, `blank under the link row: ${g.map((x) => x.hole)}`).toBeLessThanOrEqual(24);
  if (test.info().project.name === 'd1440') expect(new Set(g.map((c) => c.top)).size, `tops ${g.map((c) => c.top)}`).toBe(1);
});

// A2b (uiux, coord-approved): on phones the football award shows its own tall crop, cover fit, with no word of the
// scoreboard cut ("Leena United" to "AISensy United" span x 20–478 of the crop's 498), and the HackerRank certificate
// shows whole (contain); desktop keeps the card's own picture.
test('phone award thumbnails: the football crop keeps its words whole, the certificate shows whole @t390 @w320 @t768 @d1440', async ({ page }) => {
  const phone = test.info().project.name !== 'd1440';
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

// uiux Pass 15 (batch C 1): on desktop the certificate's frame is its siblings' height, so the three cards' text starts on
// one line; the certificate still shows whole (contain, at least 8 px of the frame's black on every side).
test('desktop award frames are one height and the certificate shows whole inside its frame @d1440', async ({ page }) => {
  await page.goto('/#awards');
  await page.locator('.awards').scrollIntoViewIfNeeded();
  const f = await page.$$eval('.aw', (cards) =>
    cards.map((c) => {
      const m = c.querySelector('.aw-m')!.getBoundingClientRect();
      const t = c.querySelector('.aw-t')!.getBoundingClientRect();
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
        text: Math.round(t.top),
        fit: s.objectFit,
        margins: [r.left + pad + (cw - pw) / 2 - m.left, r.top + pad + (ch - ph) / 2 - m.top, m.right - (r.left + pad + (cw + pw) / 2), m.bottom - (r.top + pad + (ch + ph) / 2)].map((x) => Math.round(x * 10) / 10),
      };
    }),
  );
  expect(new Set(f.map((x) => x.h)).size, `frame heights ${f.map((x) => x.h)}`).toBe(1);
  expect(new Set(f.map((x) => x.text)).size, `text tops ${f.map((x) => x.text)}`).toBe(1);
  const cert = f[2];
  expect(cert.fit).toBe('contain');
  for (const m of cert.margins) expect(m, `certificate margins ${cert.margins}`).toBeGreaterThanOrEqual(7.5);
});

// uiux Pass 19 pick (b) (batch E item 1): at 360 px and under the football's frame is the picture's own height (128 × 262),
// top-aligned on the card's paper, so no black field stands above the picture; the crop's words stay whole.
test('at 360 and 320 the football frame is the picture, top-aligned, no black field @w320', async ({ page }) => {
  for (const w of [320, 360]) {
    await page.setViewportSize({ width: w, height: 640 });
    await page.goto('/#awards');
    await page.locator('.awards').scrollIntoViewIfNeeded();
    await page.$$eval('.awards img', (is) => is.forEach((i) => ((i as HTMLImageElement).loading = 'eager')));
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.awards img')].every((i) => i.complete && i.naturalWidth));
    const f = await page.$eval('.aw-m[data-phone-crop]', (m) => {
      const c = m.closest('.aw')!.getBoundingClientRect();
      const r = m.getBoundingClientRect();
      const i = m.querySelector('img')!.getBoundingClientRect();
      return { card: Math.round(c.top), top: Math.round(r.top), h: Math.round(r.height), w: Math.round(r.width), it: Math.round(i.top), ih: Math.round(i.height), alt: m.querySelector('img')!.alt };
    });
    expect(f.top, `${w}: frame top on the card's top`).toBe(f.card);
    expect(Math.abs(f.h - 262), `${w}: frame ${f.w} × ${f.h}`).toBeLessThanOrEqual(1);
    expect(f.it, `${w}: picture at the frame's top (no field above it)`).toBe(f.top);
    expect(Math.abs(f.ih - f.h), `${w}: picture ${f.ih} fills the frame ${f.h}`).toBeLessThanOrEqual(1);
    expect(f.alt.length).toBeGreaterThan(10);
  }
});
