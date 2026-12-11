// One-off, like make-og.mjs: render the per-page share images (SEO T12) from a local build (npm run build && npm run serve, :4173):
//   npm run og:pages [-- http://localhost:4173]
// Writes public/og/handoff-graph.jpg, crewmate.jpg, experience.jpg, spark-lakehouse-etl.jpg and resume-forge.jpg (1200×630, JPEG q85), which are committed: the deploy
// build (build:all) never runs a browser. Handoff Graph's card is Home's "18.4% → 74.3%" figure (owner's pick, Dec 9).
// Re-run it after a card face, a project title or the Experience page's first still changes, then rebuild.
//
// spark-lakehouse-etl and resume-forge joined in update 8, once their new visuals (the real seeded run; the real scoring run)
// landed (queue item 9).
//
// No new content: each image is one area of the page's own visual (a project's board card face, untilted; Experience's
// first still; for the candidate, Home's "18.4% → 74.3%" figure), the site's mark (the sidebar's), and the page's existing
// title, in the project detail's own title style (.dsc-t), on the page's background. Only the layout is set here, plus a
// 12 px radius and a soft shadow on a cropped visual.
//
// Gates (T12, Dec 9): the visual is cropped to its one key area, so it still reads with the card shrunk to 400 px wide; the
// mark, the visual and the title stack on the centre line, the title at most 560 px wide, so a centre 630×630 square crop
// (LinkedIn, Slack) keeps the mark and the title whole.
import { chromium } from '@playwright/test';
import fs from 'node:fs';

const base = (process.argv[2] ?? 'http://localhost:4173').replace(/\/$/, '');
const outDir = new URL('../public/og/', import.meta.url).pathname;
const W = 1200;
const H = 630;

// The key area: `area`, the union of these elements inside the source (padded by `pad`, [top, right, bottom, left] px), or `crop`, fractions
// [x0, y0, x1, y1] of the source element's box.
const PAGES = [
  // The run's outcome: both vendors end done, with their times.
  { file: 'crewmate', slug: 'crewmate', src: '/projects/', sel: '[data-slug="crewmate"] .face', crop: [0, 0.7, 1, 0.945] },
  // Forge's first two keys: the A2A layer and the MCP tools.
  { file: 'experience', src: '/experience/', sel: ['.exp-slide', '.scn > svg:visible'], crop: [0.045, 0.14, 0.655, 0.556] },
  // spark-lakehouse-etl (update 8): its board card face, the seeded run's real numbers (U111b).
  { file: 'spark-lakehouse-etl', slug: 'spark-lakehouse-etl', src: '/projects/', sel: '[data-slug="spark-lakehouse-etl"] .face', crop: [0, 0, 1, 1] },
  // resume-forge (update 8): its board card face, the real scoring run, overall 70 · must 100 · nice 0 (B7).
  { file: 'resume-forge', slug: 'resume-forge', src: '/projects/', sel: '[data-slug="resume-forge"] .face', crop: [0, 0, 1, 1] },
  // Handoff Graph (owner's pick, Dec 9): Home's figure, right first time, 18.4% → 74.3%.
  { file: 'handoff-graph', slug: 'handoff-graph', src: '/', noJs: true, sel: '[data-testid="panel-handoff"] .cmp', crop: [0, 0, 1, 1], bare: true },
];

fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const png = (b) => `data:image/png;base64,${b.toString('base64')}`;

// 1. The visuals, captured at 5× so they stay sharp once scaled up.
const shots = {};
let mark;
let expTitle;
for (const noJs of [false, true]) {
  const cap = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 5, reducedMotion: 'reduce', javaScriptEnabled: !noJs });
  const cp = await cap.newPage();
  for (const p of PAGES.filter((x) => !!x.noJs === noJs)) {
    await cp.goto(`${base}${p.src}`);
    // With JavaScript off (Home's panels then print in full) the page takes no script, so no injected style either.
    if (!noJs) await cp.evaluate(() => document.fonts.ready);
    if (!noJs) await cp.addStyleTag({ content: '.pc,.pc *{transform:none!important;rotate:none!important;translate:none!important;transition:none!important;animation:none!important}.composer{display:none!important}' });
    await cp.waitForTimeout(1200);
    const el = [p.sel].flat().reduce((l, s) => (l ? l.locator(s) : cp.locator(s)).first(), null);
    await el.scrollIntoViewIfNeeded();
    let clip;
    if (p.area) {
      const u = await el.evaluate((e, a) => {
        const rs = [...e.querySelectorAll(a)].map((n) => n.getBoundingClientRect());
        const x = Math.min(...rs.map((r) => r.left));
        const y = Math.min(...rs.map((r) => r.top));
        return { x, y, width: Math.max(...rs.map((r) => r.right)) - x, height: Math.max(...rs.map((r) => r.bottom)) - y };
      }, p.area);
      const [t, r, bt, l] = p.pad;
      clip = { x: u.x - l, y: u.y - t, width: u.width + l + r, height: u.height + t + bt };
    } else {
      const b = await el.boundingBox();
      const [x0, y0, x1, y1] = p.crop;
      clip = { x: b.x + b.width * x0, y: b.y + b.height * y0, width: b.width * (x1 - x0), height: b.height * (y1 - y0) };
    }
    shots[p.file] = png(await cp.screenshot({ clip, animations: 'disabled' }));
    if (p.src === '/projects/' && !mark)
      // The mark is the sidebar's own vector (FlatMark), in its own colour.
      mark = await cp.locator('.side .brand svg').first().evaluate((s) => {
        const c = s.cloneNode(true);
        c.setAttribute('style', `color:${getComputedStyle(s).color}`);
        return c.outerHTML;
      });
    if (p.src === '/experience/') expTitle = (await cp.locator('h1').first().textContent()).trim();
  }
  await cap.close();
}

// 2. Compose each image on a served detail page, so the title takes the page's own fonts and tokens.
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
const page = await ctx.newPage();
for (const p of PAGES) {
  await page.goto(`${base}/projects/${p.slug ?? 'handoff-graph'}/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  const title = p.slug ? (await page.locator('.dsc-t').first().textContent()).trim() : expTitle;
  await page.evaluate(
    ({ img, mark, title, bare, W, H }) => {
      const t = getComputedStyle(document.querySelector('.dsc-t'));
      const bg = getComputedStyle(document.querySelector('.dsc') ?? document.body).backgroundColor;
      const o = document.createElement('div');
      o.id = 'og';
      o.style.cssText = `position:fixed;inset:0;z-index:2147483647;width:${W}px;height:${H}px;background:${bg};overflow:hidden`;
      // The mark: centred, at the top.
      const m = document.createElement('div');
      m.innerHTML = mark;
      m.firstElementChild.style.cssText += ';display:block;height:40px;width:auto';
      m.style.cssText = 'position:absolute;left:50%;top:36px;transform:translateX(-50%)';
      // The visual: centred in the band between the mark and the title, as large as fits 1080×318.
      const band = document.createElement('div');
      band.style.cssText = 'position:absolute;left:60px;right:60px;top:100px;height:338px;display:flex;align-items:center;justify-content:center';
      const v = document.createElement('img');
      v.src = img;
      v.style.cssText = `display:block;max-width:1080px;max-height:318px;width:auto;height:auto${bare ? '' : ';border-radius:12px;box-shadow:0 1px 2px rgba(15,18,22,.06),0 8px 28px rgba(15,18,22,.1)'}`;
      band.append(v);
      // The title: centred, at the bottom, at most 560 px wide so a centre square keeps it whole.
      const h = document.createElement('div');
      h.textContent = title;
      h.style.cssText = `position:absolute;left:50%;bottom:40px;transform:translateX(-50%);white-space:nowrap;font-family:${t.fontFamily};font-weight:${t.fontWeight};text-transform:${t.textTransform};letter-spacing:${t.letterSpacing === 'normal' ? 'normal' : parseFloat(t.letterSpacing) / parseFloat(t.fontSize) + 'em'};color:${t.color};line-height:1;font-size:112px`;
      o.append(m, band, h);
      // The page itself steps aside; the card hangs off <html>, outside what React hydrates and owns.
      const hide = document.createElement('style');
      hide.textContent = 'body{display:none!important}';
      document.head.append(hide);
      document.documentElement.append(o);
      const fit = Math.min(112, (112 * 560) / h.getBoundingClientRect().width);
      h.style.fontSize = `${Math.floor(fit)}px`;
      return v.decode().then(() => {
        // Scale the visual up to fill its box (max-* alone only shrinks).
        const r = Math.min(1080 / v.naturalWidth, 318 / v.naturalHeight);
        v.style.width = `${Math.floor(v.naturalWidth * r)}px`;
        v.style.height = `${Math.floor(v.naturalHeight * r)}px`;
      });
    },
    { img: shots[p.file], mark, title, bare: !!p.bare, W, H },
  );
  await page.waitForTimeout(200);
  const out = `${outDir}${p.file}.jpg`;
  await page.screenshot({ path: out, type: 'jpeg', quality: 85, clip: { x: 0, y: 0, width: W, height: H } });
  console.log('saved', out, fs.statSync(out).size, 'bytes');
}
await browser.close();
