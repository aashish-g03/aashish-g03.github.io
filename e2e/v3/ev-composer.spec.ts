import type { Locator, Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { REF, delayRoute, drive, engineOn, hydrated, needRef, press, settled, stored, touch } from './lib';
import { atRest, controlsOn, expectState, land } from './scenarios/composer';
import { capture, decode, luma } from './pixels';
import { site } from '@/content/site';

/**
 * The composer's controls (§7.6.2, §7.6.3, §7.5's first-visit note, §3.3): the knob, SUGGEST/TOPIC, EMAIL, "–"/"Close
 * form", "Write a message" and the BAR's screen, by click (d1440), tap (t390) and keyboard (Space and Enter, d1440).
 */

const cu = site.contactUnit;

/** The input rows of "Every user event stays tested". */
const VIAS = ['click', 'tap', 'Space', 'Enter'] as const;
type Via = (typeof VIAS)[number];
const skipVia = (via: Via) => {
  test.skip(via !== 'tap' && touch(), `${via} is a d1440 row`);
  test.skip(via === 'tap' && !touch(), 'tap is the touch row (t390)');
};

async function act(page: Page, l: Locator, via: Via) {
  if (via === 'click') return l.click();
  if (via === 'tap') return l.tap();
  await l.focus();
  await page.keyboard.press(via === 'Space' ? ' ' : 'Enter');
}

/** Opens the plate with a real press on the knob (BAR → PLATE stored). */
async function openPlate(page: Page) {
  await press(page.getByTestId('knob'));
  await expectState(page, 'plate');
  // The knob moves focus to the field on the next frame: wait for it, so a later focus() isn't taken back.
  await expect.poll(() => focused(page)).toBe('ask-field');
}

const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? null);
/** How many starter keys PLATE's row shows (batch F item 8: the engine hides the ones that don't fit whole). */
const shownStarters = (page: Page) => page.locator('[data-testid=composer] [data-starter]:not([hidden])').count();
const trace = (page: Page) => page.getByTestId('trace');
/** The header's visible text: every topic is rendered, one shows (innerText skips the hidden ones). */
const header = (page: Page) => page.locator('[data-topic-header]').evaluate((el) => (el as HTMLElement).innerText.trim());
/**
 * The topic the header shows, as "about · <topic>": the narrow FORM's text, or on the wide FORM (desktop) the topic key
 * that reads pressed after "about" (ask bar A item 6: the topics are keys there, the text line hidden).
 */
const topicShown = (page: Page) =>
  touch()
    ? header(page)
    : page.locator('[data-topic-key][aria-pressed=true]').evaluate((el) => `about · ${(el as HTMLElement).innerText.trim()}`);

// Batch E item 3a (WCAG 2.5.3, label in name): the knob's accessible name holds the word it shows in each state: ASK in
// BAR and PLATE, SEND in FORM.
test('the knob\'s accessible name contains its visible label in BAR, PLATE and FORM @d1440 @t390', async ({ page }) => {
  const knob = page.getByTestId('knob');
  const check = async (state: 'bar' | 'plate' | 'form') => {
    await expectState(page, state);
    const shown = (await knob.evaluate((el) => (el as HTMLElement).innerText)).trim();
    const name = (await knob.getAttribute('aria-label')) ?? '';
    expect(shown, `${state}: a visible label`).toMatch(/^(ASK|SEND)$/);
    expect(name.toLowerCase(), `${state}: "${name}" holds "${shown}"`).toContain(shown.toLowerCase());
  };
  await land(page);
  await check('bar');
  await openPlate(page);
  await check('plate');
  await page.goto('/contact/');
  await engineOn(page);
  await check('form');
});

for (const via of VIAS) {
  test(`knob in BAR (${via}) opens PLATE and stores it @d1440 @t390`, async ({ page }) => {
    skipVia(via);
    await land(page);
    await expectState(page, 'bar');
    const knob = page.getByTestId('knob');
    await expect(knob).toHaveAttribute('aria-label', cu.aria.ask);
    await act(page, knob, via);
    await expectState(page, 'plate');
    expect(await stored(page, 'v3.plate')).toBe('plate');
    await expect(knob).toHaveAttribute('aria-label', cu.aria.askPlate);
    await expect.poll(() => focused(page)).toBe('ask-field');
  });

  test(`SUGGEST (${via}) puts starter 1 in the field; again → the next shown; trace "› starter k of N · press ASK", N the keys shown @d1440 @t390`, async ({
    page,
  }) => {
    skipVia(via);
    await land(page);
    await openPlate(page);
    const key = page.getByTestId('key-left');
    await expect(key).toHaveAttribute('aria-label', cu.aria.suggest);
    await expect(key).toHaveText(cu.legends.suggest, { useInnerText: true });
    // SUGGEST cycles the starters the row shows (batch F item 8: two from 768 px up, one on phones).
    const n = await shownStarters(page);
    await act(page, key, via);
    await expect(page.getByTestId('ask-field')).toHaveValue(cu.starters[0]);
    await expect(trace(page)).toHaveText(cu.trace.starter(1, n));
    await act(page, key, via);
    await expect(page.getByTestId('ask-field')).toHaveValue(cu.starters[1 % n]);
    await expect(trace(page)).toHaveText(cu.trace.starter((1 % n) + 1, n));
    // A filled field arms the knob; the starter is a draft, so the plate stays.
    await expect(page.getByTestId('knob')).toHaveAttribute('data-armed', '');
    await expectState(page, 'plate');
  });

  test(`EMAIL (${via}) copies the address; trace "› aashishg2003@gmail.com copied" @d1440 @t390`, async ({ page, context, sends }) => {
    skipVia(via);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await land(page);
    await openPlate(page);
    await act(page, page.getByTestId('key-email'), via);
    await expect(trace(page)).toHaveText(cu.trace.copied(site.email));
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(site.email);
    expect(await sends.mailtos()).toEqual([]);
  });

  test(`"–" (${via}) in PLATE → BAR, field blurred @d1440 @t390`, async ({ page }) => {
    skipVia(via);
    await land(page);
    await openPlate(page);
    const min = page.getByTestId('minimise');
    await expect(min).toHaveAttribute('aria-label', cu.aria.minimise);
    await act(page, min, via);
    await expectState(page, 'bar');
    expect(await stored(page, 'v3.plate')).toBe('bar');
    // The field is blurred, and focus goes to the knob, never to a control BAR hides.
    await expect.poll(() => focused(page)).toBe('knob');
  });

  // Batch F item 4 (owner, Dec 6): "a role" is no longer a topic; TOPIC cycles three.
  test(`TOPIC in FORM (${via}) cycles building agents → one of the projects → something else → building agents @d1440 @t390`, async ({
    page,
  }) => {
    skipVia(via);
    await page.goto('/contact/');
    await engineOn(page);
    await expectState(page, 'form');
    const key = page.getByTestId('key-left');
    await expect(key).toHaveText(cu.legends.topic, { useInnerText: true });
    await expect(key).toHaveAttribute('aria-label', cu.aria.topic(cu.topics[0]));
    expect(await topicShown(page)).toBe(`about · ${cu.topics[0]}`);
    for (const t of ['one of the projects', 'something else', 'building agents']) {
      await act(page, key, via);
      await expect.poll(() => topicShown(page)).toBe(`about · ${t}`);
      await expect(key).toHaveAttribute('aria-label', cu.aria.topic(t));
    }
    await expectState(page, 'form');
  });

  test(`"Close form" (${via}) on /contact/ → PLATE; "Write a message" → FORM @d1440 @t390`, async ({ page }) => {
    skipVia(via);
    await page.goto('/contact/');
    await engineOn(page);
    await expectState(page, 'form');
    const min = page.getByTestId('minimise');
    await expect(min).toHaveAttribute('aria-label', cu.aria.closeForm);
    await page.getByTestId('form-name').fill('Ada');
    await act(page, min, via);
    await expectState(page, 'plate');
    await expect(min).toHaveAttribute('aria-label', cu.aria.minimise);
    await expect(trace(page)).toHaveText(cu.trace.formClosed);
    await expect.poll(() => focused(page)).toBe('ask-field');
    await act(page, page.getByRole('button', { name: cu.writeMessage, exact: true }), via);
    await expectState(page, 'form');
    // The typed values are kept, and focus goes to the first field that needs work.
    await expect(page.getByTestId('form-name')).toHaveValue('Ada');
    await expect.poll(() => focused(page)).toBe('form-message');
  });
}

for (const via of ['click', 'tap'] as const)
  test(`EMAIL with the clipboard refused (${via}) shows the address and opens mailto (recorded by the guard) @d1440 @t390`, async ({
    page,
    sends,
  }) => {
    skipVia(via);
    // A real fault: the browser refuses the write.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: () => Promise.reject(new DOMException('refused', 'NotAllowedError')) },
      });
    });
    await land(page);
    await openPlate(page);
    await act(page, page.getByTestId('key-email'), via);
    await expect(trace(page)).toHaveText(cu.trace.address(site.email));
    await expect.poll(() => sends.mailtos()).toEqual([`mailto:${site.email}`]);
  });

for (const via of ['click', 'tap'] as const)
  test(`a click or tap on the BAR screen opens PLATE (${via}) @d1440 @t390`, async ({ page }) => {
    skipVia(via);
    await land(page);
    await expectState(page, 'bar');
    await act(page, page.locator('[data-testid=composer] .scr'), via);
    await expectState(page, 'plate');
    // Transient: nothing stored.
    expect(await stored(page, 'v3.plate')).toBeNull();
  });

/** True when every probe point in a 44×44 box centred on the knob hits the knob (or its own children). */
const knobHit = (page: Page) =>
  page.getByTestId('knob').evaluate((k) => {
    const r = k.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const misses: string[] = [];
    for (const dx of [-21.9, 0, 21.9])
      for (const dy of [-21.9, 0, 21.9]) {
        const el = document.elementFromPoint(cx + dx, cy + dy);
        if (!el || !k.contains(el)) misses.push(`${dx},${dy}→${el?.className || el?.tagName}`);
      }
    return misses;
  });

test("the knob's hit area is ≥ 44×44 in BAR, PLATE and FORM @d1440 @t390", async ({ page }) => {
  await land(page);
  await expectState(page, 'bar');
  expect(await knobHit(page), 'BAR').toEqual([]);
  await openPlate(page);
  await atRest(page);
  expect(await knobHit(page), 'PLATE').toEqual([]);
  await page.goto('/contact/');
  await engineOn(page);
  await expectState(page, 'form');
  expect(await knobHit(page), 'FORM').toEqual([]);
});

// Ask bar A item 3 (owner, research 2 A): the knob says ASK whenever it asks (BAR and PLATE) and SEND only in FORM; a
// valid field or form arms it with a 1 px accent ring round the knob (its well's edge), in 140 ms.
test('the knob reads ASK in BAR and PLATE, SEND in FORM, and arms with an accent ring when valid @d1440 @t390', async ({ page }) => {
  const knob = page.getByTestId('knob');
  const legend = () => knob.evaluate((el) => (el as HTMLElement).innerText.trim());
  const ring = () => knob.evaluate((el) => getComputedStyle(el.parentElement!).borderTopColor);
  const ACCENT = 'rgb(31, 69, 230)';
  await land(page);
  await expectState(page, 'bar');
  expect(await legend()).toBe(cu.legends.ask);
  await openPlate(page);
  await atRest(page);
  expect(await legend(), 'PLATE asks').toBe(cu.legends.ask);
  expect(await ring(), 'not armed: no ring').not.toBe(ACCENT);
  await page.getByTestId('ask-field').pressSequentially('hi');
  await expect(knob).toHaveAttribute('data-armed', '');
  await expect.poll(ring, { timeout: 1000 }).toBe(ACCENT);
  await page.goto('/contact/');
  await engineOn(page);
  await hydrated(page);
  await expectState(page, 'form');
  await atRest(page);
  expect(await legend(), 'FORM sends').toBe(cu.legends.send);
  expect(await ring()).not.toBe(ACCENT);
});

// Ask bar A item 5 (owner, research 2 A): with the plate open and the field empty, the starters show as keys; a
// press fills the field and arms the knob, and asks nothing. Phones: one row of 44 px keys, whole keys only and nothing
// to scroll (batch F item 8). The plate keeps its height whether they show or not.
test('PLATE with an empty field shows the starters as keys; a press fills and arms, never asks @d1440 @t390', async ({ page }) => {
  await land(page);
  await openPlate(page);
  await atRest(page);
  const keys = page.locator('[data-testid=composer] [data-starter]:not([hidden])');
  const n = await keys.count();
  expect(n, 'at least one starter shows').toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    await expect(keys.nth(i)).toBeVisible();
    await expect(keys.nth(i)).toHaveText(cu.starters[i]);
  }
  // The key this test presses: the second where two show, else the first.
  const at = Math.min(1, n - 1);
  const plateH = () => page.getByTestId('plate-anchor').evaluate((el) => (el as HTMLElement).offsetHeight);
  const h0 = await plateH();
  const boxes = await keys.evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => ({ top: r.top, h: r.height })));
  expect(new Set(boxes.map((b) => Math.round(b.top))).size, 'one row').toBe(1);
  if (touch()) for (const b of boxes) expect(b.h, 'a 44 px key').toBeGreaterThanOrEqual(44);
  await press(keys.nth(at));
  await expect(page.getByTestId('ask-field')).toHaveValue(cu.starters[at]);
  await expect(page.getByTestId('knob')).toHaveAttribute('data-armed', '');
  await expect(keys.nth(at)).toHaveAttribute('aria-pressed', 'true');
  if (at) await expect(keys.nth(0)).toHaveAttribute('aria-pressed', 'false');
  // Batch F item 9 (owner, Dec 6): a touch press leaves the field unfocused (no on-screen keyboard), so its trace says
  // press ASK, not Enter.
  await expect(trace(page)).toHaveText(touch() ? cu.trace.starter(at + 1, n) : cu.trace.filled);
  await expectState(page, 'plate');
  // Nothing asked: an ask clears the field.
  await page.waitForTimeout(400);
  await expect(page.getByTestId('ask-field'), 'nothing asked').toHaveValue(cu.starters[at]);
  if (touch()) {
    expect(await focused(page), 'a tap leaves the field unfocused').not.toBe('ask-field');
  } else {
    // Batch E item 4 (raskbar I-1): the press moves focus to the field, its caret at the end, so the trace's "Enter to ask"
    // is true (Enter on the key pressed it again).
    await expect.poll(() => focused(page), 'focus moves to the field').toBe('ask-field');
    expect(await page.getByTestId('ask-field').evaluate((el) => [(el as HTMLInputElement).selectionStart, (el as HTMLInputElement).selectionEnd]), 'the caret at the end').toEqual([
      cu.starters[at].length,
      cu.starters[at].length,
    ]);
  }
  // A question of the visitor's own hides them; an empty field brings them back. The plate's height never moves.
  await page.getByTestId('ask-field').fill('where do you work?');
  await expect(keys.first()).toBeHidden();
  expect(await plateH()).toBe(h0);
  await page.getByTestId('ask-field').fill('');
  await expect(keys.first()).toBeVisible();
  expect(await plateH()).toBe(h0);
});

// Batch E item 4 (raskbar I-1): a keyboard press on a starter key, then Enter, asks it (the trace says "Enter to ask").
test('a starter key pressed with the keyboard, then Enter, asks it @d1440', async ({ page }) => {
  await land(page);
  await openPlate(page);
  await atRest(page);
  const key = page.locator('[data-testid=composer] [data-starter]').nth(1);
  await key.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ask-field')).toHaveValue(cu.starters[1]);
  await expect(trace(page)).toHaveText(cu.trace.filled);
  await expect.poll(() => focused(page)).toBe('ask-field');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ask-field'), 'asked: an ask clears the field').toHaveValue('');
});

// Batch F item 9 (owner, Dec 6): on a phone a starter tap fills the field without focusing it (no on-screen keyboard),
// and ASK asks it.
test('a starter key tapped on a phone fills the field unfocused; ASK asks it @t390 @wk390', async ({ page }) => {
  await land(page);
  await openPlate(page);
  await atRest(page);
  await press(page.locator('[data-testid=composer] [data-starter]:not([hidden])').first());
  await expect(page.getByTestId('ask-field')).toHaveValue(cu.starters[0]);
  expect(await focused(page), 'the field stays unfocused').not.toBe('ask-field');
  // A confirmation (SUGGEST's) fades after 2.4 s to the idle trace: with the field unfocused it says press ASK, not Enter.
  await press(page.getByTestId('key-left'));
  await page.waitForTimeout(3000);
  await expect(trace(page)).toHaveText(cu.trace.starter(1, await shownStarters(page)));
  expect(await focused(page), 'still unfocused').not.toBe('ask-field');
  await press(page.getByTestId('knob'));
  await expect(page.getByTestId('ask-field'), 'asked: an ask clears the field').toHaveValue('');
});

// Batch E item 4 (raskbar I-2): with a coarse pointer on a wide plate (a tablet), the 32 px starter keys and the 26 px
// topic keys keep their look and get a 44 px hit area.
test('coarse pointer on a wide plate: the starter and topic keys hit 44 px tall @t768', async ({ page }) => {
  const hit = (sel: string) =>
    page.locator(sel).evaluateAll((els) =>
      els
        // Keys the row shows (batch F items 5 and 8: every shown key is whole).
        .filter((el) => el.checkVisibility({ visibilityProperty: true }))
        .map((el) => {
          const r = el.getBoundingClientRect();
          const x = r.left + Math.min(12, r.width / 2);
          const own = (y: number) => {
            const t = document.elementFromPoint(x, y);
            return !!t && (t === el || el.contains(t));
          };
          const c = r.top + r.height / 2;
          return { h: Math.round(r.height), up: own(c - 21.5), down: own(c + 21.5) };
        }),
    );
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'a coarse pointer').toBe(true);
  await land(page);
  await openPlate(page);
  await atRest(page);
  const sk = await hit('[data-testid=composer] [data-starter]');
  expect(sk.length, 'starter keys shown').toBeGreaterThan(0);
  for (const k of sk) expect(k, 'a starter key reaches 44 px').toMatchObject({ up: true, down: true });
  await page.goto('/contact/');
  await engineOn(page);
  await hydrated(page);
  await expectState(page, 'form');
  await atRest(page);
  const tk = await hit('[data-testid=composer] [data-topic-key]');
  expect(tk.length, 'the wide FORM shows topic keys at 768').toBeGreaterThan(0);
  for (const k of tk) expect(k, 'a topic key reaches 44 px').toMatchObject({ up: true, down: true });
});

// uiux via coord (batch E item 4): PLATE shows the section once: the rail's label at its end (§7.7), never with the BAR's
// readout beside it, through the morph and at rest.
test('PLATE never shows two section labels at once @d1440', async ({ page }) => {
  await page.goto('/#a-forge');
  await engineOn(page);
  await hydrated(page);
  const both = () =>
    page.evaluate(() => {
      const shown = (el: Element | null) => {
        if (!el) return false;
        const s = getComputedStyle(el);
        if (s.visibility !== 'visible' || s.display === 'none' || el.getBoundingClientRect().width < 2) return false;
        let o = 1;
        for (let e: Element | null = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity;
        return o > 0.3;
      };
      return shown(document.querySelector('.composer .slbl span') ?? document.querySelector('.composer .slbl')) && shown(document.querySelector('[data-testid=strip-label]'));
    });
  await press(page.getByTestId('knob'));
  for (let i = 0; i < 16; i++) {
    expect(await both(), `frame ${i}: two labels`).toBe(false);
    await page.waitForTimeout(40);
  }
  await expectState(page, 'plate');
  await atRest(page);
  expect(await both()).toBe(false);
});

// Ask bar A item 6 (owner, research 2 A): the wide FORM shows its topics as keys after "about" (desktop only); a press
// picks the topic, as TOPIC does, and the two stay in step. The narrow FORM keeps "about · <topic>" as text. Batch F item
// 4 (owner, Dec 6): three topics, "a role" dropped; the send records the topic the keys show.
test('the wide FORM shows the topics as keys after "about", in step with TOPIC; the send records it @d1440 @t390', async ({ page, sends }) => {
  await page.goto('/contact/');
  await engineOn(page);
  await hydrated(page);
  await expectState(page, 'form');
  await atRest(page);
  const keys = page.locator('[data-testid=composer] [data-topic-key]');
  await expect(keys).toHaveCount(3);
  if (touch()) {
    await expect(keys.first()).toBeHidden();
    expect(await header(page)).toBe(`about · ${cu.topics[0]}`);
    return;
  }
  await expect(page.locator('[data-topic-header]')).toBeHidden();
  expect(await keys.allInnerTexts()).toEqual(['building agents', 'one of the projects', 'something else']);
  await expect(keys.nth(0)).toBeVisible();
  await expect(keys.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await keys.nth(2).click();
  await expect(page.getByTestId('composer')).toHaveAttribute('data-topic', '2');
  await expect(keys.nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(keys.nth(0)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('key-left')).toHaveAttribute('aria-label', cu.aria.topic(cu.topics[2]));
  await page.getByTestId('key-left').click();
  await expect(keys.nth(0), 'TOPIC wraps after the last').toHaveAttribute('aria-pressed', 'true');
  await expect(keys.nth(2)).toHaveAttribute('aria-pressed', 'false');
  await keys.nth(2).click();
  await page.getByTestId('form-name').fill('Priya');
  await page.getByTestId('form-email').fill('priya@example.com');
  await page.getByTestId('form-message').fill('A message about the projects.');
  await press(page.getByTestId('knob'));
  await expect.poll(async () => (await sends.requests()).length).toBe(1);
  expect((await sends.requests())[0].topic).toBe('something else');
});

test('placeholder reads "Ask about my work" for a new visitor @d1440 @t390', async ({ page }) => {
  await land(page);
  await expect(page.getByTestId('ask-field')).toHaveAttribute('placeholder', cu.placeholder.first);
});

test('the idle trace is the first-visit note, "Enter to ask" when filled, and the next idle once v3.seenNote is stored @d1440 @t390', async ({
  page,
}) => {
  await land(page);
  await openPlate(page);
  await expect(trace(page)).toHaveText(cu.trace.firstIdle);
  const field = page.getByTestId('ask-field');
  await field.pressSequentially('hi');
  await expect(trace(page)).toHaveText(cu.trace.filled);
  await expect(page.getByTestId('knob')).toHaveAttribute('data-armed', '');
  await field.fill('');
  await field.press('Backspace');
  await expect(trace(page)).toHaveText(cu.trace.firstIdle);
  await expect(page.getByTestId('knob')).not.toHaveAttribute('data-armed', '');
  await page.evaluate(() => localStorage.setItem('v3.seenNote', '1'));
  await page.reload();
  await engineOn(page);
  await expectState(page, 'plate');
  await expect(trace(page)).toHaveText(cu.trace.nextIdle);
});

test('SEND in PLATE with an empty field asks for a question first @d1440 @t390', async ({ page }) => {
  await land(page);
  await openPlate(page);
  await press(page.getByTestId('knob'));
  await expect(trace(page)).toHaveText(cu.trace.typeFirst);
  await expectState(page, 'plate');
});

test('a press on the knob sets --press and releases it (the bound press feel) @d1440', async ({ page }) => {
  await land(page);
  const knob = page.getByTestId('knob');
  const press = () => knob.evaluate((k) => Number((k as HTMLElement).style.getPropertyValue('--press') || 0));
  const box = (await knob.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(press).toBeGreaterThan(0.5);
  await page.mouse.up();
  await expect.poll(press).toBe(0);
});

test("the ask field's focus ring shows on Tab, not on a click @d1440", async ({ page }) => {
  await land(page);
  await openPlate(page);
  const scr = page.locator('[data-testid=composer] .scr');
  const shadow = () => scr.evaluate((el) => getComputedStyle(el).boxShadow);
  const field = page.getByTestId('ask-field');
  await field.click();
  await expect.poll(() => focused(page)).toBe('ask-field');
  const clicked = await shadow();
  // Tab away and back: keyboard focus. Forward first, onto the composer's own next control: Shift+Tab from the field
  // would land on the transcript's last link (Contact's), a focus landing at the page end that opens the zone's FORM.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect.poll(() => focused(page)).toBe('ask-field');
  await expect.poll(shadow).not.toBe(clicked);
  // A pointer press on the field again: the ring goes.
  await field.click();
  await expect.poll(shadow).toBe(clicked);
});

// ---- Task 29 review ----
type Hooks = { onAsk(fn: (q: string, from: DOMRect | null) => void): () => void; composerDispatch(e: object): void };

test('Enter with a question clears the field and disarms the knob before the handler gets it (test build) @d1440 @t390', async ({
  page,
}) => {
  needRef();
  await page.goto(`${REF}/#projects`);
  await engineOn(page);
  await page.evaluate(() => {
    const w = window as unknown as { __v3: Hooks; __asked: { q: string; field: string; armed: boolean; from: boolean }[] };
    w.__asked = [];
    w.__v3.onAsk((q, from) => {
      const f = document.querySelector<HTMLInputElement>('[data-testid=ask-field]')!;
      const armed = document.querySelector('[data-testid=knob]')!.hasAttribute('data-armed');
      w.__asked.push({ q, field: f.value, armed, from: !!from && from.width > 0 });
    });
  });
  const field = page.getByTestId('ask-field');
  await press(field);
  await page.keyboard.type('how do you test agents?');
  await expect(page.getByTestId('knob')).toHaveAttribute('data-armed', '');
  await page.keyboard.press('Enter');
  const asked = await page.evaluate(() => (window as unknown as { __asked: unknown[] }).__asked);
  expect(asked).toEqual([{ q: 'how do you test agents?', field: '', armed: false, from: true }]);
  await expect(field).toHaveValue('');
  await expect(page.getByTestId('knob')).not.toHaveAttribute('data-armed');
});

test("the router's pre-fill of the message arms the knob like typing does (test build) @d1440", async ({ page }) => {
  needRef();
  await page.goto(`${REF}/contact/`);
  await engineOn(page);
  await hydrated(page);
  await page.getByTestId('form-name').click();
  await page.keyboard.type('Priya');
  await page.getByTestId('form-email').click();
  await page.keyboard.type('priya@example.com');
  await expect(page.getByTestId('knob')).not.toHaveAttribute('data-armed');
  await page.evaluate(() =>
    (window as unknown as { __v3: Hooks }).__v3.composerDispatch({ t: 'route-form', q: 'can I hire you for a role?' }),
  );
  await expect(page.getByTestId('form-message')).toHaveValue('can I hire you for a role?');
  await expect(page.getByTestId('knob')).toHaveAttribute('data-armed', '');
});

// Ask bar A item 9 (owner, research 2 A; §7.6.2): a FORM open when the route changes (a project detail opens and its
// path is posted) closes to the stored state, its typed values kept; only /contact/ keeps its own FORM.
test('a FORM open when the route changes closes, its values kept (test build) @d1440', async ({ page }) => {
  needRef();
  await page.goto(`${REF}/#projects`);
  await engineOn(page);
  await hydrated(page);
  await page.locator('[data-testid=board][data-ready="1"]').waitFor({ state: 'attached' });
  const panel = page.getByTestId('panel-board');
  await panel.scrollIntoViewIfNeeded();
  await expect(panel).toHaveAttribute('data-p', 'open');
  await page.evaluate(() => (window as unknown as { __v3: Hooks }).__v3.composerDispatch({ t: 'route-form' }));
  await expectState(page, 'form');
  await page.getByTestId('form-name').fill('Priya');
  await page.getByTestId('board-card-crewmate').click();
  await expect(page.locator('html')).toHaveAttribute('data-detail', 'crewmate');
  await expectState(page, 'bar');
  await expect(page.getByTestId('form-name')).toHaveValue('Priya');
});

test("the topic survives a mount: TOPIC's key reads the root's data-topic @d1440", async ({ page }) => {
  // The root's data-topic outlives a module mount (a re-mount after restore); set it before the engine mounts.
  await delayRoute(page, '**/_v3/engine.*.js', 1500);
  // The engine is a module script, which holds `load`: go only as far as the parsed markup.
  await page.goto('/contact/', { waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-engine'))).toBeNull();
  await page.getByTestId('composer').evaluate((el) => el.setAttribute('data-topic', '2'));
  await engineOn(page);
  const key = page.getByTestId('key-left');
  await expect(key).toHaveAttribute('aria-label', cu.aria.topic(cu.topics[2]));
  await key.click();
  await expect(key).toHaveAttribute('aria-label', cu.aria.topic(cu.topics[(2 + 1) % cu.topics.length]));
});

// bffix item 6 (rbatchf minor 3): a data-topic past the list (batch F item 4 dropped a topic) is corrected on the root
// too, so the header never shows "about · " with nothing after it.
test('a data-topic past the topic list reads as the first topic, on the root and in the header @d1440 @t390', async ({ page }) => {
  await delayRoute(page, '**/_v3/engine.*.js', 1500);
  await page.goto('/contact/', { waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-engine'))).toBeNull();
  await page.getByTestId('composer').evaluate((el, n) => el.setAttribute('data-topic', String(n)), cu.topics.length);
  await engineOn(page);
  await expectState(page, 'form');
  await expect(page.getByTestId('composer')).toHaveAttribute('data-topic', '0');
  expect(await topicShown(page)).toBe(`about · ${cu.topics[0]}`);
  await expect(page.getByTestId('key-left')).toHaveAttribute('aria-label', cu.aria.topic(cu.topics[0]));
});

test('a pinch-zoom does not lift the composer (visualViewport scale > 1) @t390', async ({ page }) => {
  await land(page);
  await controlsOn(page);
  // Registered after the composer's own visualViewport listener, so it runs after the composer has handled the zoom.
  await page.evaluate(() => {
    const w = window as unknown as { __vvResized: number };
    w.__vvResized = 0;
    visualViewport!.addEventListener('resize', () => w.__vvResized++);
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
  await expect.poll(() => page.evaluate(() => visualViewport!.scale)).toBe(2);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __vvResized: number }).__vvResized)).toBeGreaterThan(0);
  expect(await page.getByTestId('composer').evaluate((el) => (el as HTMLElement).style.getPropertyValue('--kb'))).toBe('');
});

// Checkpoint 6, B8: a `--kb` the root carries from an earlier mount is stale; the mount clears it (no keyboard here).
test('a stale --kb on the root is cleared when the composer mounts @d1440 @t390', async ({ page }) => {
  await delayRoute(page, '**/_v3/engine.*.js', 1500);
  await page.goto('/#projects', { waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-engine'))).toBeNull();
  await page.getByTestId('composer').evaluate((el) => (el as HTMLElement).style.setProperty('--kb', '300px'));
  await engineOn(page);
  await expect.poll(() => page.getByTestId('composer').evaluate((el) => (el as HTMLElement).style.getPropertyValue('--kb'))).toBe('');
});

// ---- Task 37: the bar label (§7.7), the FORM glide (§7.6.4) and the Contact zone (§7.6.5) ----

/** The label's text, whether it overflows its slot (a CSS ellipsis), and the composer's state. */
const labelNow = (page: Page) =>
  page.getByTestId('bar-label').evaluate((el) => ({
    text: el.textContent ?? '',
    over: el.scrollWidth > el.clientWidth + 1,
    state: el.closest('[data-testid=composer]')!.getAttribute('data-state'),
  }));

/**
 * Which of `candidates` fit the label's slot: the DOM's own fit, measured on a copy of the slot laid over it in the same
 * grid area (so it gets the same width), with the candidate as its text.
 */
const fitting = (page: Page, candidates: string[]) =>
  page.getByTestId('bar-label').evaluate((el, cs) => {
    const slot = el.parentElement!;
    const out: string[] = [];
    for (const c of cs) {
      const k = slot.cloneNode(true) as HTMLElement;
      const span = k.firstElementChild as HTMLElement;
      span.removeAttribute('data-testid');
      span.textContent = c;
      slot.parentElement!.append(k);
      if (span.scrollWidth <= span.clientWidth + 1) out.push(c);
      k.remove();
    }
    return out;
  }, candidates);

/** Scrolls so that `sel`'s top sits `dy` px above the reading band's line at `share` (.40 index, .45 label), then waits. */
async function putAtLine(page: Page, sel: string, share: number, dy: number) {
  const place = (move: boolean) =>
    page.evaluate(
      ([sel, share, dy, move]) => {
        const a = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
        const top = matchMedia('(max-width: 860px)').matches ? 56 : 0;
        const line = top + share * (a - 8 - top);
        const d = document.querySelector(sel)!.getBoundingClientRect().top - line + dy;
        if (move) scrollTo(0, scrollY + d);
        return Math.abs(d);
      },
      [sel, share, dy, move] as const,
    );
  await place(true);
  await settled(page);
  await page.waitForTimeout(100);
  // Again until it stays there: a panel that opens or closes after the jump (one no longer held by a beat below it, now
  // that the catch-up line writes what the jump passed, §7.4.4.1) moves the target off the line.
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(700);
    if ((await place(false)) <= 1) break;
    await place(true);
    await settled(page);
    await page.waitForTimeout(100);
  }
}

test('the bar label names the section in the band and never shows an ellipsis @d1440 @t390', async ({ page }) => {
  await land(page, '/#projects');
  await hydrated(page);
  const phone = (page.viewportSize()?.width ?? 1440) < 600;
  for (const n of site.nav.filter((x) => x.id !== 'intro')) {
    // The section's rule just past the index line: the label line (.45) is a few px under it, on no artifact.
    await putAtLine(page, `[data-sec="${n.id}"] [data-rule]`, 0.4, 6);
    const l = await labelNow(page);
    // §7.7 (PB6 B7): the section's name only at every width, else its first word; never cut, never a "…", no count.
    const want = [n.label, n.label.split(' ')[0]];
    expect(want, `${n.id}: "${l.text}"`).toContain(l.text);
    expect(l.text).not.toContain('…');
    expect(l.text).toMatch(/^(About|Contact|Projects|Experience|Awards|Before Leena|Before|Writing)$/);
    // The longest candidate that fits is the one shown (a fallback only when the longer one would not fit).
    if (l.state === 'bar') {
      expect(l.over, `${n.id}: the label overflows its slot`).toBe(false);
      expect(l.text, `${n.id}: the longest form that fits`).toBe((await fitting(page, [...new Set(want)]))[0]);
    }
  }
});

test('while a panel covers the label line the label still names its section, with no counter (PB6 B7) @d1440', async ({ page }) => {
  await land(page, '/#projects');
  await hydrated(page);
  await putAtLine(page, '[data-testid=panel-spark]', 0.45, 40);
  // Panels open and close in the band (Task 38): once they have settled, put spark at the line again (a wait).
  await page.waitForFunction(() => !document.querySelector('[data-p=opening], [data-p=closing]'));
  await putAtLine(page, '[data-testid=panel-spark]', 0.45, 40);
  await expectState(page, 'bar');
  const l = await labelNow(page);
  expect(l.text, 'the section, never "k / 6 · name"').toBe('Projects');
  expect(l.over).toBe(false);
});

test('FORM opening at Contact: the answer clears the plate by 16 px, or by the padding\'s 24 px at the page end (§7.6.4) @d1440 @t390', async ({ page }) => {
  await land(page, '/#about');
  const composer = page.getByTestId('composer');
  const d = drive(page);
  // Small steps until the zone is entered (Contact's rule above .58 H), then stop: the Contact beat finishes at rest.
  for (let i = 0; i < 80 && (await composer.getAttribute('data-inc')) === null; i++) {
    await d.scroll(80);
    await page.waitForTimeout(60);
  }
  expect(await composer.getAttribute('data-inc'), 'the Contact zone was entered').not.toBeNull();
  // From the moment FORM opens: the last Contact answer's bottom against the plate's top, each frame for 600 ms.
  const samples = await page.evaluate(
    () =>
      new Promise<{ t: number; gap: number }[]>((resolve) => {
        const root = document.querySelector('[data-testid=composer]')!;
        const gap = () => {
          const ps = document.querySelectorAll('[data-sec=contact] .msg.tw[data-u]');
          const a = document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top;
          return a - ps[ps.length - 1].getBoundingClientRect().bottom;
        };
        const run = () => {
          const t0 = performance.now();
          const out: { t: number; gap: number }[] = [];
          const step = () => {
            const t = performance.now() - t0;
            out.push({ t, gap: gap() });
            if (t < 600) requestAnimationFrame(step);
            else resolve(out);
          };
          step();
        };
        if (root.getAttribute('data-state') === 'form') return run();
        const mo = new MutationObserver(() => {
          if (root.getAttribute('data-state') !== 'form') return;
          mo.disconnect();
          run();
        });
        mo.observe(root, { attributes: true, attributeFilter: ['data-state'] });
      }),
  );
  const last = samples.at(-1)!;
  expect(last.gap, `600 ms after FORM opened: ${JSON.stringify(samples.filter((_, i) => i % 6 === 0))}`).toBeGreaterThanOrEqual(14);
  // No strip in FORM (§7.7): none yet (Task 45), or hidden.
  const strip = page.getByTestId('strip');
  if (await strip.count()) await expect(strip).toBeHidden();
  // At rest the answer still clears the plate: the glide ended where it aimed, and nothing pushed the page after it.
  await atRest(page);
  await settled(page);
  const { rest, atEnd } = await page.evaluate(() => {
    const ps = document.querySelectorAll('[data-sec=contact] .msg.tw[data-u]');
    return {
      rest:
        document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top - ps[ps.length - 1].getBoundingClientRect().bottom,
      atEnd: scrollY >= document.documentElement.scrollHeight - innerHeight - 8,
    };
  });
  // §7.6.4 (polish U7): the glide aims at 16 px; FORM opening at the page end runs no glide, and the padding
  // (plate + 24) is the clearance. Either way it is one of the two, never a value between or under.
  const near = (v: number) => Math.abs(rest - v) <= 2;
  expect(near(16) || near(24), `at rest (page end: ${atEnd}) the answer clears the plate by 16 or 24 px (got ${rest})`).toBe(true);
  await expectState(page, 'form');
  // Close form where the glide left the page: PLATE, and it stays PLATE as the padding shrinks back (the page's
  // own move, never the visitor's scroll).
  await press(page.getByTestId('minimise'));
  await expectState(page, 'plate');
  await atRest(page);
  await settled(page);
  await expectState(page, 'plate');
});

// CP8 C1: a control focused far above (a link the visitor Tabbed to or clicked, then scrolled away from) never caps the
// FORM glide: the page never glides up to it, the zone holds and FORM stays open. At 1440 the Writing landing is
// already at the page end (its link is in view when FORM opens), so the link here is an Award's, screens above.
test('a focused link far above never pulls the page up when FORM opens at the end @d1440', async ({ page }) => {
  await land(page, '/#awards');
  await page.locator('[data-sec=awards] a').first().focus();
  const composer = page.getByTestId('composer');
  const d = drive(page);
  for (let i = 0; i < 80 && (await composer.getAttribute('data-state')) !== 'form'; i++) {
    await d.scroll(300);
    await page.waitForTimeout(80);
  }
  await expect(composer).toHaveAttribute('data-state', 'form');
  // From FORM opening, every frame for 1.5 s: the page never goes above where it was, and FORM stays.
  const watch = await page.evaluate(
    () =>
      new Promise<{ y0: number; minY: number; states: string[] }>((resolve) => {
        const root = document.querySelector('[data-testid=composer]')!;
        const y0 = scrollY;
        let minY = y0;
        const states = new Set<string>();
        const t0 = performance.now();
        const step = () => {
          minY = Math.min(minY, scrollY);
          states.add(root.getAttribute('data-state') ?? '');
          if (performance.now() - t0 < 1500) requestAnimationFrame(step);
          else resolve({ y0, minY, states: [...states] });
        };
        step();
      }),
  );
  expect(watch.minY, 'the page never glides up').toBeGreaterThanOrEqual(watch.y0 - 1);
  expect(watch.states).toEqual(['form']);
  await atRest(page);
  await settled(page);
  const gap = await page.evaluate(() => {
    const ps = document.querySelectorAll('[data-sec=contact] .msg.tw[data-u]');
    return (
      document.querySelector('[data-testid=plate-anchor]')!.getBoundingClientRect().top - ps[ps.length - 1].getBoundingClientRect().bottom
    );
  });
  expect(gap, 'the Contact answer clears the plate').toBeGreaterThanOrEqual(14);
});

// Prep 37 ruling 2: the zone lives outside the writers, so a soft failure (no beats) still opens FORM at Contact.
test('after the soft-failure path (hero-three 404), FORM still opens in the Contact zone @d1440', async ({ page }) => {
  await page.route('**/_v3/hero-three.*.js', (route) => route.fulfill({ status: 404, body: 'not found' }));
  await page.goto('/', { waitUntil: 'commit' });
  await engineOn(page);
  const vp = page.viewportSize()!;
  await page.mouse.move(vp.width / 2, vp.height / 3);
  await page.mouse.move(vp.width / 2 + 40, vp.height / 3 + 20);
  await page.waitForSelector('html[data-written=all]', { state: 'attached', timeout: 10_000 });
  const composer = page.getByTestId('composer');
  const d = drive(page);
  for (let i = 0; i < 120 && (await composer.getAttribute('data-state')) !== 'form'; i++) {
    await d.scroll(400);
    await page.waitForTimeout(40);
  }
  await expectState(page, 'form');
});

// Polish batch 1, U1 (§7.6.2, §7.6.1 phone PLATE; the mockup's narrow PLATE shows the input alone): at phone width the
// trace is not painted, so the input and the trace never share a line. It stays the polite live region (clipped, not
// display:none), so a starter or a copy is still announced.
test('phone PLATE: the input alone on the screen, the trace never painted over it, still announced @t390', async ({ page }) => {
  await land(page, '/#writing');
  await openPlate(page);
  const painted = () =>
    page.evaluate(() => {
      const f = document.querySelector('[data-testid=ask-field]')!.getBoundingClientRect();
      const t = document.querySelector('[data-testid=trace]')!.getBoundingClientRect();
      const s = document.querySelector('.composer .scr')!.getBoundingClientRect();
      return { overlap: Math.min(f.bottom, t.bottom) - Math.max(f.top, t.top), traceArea: t.width * t.height, field: f, scr: s };
    });
  for (const step of ['open', 'starter']) {
    if (step === 'starter') await press(page.getByTestId('key-left'));
    const g = await painted();
    expect(g.traceArea <= 1 || g.overlap <= 0, `${step}: the trace shares the input's line (${JSON.stringify(g)})`).toBe(true);
    // The input sits centred in the recess's top 52 px row, the starter keys' row under it (ask bar A item 5; was the
    // whole recess, ±2 px).
    expect(Math.abs(g.field.top + g.field.height / 2 - (g.scr.top + 26)), `${step}: input centred in its row`).toBeLessThanOrEqual(2);
  }
  await expect(trace(page)).toHaveAttribute('aria-live', 'polite');
  await expect(trace(page)).toContainText('starter 1 of');
});

// Polish U5 (§6.1, §3.3): a key focused from the keyboard shows a graphite ring that follows a radius and sits whole
// inside the key's cut (the plate clips anything outside it): changed pixels on all four sides of the ring's box, none
// at its corners (a square box, as before, paints the corners).
test('a keyboard-focused key shows a whole, rounded ring inside its cut @d1440 @t390', async ({ page }) => {
  await land(page, '/#writing');
  await openPlate(page);
  // The morph (450 ms) settles before the key is measured and captured.
  await page.waitForTimeout(700);
  const key = page.getByTestId('key-email');
  const box = (await key.boundingBox())!;
  const clip = { x: box.x, y: box.y, width: box.width, height: box.height };
  await page.mouse.move(2, 2);
  const before = decode(await capture(page, clip));
  await page.getByTestId('key-left').focus();
  await page.keyboard.press('Tab');
  await expect(key).toBeFocused();
  await page.waitForTimeout(100);
  const after = decode(await capture(page, clip));
  const { width: w, height: h } = after;
  const ch = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    return Math.abs(luma(before.data, i) - luma(after.data, i)) > 40;
  };
  let x0 = w, x1 = -1, y0 = h, y1 = -1, n = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (ch(x, y)) {
        n++;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
  expect(n, 'a ring is drawn').toBeGreaterThan(50);
  // Whole inside the cut: the ring's box keeps clear of the key's edges.
  expect(Math.min(x0, y0, w - 1 - x1, h - 1 - y1), `ring box ${[x0, y0, x1, y1]} in ${w}×${h}`).toBeGreaterThanOrEqual(2);
  const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
  const near = (x: number, y: number) => {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (ch(x + dx, y + dy)) return true;
    return false;
  };
  for (const [x, y] of [[mx, y0 + 1], [mx, y1 - 1], [x0 + 1, my], [x1 - 1, my]]) expect(near(x, y), `ring side at ${x},${y}`).toBe(true);
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) expect(ch(x, y), `square corner at ${x},${y}`).toBe(false);
});

// Polish R3 (rating 1: phone-03/09/12): §5.3's ground fade sits under the BAR on phone and desktop, so no text shows
// beside or under it at rest. Phones had none: lines showed through the 16 px under the bar and around its sides.
// Polish batch 6 A1 (rating 2, all three raters): the fade above the bar is only 8 px, so a line resting just above the
// plate is read whole rather than half-hidden; only the fade's solid last 3 px against the bar stay clear of ink.
test('at rest, no text shows just above, beside or under the bar @d1440 @t390', async ({ page }) => {
  await land(page, '/#contact');
  await page.waitForTimeout(1200);
  const { W, H, max } = await page.evaluate(() => ({ W: innerWidth, H: innerHeight, max: document.documentElement.scrollHeight - innerHeight }));
  const bad: string[] = [];
  // Every 450 px from the first section to just above the page end (written by the landing), each read at rest.
  for (let y = 1200; y < max - 400; y += 450) {
    await page.evaluate((v) => scrollTo(0, v), y);
    await page.waitForTimeout(600);
    // At rest: no panel mid-open or mid-close (batch D: an open under a panel the reader stopped on waits for 400 ms of
    // rest after the jump, then grows; read once it has landed), and the page still.
    await page.waitForFunction(() => !document.querySelector('[data-p=opening], [data-p=closing]'));
    await settled(page);
    const r = (await page.getByTestId('composer').boundingBox())!;
    const x0 = Math.max(0, Math.floor(r.x - 12));
    const x1 = Math.min(W, Math.ceil(r.x + r.width + 12));
    // The fade's solid 3 px above the bar (its 1–2 px outer ring aside), and from 6 px under it (past its shadow) to the bottom.
    for (const [a, z] of [
      [r.y - 3, r.y - 2],
      [r.y + r.height + 6, H],
    ]) {
      const px = decode(await capture(page, { x: x0, y: a, width: x1 - x0, height: z - a }));
      let ink = 0;
      for (let i = 0; i < px.data.length; i += 4) if (luma(px.data, i) < 200) ink++;
      if (ink) bad.push(`y ${y}: ${ink} ink px in ${Math.round(a)}–${Math.round(z)}`);
    }
  }
  expect(bad).toEqual([]);
});

// Polish U13 defect (uiux p2/misc-1440-sheet.png): a confirmation trace ("copied", "starter k of n") reported a press a
// minute old beside an unrelated beat. It holds about 2.4 s, then goes back to the moment's idle trace.
test('a confirmation trace goes back to the idle trace after about 2.4 s @d1440 @t390', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await land(page);
  await openPlate(page);
  const idle: string[] = [cu.trace.firstIdle, cu.trace.nextIdle];
  await press(page.getByTestId('key-email'));
  await expect(trace(page)).toHaveText(cu.trace.copied(site.email));
  await page.waitForTimeout(1800);
  await expect(trace(page), 'still the confirmation before 2.4 s').toHaveText(cu.trace.copied(site.email));
  await expect.poll(async () => idle.includes((await trace(page).textContent()) ?? ''), { timeout: 2000 }).toBe(true);
  await expect(trace(page)).not.toHaveAttribute('data-fade', '');
  // A starter fills the field: its confirmation goes back to the filled field's trace. A tap leaves the field unfocused
  // (EMAIL took the focus), so on a phone the trace keeps "press ASK" (bffix item 11).
  await press(page.getByTestId('key-left'));
  const n = await shownStarters(page);
  await expect(trace(page)).toHaveText(cu.trace.starter(1, n));
  if (touch()) {
    await page.waitForTimeout(3000);
    await expect(trace(page)).toHaveText(cu.trace.starter(1, n));
  } else await expect(trace(page)).toHaveText(cu.trace.filled, { timeout: 4000 });
});

// Owner (EMAIL feedback): in FORM the trace row was hidden and the red validation hint held the screen, so EMAIL showed
// nothing. For 1.5 s the copy owns the screen: the trace "› address copied: <address>" over any hint, the key's dot lit
// and its legend reading COPIED; then the hint comes back.
test('EMAIL in FORM: the copied trace shows over a validation hint, the key reads COPIED, for about 1.5 s @d1440 @t390', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/contact/');
  await engineOn(page);
  await hydrated(page);
  await expectState(page, 'form');
  await press(page.getByTestId('knob'));
  const cerr = page.locator('[data-testid=composer] .cerr');
  await expect(cerr).not.toBeEmpty();
  await expect(cerr).toBeVisible();
  const key = page.getByTestId('key-email');
  await press(key);
  await expect(trace(page)).toHaveText(`› address copied: ${site.email}`);
  await expect(trace(page), 'the copy owns the screen').toBeVisible();
  await expect(cerr, 'over the validation hint').toBeHidden();
  await expect(key).toHaveText('COPIED', { useInnerText: true });
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(site.email);
  await expect(cerr, 'the hint comes back').toBeVisible({ timeout: 2500 });
  await expect(key).toHaveText(cu.legends.email, { useInnerText: true });
});

// Ask bar A item 7 (owner-approved wording): EMAIL's trace says what it does, "Copy email address", on hover and on
// keyboard focus, painted over the trace (no live-region write: the key's own name says it to a screen reader). A press
// hands the trace to the copy's confirmation, which stays while the pointer is still on the key.
test('EMAIL shows "Copy email address" in the trace on hover and focus; the copy wins @d1440', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await land(page);
  await openPlate(page);
  const hint = page.getByTestId('trace-hint');
  const key = page.getByTestId('key-email');
  // The morph brings EMAIL under the pointer that pressed ASK: a key arriving under a still pointer is no hover.
  await atRest(page);
  await page.waitForTimeout(300);
  await expect(hint).toBeHidden();
  await key.hover();
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText(cu.aria.email);
  await expect.poll(() => trace(page).evaluate((el) => getComputedStyle(el).opacity), 'the idle trace makes way').toBe('0');
  await key.click();
  await expect(hint, 'the copy wins, the pointer still on the key').toBeHidden();
  await expect(trace(page)).toHaveText(cu.trace.copied(site.email));
  await expect.poll(() => trace(page).evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  const box = (await key.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2 + 6, box.y + box.height / 2);
  await expect(hint, 'a move on the pressed key keeps the copy').toBeHidden();
  await page.mouse.move(10, 10);
  await expect(hint).toBeHidden();
  // Keyboard focus shows it too, and Tab away hides it.
  await page.getByTestId('key-left').focus();
  await page.keyboard.press('Tab');
  await expect.poll(() => focused(page)).toBe('key-email');
  await expect(hint).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(hint).toBeHidden();
});

// Not in FORM: its idle trace is hidden, and a hint row there squeezed the form into scrolling (ask bar A review).
test('EMAIL in FORM shows no hint and the form never scrolls on hover @d1440', async ({ page }) => {
  await page.goto('/contact/');
  await engineOn(page);
  await hydrated(page);
  await expectState(page, 'form');
  await atRest(page);
  const box = (await page.getByTestId('key-email').boundingBox())!;
  await page.mouse.move(box.x + 6, box.y + 6);
  await page.mouse.move(box.x + 20, box.y + 12);
  await expect(page.getByTestId('trace-hint')).toBeHidden();
  const cf = await page.locator('[data-testid=composer] .cf').evaluate((el) => [el.scrollHeight, el.clientHeight]);
  expect(cf[0], 'the form fits its screen').toBeLessThanOrEqual(cf[1]);
});

test('EMAIL in FORM with the clipboard refused: the address shows with "copy failed, select it" @d1440', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new DOMException('refused', 'NotAllowedError')) },
    });
  });
  await page.goto('/contact/');
  await engineOn(page);
  await hydrated(page);
  await expectState(page, 'form');
  await press(page.getByTestId('key-email'));
  await expect(trace(page)).toHaveText(`› ${site.email} · copy failed, select it`);
  await expect(trace(page)).toBeVisible();
  await expect(page.getByTestId('key-email')).toHaveText(cu.legends.email, { useInnerText: true });
});

test('EMAIL under reduced motion: COPIED and the lit dot show at once, with no transition @rm1440', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await land(page);
  await openPlate(page);
  const key = page.getByTestId('key-email');
  await press(key);
  await expect(key).toHaveText('COPIED', { useInnerText: true });
  const s = await key.evaluate((k) => {
    const c = k.querySelector('.kt-c')!;
    return { dur: getComputedStyle(c).transitionDuration, dot: getComputedStyle(k.querySelector('i')!).backgroundColor };
  });
  expect(s.dur.split(',').every((d) => parseFloat(d) === 0), `transition ${s.dur}`).toBe(true);
  expect(s.dot, 'the dot lit cobalt').not.toBe('rgba(0, 0, 0, 0)');
});

// Owner (mailto feedback): a visitor with no mail app saw nothing happen. A click or Enter on an inline mailto link copies
// the address and shows "Copied ✓" beside it for 1.5 s, still following the mailto. It is heard in FORM too (CP10 I5): the
// page's polite region says so, never hidden there, and only it (the trace, hidden in FORM, stays out of it).
test('an inline mailto link copies the address and shows "Copied ✓" beside it, by click and by Enter @d1440 @t390', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await land(page, '/#contact');
  await hydrated(page);
  const tag = (l: Locator) => l.evaluate((el) => getComputedStyle(el, '::after').content);
  const link = page.locator('[data-sec=contact] a[href^="mailto:"]').first();
  await link.scrollIntoViewIfNeeded();
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await press(link);
  await expect.poll(() => tag(link)).toContain('Copied ✓');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(site.email);
  const region = page.getByTestId('announce');
  await expect(page.getByTestId('composer')).toHaveAttribute('data-state', 'form');
  await expect(region).toHaveText(`› address copied: ${site.email}`);
  // In the accessibility tree while FORM is open (a visibility:hidden live region is silent), and said once.
  expect(await region.evaluate((el) => el.checkVisibility({ visibilityProperty: true }))).toBe(true);
  expect(await region.evaluate((el) => !el.closest('[inert], [aria-hidden=true]'))).toBe(true);
  await expect(trace(page)).not.toContainText('address copied');
  await expect.poll(() => tag(link), { timeout: 2500 }).not.toContain('Copied');
  if (touch()) return;
  // Enter on the index foot's address does the same.
  const side = page.locator('.side a[href^="mailto:"]').first();
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await side.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => tag(side)).toContain('Copied ✓');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(site.email);
});

// PB6 U37 (390): the question typed into the bar was set at 20 px and clipped mid-word by its 157 px field. It types at
// the field's 16 px, and once longer than the field its end stays in view (the line scrolls left, as a real input does).
test("a long question typed into the phone's bar keeps its end in view, at the field's 16 px (PB6 U37) @t390", async ({ page }) => {
  await page.goto('/#writing');
  await engineOn(page);
  await hydrated(page);
  let st = { t: '', typing: false, right: 0, scr: 0, fs: '' };
  for (let i = 0; i < 120; i++) {
    st = await page.evaluate(() => {
      const l = document.querySelector<HTMLElement>('[data-testid=beat-line]')!;
      return {
        t: l.textContent ?? '',
        typing: document.querySelector('[data-testid=composer]')!.hasAttribute('data-typing'),
        right: l.getBoundingClientRect().right,
        scr: l.closest('.scr')!.getBoundingClientRect().right,
        fs: getComputedStyle(l).fontSize,
      };
    });
    if (st.typing && st.t.length >= 26) break;
    await page.evaluate(() => scrollBy(0, 12));
    await page.waitForTimeout(100);
  }
  expect(st.t.length, 'a question long enough to overflow the field typed').toBeGreaterThanOrEqual(26);
  expect(st.fs).toBe('16px');
  expect(st.right, `the line ends at ${st.right}, its screen at ${st.scr}`).toBeLessThanOrEqual(st.scr);
});

// Batch F item 1 (owner bug, Dec 6): in BAR the field's box is the metal's box, so the field's outer seams (the left and
// bottom lines that divide the knob from the screen on the wide plate) painted a square-cornered dark L outside the
// metal's rounded edge, on the case. In BAR the field draws no shadow layer outside its own box.
test('BAR: the field paints nothing outside the metal (no outer seam on the case) @d1440 @t390', async ({ page }) => {
  await land(page, '/#projects');
  await expectState(page, 'bar');
  await atRest(page);
  const r = await page.evaluate(() => {
    const c = document.querySelector('[data-testid=composer]')!;
    const field = c.querySelector<HTMLElement>('.field')!;
    const f = field.getBoundingClientRect();
    const m = c.querySelector('.metal')!.getBoundingClientRect();
    // The computed box-shadow's layers, split on the commas outside the colours' parentheses.
    const layers = getComputedStyle(field).boxShadow.split(/,(?![^(]*\))/).map((s) => s.trim());
    return {
      same: [f.left - m.left, f.top - m.top, f.right - m.right, f.bottom - m.bottom].every((d) => Math.abs(d) < 0.5),
      outer: layers.filter((l) => l !== 'none' && !/\binset\b/.test(l)),
    };
  });
  expect(r.same, "in BAR the field's box is the metal's").toBe(true);
  expect(r.outer, 'no shadow layer drawn outside the field').toEqual([]);
});

// Batch F item 5 (owner, Dec 6): the wide FORM's topic keys sit whole in one row, at the 12 px floor, nothing to scroll
// (at Base the row was a fixed 410 px and "something else" sat under a fade, 461 px of keys).
test('wide FORM: the three topic keys sit whole in one row at 12 px, and the row cannot scroll @d1440 @t768', async ({ page }) => {
  const widths = touch() ? [768] : [1280, 1366, 1440];
  for (const w of widths) {
    if (!touch()) await page.setViewportSize({ width: w, height: 900 });
    await page.goto('/contact/');
    await engineOn(page);
    await expectState(page, 'form');
    await atRest(page);
    const keys = page.locator('[data-testid=composer] [data-topic-key]');
    for (let i = 0; i < 3; i++) await expect(keys.nth(i), `${w}: key ${i} shows`).toBeVisible();
    const r = await page.locator('[data-testid=composer] .tpk').evaluate((row) => {
      const box = row.getBoundingClientRect();
      const hd = row.parentElement!.getBoundingClientRect();
      const ks = [...row.querySelectorAll<HTMLElement>('[data-topic-key]')];
      return {
        sw: row.scrollWidth,
        cw: row.clientWidth,
        rows: new Set(ks.map((k) => Math.round(k.getBoundingClientRect().top))).size,
        out: ks.filter((k) => k.getBoundingClientRect().right > Math.min(box.right, hd.right) + 0.5).map((k) => k.innerText),
        fs: [...new Set(ks.map((k) => getComputedStyle(k).fontSize))],
      };
    });
    expect(r.out, `${w}: every key's right edge inside the row`).toEqual([]);
    expect(r.rows, `${w}: one row`).toBe(1);
    expect(r.sw, `${w}: the row can't scroll`).toBeLessThanOrEqual(r.cw);
    expect(r.fs, `${w}: 12 px`).toEqual(['12px']);
  }
});

// bffix item 5 (rbatchf minor 4): the topic keys' row is a group named "about" (the clipped label names it, so a screen
// reader hears what the keys pick, as the narrow FORM's "about · <topic>" says it).
test('wide FORM: the topic keys are a group named "about" @d1440', async ({ page }) => {
  await page.goto('/contact/');
  await engineOn(page);
  await expectState(page, 'form');
  const group = page.getByTestId('composer').getByRole('group', { name: 'about', exact: true });
  await expect(group).toHaveCount(1);
  await expect(group.getByRole('button')).toHaveText([...cu.topics]);
});

// Batch F item 8 (owner pick i, Dec 6): PLATE's starter row shows the longest prefix of the starters whose keys fit
// whole, measured (never from breakpoints): no cut key, nothing to scroll; at Base the row scrolled under a fade with the
// last key cut. Two keys at 768 px and up, one on phones; a hidden starter leaves the Tab order and the tree.
test('PLATE: the starter row shows only whole keys, none cut, nothing to scroll @w320 @t390 @t768 @d1024 @d1440', async ({ page }, info) => {
  const widths = info.project.name === 'd1440' ? [1280, 1440] : [page.viewportSize()!.width];
  for (const w of widths) {
    if (info.project.name === 'd1440') await page.setViewportSize({ width: w, height: 900 });
    await land(page);
    await openPlate(page);
    await atRest(page);
    const r = await page.locator('[data-testid=composer] .stk').evaluate((row) => {
      const box = row.getBoundingClientRect();
      const pr = parseFloat(getComputedStyle(row).paddingRight);
      const keys = [...row.querySelectorAll<HTMLElement>('[data-starter]')];
      const shown = keys.filter((k) => k.checkVisibility());
      return {
        shown: shown.length,
        cut: shown.filter((k) => k.getBoundingClientRect().right > box.right - pr + 0.5).map((k) => k.innerText),
        sw: row.scrollWidth,
        cw: row.clientWidth,
        // A key not painted that still takes focus would be a Tab stop the visitor can't see (bffix item 3: the old filter
        // skipped every key the engine hid, so it could never fail).
        hiddenFocusable: keys.filter((k) => {
          if (k.checkVisibility()) return false;
          k.focus();
          const took = document.activeElement === k;
          k.blur();
          return took;
        }).length,
      };
    });
    expect(r.cut, `${w}: no cut key`).toEqual([]);
    expect(r.sw, `${w}: the row can't scroll`).toBeLessThanOrEqual(r.cw);
    expect(r.shown, `${w}: the keys shown`).toBe(w >= 768 ? 2 : 1);
    expect(r.hiddenFocusable, `${w}: a hidden starter is out of the Tab order`).toBe(0);
    // Out of the accessibility tree: only the shown starters are buttons there.
    const named = page.getByTestId('composer').getByRole('button', { name: site.contactUnit.starters.at(-1), exact: true });
    await expect(named, `${w}: the last starter is not in the tree`).toHaveCount(0);
  }
});

// bffix item 3 (rbatchf I2): the fit is measured again when the row changes size (its ResizeObserver), with no reload: a
// PLATE opened wide and narrowed to a phone shows one whole key, and two again when it widens. Chromium also fires the
// fonts' `loadingdone` on each viewport resize, which re-fits too and hid a missing observer; the page's listeners for it
// are dropped here, so this checks the observer alone (a resize with no font event, as a container change is).
test('PLATE: the starter row re-fits on a resize, no reload: 2 → 1 → 2 keys, none cut @d1440', async ({ page }) => {
  await page.addInitScript(() => {
    const add = FontFaceSet.prototype.addEventListener;
    FontFaceSet.prototype.addEventListener = function (this: FontFaceSet, type: string, ...rest: unknown[]) {
      if (type === 'loadingdone') return;
      return (add as (...a: unknown[]) => void).call(this, type, ...rest);
    } as typeof add;
  });
  await land(page);
  await openPlate(page);
  await atRest(page);
  const fit = () =>
    page.locator('[data-testid=composer] .stk').evaluate((row) => {
      const box = row.getBoundingClientRect();
      const pr = parseFloat(getComputedStyle(row).paddingRight);
      const shown = [...row.querySelectorAll<HTMLElement>('[data-starter]')].filter((k) => k.checkVisibility());
      return {
        shown: shown.length,
        cut: shown.filter((k) => k.getBoundingClientRect().right > box.right - pr + 0.5).length,
        scrolls: row.scrollWidth > row.clientWidth,
      };
    });
  for (const [w, n] of [
    [1440, 2],
    [390, 1],
    [1440, 2],
  ] as const) {
    await page.setViewportSize({ width: w, height: w > 600 ? 900 : 844 });
    await expect.poll(fit, `${w}: ${n} whole keys, nothing to scroll`).toEqual({ shown: n, cut: 0, scrolls: false });
  }
});

// bffix item 4 (rbatchf minor 10): a focused starter key hidden by a resize hands its focus to the nearest key still
// shown (ruling: not the field, whose focus raises a phone's keyboard; one key always shows), never to <body>.
test('a focused starter key hidden by a resize moves focus to the nearest shown key @d1440', async ({ page }) => {
  await land(page);
  await openPlate(page);
  await atRest(page);
  const keys = page.locator('[data-testid=composer] [data-starter]');
  await expect(keys.nth(1)).toBeVisible();
  await keys.nth(1).focus();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(keys.nth(1)).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-starter') ?? document.activeElement?.tagName)).toBe('0');
});

// bffix item 11 (F9's rule for SUGGEST): on a phone, SUGGEST pressed with the field unfocused (its keyboard dismissed)
// fills the field and leaves it so; once the confirmation fades, the trace still says press ASK, not Enter.
test('SUGGEST on a phone with the field unfocused keeps "press ASK" after its confirmation fades @t390 @wk390', async ({ page }) => {
  await land(page);
  await openPlate(page);
  await atRest(page);
  // The keyboard dismissed: the field loses its focus.
  await page.getByTestId('ask-field').evaluate((el) => (el as HTMLInputElement).blur());
  await press(page.getByTestId('key-left'));
  await expect(page.getByTestId('ask-field')).toHaveValue(cu.starters[0]);
  expect(await focused(page), 'the field stays unfocused').not.toBe('ask-field');
  await page.waitForTimeout(3000);
  await expect(trace(page)).toHaveText(cu.trace.starter(1, await shownStarters(page)));
  await press(page.getByTestId('knob'));
  await expect(page.getByTestId('ask-field'), 'ASK asks it').toHaveValue('');
});
