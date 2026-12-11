import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { drive, engineOn, hydrated, press, scrollToBand, sec, settled, stored, touch, watchConsole } from './lib';
import { atRest, expectState } from './scenarios/composer';
import { contactUnit } from '@/content/contact-unit';

/**
 * Asking on Home (§7.11.2, §7.5, §7.8 "ask about this", §7.3): a typed question is answered inline, after the section in
 * view, from the prerendered templates; the agent line's disclosure; × removes the turn; a question no agent owns opens
 * FORM with the question in the message, and that FORM closes after more than 1 H of the visitor's scroll. Release
 * build, real input.
 */

const field = (page: Page) => page.getByTestId('ask-field');
const turns = (page: Page) => page.locator('[data-ask-slot] [data-turn]');

/** Lands on `path`, hydrated and still, with Projects' first panel in the reading band. */
async function atProjects(page: Page, path = '/#projects') {
  await page.goto(path);
  await engineOn(page);
  await hydrated(page);
  await settled(page);
  await scrollToBand(page, page.getByTestId('panel-handoff'));
  await settled(page);
}

/** Types a question into the field and asks it with Enter (the field focused by a real press). */
async function ask(page: Page, q: string) {
  await press(field(page));
  await field(page).fill(q);
  await field(page).press('Enter');
}

/** Waits until the page's glide to the asked question has ended and the composer is at rest. */
async function landed(page: Page) {
  await page.waitForTimeout(700);
  await settled(page);
  await atRest(page);
}

test('a typed question is answered after the section in view, never inside it @d1440 @t390', async ({ page }) => {
  await atProjects(page);
  const q = 'tell me about crewmate';
  await ask(page, q);
  const turn = page.getByTestId('ask-slot-projects').locator('[data-turn]');
  await expect(turn).toHaveCount(1);
  await expect(sec(page, 'projects').locator('[data-turn]'), 'never inside the section').toHaveCount(0);
  await expect(turn.locator('[data-q-text]')).toHaveText(q, { useInnerText: false });
  await expect(turn.locator('[data-q-label]')).toHaveText('you asked');
  await expect(turn.locator('[data-act=remove]')).toBeVisible();
  await expect(turn.locator('[data-agent-text]')).toHaveText('router → projects · crewmate');
  const open = turn.getByRole('link', { name: /Open crewmate ›/ });
  await expect(open).toHaveAttribute('href', '/projects/crewmate/');
  // The answer is written in place: the long answer's words show, with no empty first sentence left over.
  await expect(turn.locator('.msg.tw')).toContainText('Each job is a detached runner process');
  await expect(turn.locator('[data-first]')).toHaveCount(0);
  await landed(page);
  // The page glided so the bubble sits ~120 px under the sticky header.
  const gap = await page.evaluate(() => {
    const b = document.querySelector('[data-ask-slot] [data-q]')!.getBoundingClientRect().top;
    const bar = document.querySelector('[data-testid=secbar]')!.getBoundingClientRect();
    const top = matchMedia('(max-width: 860px)').matches ? 56 : 0;
    return b - Math.max(top, bar.bottom);
  });
  expect(gap).toBeGreaterThan(100);
  expect(gap).toBeLessThan(140);
  // Announced once through the trace.
  await expect(page.getByTestId('trace')).toHaveText('› last: projects · crewmate');
});

test('the disclosure opens by click, tap and Enter and shows the top three scores @d1440 @t390', async ({ page }) => {
  await atProjects(page);
  await ask(page, 'tell me about crewmate');
  const turn = turns(page).first();
  await landed(page);
  const details = turn.locator('details.agent');
  const summary = details.locator('summary');
  await expect(details).not.toHaveAttribute('open');
  await press(summary);
  await expect(details).toHaveAttribute('open', '');
  await expect(details.locator('[data-why]')).toContainText('names crewmate → projects · crewmate');
  await expect(details.locator('[data-why] li')).toHaveCount(3);
  await expect(details.locator('[data-why] li').first()).toContainText('projects');
  await expect(details.locator('[data-why] li').first()).toContainText(/\d\.\d\d/);
  // Its glyphs are cloned from an authored line (batch F item 2 made those plain lines): the router's and crewmate's agent's.
  await expect(details.locator('[data-glyph] svg.gr')).toHaveCount(1);
  await expect(details.locator('[data-glyph] svg:not(.gr)')).toHaveCount(1);
  await press(summary);
  await expect(details).not.toHaveAttribute('open');
  if (!touch()) {
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(details).toHaveAttribute('open', '');
  }
});

// Batch F item 2 (owner option a, Dec 6): an authored Home section's router line is a plain line: no caret, nothing to
// open (its body only repeated "router → <agent>"), not focusable, not a disclosure; a press changes nothing.
test('an authored section\'s router line is a plain line: no disclosure, no caret, not focusable @d1440 @t390', async ({ page }) => {
  await atProjects(page);
  const line = page.locator('[data-testid=transcript] [data-u=agent][data-agent=projects]').first();
  await expect(line).toBeVisible();
  const shape = () =>
    line.evaluate((el) => ({
      tag: el.tagName.toLowerCase(),
      parts: el.querySelectorAll('details, summary, .car, .rm').length,
      focusable: [el, ...el.querySelectorAll('*')].filter((n) => (n as HTMLElement).tabIndex >= 0 || n.matches('a[href], button, summary'))
        .length,
      expanded: el.querySelector('[aria-expanded]') !== null || el.hasAttribute('open'),
      text: (el as HTMLElement).innerText.trim(),
    }));
  const before = await shape();
  expect(before).toEqual({ tag: 'p', parts: 0, focusable: 0, expanded: false, text: 'router → projects' });
  await press(line);
  expect(await shape(), 'a press opens nothing').toEqual(before);
});

// Batch F item 6 (owner, Dec 6): the personal answers (why-leena, drive) show no trace line: the composer's trace never
// reads "› last: aashish · why-leena" (an internal key as text) and keeps no earlier answer's "› last:" either. Every
// other answer keeps its trace.
test('a personal answer shows no "› last:" trace; an ordinary answer keeps its trace @d1440 @t390', async ({ page }) => {
  await atProjects(page);
  const tr = page.getByTestId('trace');
  await ask(page, 'tell me about crewmate');
  await landed(page);
  await expect(tr).toHaveText('› last: projects · crewmate');
  for (const [q, key] of [
    ['why leena', 'why-leena'],
    ['what drives you', 'drive'],
  ] as const) {
    await ask(page, q);
    await expect(page.locator(`[data-ask-slot] [data-turn]`).last()).toBeVisible();
    await landed(page);
    await page.waitForTimeout(800);
    const text = (await tr.textContent()) ?? '';
    expect(text, `${q}: no "› last:" trace`).not.toContain('› last:');
    expect(text, `${q}: no key as text`).not.toContain(key);
  }
});

// bffix item 1 (rbatchf I1, owner ruling): a personal answer's trace stays idle, so its completion is said through the
// polite region instead, in the answer's own agent line ("router → aashish"), and the trace's swap back to the idle cue
// is not announced (the trace is not a live region while it is written: the observer records aria-live at each change).
test('a personal answer is announced as its agent line, never as the idle cue @d1440 @t390', async ({ page }) => {
  await atProjects(page);
  await page.evaluate(() => {
    const w = window as unknown as { __live: { trace: [string, string | null][]; said: string[] } };
    w.__live = { trace: [], said: [] };
    const tr = document.querySelector('[data-testid=trace]')!;
    const an = document.querySelector('[data-testid=announce]')!;
    new MutationObserver(() => w.__live.trace.push([tr.textContent ?? '', tr.getAttribute('aria-live')])).observe(tr, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    new MutationObserver(() => an.textContent && w.__live.said.push(an.textContent)).observe(an, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  const live = () =>
    page.evaluate(() => (window as unknown as { __live: { trace: [string, string | null][]; said: string[] } }).__live);
  await ask(page, 'tell me about crewmate');
  await landed(page);
  await expect(page.getByTestId('trace')).toHaveText('› last: projects · crewmate');
  // Scenario A (the trace showed an answer's "› last:"), then B (the trace already idle).
  for (const q of ['why leena', 'what drives you']) {
    const before = (await live()).said.length;
    await ask(page, q);
    await landed(page);
    await expect.poll(async () => (await live()).said.slice(before), `${q}: announced once, as its agent line`).toEqual(['router → aashish']);
  }
  const idle: string[] = [contactUnit.trace.firstIdle, contactUnit.trace.nextIdle];
  const heard = (await live()).trace.filter(([t, mode]) => mode !== 'off' && idle.includes(t));
  expect(heard.map(([t]) => t), 'the idle cue is never announced as an answer landing').toEqual([]);
  await expect(page.getByTestId('trace'), 'the trace is a live region again').toHaveAttribute('aria-live', 'polite');
});

// bffix item 9 (owner, Dec 6): the internal keys 'why-leena' and 'drive' never show as text: not in the turn (its agent
// line, its disclosure, any accessible name), not in the trace or the polite region, on Home or after a carried ask.
// A key is matched as a whole token: "why-leena" (hyphenated, never prose) and the word "drive" alone, so the visitor's
// own "what drives you" in the bubble is not a match (no answer's prose uses the bare word "drive").
const KEY_TOKEN = /\bwhy-leena\b|\bdrive\b/i;
async function keyFree(page: Page, q: string) {
  const turn = page.locator('[data-ask-slot] [data-turn]').last();
  await expect(turn.locator('[data-q-text]')).toHaveText(q, { useInnerText: false });
  const seen = await turn.evaluate((el) => {
    const attrs = [el, ...el.querySelectorAll('*')].flatMap((n) =>
      ['aria-label', 'aria-description', 'title', 'alt'].map((a) => n.getAttribute(a) ?? '').filter(Boolean),
    );
    return {
      text: el.textContent ?? '',
      attrs,
      live: [document.querySelector('[data-testid=trace]')?.textContent ?? '', document.querySelector('[data-testid=announce]')?.textContent ?? ''],
      lead: el.querySelector('[data-why] .why')?.textContent ?? null,
      scores: el.querySelectorAll('[data-why] .scores li').length,
    };
  });
  expect(seen.text, `${q}: the turn's text`).not.toMatch(KEY_TOKEN);
  expect(seen.attrs.filter((a) => KEY_TOKEN.test(a)), `${q}: accessible names`).toEqual([]);
  expect(seen.live.filter((a) => KEY_TOKEN.test(a)), `${q}: trace and polite region`).toEqual([]);
  await expect(turn.locator('[data-agent-text]'), `${q}: the agent line`).toHaveText('router → aashish');
  // Owner option c (Dec 6): a personal phrase's line is plain, as an authored section's: no disclosure, no caret, no
  // lead line or scores (it matched by phrase), nothing focusable.
  expect(seen.lead, `${q}: no disclosure lead line`).toBeNull();
  expect(seen.scores, `${q}: no scores`).toBe(0);
  const line = turn.locator('[data-testid=agent-line]');
  expect(
    await line.evaluate((el) => ({
      tag: el.tagName.toLowerCase(),
      parts: el.querySelectorAll('details, summary, .car, .rm').length,
      focusable: [el, ...el.querySelectorAll('*')].filter((n) => (n as HTMLElement).tabIndex >= 0 || n.matches('a[href], button, summary')).length,
    })),
    `${q}: a plain line`,
  ).toEqual({ tag: 'p', parts: 0, focusable: 0 });
}

test('a personal answer never shows its internal key as text, on Home or carried from another page @d1440 @t390', async ({ page }) => {
  await atProjects(page);
  for (const q of ['why leena', 'what drives you']) {
    await ask(page, q);
    await landed(page);
    await keyFree(page, q);
  }
  // Carried: asked on /projects/, answered on Home's About (§4.4) through the pending ask.
  await page.goto('/projects/');
  await engineOn(page);
  await hydrated(page);
  await press(field(page));
  await field(page).fill('why leena');
  await field(page).press('Enter');
  await page.waitForURL(/\/#about$/);
  await engineOn(page);
  await hydrated(page);
  await expect(page.locator('[data-ask-slot] [data-turn]')).toHaveCount(1);
  await landed(page);
  await keyFree(page, 'why leena');
});

test('× removes the question and its answer and returns focus to the field @d1440 @t390', async ({ page }) => {
  await atProjects(page);
  await ask(page, 'how do you test agents?');
  await expect(turns(page)).toHaveCount(1);
  await landed(page);
  const x = turns(page).first().locator('[data-act=remove]');
  await press(x);
  await expect(turns(page)).toHaveCount(0);
  await expect(field(page)).toBeFocused();
  await expect(page.getByTestId('trace')).toHaveText('› removed your question');
  if (!touch()) {
    await ask(page, 'how do you test agents?');
    await landed(page);
    await turns(page).first().locator('[data-act=remove]').focus();
    await page.keyboard.press('Enter');
    await expect(turns(page)).toHaveCount(0);
    await expect(field(page)).toBeFocused();
  }
});

test('a no-owner question opens FORM with the question in the message @d1440', async ({ page }) => {
  await atProjects(page);
  const q = "what's the weather tomorrow?";
  await ask(page, q);
  const turn = turns(page).first();
  await expect(turn.locator('[data-agent-text]')).toHaveText('router · no agent owns this · asking a human');
  await expect(turn.locator('.msg.tw')).toContainText('That one is for me to answer myself.');
  await expectState(page, 'form');
  await expect(page.getByTestId('form-message')).toHaveValue(q);
  await expect(page.getByTestId('trace')).toHaveText('› no agent owns this · asking a human');
  await landed(page);
  await answerClear(page);
});

/** The routed question's turn stays visible above FORM's plate (Task 37's FORM glide, on the turn), its bubble on screen. */
async function answerClear(page: Page) {
  const clear = await page.evaluate(() => {
    const t = document.querySelector('[data-ask-slot] [data-turn]')!.getBoundingClientRect();
    const q = document.querySelector('[data-ask-slot] [data-q]')!.getBoundingClientRect();
    const a = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
    return { bottom: t.bottom, a, top: q.top };
  });
  expect(clear.bottom, 'the answer clears the plate').toBeLessThanOrEqual(clear.a - 8);
  expect(clear.top, 'the question is on screen').toBeGreaterThan(0);
}

/** Asks the weather question in Projects (FORM, routed outside the Contact zone), then types after the pre-fill. */
async function routedForm(page: Page, typed: string | null) {
  await atProjects(page);
  const q = "what's the weather tomorrow?";
  await ask(page, q);
  await expectState(page, 'form');
  await expect(page.getByTestId('form-message')).toHaveValue(q);
  // Focus left the ask field FORM hid, for the first field still to fill.
  await expect(page.getByTestId('form-name')).toBeFocused();
  await landed(page);
  await answerClear(page);
  if (typed !== null) {
    const msg = page.getByTestId('form-message');
    await press(msg);
    // The caret after the pre-fill (no End key: a key the field leaves unused would scroll the page).
    await msg.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(el.value.length, el.value.length));
    await page.keyboard.type(typed);
  }
  return q;
}

/** The visitor's own scroll by `dy` px in steps, then still. */
async function visitorScroll(page: Page, dy: number) {
  const d = drive(page);
  const step = 150;
  for (let left = dy; left > 0; left -= step) {
    await d.scroll(Math.min(step, left));
    await page.waitForTimeout(40);
  }
  await settled(page);
}

type Frame = { y: number; own: number; q: number; board: string | null };

/**
 * The visitor's own scroll from now on: the page's scroll less the page's own (`scrollTo`, a compensation or a glide),
 * so a panel above that closes, which lowers `scrollY` by its height in the same write and moves nothing on screen,
 * isn't counted (U109: at 1440 the board, opened ahead of the routed turn's landing, closes 730 px on the first wheel
 * step). Every frame is kept, with the turn's question top and the board's state.
 */
async function watchVisitor(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __own: number; __frames: Frame[] };
    const q = document.querySelector('[data-ask-slot] [data-q]')!;
    const board = document.querySelector('[data-u=panel][data-art=board]');
    w.__own = 0;
    const own = window.scrollTo.bind(window) as (x: number, y: number) => void;
    window.scrollTo = ((x: number, y: number) => {
      const y0 = scrollY;
      own(x, y);
      w.__own += scrollY - y0;
    }) as typeof window.scrollTo;
    const frame = () => ({ y: scrollY, own: w.__own, q: q.getBoundingClientRect().top, board: board?.getAttribute('data-p') ?? null });
    w.__frames = [frame()];
    const tick = () => {
      w.__frames.push(frame());
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const frames = () => page.evaluate(() => (window as unknown as { __frames: Frame[] }).__frames);
  const f0 = (await frames())[0];
  return {
    moved: async () => {
      const f = (await frames()).at(-1)!;
      return f.y - f0.y - (f.own - f0.own);
    },
    /** The frame the board closes in moves the content under it by the visitor's scroll alone (compensated, R7). */
    boardCloseStill: async () => {
      const fs = await frames();
      const i = fs.findIndex((f, k) => k > 0 && fs[k - 1].board === 'open' && f.board === 'card');
      if (fs[0].board !== 'open') return;
      expect(i, 'the board, open above the turn, closes under the scroll').toBeGreaterThan(0);
      const [a, b] = [fs[i - 1], fs[i]];
      const visitor = b.y - a.y - (b.own - a.own);
      expect(Math.abs(b.q - a.q + visitor), 'the turn under the board moves by the visitor scroll only').toBeLessThanOrEqual(4);
    },
  };
}

test('a routed FORM outside the Contact zone closes after more than 1 H of visitor scroll, keeping typed values @d1440 @t390', async ({
  page,
}) => {
  const q = await routedForm(page, ' hello');
  const H = page.viewportSize()!.height;
  const visitor = await watchVisitor(page);
  await visitorScroll(page, Math.round(0.85 * H));
  expect(await visitor.moved()).toBeGreaterThan(0.75 * H);
  expect(await visitor.moved()).toBeLessThan(H);
  await expectState(page, 'form');
  await visitorScroll(page, Math.round(0.35 * H));
  expect(await visitor.moved()).toBeGreaterThan(H);
  await visitor.boardCloseStill();
  await expect.poll(async () => page.getByTestId('composer').getAttribute('data-state')).toMatch(/^(bar|plate)$/);
  await expect(page.getByTestId('form-message'), 'the typed text is kept').toHaveValue(`${q} hello`);
});

test('a routed FORM clears its untouched pre-fill when it closes by scroll @d1440', async ({ page }) => {
  await routedForm(page, null);
  const H = page.viewportSize()!.height;
  await visitorScroll(page, Math.round(1.25 * H));
  await expect.poll(async () => page.getByTestId('composer').getAttribute('data-state')).toMatch(/^(bar|plate)$/);
  await expect(page.getByTestId('form-message')).toHaveValue('');
});

test("ask about this answers with the item's long answer @d1440", async ({ page }) => {
  await atProjects(page);
  const act = page.getByTestId('panel-handoff').locator('[data-act=ask]');
  await act.scrollIntoViewIfNeeded();
  await act.click();
  await expect(field(page)).toHaveValue('tell me more about Handoff Graph');
  await expect(field(page)).toBeFocused();
  await expect(turns(page), 'a press only pre-fills').toHaveCount(0);
  await field(page).press('Enter');
  const turn = turns(page).first();
  await expect(turn.locator('[data-agent-text]')).toHaveText('router → projects · handoff-graph');
  await expect(turn.locator('.msg.tw')).toContainText('Two agents share one FalkorDB graph.');
  await expect(turn.locator('[data-first]')).toHaveCount(0);
  await turn.locator('summary').click();
  await expect(turn.locator('[data-why]')).toContainText('ask about this → projects · handoff-graph');
});

test('placeholder becomes "Ask a follow-up" after the first question; the note shows once across reloads @d1440', async ({ page }) => {
  await atProjects(page);
  await expect(field(page)).toHaveAttribute('placeholder', 'Ask about my work');
  await expect(page.getByTestId('trace')).toHaveText('› routing runs in your browser · nothing is generated');
  await ask(page, 'tell me about crewmate');
  await expect(field(page)).toHaveAttribute('placeholder', 'Ask a follow-up');
  expect(await stored(page, 'v3.seenNote')).toBe('1');
  // A new page view starts with no question on it (the mockup's `asked`), but the first-visit note never comes back.
  await page.reload();
  await engineOn(page);
  await hydrated(page);
  await expect(field(page)).toHaveAttribute('placeholder', 'Ask about my work');
  await expect(page.getByTestId('trace')).toHaveText("› ask about my projects, my work or what I've written");
});

test('odd questions: blank asks nothing, long wraps, markup stays text @d1440 @t390', async ({ page }) => {
  await atProjects(page);
  await press(field(page));
  await field(page).fill('   ');
  await field(page).press('Enter');
  await page.waitForTimeout(300);
  await expect(turns(page)).toHaveCount(0);
  // The field holds at most 160 characters (maxLength): one unbroken run of them still wraps inside the column.
  const long = 'x'.repeat(2000);
  await field(page).fill(long);
  const held = await field(page).inputValue();
  expect(held.length).toBeLessThanOrEqual(160);
  await field(page).press('Enter');
  await expect(turns(page)).toHaveCount(1);
  await landed(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const bubble = (await turns(page).first().locator('[data-q]').boundingBox())!;
  expect(bubble.x + bubble.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  // No agent owns a run of x's: FORM opened with it. "Close form" gives the ask field back.
  await expectState(page, 'form');
  await press(page.getByTestId('minimise'));
  await expectState(page, 'plate');
  const markup = '<img src=x onerror=window.__x=1>';
  await ask(page, markup);
  await expect(turns(page)).toHaveCount(2);
  await expect(turns(page).nth(1).locator('[data-q-text]')).toHaveText(markup, { useInnerText: false });
  await expect(page.locator('[data-ask-slot] img')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { __x?: number }).__x)).toBeUndefined();
});

// Batch F item 3 (owner, Dec 6): "can I hire you?" is no longer a starter; each of the three gets its answer. Item 8:
// SUGGEST offers the starters the row shows (two at 1440); the third is asked by typing.
test('each starter, sent, gets its answer @d1440', async ({ page }) => {
  await atProjects(page);
  const want: [string, RegExp][] = [
    ['what did you build at Leena?', /^router → experience( · [a-z0-9-]+)?$/],
    ['how do you test agents?', /^router → experience · evals$/],
    ['tell me about crewmate', /^router → projects · crewmate$/],
  ];
  // SUGGEST is PLATE's key: the ASK knob opens PLATE first.
  await page.getByTestId('knob').click();
  await expectState(page, 'plate');
  const shown = await page.locator('[data-testid=composer] [data-starter]:not([hidden])').count();
  expect(shown, 'two starters show at 1440').toBe(2);
  for (const [i, [q, agent]] of want.entries()) {
    if (i < shown) {
      await page.getByTestId('key-left').click();
      await expect(field(page)).toHaveValue(q);
    } else await field(page).fill(q);
    await page.getByTestId('knob').click();
    const turn = turns(page).nth(i);
    await expect(turn.locator('[data-q-text]')).toHaveText(q);
    await expect(turn.locator('[data-agent-text]')).toHaveText(agent);
    await landed(page);
  }
  // None is the human hand-off: the plate stays, no FORM.
  await expectState(page, 'plate');
});

test('a question asked from About never opens the Contact zone over its answer @d1440', async ({ page }) => {
  await page.goto('/#about');
  await engineOn(page);
  await hydrated(page);
  await settled(page);
  await ask(page, 'tell me about crewmate');
  await expect(page.getByTestId('ask-slot-about').locator('[data-turn]')).toHaveCount(1);
  await landed(page);
  await page.waitForTimeout(400);
  await expect(page.getByTestId('composer')).not.toHaveAttribute('data-state', 'form');
});

test('Open <name> › goes to the item\'s page: click, tap, Enter @d1440 @t390', async ({ page }) => {
  await atProjects(page);
  await ask(page, 'tell me about crewmate');
  await landed(page);
  const open = turns(page).first().getByRole('link', { name: /Open crewmate ›/ });
  await press(open);
  await page.waitForURL('**/projects/crewmate/');
  if (!touch()) {
    await page.goBack();
    await atProjects(page);
    await ask(page, 'tell me about crewmate');
    await landed(page);
    await turns(page).first().getByRole('link', { name: /Open crewmate ›/ }).focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/projects/crewmate/');
  }
});

test('ask about this still answers when the router chunk fails @d1440', async ({ page }) => {
  // A real fault: the router 404s (the soft-failure path writes the page); "ask about this" needs no router (ABOUT_THIS).
  const errors = watchConsole(page, { allow: [/router\.[A-Z0-9]+\.js/, /Failed to fetch dynamically imported module/, /404/] });
  await page.route('**/_v3/router.*.js', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await atProjects(page);
  const act = page.getByTestId('panel-handoff').locator('[data-act=ask]');
  await act.scrollIntoViewIfNeeded();
  await act.click();
  await expect(field(page)).toHaveValue('tell me more about Handoff Graph');
  await page.waitForSelector('html[data-written=all]', { state: 'attached' });
  // The restore re-lays the page out (and may take focus from the composer): ask once it is still, from the field.
  await settled(page);
  await field(page).focus();
  await expect(field(page)).toBeFocused();
  await field(page).press('Enter');
  const turn = turns(page).first();
  await expect(turn.locator('[data-agent-text]')).toHaveText('router → projects · handoff-graph');
  await expect(turn.locator('.msg.tw')).toContainText('Two agents share one FalkorDB graph.');
  await expect(page.getByTestId('trace')).toHaveText('› last: projects · Handoff Graph');
  expect(errors()).toEqual([]);
});

test('reduced motion: the turn is written at once, its line final, no flight @rm1440', async ({ page }) => {
  await page.goto('/#projects');
  await engineOn(page);
  await hydrated(page);
  await settled(page);
  await ask(page, 'tell me about crewmate');
  const turn = turns(page).first();
  await expect(turn).toHaveCount(1);
  await expect(turn.locator('details.agent')).not.toHaveAttribute('data-phase');
  await expect(turn.locator('[data-q]')).not.toHaveAttribute('data-b-fly');
  await expect(page.getByTestId('trace')).toHaveText('› last: projects · crewmate');
  await settled(page);
  const top = await turn.locator('[data-q]').evaluate((el) => el.getBoundingClientRect().top);
  expect(top, 'the page is at the bubble').toBeGreaterThan(100);
  expect(top).toBeLessThan(200);
});

// CP9 I4: on Home an ask while a board detail is open closes the detail first (as §4.4 does on /projects/), then answers.
test('an ask while a board detail is open on Home closes the detail first, then answers @d1440', async ({ page }) => {
  await page.goto('/#projects');
  await engineOn(page);
  await hydrated(page);
  const panel = page.getByTestId('panel-board');
  for (let k = 0; k < 3; k++) {
    await scrollToBand(page, panel);
    if ((await panel.getAttribute('data-p')) === 'open') break;
    await page.waitForTimeout(1500);
  }
  await page.getByTestId('board-card-crewmate').click();
  await expect(page.getByTestId('detail-layer')).toHaveAttribute('data-layer', /\d/);
  await ask(page, 'tell me about crewmate');
  await expect(page.getByTestId('detail-layer')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-detail'))).toBeNull();
  await expect(turns(page)).toHaveCount(1);
  await expect(turns(page).locator('[data-q-text]')).toHaveText('tell me about crewmate', { useInnerText: false });
  // Focus stays in the ask field (never left on the board card the close would return it to, off screen after the
  // glide), through Next's traverse commit and the history adapter's focus guard.
  await expect(field(page)).toBeFocused();
  await page.waitForTimeout(1200);
  await expect(field(page)).toBeFocused();
});

test('after a no-owner question near a section rule, FORM holds the next beat: nothing plays under the plate (U24) @d1440', async ({ page }) => {
  // U24: asked at the board, the human answer opened FORM and Experience's beat then started below it, its question
  // and heading streaming under FORM's top edge (§7.11.2 human: "nothing is covered by the plate").
  await page.goto('/#projects');
  await engineOn(page);
  await hydrated(page);
  await settled(page);
  // Experience's rule 60 px under the plate's top, its beat unplayed (a beat starts as its rule passes the plate's top).
  // Placed directly: where the board's panel settles in the band moves with the panels' open timing.
  for (let i = 0; i < 4; i++) {
    const off = await page.evaluate(() => {
      const a = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
      return document.querySelector('[data-sec=experience]')!.getBoundingClientRect().top - (a + 60);
    });
    if (Math.abs(off) < 4) break;
    await page.evaluate((d) => scrollBy(0, d), Math.round(off));
    await page.waitForTimeout(900);
  }
  await settled(page);
  const exp = sec(page, 'experience');
  await expect(exp, "Experience's beat before the question").toHaveAttribute('data-beat', 'idle');
  await ask(page, 'what is your favourite pizza?');
  await expectState(page, 'form');
  const seen: string[] = [];
  for (let i = 0; i < 15; i++) {
    const b = await exp.getAttribute('data-beat');
    if (b && b !== 'idle') seen.push(`${i * 200} ms: ${b}`);
    await page.waitForTimeout(200);
  }
  await expectState(page, 'form');
  expect(seen, "Experience's beat while FORM is open").toEqual([]);
});

// Go-live item 1 (owner): a deflected question (the availability rule) folds out to its no-owner line alone: no topic
// scores, so the fold-out hints at nothing the question was near. It still opens (the human path keeps its disclosure).
test('a deflected question\'s fold-out names no route and shows no scores @d1440', async ({ page }) => {
  await atProjects(page);
  await ask(page, 'are you looking for a new job?');
  const turn = page.locator('[data-ask-slot] [data-turn]').last();
  const summary = turn.locator('details.agent summary');
  await expect(summary).toBeVisible();
  await summary.click();
  const why = turn.locator('[data-why]');
  await expect(why.locator('.why')).toHaveText('router · no agent owns this · asking a human');
  await expect(why.locator('.scores li')).toHaveCount(0);
  expect(await why.innerText(), 'no agent or topic named in the fold-out').not.toMatch(/projects|experience|writing|leads by|names /);
});
