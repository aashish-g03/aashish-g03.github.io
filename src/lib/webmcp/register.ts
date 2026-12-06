// WebMCP (owner, Dec 6; prototype): one read-only tool, `ask_portfolio`, through the browser's model-context API
// (`document.modelContext.registerTool`, Chrome's WebMCP: an origin trial, or --enable-features=WebMCP). A browser
// without the API is untouched. The tool answers as the ask bar does (the same router and deflection rule), from the
// site's own copy; it fills no form, sends nothing and tracks nothing (no GA event carries a tool question).

export const TOOL_NAME = 'ask_portfolio';
/** The longest question the tool reads; longer input is cut, never echoed. */
export const MAX_QUESTION = 300;

type Tool = {
  name: string;
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean };
  execute(input: unknown, opts?: { signal?: AbortSignal }): Promise<string>;
};
type ModelContext = { registerTool(tool: Tool, opts?: { signal?: AbortSignal }): Promise<unknown> | unknown };

/** The question from the tool's input: a string, trimmed and capped; anything else is empty. */
export function questionOf(input: unknown): string {
  const q = input && typeof input === 'object' ? (input as { question?: unknown }).question : undefined;
  return typeof q === 'string' ? q.trim().slice(0, MAX_QUESTION) : '';
}

/**
 * Registers the tool on `doc.modelContext` if the browser has it; returns the disposer (aborts the registration).
 * `execute` never throws and never builds an Error from the question (js_error would see it): any failure answers with
 * the hand-off.
 */
export function registerPortfolioTool(doc: Document): () => void {
  const mc = (doc as Document & { modelContext?: ModelContext }).modelContext;
  if (!mc || typeof mc.registerTool !== 'function') return () => {};
  const ac = new AbortController();
  const tool: Tool = {
    name: TOOL_NAME,
    description:
      "Ask Aashish Gupta's portfolio a question about his projects (Handoff Graph, crewmate, spark-lakehouse-etl, Resume Forge), his work at Leena AI, his writing, awards or how to contact him. Returns the site's own answer. Personal or confidential questions get a polite hand-off to his email.",
    inputSchema: {
      type: 'object',
      properties: { question: { type: 'string', description: 'The question, in plain words.', maxLength: MAX_QUESTION } },
      required: ['question'],
    },
    annotations: { readOnlyHint: true },
    async execute(input) {
      const answer = await import('./answer');
      try {
        return answer.answerFor(questionOf(input));
      } catch {
        return answer.handoff();
      }
    },
  };
  try {
    Promise.resolve(mc.registerTool(tool, { signal: ac.signal })).catch(() => {});
  } catch {
    // A tool of this name is already registered (or the API changed shape): leave the page as it was.
  }
  return () => ac.abort();
}
