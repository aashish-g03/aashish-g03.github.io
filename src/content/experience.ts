import type { ExperienceItem, ExpId, LinkRef, RichText, Row } from './types';

// The nine Experience items in §7.14's list order (sources: EXP, chat-mockup.html:975–996; XS and expData,
// chat-detail.js:63–114). Metric wording is §8.5's, exactly. Leena product context is framed as the product's and linked.

const LD = (p: string) => `https://docs.leena.ai/docs/${p}.md`;
const doc = (label: string, p: string): LinkRef => ({ text: `Leena AI docs: ${label}`, href: LD(p), ext: true });
const LEENA_RL = 'Leena AI · Gurugram · Jan 2024 → now';
const FORGE_VIDEO = 'https://www.youtube.com/watch?v=zmVi0VZ6mfs';

/** The Forge plate's caption, on /experience/ (U61; Home's Forge panel drops it: repetition.md). */
export const FORGE_PLATE_CAP = 'The A2A layer, MCP tools and scoped access, built on Forge, the platform';

export const roles: { span: string; title: string }[] = [
  { span: 'Jul 2026 → now', title: 'Software Development Engineer II' },
  { span: 'Jul 2024 → Jun 2026', title: 'Software Development Engineer I' },
  { span: 'Jan 2024 → Jun 2024', title: 'Software Development Intern' },
];

/** Before Leena: the Digisigns rows (DIGI, chat-mockup.html:821). */
export const digiRows: Row[] = [
  { label: 'FastAPI · WebSocket', value: ['Screens that keep playing', { em: 'kept screens in sync and playing offline on bad connections' }] },
  { label: 'low-spec devices', value: ['About 25% fewer dropped frames on low-spec devices'] },
  { label: 'scheduling', value: ['Ads scheduled by priority, with no gaps between them'] },
];

/** Resume-to-role matching's "How it works" bullets (also its "What I worked on" rows in the owner's mock). */
const MATCHING_WORK = ['Resumes and roles as embeddings', 'ElasticSearch with an HNSW index for the nearest-neighbour search', "Checked against recruiters' own picks"];

export const experience: ExperienceItem[] = [
  {
    id: 'forge',
    title: 'Leena AI Forge',
    org: 'Leena AI',
    area: 'Agent infrastructure',
    aliases: ['mcp'],
    roleLine: 'Leena AI · Gurugram · SDE II, Jul 2026 → now',
    body: ["I worked on the agent-to-agent layer and built the MCP tools and connections behind Forge, Leena's platform for shipping AI agents."],
    stack: 'A2A · MCP · scoped auth',
    // repetition.md: no stack pill on a Leena item; its "Stack" section prints the same string.
    pills: [{ text: 'Built at Leena AI', filled: true }, { text: 'Agent infrastructure' }],
    slides: [
      {
        kind: 'scene',
        scene: 'forge-plate',
        illustrative: false,
        cap: FORGE_PLATE_CAP,
      },
      {
        kind: 'scene',
        scene: 'forge-gate',
        illustrative: false,
        cap: { text: 'Outside agents, one way in · Leena AI docs: the MCP & A2A server', href: LD('a2a-mcp-server'), ext: true },
      },
      {
        kind: 'scene',
        scene: 'forge-code',
        illustrative: false,
        cap: { text: 'Forge driven from Claude Code · Leena AI docs: Forge MCP in Claude Code', href: LD('connect-forge-mcp-to-claude-code'), ext: true },
      },
    ],
    // repetition.md: no figs; they were role dates (the role line says SDE II; Home's rows carry the history).
    // "What I worked on" (owner's pick, Dec 10): each row's fact the Forge plate's own label for it (own-svg.ts).
    worked: [
      { what: 'Agent-to-agent (A2A) layer', fact: 'A2A 1.0 spec' },
      { what: 'MCP tools and connections', fact: 'three tools' },
      { what: 'Scoped access for outside agents', fact: 'per end user' },
    ],
    context: [
      {
        title: 'Forge, for context',
        body: [
          "Forge is a conversational assistant in Leena's AI Colleagues Studio. It builds AI Colleagues, AOPs, tools and Workbench triggers from a description, and can expose selected actions of an existing MCP connection as a tool. Every request acts as the user, within their dashboard role, and every change is approved and audit-logged. Forge can also be driven from Claude Code over MCP.",
        ],
        source: doc('Forge', 'forge-overview-and-getting-started'),
      },
    ],
    links: [
      { text: 'Forge launch video', href: FORGE_VIDEO, ext: true, kind: 'YouTube · Leena AI' },
      { text: 'Forge', href: LD('forge-overview-and-getting-started'), ext: true, kind: 'Leena AI docs' },
      { text: 'MCP & A2A server', href: LD('a2a-mcp-server'), ext: true, kind: 'Leena AI docs' },
      { text: 'Forge MCP in Claude Code', href: LD('connect-forge-mcp-to-claude-code'), ext: true, kind: 'Leena AI docs' },
    ],
    deep: [
      {
        title: 'Letting outside agents in, with scoped access',
        body: [
          { kind: 'prose', text: ["Outside agents can use Leena's agent orchestrator, each limited to what it's allowed to touch."] },
          {
            kind: 'prose',
            text: [
              "Leena's MCP & A2A server lets outside agents, such as SAP Joule, Microsoft Copilot Studio, IBM watsonx Orchestrate or any MCP or A2A client, talk to an AI Colleague as a sub-agent. MCP exposes exactly three tools: ",
              { code: 'send_message' },
              ', ',
              { code: 'request_details' },
              ' and ',
              { code: 'cancel' },
              '. A2A follows the A2A 1.0 spec. One OAuth 2.0 app serves both, and every interaction is tied to a specific end user.',
            ],
          },
          { kind: 'links', links: [doc('MCP & A2A server', 'a2a-mcp-server')] },
        ],
      },
    ],
  },
  {
    id: 'streaming',
    title: 'Streaming knowledge-base answers',
    org: 'Leena AI',
    area: 'Voice & streaming',
    roleLine: LEENA_RL,
    body: ['Answers used to arrive all at once. Now they reach the user word by word, from the model all the way to the chat window.'],
    stack: 'SSE · Redis · WebSockets',
    pills: [{ text: 'Built at Leena AI', filled: true }, { text: 'Voice & streaming' }],
    slides: [
      { kind: 'scene', scene: 'streaming', illustrative: true, cap: 'The streaming path' },
      {
        kind: 'scene',
        scene: 'stream-stop',
        illustrative: false,
        cap: { text: 'Send becomes Stop · Leena AI docs: streaming and thinking', href: LD('streaming-thinking'), ext: true },
      },
    ],
    context: [
      {
        title: 'In the product, for context',
        body: [
          "Leena's chat streams answers word by word while they're written, with a status line for the current step. While a reply streams, Send becomes Stop, and stopping keeps what was written so far. The stream is Server-Sent Events over a long-lived HTTPS connection with a heartbeat every 15 seconds, and brief network drops reconnect silently.",
        ],
        source: doc('streaming and thinking', 'streaming-thinking'),
      },
    ],
    links: [
      { text: 'Streaming and thinking', href: LD('streaming-thinking'), ext: true, kind: 'Leena AI docs' },
      { text: 'Network requirements for streaming', href: LD('network-requirements-for-streaming-responses'), ext: true, kind: 'Leena AI docs' },
    ],
    deep: [{ title: "What's public", body: [{ kind: 'prose', text: ['There are no public numbers for this one.'] }] }],
  },
  {
    id: 'voice',
    title: 'Voice AI pipelines',
    org: 'Leena AI',
    area: 'Voice & streaming',
    roleLine: LEENA_RL,
    body: ['Voice agents that listen and answer fast enough to hold a conversation.'],
    stack: 'STT · TTS · streaming',
    pills: [{ text: 'Built at Leena AI', filled: true }, { text: 'Voice & streaming' }],
    slides: [
      { kind: 'scene', scene: 'voice', illustrative: true, cap: 'The voice timeline' },
      {
        kind: 'scene',
        scene: 'voice-recover',
        illustrative: false,
        cap: { text: 'Call state snapshotted to Redis · Leena AI docs: voice architecture', href: LD('voice-architecture'), ext: true },
      },
    ],
    context: [
      {
        title: 'In the product, for context',
        body: [
          "In Leena's voice agents, speech recognition, a language model and speech synthesis run as one pipeline, and every voice request goes through the same orchestrator as chat. Text chunks go to speech synthesis as they're generated, so audio plays while the rest of the answer is still being written. Live call state is snapshotted to Redis, so any pod can recover a call.",
        ],
        source: doc('voice architecture', 'voice-architecture'),
      },
    ],
    links: [
      { text: 'Voice architecture', href: LD('voice-architecture'), ext: true, kind: 'Leena AI docs' },
      { text: 'Voice calls', href: LD('voice-call'), ext: true, kind: 'Leena AI docs' },
    ],
    deep: [{ title: "What's public", body: [{ kind: 'prose', text: ['There are no published numbers for it.'] }] }],
  },
  {
    id: 'evals',
    title: 'LLM evaluation framework',
    org: 'Leena AI',
    area: 'Evals',
    roleLine: LEENA_RL,
    body: ['Tells us when an agent gets worse, by scoring it against fixed cases with an LLM judge.'],
    stack: 'tool calls · guardrails · LLM-as-judge',
    pills: [{ text: 'Built at Leena AI', filled: true }, { text: 'Evals' }],
    slides: [
      // U111c: the case types are Leena's product (the context paragraph). The drawing says so (U119: once; no caption).
      { kind: 'scene', scene: 'evals', illustrative: true },
      {
        kind: 'scene',
        scene: 'evals-runs',
        illustrative: false,
        cap: { text: "Cases from the agent's own configuration · Leena AI docs: Evals", href: LD('evals'), ext: true },
      },
    ],
    context: [
      {
        title: 'In the product, for context',
        body: [
          "Leena's Evals (beta) generates test cases from an agent's own configuration, replays them, and judges each run pass or fail on six metrics, among them hallucination and the right tool calls with the right parameters. Test cases are happy path, edge case, negative or adversarial, and each can run up to 10 times to surface non-deterministic behaviour. Three guardrails ship by default: PII detection, moderation and jailbreak.",
        ],
        source: doc('Evals', 'evals'),
      },
    ],
    links: [
      { text: 'Evals', href: LD('evals'), ext: true, kind: 'Leena AI docs' },
      { text: 'Guardrails', href: LD('guardrails'), ext: true, kind: 'Leena AI docs' },
    ],
    deep: [{ title: "What's public", body: [{ kind: 'prose', text: ['There are no public numbers for it.'] }] }],
  },
  {
    // TODO(owner): Q9 thin item
    id: 'matching',
    title: 'Resume-to-role matching',
    org: 'Leena AI',
    area: 'Search & matching',
    roleLine: LEENA_RL,
    // repetition.md: the body says what it is (answers.ts's words); the figs carry the numbers.
    body: ['It matches resumes to roles.'],
    stack: 'embeddings · ElasticSearch · HNSW',
    pills: [{ text: 'Built at Leena AI', filled: true }, { text: 'Search & matching' }],
    slides: [{ kind: 'scene', scene: 'matching', illustrative: true, cap: 'Resumes ranked against a role' }],
    figs: [
      { value: '85%', label: "agreement with recruiters' own picks, on a labelled set from the last 30 days of history" },
      { value: '~½', label: 'the time screening by hand, as recruiters reported it' },
    ],
    // "What I worked on" (owner's pick, Dec 10), from "How it works"'s own bullets; the 85% figure on the row it checks.
    worked: MATCHING_WORK.map((what, i) => (i === 2 ? { what, fig: 0 } : { what })),
    workedFrom: 'How it works',
    links: [],
    deep: [
      {
        title: 'How it works',
        body: [{ kind: 'bullets', items: MATCHING_WORK.map((w) => [w]) }],
      },
      {
        title: "What's public",
        body: [
          {
            kind: 'prose',
            text: ["The half is recruiters' own feedback, not a measurement. There's no public material on it."],
          },
        ],
      },
    ],
  },
  {
    // TODO(owner): Q9 thin item
    id: 'backend',
    title: 'Backend and infrastructure',
    org: 'Leena AI',
    area: 'Backend',
    roleLine: LEENA_RL,
    body: [
      "The key employee-sync endpoints got about 40% faster. Moving scheduled jobs onto queue workers brought job servers' memory down about a quarter, and moving them onto Lambda took about 15% off that service's infra cost (it served customer traffic and the sync jobs).",
    ],
    stack: 'RabbitMQ · Redis · Lambda · Grafana',
    pills: [{ text: 'Built at Leena AI', filled: true }, { text: 'Backend' }],
    // U111c: the shape the body describes, beside its three figures.
    slides: [{ kind: 'scene', scene: 'backend', illustrative: true }],
    figs: [
      { value: '~40%', label: 'faster, on the key employee-sync endpoints' },
      { value: '~¼', label: 'less job-server memory, on queue workers' },
      { value: '~15%', label: "off that service's infra cost, on Lambda" },
    ],
    links: [],
    // repetition.md: no "How it works"; it was the body word for word.
    deep: [
      { title: "What's public", body: [{ kind: 'prose', text: ["These are my own figures. There's nothing public to link."] }] },
    ],
  },
  {
    // TODO(owner): Q9 thin item
    id: 'debugging',
    title: 'Internal debugging agent',
    org: 'Leena AI',
    area: 'Internal tools',
    roleLine: LEENA_RL,
    body: ['An internal agent that helps engineers debug, with role-based access and personal data filtered out.'],
    stack: 'FastAPI',
    pills: [{ text: 'Built at Leena AI', filled: true }, { text: 'Internal tools' }],
    slides: [],
    context: [
      {
        title: 'Not the Debugging Console',
        body: [
          "Leena's product has a public Debugging Console, a turn-by-turn view of how the orchestrator decides. This agent is a separate internal tool for engineers, not that feature.",
        ],
        source: doc('Debugging Console', 'debugging-console'),
      },
    ],
    links: [],
    // repetition.md: no "How it works"; it was the body as bullets.
    deep: [
      { title: "What's public", body: [{ kind: 'prose', text: ["It's internal, so there's nothing public to show or link."] }] },
    ],
  },
  {
    // TODO(owner): Q9 thin item
    id: 'forms',
    title: 'No-code form builder',
    org: 'Leena AI',
    area: 'Workflows',
    roleLine: LEENA_RL,
    // repetition.md: the body says what it is; the fig keeps the number and its provenance.
    body: ['A no-code form builder for HR teams.'],
    pills: [{ text: 'Built at Leena AI', filled: true }, { text: 'Workflows' }],
    slides: [
      {
        kind: 'scene',
        scene: 'forms-build',
        illustrative: false,
        cap: { text: 'A field dragged onto a draft form · Leena AI docs: create a form', href: LD('create-a-form'), ext: true },
      },
    ],
    figs: [{ value: '~60%', label: "fewer setup errors, from solution consultants' feedback and fewer setup tickets" }],
    context: [
      {
        title: 'In the product, for context',
        body: [
          "Forms in Leena's Workflows Studio are built from drag-and-drop form and field components. A form can be drafted, edited, duplicated, deleted and restored to its last published version.",
        ],
        source: doc('create a form', 'create-a-form'),
      },
    ],
    links: [{ text: 'Create a form', href: LD('create-a-form'), ext: true, kind: 'Leena AI docs' }],
    deep: [
      {
        title: "What's public",
        body: [{ kind: 'prose', text: ["There's nothing public on the builder itself."] }],
      },
    ],
  },
  {
    id: 'digisigns',
    title: 'Digisigns',
    org: 'Delhi · Jan 2023 → Dec 2023',
    roleLine: 'Co-founder and head of mobile engineering · Delhi · Jan 2023 → Dec 2023',
    // repetition.md: the body is the old "What I built" sentence; no "2023" pill (the role line dates it).
    body: ['I co-founded Digisigns and led mobile engineering for its digital-signage platform, getting playback to run without gaps on Android TV, Tizen and custom hardware.'],
    pills: [{ text: 'Co-founder', filled: true }, { text: 'FastAPI · WebSocket' }],
    slides: [],
    figs: [{ value: '~25%', label: 'fewer dropped frames on low-spec devices' }],
    links: [{ text: 'digisigns.com', href: 'https://digisigns.com', ext: true, kind: 'Website' }],
    deep: [
      {
        title: 'What I built',
        body: [
          {
            kind: 'bullets',
            items: [
              [{ em: 'Screens that keep playing' }, ' Built the services that kept screens in sync and playing offline on bad connections. ', { code: 'FastAPI · WebSocket' }],
              // repetition.md: no dropped-frames bullet; the fig carries the 25% in its canonical wording.
              [{ em: 'Priority-based ad scheduling' }, ' Scheduled ads by priority, with no gaps between them.'],
            ],
          },
        ],
      },
    ],
  },
];

export function expById(id: ExpId): ExperienceItem {
  const x = experience.find((e) => e.id === id);
  if (!x) throw new Error(`no experience item ${id}`);
  return x;
}

/**
 * /experience/'s heading line and opener, verbatim from the mockup's renderExperience (chat-mockup.html:1007–1008): the
 * count follows the list. Awards are a Home section (§4.1), so their link is /#awards.
 */
export const experiencePage: { meta: string; metaPhone: string; line: RichText } = {
  // Owner ruling, 2026-12-03 (U33): the heading line's cue; at or below bp-drawer, where the list leads, the phone cue.
  meta: 'newest first',
  metaPhone: 'tap one to read it',
  line: ["Everything I've worked on, in one place. Leena AI first, then Digisigns. Awards have ", { link: { text: 'their own section ›', href: '/#awards' } }],
};

/**
 * The list's company groups (owner ruling, 2026-12-03, U33; verbatim): a quiet label over each run of rows. Not the old
 * "Also at Leena" tier heading (§7.14): one label per company, in list order.
 */
export const expGroups: { label: string; ids: ExperienceItem['id'][] }[] = [
  { label: 'Leena AI · Jan 2024 → now', ids: experience.filter((x) => x.org === 'Leena AI').map((x) => x.id) },
  { label: 'Digisigns · 2023', ids: ['digisigns'] },
];

/**
 * Each row's place in the one-column grid at or below bp-drawer (§7.14: each article in the row after its item), counting
 * the group labels: a label, then each item followed by its article.
 */
export function expRows(): { labels: number[]; item: Record<string, number>; art: Record<string, number> } {
  const labels: number[] = [];
  const item: Record<string, number> = {};
  const art: Record<string, number> = {};
  let r = 1;
  for (const g of expGroups) {
    labels.push(r++);
    for (const id of g.ids) {
      item[id] = r++;
      art[id] = r++;
    }
  }
  return { labels, item, art };
}
