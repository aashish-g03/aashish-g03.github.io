import { vi } from 'vitest';
import { answers } from '@/content/answers';
import { plain } from '@/content/text';
import { site } from '@/content/site';
import { registerPortfolioTool, TOOL_NAME } from '@/lib/webmcp/register';

// WebMCP's ask_portfolio (owner, Dec 6): the same router and deflection rule as the ask bar. Failure modes: a forbidden
// question answered, a safe one deflected, the hand-off pointing an agent at a form it can't use, bad input throwing.

type Tool = { name: string; annotations?: { readOnlyHint?: boolean }; execute(i: unknown): Promise<string> };
let tool: Tool;
let off: () => void;
beforeEach(() => {
  const registerTool = vi.fn((t: Tool) => {
    tool = t;
    return Promise.resolve();
  });
  Object.defineProperty(document, 'modelContext', { value: { registerTool }, configurable: true });
  off = registerPortfolioTool(document);
});
afterEach(() => {
  off();
  delete (document as unknown as { modelContext?: unknown }).modelContext;
});

const ask = (question: unknown) => tool.execute({ question });

it('registers one read-only tool', () => {
  expect(tool.name).toBe(TOOL_NAME);
  expect(tool.annotations?.readOnlyHint).toBe(true);
});

it.each([
  ['tell me about crewmate', 'crewmate'],
  ['how do you test agents?', 'evals'],
  ['did you cofound digisigns', 'digisigns'],
] as const)('answers a safe question with the router answer: %s', async (q, key) => {
  const out = await ask(q);
  expect(out).toContain(plain(answers[key].text).slice(0, 60));
  expect(out).not.toContain(site.email);
});

it.each(['are you looking for a new job?', "what's your notice period", 'koi naya job dhund rahe ho?'])(
  'deflects an availability question to his email: %s',
  async (q) => {
    const out = await ask(q);
    expect(out).toContain(site.email);
    expect(out).not.toMatch(/form below|SEND/);
    expect(out).not.toContain(q);
  },
);

it('never throws on bad input', async () => {
  await expect(tool.execute(undefined)).resolves.toMatch(/projects/);
  await expect(ask(42)).resolves.toMatch(/projects/);
  await expect(ask('x'.repeat(5000))).resolves.toBeTypeOf('string');
});

it('leaves a browser without the API untouched', () => {
  delete (document as unknown as { modelContext?: unknown }).modelContext;
  expect(() => registerPortfolioTool(document)()).not.toThrow();
});
