import type { Page } from '@playwright/test';
import { site } from '@/content/site';
import { expect } from '../fixtures';
import { drive, engineOn, hydrated, press, sec } from '../lib';
import { expectState } from './composer';
import { tabKey, type Ctx, type Scenario } from './index';

/**
 * R10's scenarios (§11.3 R10, §7.6.6, §7.6.3's FORM traces): the send through the T1 guard, on `/contact/` (FORM from
 * load). Real input: click and type (d1440), tap and type (t390), Tab and Enter (d1440). R20 reuses this list.
 */

const cu = site.contactUnit;
const ADDR = site.email;
export const PRIYA = { name: 'Priya', email: 'priya@example.com', message: 'I would like to talk about agent evals.' };
type Form = typeof PRIYA;
const FIELDS = { name: 'form-name', email: 'form-email', message: 'form-message' } as const;

/** `/contact/` with the engine on and React hydrated (the engine writes the trace only after hydration). */
export async function openContact(page: Page) {
  await page.goto('/contact/');
  await engineOn(page);
  await hydrated(page);
  await expectState(page, 'form');
}

export const trace = (page: Page) => page.getByTestId('trace');

/** The trace as a sighted visitor gets it: visible, opaque (after the .45 s `--tv` tween) and inside the viewport. */
export async function traceSeen(page: Page) {
  const t = trace(page);
  await expect
    .poll(() => t.evaluate((el) => `${getComputedStyle(el).visibility} ${Number(getComputedStyle(el).opacity) > 0.9}`))
    .toBe('visible true');
  await expect(t).toBeInViewport();
  // Nothing covers or cuts it: it sits inside the screen, clear of the fields' pane, and its text is not truncated.
  const g = await t.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const scr = el.closest('.scr')!.getBoundingClientRect();
    const cf = el.closest('.scr')!.querySelector('.cf')!.getBoundingClientRect();
    return {
      inScreen: r.top >= scr.top - 0.5 && r.bottom <= scr.bottom + 0.5,
      clearOfFields: r.top >= cf.bottom - 0.5 || r.bottom <= cf.top + 0.5,
      cut: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
    };
  });
  expect(g).toEqual({ inScreen: true, clearOfFields: true, cut: false });
}

/** An idle FORM keeps the trace hidden, from sight and from the accessibility tree (the mockup's FORM). */
export const traceHidden = (page: Page) => expect.poll(() => trace(page).evaluate((el) => getComputedStyle(el).visibility)).toBe('hidden');

/** The red ring an invalid field gets (mockup :388; the message too, lead ruling). */
export const ringed = (page: Page, id: string) =>
  page.getByTestId(id).evaluate((el) => /255, 138, 138/.test(getComputedStyle(el).boxShadow));
const values = (page: Page) =>
  Promise.all(Object.values(FIELDS).map((id) => page.getByTestId(id).inputValue())).then(([name, email, message]) => ({
    name,
    email,
    message,
  }));

/** Fills the form with real input: click or tap each field and type; or Tab from Name through Email to Message. */
export async function fill(ctx: Ctx, input: Scenario['input'], f: Partial<Form>) {
  const { page } = ctx;
  if (input === 'keyboard') {
    await page.getByTestId(FIELDS.name).focus();
    const order = ['name', 'email', 'message'] as const;
    for (const [i, k] of order.entries()) {
      await expect(page.getByTestId(FIELDS[k])).toBeFocused();
      if (f[k]) await page.keyboard.type(f[k]!);
      if (i < order.length - 1) await page.keyboard.press('Tab');
    }
    return;
  }
  for (const k of ['name', 'email', 'message'] as const) {
    if (!f[k]) continue;
    const l = page.getByTestId(FIELDS[k]);
    await (input === 'touch' ? l.tap() : l.click());
    await page.keyboard.type(f[k]!);
  }
}

/** SEND: a click, a tap, or (keyboard) Tab on from the message to the knob, then Enter. */
export async function send(ctx: Ctx, input: Scenario['input']) {
  const knob = ctx.page.getByTestId('knob');
  if (input === 'keyboard') {
    // From the message, Tab walks forward until the knob has focus (it is never disabled, §7.6.3).
    for (let i = 0; i < 6 && !(await knob.evaluate((el) => el === document.activeElement)); i++) await ctx.page.keyboard.press(tabKey(ctx.browser));
    await expect(knob).toBeFocused();
    await expect(knob).toHaveAttribute('aria-label', cu.aria.send);
    return ctx.page.keyboard.press('Enter');
  }
  return input === 'touch' ? knob.tap() : knob.click();
}

/** Fills the form with `f` (PRIYA by default) by real presses and typing, then presses SEND. */
export async function fillAndSend(page: Page, f: Form = PRIYA) {
  for (const k of ['name', 'email', 'message'] as const) {
    await press(page.getByTestId(FIELDS[k]));
    await page.keyboard.type(f[k]);
  }
  await press(page.getByTestId('knob'));
}

/** One scenario per input: mouse on desktop, touch on phone, and keyboard on desktop when asked. */
function perInput(
  s: Omit<Scenario, 'input' | 'applies' | 'run'> & { keyboard?: boolean; run(ctx: Ctx, input: Scenario['input']): Promise<void> },
) {
  const out: Scenario[] = [
    { ...s, input: 'mouse', applies: ['desktop'], run: (ctx) => s.run(ctx, 'mouse') },
    { ...s, input: 'touch', applies: ['phone'], run: (ctx) => s.run(ctx, 'touch') },
  ];
  if (s.keyboard) out.push({ ...s, input: 'keyboard', applies: ['desktop'], run: (ctx) => s.run(ctx, 'keyboard') });
  return out;
}

export const sendScenarios: Scenario[] = [
  ...perInput({
    id: 'a valid SEND makes one EmailJS request carrying name, email, message and topic',
    criterion: 'R10',
    route: '/contact/',
    keyboard: true,
    sendReply: 'sent',
    async run(ctx, input) {
      const { page, sends } = ctx;
      await openContact(page);
      // An idle FORM shows no trace (the mockup's FORM); a valid one arms the knob's dash, and still shows none.
      await traceHidden(page);
      await fill(ctx, input, PRIYA);
      await expect(page.getByTestId('knob')).toHaveAttribute('data-armed', '');
      await traceHidden(page);
      await send(ctx, input);
      await expect.poll(async () => (await sends.requests()).length).toBe(1);
      const [p] = await sends.requests();
      expect(p.from_name).toBe('Priya');
      expect(p.reply_to).toBe('priya@example.com');
      expect(p.topic).toBe('building agents');
      expect(p.subject).toBe('About building agents · Priya');
      expect(p.message.startsWith('[building agents]')).toBe(true);
      expect(p.message).toContain(PRIYA.message);
      await expect(trace(page)).toHaveText(cu.trace.sent(PRIYA.email));
      await traceSeen(page);
      expect(await values(page)).toEqual({ name: '', email: '', message: '' });
      // The dash goes out: an empty form is not valid.
      await expect(page.getByTestId('knob')).not.toHaveAttribute('data-armed');
      await expect(page.getByTestId('composer')).toHaveAttribute('data-send', 'sent');
      expect(await sends.requests()).toHaveLength(1);
    },
  }),
  ...perInput({
    id: 'TOPIC sets the topic the request carries',
    criterion: 'R10',
    route: '/contact/',
    sendReply: 'sent',
    async run(ctx, input) {
      const { page, sends } = ctx;
      await openContact(page);
      const key = page.getByTestId('key-left');
      // One press: the second topic (batch F item 4 dropped "a role", which was second).
      await (input === 'touch' ? key.tap() : key.click());
      await expect(key).toHaveAttribute('aria-label', cu.aria.topic('one of the projects'));
      await fill(ctx, input, PRIYA);
      await send(ctx, input);
      await expect.poll(async () => (await sends.requests()).length).toBe(1);
      const [p] = await sends.requests();
      expect(p.topic).toBe('one of the projects');
      expect(p.subject).toBe('About one of the projects · Priya');
      expect(p.message.split('\n')[0]).toBe('[one of the projects]');
    },
  }),
  ...perInput({
    id: 'a failed send keeps the draft and offers the address',
    criterion: 'R10',
    route: '/contact/',
    sendReply: 'failed',
    async run(ctx, input) {
      const { page, sends } = ctx;
      await openContact(page);
      await fill(ctx, input, PRIYA);
      await send(ctx, input);
      await expect.poll(async () => (await sends.requests()).length).toBe(1);
      await expect(trace(page)).toHaveText(cu.trace.failed(ADDR));
      await expect(trace(page)).toContainText(ADDR);
      await traceSeen(page);
      expect(await values(page)).toEqual(PRIYA);
      await expect(page.getByTestId('knob')).toHaveAttribute('data-armed', '');
      await expect(page.getByTestId('composer')).toHaveAttribute('data-send', 'failed');
    },
  }),
  ...perInput({
    id: 'an invalid form marks the first bad field, shows the reason and focuses it',
    criterion: 'R10',
    route: '/contact/',
    async run(ctx, input) {
      const { page, sends } = ctx;
      await openContact(page);
      const alert = page.locator('[data-testid=composer] [role=alert]');
      const name = page.getByTestId(FIELDS.name);
      const mail = page.getByTestId(FIELDS.email);
      const msg = page.getByTestId(FIELDS.message);
      // 1. Empty name (the email and message are filled): the name is marked, named in the alert, and focused.
      await fill(ctx, input, { email: PRIYA.email, message: PRIYA.message });
      await send(ctx, input);
      await expect(name).toHaveAttribute('aria-invalid', 'true');
      await expect.poll(() => ringed(page, FIELDS.name)).toBe(true);
      await expect(name).toBeFocused();
      await expect(alert).toHaveText(cu.invalid.name);
      // The reason reaches the visitor through the alert, the ring and focus: the trace stays hidden in FORM.
      await traceHidden(page);
      await expect(mail).not.toHaveAttribute('aria-invalid');
      // 2. An incomplete email: the email is the first bad field now, and only it is marked.
      await page.keyboard.type(PRIYA.name);
      await mail.fill('priya@example');
      await send(ctx, input);
      await expect(mail).toHaveAttribute('aria-invalid', 'true');
      await expect(name).not.toHaveAttribute('aria-invalid');
      await expect(mail).toBeFocused();
      await expect(alert).toHaveText(cu.invalid.emailBad);
      await expect.poll(() => ringed(page, FIELDS.email)).toBe(true);
      // 3. A short message.
      await mail.fill(PRIYA.email);
      await msg.fill('too short');
      await send(ctx, input);
      await expect(msg).toHaveAttribute('aria-invalid', 'true');
      await expect(msg).toBeFocused();
      await expect(alert).toHaveText(cu.invalid.message);
      // Every invalid field is marked the same way, the message too (lead ruling).
      await expect.poll(() => ringed(page, FIELDS.message)).toBe(true);
      expect(await ringed(page, FIELDS.name)).toBe(false);
      expect(await sends.requests()).toHaveLength(0);
    },
  }),
  ...perInput({
    id: 'Enter in the message adds a newline',
    criterion: 'R10',
    route: '/contact/',
    async run(ctx, input) {
      const { page, sends } = ctx;
      await openContact(page);
      await fill(ctx, input, { name: PRIYA.name, email: PRIYA.email, message: 'first line' });
      await expect(page.getByTestId(FIELDS.message)).toBeFocused();
      await page.keyboard.press('Enter');
      await page.keyboard.type('second line');
      await expect(page.getByTestId(FIELDS.message)).toHaveValue('first line\nsecond line');
      await expectState(page, 'form');
      expect(await sends.requests()).toHaveLength(0);
    },
  }),
  ...perInput({
    id: 'no real network request leaves',
    criterion: 'R10',
    route: '/contact/',
    sendReply: 'sent',
    async run(ctx, input) {
      const { page, sends } = ctx;
      const offsite: string[] = [];
      const emailjs: string[] = [];
      page.on('request', (r) => {
        const u = new URL(r.url());
        if (u.hostname === 'localhost' || u.protocol === 'data:' || u.protocol === 'blob:') return;
        offsite.push(r.url());
        if (u.hostname === 'api.emailjs.com' && r.method() !== 'OPTIONS') emailjs.push(r.url());
      });
      await openContact(page);
      await fill(ctx, input, PRIYA);
      await send(ctx, input);
      await expect(trace(page)).toHaveText(cu.trace.sent(PRIYA.email));
      // Every off-site request went to EmailJS, and every one the page made was answered by the guard.
      expect(offsite.filter((u) => new URL(u).hostname !== 'api.emailjs.com')).toEqual([]);
      expect(emailjs.length).toBe(1);
      expect(await sends.requests()).toHaveLength(emailjs.length);
      expect(await sends.mailtos()).toEqual([]);
    },
  }),
  ...perInput({
    id: "the valid send in Home's Contact zone",
    criterion: 'R10',
    route: '/',
    sendReply: 'sent',
    async run(ctx, input) {
      const { page, sends } = ctx;
      await page.goto('/#projects');
      await engineOn(page);
      // Scroll down to Contact: FORM opens there once the Contact beat's first answer is written (§7.6.5).
      const d = drive(page);
      for (let i = 0; i < 200 && (await page.getByTestId('composer').getAttribute('data-state')) !== 'form'; i++) {
        await d.scroll(300);
        await page.waitForTimeout(120);
      }
      await expect(sec(page, 'contact')).toBeInViewport();
      await expectState(page, 'form');
      await fill(ctx, input, PRIYA);
      await send(ctx, input);
      await expect.poll(async () => (await sends.requests()).length).toBe(1);
      const [p] = await sends.requests();
      expect(p.from_name).toBe('Priya');
      expect(p.reply_to).toBe('priya@example.com');
      expect(p.topic).toBe('building agents');
      expect(p.message.startsWith('[building agents]')).toBe(true);
      await expect(trace(page)).toHaveText(cu.trace.sent(PRIYA.email));
      expect(await values(page)).toEqual({ name: '', email: '', message: '' });
    },
  }),
];
