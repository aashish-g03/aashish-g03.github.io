import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { hydrated } from './lib';
import { land } from './scenarios/composer';
import { site } from '@/content/site';

/**
 * WebMCP's ask_portfolio (owner, Dec 6; prototype) through Chrome's real API (--enable-features=WebMCP): registered after
 * hydration; a safe question gets the same answer the page's own template holds; an availability question gets the
 * hand-off to his email; nothing is typed into the composer, no mail is sent, and no GA payload carries the question.
 */
test.use({ launchOptions: { args: ['--enable-features=WebMCP'] } });

const SENTINEL = 'zebraquokka';
type MC = { getTools(): Promise<{ name: string }[]>; executeTool(t: unknown, input: object): Promise<unknown> };

const run = (page: Page, question: string) =>
  page.evaluate(async (question) => {
    const mc = (document as unknown as { modelContext: MC }).modelContext;
    const tool = (await mc.getTools()).find((t) => t.name === 'ask_portfolio');
    const out = await mc.executeTool(tool, { question });
    return typeof out === 'string' ? out : JSON.stringify(out);
  }, question);

test('ask_portfolio answers as the ask bar does, deflects to email, and touches nothing else @d1440', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __ga: unknown[]; gtag: (...a: unknown[]) => void };
    w.__ga = [];
    w.gtag = (...a: unknown[]) => void w.__ga.push(JSON.parse(JSON.stringify(a)));
  });
  const mail: string[] = [];
  page.on('request', (r) => /emailjs/.test(r.url()) && mail.push(r.url()));
  await land(page);
  await hydrated(page);
  await expect
    .poll(() => page.evaluate(async () => (await (document as unknown as { modelContext: MC }).modelContext.getTools()).map((t) => t.name)))
    .toContain('ask_portfolio');
  const field = await page.getByTestId('ask-field').inputValue();

  // No sentinel here: the closed-world rule (owner, Dec 10) hands any word the site never uses to the human.
  const SAFE_Q = 'tell me about crewmate';
  const safe = await run(page, SAFE_Q);
  // The template's long answer (its first child's text; the engine adds "you asked" and the first sentence around it).
  const body = await page.evaluate(() => [...document.querySelector<HTMLTemplateElement>('template[data-answer="crewmate"]')!.content.querySelectorAll('p')].map((p) => p.textContent!.replace(/\s+/g, ' ').trim()).sort((a, b) => b.length - a.length)[0]);
  expect(body.length).toBeGreaterThan(80);
  expect(safe.replace(/\s+/g, ' ')).toContain(body.slice(0, 120));
  expect(safe).toContain('https://www.aashishgupta.tech/projects/');

  const off = await run(page, `are you looking for a new job ${SENTINEL}`);
  expect(off).toContain(site.email);
  expect(off).not.toContain(SENTINEL);

  expect(await page.getByTestId('ask-field').inputValue()).toBe(field);
  expect(mail).toEqual([]);
  const ga = JSON.stringify(await page.evaluate(() => (window as unknown as { __ga: unknown[] }).__ga));
  expect(ga).not.toContain(SENTINEL);
  expect(ga).not.toContain(SAFE_Q);
});
