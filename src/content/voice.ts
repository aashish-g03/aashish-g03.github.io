import { answers } from './answers';
import { home, panels } from './conversation';
import { engineStrings } from './engine-strings';
import { ARTS } from './ids';
import { site } from './site';
import { plain, sentences } from './text';
import type { PanelBlock } from './types';

/** v2 section copy; Board.v2.tsx (the Task 40 port source) still reads `board`. */
export const SECTION_COPY = {
  board: { title: 'Projects', lede: 'Drag a card into the scanner, or press it, to open the project.' },
} as const;

const blockText = (b: PanelBlock): string[] =>
  b.kind === 'kicker' || b.kind === 'lede'
    ? [b.text]
    : b.kind === 'prose'
    ? [plain(b.text)]
    : b.kind === 'bullets'
      ? b.items.map(plain)
      : b.kind === 'compare'
        ? [b.heading]
        : (b.kind === 'shot' || b.kind === 'gif' || b.kind === 'scene') && b.media.caption
          ? [plain(b.media.caption)]
          : b.kind === 'sceneTiles'
            ? b.tiles.map((t) => t.line)
            : [];

/** Every v3 authored sentence the voice rules (design-system note §10) apply to: one entry per sentence. */
export const VOICE_FIELDS: string[] = [
  site.hero.role,
  site.hero.proof,
  site.about,
  site.contactUnit.pageLine,
  ...home.flatMap((it) =>
    it.kind === 'prose' ? [plain(it.text), ...(it.phoneText ? [plain(it.phoneText)] : [])] : it.kind === 'question' ? [it.text] : [],
  ),
  ...ARTS.flatMap((a) => [panels[a].card.line, ...(panels[a].card.phoneLine ? [panels[a].card.phoneLine] : []), ...panels[a].body.flatMap(blockText)]),
  ...Object.values(answers).map((a) => plain(a.text)),
  ...engineStrings(),
].flatMap(sentences);

/**
 * Sentences the spec or mockup mandates verbatim that break a v2 list rule (plan call P2). The voice test skips exactly
 * these, and fails if one no longer occurs in content or engine strings.
 */
export const VOICE_EXEMPT: { text: string; cite: string }[] = [
  {
    text: 'Three MCP tools, send_message, request_details and cancel, on A2A 1.0.',
    cite: 'update 8 copy §1, owner wording (Dec 9): lists exactly three tools; the item counter reads "Three MCP tools" as a fourth',
  },
  {
    text: 'Agents in production: orchestration, tool access over MCP and A2A, and the evals that keep them honest.',
    cite: '§7.1 proof line, "exactly" (owner)',
  },
  { text: 'Three so far, newest first: a contest, a cup my team won, and an award from Leena.', cite: '§4.5 row 3; chat-mockup.html:930' },
  { text: '5 more pieces: streaming, voice, evals, matching, backend', cite: '§7.8 worklog card; chat-mockup.html:858' },
  {
    text: "The limit: it's a replay on public data, and on a first guess it doesn't beat VS Code's own classifier, 74.3% against 76.9%.",
    cite: 'ANS handoff-graph, chat-mockup.html:873',
  },
  { text: 'Four projects: Handoff Graph, crewmate, spark-lakehouse-etl and Resume Forge.', cite: '§7.11.2 topic answer (ANS.board), chat-mockup.html:880' },
  {
    text: "Forge itself is a conversational assistant in Leena's AI Colleagues Studio: it builds AI Colleagues, tools and triggers from a description, acting as the user within their role, and every change is approved and audit-logged.",
    cite: 'ANS forge, chat-mockup.html:881',
  },
  { text: 'The stack: RabbitMQ, Redis, Lambda and Grafana.', cite: 'ANS backend, chat-mockup.html:891' },
  {
    text: 'Three so far: HackerRank Orchestrate, rank #60 of 3,062; the AWS Agentic AI Football Cup, which my team won; and an award from Leena.',
    cite: 'the awards topic answer, chat-mockup.html:1681',
  },
];
