import { test, expect } from './fixtures';
import { restoreReadableState } from '@/lib/boot/restore';

/** §9.1 rule 5: one idempotent restore, inlined into the head script by `.toString()`. */

const FIXTURE = `<!doctype html>
<html class="js beats" data-lock="1" data-hydrated="1" data-detail="crewmate" data-layer="1" data-engine="on" style="overflow:hidden">
<body style="overflow:hidden">
  <section data-sec="awards" data-beat="stream" data-p=".4">
    <p id="u" data-u data-b="pending" data-b-x="1" data-typing="1" data-phase="a">unit <span id="w" data-w data-on>word</span></p>
  </section>
  <div data-art="crewmate" data-b="open" data-b-y="2"></div>
  <h2 id="intro-first" tabindex="-1">intro</h2>
  <button id="btn" tabindex="-1" inert aria-hidden="true" data-eng-attrs="tabindex inert aria-hidden">b</button>
  <article id="art" hidden data-eng-attrs="hidden">article</article>
  <div id="node" style="--hp:.4;opacity:0;color:red" data-eng-style="--hp opacity">node</div>
  <div id="anim">anim</div>
</body></html>`;

test("restore clears every engine mark and keeps React's static state @d1440", async ({ page }) => {
  await page.setContent(FIXTURE);
  await page.evaluate(() => document.getElementById('anim')!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 60_000 }));
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(1);
  await page.addScriptTag({ content: `window.restore = ${restoreReadableState.toString()}` });
  await page.evaluate(() => {
    const w = window as unknown as { restore: () => void };
    w.restore();
    w.restore(); // idempotent
  });
  const s = await page.evaluate(() => {
    const html = document.documentElement;
    const all = [...document.querySelectorAll('*')];
    const attrs = all.flatMap((el) => [...el.attributes].map((a) => a.name));
    const btn = document.getElementById('btn')!;
    const node = document.getElementById('node')!;
    return {
      beats: html.classList.contains('beats'),
      js: html.classList.contains('js'),
      written: html.getAttribute('data-written'),
      engineMarks: attrs.filter((a) => /^data-(b|b-.+|on|beat|phase|typing|p)$/.test(a)),
      engList: attrs.filter((a) => a.startsWith('data-eng-')),
      btn: [btn.hasAttribute('tabindex'), btn.hasAttribute('inert'), btn.hasAttribute('aria-hidden')],
      introTab: document.getElementById('intro-first')!.getAttribute('tabindex'),
      articleHidden: document.getElementById('art')!.hasAttribute('hidden'),
      hp: node.style.getPropertyValue('--hp'),
      opacity: node.style.opacity,
      color: node.style.color,
      kept: [html.dataset.hydrated, html.dataset.detail, html.dataset.layer, html.dataset.engine],
      lock: html.hasAttribute('data-lock'),
      overflow: [html.style.overflow, document.body.style.overflow],
      animations: document.getAnimations().length,
    };
  });
  expect(s.beats).toBe(false);
  expect(s.js).toBe(true);
  expect(s.written).toBe('all');
  expect(s.engineMarks).toEqual([]);
  expect(s.engList).toEqual([]);
  expect(s.btn).toEqual([false, false, false]);
  expect(s.introTab).toBe('-1');
  expect(s.articleHidden).toBe(false);
  expect(s.hp).toBe('');
  expect(s.opacity).toBe('');
  expect(s.color).toBe('red');
  expect(s.kept).toEqual(['1', 'crewmate', '1', 'on']);
  expect(s.lock).toBe(false);
  expect(s.overflow).toEqual(['', '']);
  expect(s.animations).toBe(0);
});

test('restore runs standalone from its source text (no imports, no closures) @d1440', async ({ page }) => {
  await page.setContent('<!doctype html><html><body><p data-u data-b="pending">x</p></body></html>');
  const src = restoreReadableState.toString();
  const err = await page.evaluate((code) => {
    try {
      (0, eval)(`(${code})(document)`);
      return null;
    } catch (e) {
      return String(e);
    }
  }, src);
  expect(err).toBeNull();
  expect(await page.evaluate(() => document.documentElement.dataset.written)).toBe('all');
});
