import { about } from './about';
import type { Answer, DirectRule, LinkRef } from './types';
import { posts } from './writing';

// Long answers (ANS, chat-mockup.html:872–897), the topic, about and human answers (§7.11.2), the off-Home `short`
// lines (§7.11.3) and the router's direct sentences (§7.11.1). Every sentence restates a page fact.

const W1 = 'https://dev.to/aashish_g/i-gave-claude-code-a-crew-codex-and-gemini-found-a-race-in-the-plugin-that-runs-them-10jn';
const W3 = 'https://dev.to/aashish_g/same-ai-with-and-without-memory-a-falkordb-graph-took-issue-routing-from-18-to-74-3812';
const CREW = 'https://github.com/aashish-g03/crewmate';
const HANDOFF_LIVE = 'https://handoff-graph.up.railway.app/';
const HANDOFF_REPO = 'https://github.com/aashish-g03/handoff-graph';
const SPARK = 'https://github.com/aashish-g03/spark-lakehouse-etl';
const LD = (p: string) => `https://docs.leena.ai/docs/${p}.md`;
const ext = (text: string, href: string): LinkRef => ({ text, href, ext: true });

const project = (name: string) => ({
  short: `That's on my projects board. I've put ${name} in the scanner.`,
  shortPhone: `That's on my projects board. I've opened ${name}.`,
});
const expShort = (name: string) => ({ short: `That's on my Experience page. I've opened ${name}.` });
const boardShort = {
  short: 'Those are on my projects board. Drag one into the scanner, or press it.',
  shortPhone: 'Those are on my projects board. Tap one to read it.',
};
const BOARD_TEXT =
  "Four projects: Handoff Graph, crewmate, spark-lakehouse-etl and Resume Forge. Handoff Graph is the one with numbers: the same AI, with and without a memory of who hands issues to whom. crewmate hands Claude Code's tasks to Codex and Gemini as background jobs. spark-lakehouse-etl is a data pipeline that checks itself, and Resume Forge is the one I'm building now.";

export const answers: Record<Answer['key'], Answer> = {
  'handoff-graph': {
    key: 'handoff-graph',
    open: { label: 'Open Handoff Graph', href: '/projects/handoff-graph/' },
    text: [
      "Two agents share one FalkorDB graph. A learner is the only writer, and records every handoff with a timestamp; a read-only router reads that memory as it stood when an issue arrived, so it can never see the future. A decision model answers one narrow question per candidate, and plain code decides whether to route the issue, keep it or ask a human. On 1,133 held-out VS Code issues that took it from 18.4% to 74.3% right first time, and from asking a human 66.5% of the time to 3.7%. The limit: it's a replay on public data, and on a first guess it doesn't beat VS Code's own classifier, 74.3% against 76.9%.",
    ],
    links: [ext('Live demo', HANDOFF_LIVE), ext('Repo', HANDOFF_REPO), ext('Write-up', W3)],
    ...project('Handoff Graph'),
  },
  crewmate: {
    key: 'crewmate',
    open: { label: 'Open crewmate', href: '/projects/crewmate/' },
    text: [
      "Each job is a detached runner process, started on demand, with no daemon and no pool. The runner drives one vendor CLI, Codex through codex exec or Gemini through agy, and is the only writer of that job's state, so every tool step streams back into the conversation as it happens. Every job ends in an explicit state, done, failed, timeout or canceled, with the reason and any denied tools. It's read-only by default: one lock file and a short mutex allow one writing job per folder, while read-only jobs run in parallel. When Codex and Gemini critiqued crewmate itself, both found the same race in that lock; it's fixed now.",
    ],
    links: [ext('Repo', CREW), ext('Launch post', W1)],
    ...project('crewmate'),
  },
  'spark-lakehouse-etl': {
    key: 'spark-lakehouse-etl',
    open: { label: 'Open spark-lakehouse-etl', href: '/projects/spark-lakehouse-etl/' },
    text: [
      "It takes a nightly batch of financial transactions, partitioned by date. Schema validation sets bad records aside in a quarantine instead of dropping them, and duplicates are removed. History is kept as SCD Type 2: the old row is expired, then the new one appended. Every run is reconciled against the day's manifest, so a missing or extra record shows up. The limit: it runs on synthetic data the repo generates, not a real ledger.",
    ],
    links: [ext('Repo', SPARK)],
    ...project('spark-lakehouse-etl'),
  },
  'resume-forge': {
    key: 'resume-forge',
    open: { label: 'Open Resume Forge', href: '/projects/resume-forge/' },
    text: [
      "It's the one I'm building now. It reads a job description and shows what a resume is missing, keeps git-like versions you can roll back and compare, tracks applications on a kanban board and exports an ATS-friendly PDF. The stack is Next.js, Fastify, Postgres and Redis. The repos are private while it's in progress, so there's no link yet.",
    ],
    links: [],
    ...project('Resume Forge'),
  },
  board: {
    key: 'board',
    open: { label: 'Open the projects board', href: '/projects/' },
    text: [BOARD_TEXT],
    links: [],
    ...boardShort,
  },
  forge: {
    key: 'forge',
    open: { label: 'Open Leena AI Forge', href: '/experience/#forge' },
    text: [
      "I built the agent-to-agent layer and the MCP tools and connections behind Forge, Leena's platform for shipping AI agents. Forge itself is a conversational assistant in Leena's AI Colleagues Studio: it builds AI Colleagues, tools and triggers from a description, acting as the user within their role, and every change is approved and audit-logged. The outside-agent side lets other agents use Leena's orchestrator, each limited to what it's allowed to touch. In the product, Leena's MCP & A2A server lets agents such as Microsoft Copilot Studio, or any MCP or A2A client, talk to an AI Colleague as a sub-agent, with one OAuth app for both and every interaction tied to a specific user.",
    ],
    links: [ext('Forge · Leena docs', LD('forge-overview-and-getting-started')), ext('MCP & A2A · Leena docs', LD('a2a-mcp-server')), ext('Launch video', 'https://www.youtube.com/watch?v=zmVi0VZ6mfs')],
    ...expShort('Leena AI Forge'),
  },
  worklog: {
    key: 'worklog',
    open: { label: 'Open my Leena work log', href: '/experience/#streaming' },
    text: [
      "Five more pieces beside Forge. Streaming answers word by word, from the model to the chat window; voice agents fast enough to hold a conversation; an evaluation framework that scores agents against fixed cases with an LLM judge; resume-to-role matching, with 85% agreement with recruiters' own picks, on a labelled set from the last 30 days of history, where recruiters reported spending about half the time screening by hand; and backend work where the key employee-sync endpoints got about 40% faster, with about 15% off that service's infra cost (it served customer traffic and the sync jobs).",
    ],
    links: [],
    ...expShort('my Leena work log'),
  },
  streaming: {
    key: 'streaming',
    open: { label: 'Open Streaming answers', href: '/experience/#streaming' },
    text: [
      "Answers used to arrive all at once. Now they reach the user word by word, from the model all the way to the chat window, over SSE, Redis and WebSockets. In Leena's product the stream carries a status line for the current step, Send becomes Stop while it streams, and brief network drops reconnect silently. There are no public numbers for this one.",
    ],
    links: [ext('Streaming · Leena docs', LD('streaming-thinking'))],
    ...expShort('Streaming answers'),
  },
  voice: {
    key: 'voice',
    open: { label: 'Open Voice AI pipelines', href: '/experience/#voice' },
    text: [
      "Voice agents that listen and answer fast enough to hold a conversation, built from speech-to-text, text-to-speech and streaming. In Leena's product, every voice request goes through the same orchestrator as chat, and audio starts playing while the rest of the answer is still being written. There are no published numbers for it.",
    ],
    links: [ext('Voice architecture · Leena docs', LD('voice-architecture'))],
    ...expShort('Voice AI pipelines'),
  },
  evals: {
    key: 'evals',
    open: { label: 'Open LLM evaluation framework', href: '/experience/#evals' },
    text: [
      "It tells us when an agent gets worse, by scoring it against fixed cases with an LLM judge, and it checks tool calls and guardrails as well as the answers. In Leena's product, Evals generates test cases from an agent's own configuration, replays them, and judges each run pass or fail on metrics such as hallucination and the right tool calls. There are no public numbers for it.",
    ],
    links: [ext('Evals · Leena docs', LD('evals'))],
    ...expShort('LLM evaluation framework'),
  },
  matching: {
    key: 'matching',
    open: { label: 'Open Resume-to-role matching', href: '/experience/#matching' },
    text: [
      "It matches resumes to roles: 85% agreement with recruiters' own picks, on a labelled set from the last 30 days of history. Recruiters reported spending about half the time screening by hand; that's their own feedback, not a measurement. It's built on embeddings, with ElasticSearch and an HNSW index for the nearest-neighbour search. There's no public material on it, so those lines are the whole story I can tell here.",
    ],
    links: [],
    ...expShort('Resume-to-role matching'),
  },
  backend: {
    key: 'backend',
    open: { label: 'Open Backend and infrastructure', href: '/experience/#backend' },
    text: [
      "The key employee-sync endpoints got about 40% faster. I moved scheduled jobs onto queue workers, which brought job servers' memory down about a quarter, and onto Lambda, which took about 15% off that service's infra cost (it served customer traffic and the sync jobs). The stack: RabbitMQ, Redis, Lambda and Grafana. There are no public figures beyond these.",
    ],
    links: [],
    ...expShort('Backend and infrastructure'),
  },
  debugging: {
    key: 'debugging',
    open: { label: 'Open Internal debugging agent', href: '/experience/#debugging' },
    text: [
      "An internal agent that helps engineers debug, with role-based access and personal data filtered out. It's built on FastAPI. It's internal, so there's nothing public to link.",
    ],
    links: [],
    ...expShort('Internal debugging agent'),
  },
  forms: {
    key: 'forms',
    open: { label: 'Open No-code form builder', href: '/experience/#forms' },
    text: [
      "A no-code form builder for HR teams, with about 60% fewer setup errors, from solution consultants' feedback and fewer setup tickets. For context, forms in Leena's Workflows Studio are built from drag-and-drop form and field components, with drafts, duplicates and a restore to the last published version.",
    ],
    links: [ext('Forms · Leena docs', LD('create-a-form'))],
    ...expShort('No-code form builder'),
  },
  digisigns: {
    key: 'digisigns',
    open: { label: 'Open Digisigns', href: '/experience/#digisigns' },
    text: [
      'In 2023 I co-founded Digisigns, a digital-signage platform, and led its mobile engineering. I built the services that kept screens in sync and playing offline on bad connections, with FastAPI and WebSockets. Playback runs on Android TV, Tizen and custom hardware, with about 25% fewer dropped frames on low-spec devices, and ads are scheduled by priority with no gaps between them.',
    ],
    links: [ext('digisigns.com', 'https://digisigns.com')],
    ...expShort('Digisigns'),
  },

  // Topic answers (§7.11.2).
  projects: { key: 'projects', open: { label: 'Open the projects board', href: '/projects/' }, text: [BOARD_TEXT], links: [], ...boardShort },
  experience: {
    key: 'experience',
    open: { label: 'Open Forge', href: '/experience/#forge' },
    text: [
      "At Leena AI, since January 2024: I started as an intern and I'm an SDE II now. The piece I'd lead with is Forge, where I built the agent-to-agent layer and the MCP tools and connections. Leena AI is about 300 people.",
    ],
    links: [],
    short: "That's on my Experience page. I've opened Forge, the piece I'd lead with.",
  },
  writing: {
    key: 'writing',
    text: ['Three posts on dev.to so far, newest first.'],
    links: posts.map((p) => ext(p.title, p.href)),
  },
  awards: {
    key: 'awards',
    open: { label: 'Go to Awards', href: '/#awards' },
    text: ['Three so far: HackerRank Orchestrate, rank #60 of 3,062; the AWS Agentic AI Football Cup, which my team won; and an award from Leena.'],
    links: [],
  },
  // proposed (§7.11.2): the EmailJS wording for the contact topic.
  contact: { key: 'contact', text: ['Happy to hear from you. Your question is in the message form below; SEND delivers it to me.'], links: [] },
  home: { key: 'home', text: ["Hi. Ask me about my projects, my work at Leena, or what I've written."], links: [] },
  about: { key: 'about', open: { label: 'Go to About', href: '/#about' }, text: [about], links: [] },
  // The owner's personal answers, verbatim (.superpowers/coord/content/owner-personal-answers.md, FINAL 2 and 4; the
  // size sentence in `experience` is FINAL 1). Routed by exact phrase (router-index PERSONAL); never the human hand-off's.
  'why-leena': {
    key: 'why-leena',
    text: [
      "I joined Leena as a backend intern and moved into the agent work, which is the part I'm most interested in: how autonomous agents make decisions and handle people's everyday questions.",
    ],
    links: [],
  },
  drive: { key: 'drive', text: ["Interesting problems, and the feeling that I'm still getting better at the work."], links: [] },
  // proposed (§7.11.2): the human hand-off.
  human: { key: 'human', text: ['That one is for me to answer myself. Your question is in the message form below; SEND delivers it to me.'], links: [] },
};

/**
 * Owner copy (Dec 9), each the first sentence of a routed answer: his stack (before the projects board answer), and the
 * résumé placeholder (before the experience answer) until the owner sends a résumé URL.
 */
export const STACK_FIRST =
  'Python with FalkorDB and MCP for Handoff Graph, Node.js for crewmate, PySpark and Iceberg for spark-lakehouse-etl, and Next.js, Fastify, Postgres and Redis for Resume Forge.';
export const RESUME_FIRST = "There's no résumé file here; the Experience page is the long version.";

/** The direct sentences (§7.11.1), row for row. `keys` and `intent` run on the normalised question. */
export const directRules: DirectRule[] = [
  { item: 'crewmate', keys: /\bkimi\b/i, neutral: 'crewmate runs Codex and Gemini.', evidence: ['Codex and Gemini'] },
  {
    item: 'crewmate',
    keys: /\b(gemini|agy|antigravity)\b/i,
    neutral: "Gemini runs through agy, Google's Antigravity CLI.",
    intent: /^(does|do|can|will) crewmate (work|run) with gemini$/i,
    polar: "Yes: Gemini runs through agy, Google's Antigravity CLI.",
    evidence: ['the Antigravity CLI, agy'],
  },
  {
    item: 'crewmate',
    keys: /\bcodex\b/i,
    neutral: 'Codex runs through codex exec --json.',
    intent: /^(does|do|can|will) crewmate (work|run) with codex$/i,
    polar: 'Yes: Codex runs through codex exec --json.',
    evidence: ['codex exec --json'],
  },
  {
    item: 'crewmate',
    keys: /\b(open source|public|repo|github)\b/i,
    neutral: 'It is public on GitHub, at aashish-g03/crewmate.',
    intent: /^is crewmate (open source|public|on github)$/i,
    polar: 'Yes: it is public on GitHub, at aashish-g03/crewmate.',
    evidence: ['Public repo', 'aashish-g03/crewmate'],
  },
  {
    item: 'crewmate',
    keys: /\binstall/i,
    neutral: 'Two commands: /plugin marketplace add aashish-g03/crewmate, then /plugin install crewmate@crewmate.',
    evidence: ['/plugin marketplace add aashish-g03/crewmate', '/plugin install crewmate@crewmate'],
  },
  {
    item: 'crewmate',
    keys: /\b(write|edit|change|modify)\b.*\b(file|files|code)\b|\bread only\b/i,
    neutral: 'Read-only by default; --write or --yolo opts in.',
    evidence: ['Read-only by default', '--write', '--yolo'],
  },
  {
    item: 'crewmate',
    keys: /\b(daemon|background|outlive|outlives|close)\b/i,
    neutral: 'Each job is a detached runner, started on demand, that outlives the session: no daemon, no pool.',
    evidence: ['no daemon, no pool', 'outlives the session'],
  },
  {
    item: 'handoff-graph',
    keys: /\b(how well|how accurate|how good|accuracy|does it work|did it work|numbers?)\b/i,
    neutral: 'With graph memory it routed 74.3% of 1,133 held-out issues to the right owner, against 18.4% without.',
    evidence: ['74.3%', '1,133 held-out', '18.4%'],
  },
  {
    item: 'handoff-graph',
    keys: /\b(open source|public|repo|github)\b/i,
    neutral: 'The repo is public, with a live demo.',
    intent: /^is (handoff graph|handoff) (open source|public|on github)$/i,
    polar: 'Yes: the repo is public, with a live demo.',
    evidence: ['Repo', 'Live demo'],
  },
  {
    // Owner copy (Dec 9): "do you know python?".
    item: 'handoff-graph',
    keys: /\bpython\b/i,
    neutral: 'Handoff Graph is written in Python, with FalkorDB and MCP.',
    evidence: ['Python · FalkorDB · MCP'],
  },
  {
    item: 'resume-forge',
    keys: /\b(open source|public|repo|github|available|live)\b/i,
    neutral: "It's in progress, and its repos are private.",
    intent: /^is resume forge (open source|public|on github|available|live)$/i,
    polar: "Not yet: it's in progress, and its repos are private.",
    evidence: ['In progress', 'repos are private'],
  },
  {
    item: 'spark-lakehouse-etl',
    keys: /\b(test|tests|tested)\b/i,
    neutral: 'The code has 26 tests.',
    intent: /^(does|do) (spark lakehouse etl|spark lakehouse|spark) have tests$/i,
    polar: 'Yes: the code has 26 tests.',
    evidence: ['26 tests'],
  },
  {
    item: 'forge',
    keys: /\b(mcp|a2a|agent to agent)\b/i,
    neutral: 'I built the agent-to-agent layer and the MCP tools and connections behind Forge.',
    intent: /^did you (build|make) (the )?(mcp tools|a2a layer|agent to agent layer)( (on|for|behind) forge)?$/i,
    polar: 'Yes: I built the agent-to-agent layer and the MCP tools and connections behind Forge.',
    evidence: ['the agent-to-agent layer and the MCP tools and connections behind Forge'],
  },
  {
    // Not in §7.11.1's table (lead ruling, checkpoint 2): "how accurate is the resume matching" gets the measured fact.
    item: 'matching',
    keys: /\b(accurate|accuracy|how well|how good)\b/i,
    neutral: "85% agreement with recruiters' own picks, on a labelled set from the last 30 days of history.",
    evidence: ["85% agreement with recruiters' own picks, on a labelled set from the last 30 days of history"],
  },
  {
    item: 'forms',
    keys: /\b(how much|fewer|errors?|impact)\b/i,
    neutral: "About 60% fewer setup errors, from solution consultants' feedback and fewer setup tickets.",
    evidence: ["60% fewer setup errors, from solution consultants' feedback and fewer setup tickets"],
  },
];

export { TEMPLATES } from './templates';
