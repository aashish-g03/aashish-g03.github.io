import { test, expect } from './fixtures';
import { engineOn } from './lib';
import { toTop } from './media';

/**
 * U111 (update 8): the diagrams are built from real runs. Release build. Failure modes:
 * - crewmate: the replay is missing from Home's panel or the detail; a home-folder path or a shell path from the recording
 *   leaks into the page; reduced motion shows an empty or mid-run frame instead of both endings, the end states and the
 *   denied tool. (Its true pace is tests/unit/crew-run-pace.test.ts.)
 */

/** The served markup of every route the crewmate replay is on: no path from the recording's machine. */
test('crewmate: the replay is on Home and the detail, with every home-folder and shell path stripped @d1440', async ({ request }) => {
  for (const url of ['/', '/projects/crewmate/']) {
    const html = await (await request.get(url)).text();
    expect(html, `${url}: the replay is served`).toContain('data-scene="crew-run"');
    for (const bad of ['/Users/', '.claude/jobs', 'tmp/demo']) expect(html, `${url}: no ${bad}`).not.toContain(bad);
    // The replay's own markup: no shell path either (the card face's poster lines are the poster's, not this scene's).
    const scene = html.split('data-scene="crew-run"').slice(1).map((h) => h.slice(0, h.indexOf('</div>')));
    for (const h of scene) expect(h, `${url}: the replay names no /bin/zsh`).not.toContain('/bin/');
  }
});

test('crewmate: under reduced motion the replay shows its finished frame: both endings, the end states, the denied tool @rm1440', async ({ page }) => {
  await page.goto('/projects/crewmate/');
  await engineOn(page);
  // Its card is met on top of the detail's deck (a card behind has its drawing hidden under the blank face).
  await toTop(page, page.locator('[data-testid=detail] .scn[data-testid=scene-crew-run]').first());
  const svg = page.locator('.scn[data-testid=scene-crew-run] svg').filter({ visible: true }).first();
  await svg.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  const shown = await svg.evaluate((s) =>
    [...s.querySelectorAll('text')]
      .filter((t) => t.getAttribute('opacity') !== '0' && t.getBoundingClientRect().width > 0)
      .map((t) => t.textContent)
      .join('\n'),
  );
  for (const s of [
    '■ done in 33s; 45784 in / 763 out tokens',
    '■ done in 75s; 35110 in / 7169 out tokens',
    'tool errors: 1',
    'tool errors: 2',
    'ends done · failed · timeout · canceled',
    'denied: RunCommand',
  ])
    expect(shown).toContain(s);
  // The clock reads 75 s: one tens and one units glyph shown.
  const clock = await svg.evaluate((s) => [...s.querySelectorAll('[data-k^=ct], [data-k^=cu]')].filter((t) => t.getAttribute('opacity') !== '0').map((t) => t.textContent).join(''));
  expect(clock).toBe('75');
});

/**
 * spark: the scene shows the real run (update8-copy-proposal §3), not four pills and grey bars. Failure modes: a number that
 * drifts from the run's output; the derived quarantine reasons presented as pipeline output ("logged") instead of "why"; an
 * empty or mid-loop frame under reduced motion.
 */
const SPARK_REAL = [
  '1,001',
  'rows in',
  'quarantined',
  'why: null amount 3 · negative amount 1',
  'duplicate dropped',
  '996',
  'reconciled to the cent (24,367,723.47)',
  '9,961 clean',
  '49 quarantined',
  '10 duplicates removed',
  '500 current',
  '25 historical',
  '10/10 days reconciled',
  '26 passed',
];

test('spark: Home and the detail serve the real run, its reasons shown as "why" @d1440', async ({ request }) => {
  for (const url of ['/', '/projects/spark-lakehouse-etl/']) {
    const html = await (await request.get(url)).text();
    const scene = html.split('data-scene="spark"').slice(1).find((h) => !h.startsWith(' data-still'))!;
    const svg = scene.slice(0, scene.indexOf('</div>')).replace(/<[^>]+>/g, '\n');
    for (const s of SPARK_REAL) expect(svg, `${url}: ${s}`).toContain(s);
    expect(svg, `${url}: the reasons are derived, never "logged"`).not.toMatch(/logged/i);
  }
});

test('spark: under reduced motion the scene shows the whole run, every row and the check lit @rm1440', async ({ page }) => {
  await page.goto('/projects/spark-lakehouse-etl/');
  await engineOn(page);
  const svg = page.locator('.scn[data-testid=scene-spark] svg').filter({ visible: true }).first();
  await svg.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  const shown = await svg.evaluate((s) =>
    [...s.querySelectorAll('text')]
      .filter((t) => t.getBoundingClientRect().width > 0 && !t.closest('[opacity="0"]') && t.getAttribute('opacity') !== '0' && !t.getAttribute('clip-path'))
      .map((t) => t.textContent)
      .join('\n'),
  );
  for (const s of SPARK_REAL) expect(shown).toContain(s);
});

/**
 * Experience (U111c): each scene carries the item's own words and figures. Failure modes: a number the copy doesn't print
 * (every number in these scenes must be in experience.ts); the evals case types not framed as Leena's product; a scene
 * missing its required words; backend with no slide.
 */
const EXP_WORDS: Record<string, string[]> = {
  streaming: ['SSE · Redis · WebSockets', 'all at once', 'word by word'],
  voice: ['STT · TTS · streaming', 'all at once', 'word by word'],
  evals: ["In Leena's product", 'happy path', 'edge case', 'negative', 'adversarial', 'each can run up to 10 times'],
  matching: ['Resumes and roles as embeddings', 'ElasticSearch with an HNSW index', "Checked against recruiters' own picks", "85% agreement with recruiters' own picks"],
  backend: ['~40%', 'faster', 'on the key employee-sync endpoints', 'scheduled jobs', 'queue workers', 'Lambda', '~¼', 'less job-server memory', '~15%', "off that service's infra cost"],
};

test('Experience: the scenes carry the items\' own words, and no number the copy does not print @d1440', async ({ request }) => {
  const { experience } = await import('@/content/experience');
  const copy = JSON.stringify(experience);
  const html = await (await request.get('/experience/')).text();
  for (const [id, words] of Object.entries(EXP_WORDS)) {
    const at = html.indexOf(`data-scene="${id}"`);
    expect(at, `${id}: a scene on /experience/`).toBeGreaterThan(-1);
    const svg = html.slice(at, html.indexOf('</div>', at));
    const text = [...svg.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').replace(/&#x27;|&#39;/g, "'")).join('\n');
    for (const w of words) expect(text, `${id}: ${w}`).toContain(w);
    for (const n of text.match(/~?[\d¼½][\d,.]*%?/g) ?? []) expect(copy, `${id}: ${n} is in experience.ts`).toContain(n);
  }
});
