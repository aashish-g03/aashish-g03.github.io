import { ART_SECTION } from './ids';
import { roles, digiRows } from './experience';
import { site } from './site';
import type { ArtId, ConvItem, Panel, RichText, SectionId } from './types';
import { CREW_RUN_CAP, CRITIQUE_CAP, ROUTE_CAP, SPARK_CAP, projectBySlug } from './work';
import { posts } from './writing';

// The Home script (CONVS.home, chat-mockup.html:900–957; §4.5) and the six panels (ART, :825–864; §7.8).

/** The 74.3% is the repo's own figure; the dev.to post rounds it to 74% (C6). */
const HANDOFF_RESULTS = 'https://github.com/aashish-g03/handoff-graph/blob/main/docs/RESULTS.md';
const CREW = 'https://github.com/aashish-g03/crewmate';

/** Contact's direct route (Home's Contact zone, and /contact/ under its intro: wow-v4 U70). */
export const WRITE_DIRECTLY: RichText = [
  'Or write directly to ',
  { link: { text: site.email, href: `mailto:${site.email}` } },
  '. I read everything that comes in.',
];

export const home: ConvItem[] = [
  // The intro is a bare heading (§4.5; the mockup's `{ head: ['aashish', null] }`): the signature and "aashish", with no
  // question, router line or heading row. Its rule is only the section boundary; it draws nothing.
  { kind: 'rule', sec: 'intro' },
  { kind: 'bare', agent: 'aashish' },
  { kind: 'prose', lead: true, text: ["Hi, I'm Aashish."] },
  {
    kind: 'prose',
    text: [
      "Most of what I build ships at Leena AI. The rest I build on my own, to see what actually works. Scroll and I'll take you through it, or ask me something in the bar below.",
    ],
  },

  { kind: 'rule', sec: 'projects' },
  { kind: 'question', text: 'What have you built?' },
  { kind: 'agent', agent: 'projects' },
  { kind: 'heading', agent: 'projects', text: "Things I've built", sub: '4 projects · 3 public, 1 in progress' },
  // repetition.md: the figures are the panel's (its compare block, 4 cm below); the prose keeps the one line that frames it.
  { kind: 'prose', text: ["The one I'd show you first: the same AI, run with and without a memory of who hands issues to whom."] },
  { kind: 'panel', art: 'handoff' },
  {
    kind: 'prose',
    text: [
      "Next, crewmate: a second opinion from another vendor's model, without leaving Claude Code. It installs with ",
      { cite: { text: '2 commands', marker: 'repo', source: 'GitHub · aashish-g03/crewmate', href: CREW } },
      ' and has no dependencies.',
    ],
  },
  { kind: 'panel', art: 'crewmate' },
  { kind: 'prose', text: ["And a data one: spark-lakehouse-etl, where the interesting part is what happens to the records that don't fit."] },
  { kind: 'panel', art: 'spark' },
  // repetition.md: the board's bar and rest card give the instruction; the prose doesn't repeat it (one text for both widths).
  { kind: 'prose', text: ["All four side by side. Resume Forge is the one I'm building now."] },
  { kind: 'panel', art: 'board' },

  { kind: 'rule', sec: 'experience' },
  { kind: 'question', text: 'Where do you work?' },
  { kind: 'agent', agent: 'experience' },
  { kind: 'heading', agent: 'experience', text: 'Where I work', sub: 'Leena AI · Jan 2024 → now' },
  // repetition.md: the role rows carry intern → SDE II.
  { kind: 'prose', text: ['At Leena AI, since January 2024.'] },
  { kind: 'rows', rows: roles.map((r) => ({ label: r.span, value: [r.title] })) },
  { kind: 'prose', text: ["The piece I'd lead with is Forge."] },
  { kind: 'panel', art: 'forge' },
  // repetition.md: no lead-in; the work log's bar ("the rest of the work log") says it on the panel, which stands alone.
  { kind: 'panel', art: 'worklog' },

  { kind: 'rule', sec: 'awards' },
  { kind: 'question', text: "Anything you've won?" },
  { kind: 'agent', agent: 'aashish', read: 'awards' },
  { kind: 'heading', agent: 'aashish', text: 'Awards', sub: '3 awards · 2024 → 2026' },
  { kind: 'prose', text: ['Three so far, newest first: a contest, a cup my team won, and an award from Leena.'] },
  { kind: 'awards' },

  { kind: 'rule', sec: 'before' },
  { kind: 'question', text: 'What did you do before Leena?' },
  { kind: 'agent', agent: 'experience', read: 'digisigns' },
  { kind: 'heading', agent: 'experience', text: 'Before Leena', sub: 'Digisigns · 2023' },
  { kind: 'prose', text: ['In 2023 I co-founded Digisigns, a digital-signage platform, and led its mobile engineering.'] },
  { kind: 'rows', rows: digiRows },
  { kind: 'linkRow', text: 'View all experience', href: '/experience/' },

  { kind: 'rule', sec: 'writing' },
  { kind: 'question', text: 'Have you written about any of it?' },
  { kind: 'agent', agent: 'writing' },
  { kind: 'heading', agent: 'writing', text: 'Writing', sub: '3 posts on dev.to' },
  { kind: 'prose', text: ['Three posts on dev.to so far, newest first.'] },
  { kind: 'rows', rows: posts.map((p) => ({ label: p.date, iso: p.iso, value: [p.title], href: p.href })) },

  { kind: 'rule', sec: 'about' },
  { kind: 'question', text: 'Who are you, outside the work?' },
  { kind: 'agent', agent: 'aashish', read: 'about' },
  { kind: 'heading', agent: 'aashish', text: 'Outside the work', sub: 'Delhi NCR · DTU' },
  { kind: 'prose', text: [site.about] },

  { kind: 'rule', sec: 'contact' },
  { kind: 'question', text: 'How do I reach you?' },
  { kind: 'agent', agent: 'aashish', read: 'contact' },
  { kind: 'heading', agent: 'aashish', text: 'Get in touch', sub: 'a message form, below' },
  // proposed (§7.6.6): the Contact answer for the EmailJS send, replacing the mockup's mail-app lines.
  { kind: 'prose', text: ['Email me, or write in the message form below. SEND delivers it to my inbox.'] },
  { kind: 'prose', text: WRITE_DIRECTLY },
];

const crewmate = projectBySlug('crewmate');
const spark = projectBySlug('spark-lakehouse-etl');

// repetition.md (owner, Dec 4): the four item panels' bars carry the name alone; the kicker is the one metadata row. The
// board and the work log keep their instructions: their bodies don't say what they are without it.
export const panels: Record<ArtId, Panel> = {
  handoff: {
    id: 'handoff',
    name: 'Handoff Graph',
    tier: 'A',
    card: { kicker: 'Handoff Graph · replay', tile: '18.4% → 74.3%', line: 'right first time, once the agent remembers handoffs' },
    bar: { title: 'Handoff Graph' },
    body: [
      {
        kind: 'compare',
        heading: '1,133 held-out VS Code issues · same AI and decision code · only the memory differs',
        rows: [
          { label: 'Right first time', from: '18.4%', to: '74.3%', fromPct: 18.4, toPct: 74.3 },
          { label: 'Asked a human', from: '66.5%', to: '3.7%', fromPct: 66.5, toPct: 3.7 },
        ],
      },
      {
        kind: 'prose',
        // The results' source marker sits on the caveat's own word (repetition.md owner call 1; it was on the Home prose).
        text: [
          'A ',
          { cite: { marker: 'replay', source: 'GitHub · handoff-graph results', href: HANDOFF_RESULTS } },
          " on public VS Code data, not deployed at Microsoft. On a first guess it doesn't beat VS Code's own classifier, 74.3% against 76.9%. A second held-out period, 3,064 issues, replicated the gain.",
        ],
      },
      { kind: 'links', links: [{ text: 'Handoff Graph on the projects board ›', href: '/projects/handoff-graph/' }] },
      {
        kind: 'shot',
        media: {
          kind: 'img',
          // U73 k, F7 (owner option b): the demo's result line over its candidate rows; U108: uncut, captured from the live
          // demo's recorded answer reflowed at a narrow width (export-media IMAGES). The alt says only what it shows.
          src: '/media/handoff-route-list.webp',
          alt: "The Handoff Graph demo routing to @connor4312, who leads by 0.79, and the candidate list: @connor4312, @pwang347 and @mrleemurray received 5, 4 and 4 of @aeschli's 151 issues, @aeschli kept 124 of 151, and @hediet received 11",
          dark: true,
          caption: ROUTE_CAP,
        },
      },
    ],
  },
  crewmate: {
    id: 'crewmate',
    name: 'crewmate',
    tier: 'A',
    card: {
      kicker: 'crewmate · v1.1.0',
      line: "Hands Claude Code's tasks to Codex and Gemini as background jobs",
      media: { kind: 'img', src: '/media/crewmate-critique-brief-poster.webp', alt: '' },
    },
    bar: { title: 'crewmate' },
    body: [
      { kind: 'kicker', text: `${crewmate.status} · ${crewmate.stack}`, dot: crewmate.hue },
      { kind: 'lede', text: crewmate.one },
      { kind: 'bullets', items: crewmate.how },
      {
        kind: 'gif',
        media: {
          ...(crewmate.slides[0] as Extract<Panel['body'][number], { kind: 'gif' }>['media']),
          caption: CRITIQUE_CAP,
        },
      },
      // U111a: the five-box drawing became the README's critique run, replayed at its real pace, under the terminal.
      { kind: 'scene', media: { kind: 'scene', scene: 'crew-run', illustrative: false, caption: CREW_RUN_CAP } },
    ],
  },
  spark: {
    id: 'spark',
    name: 'spark-lakehouse-etl',
    tier: 'A',
    card: {
      kicker: 'spark-lakehouse-etl · public repo',
      line: 'A pipeline for financial transactions',
      media: { kind: 'scene', scene: 'spark', illustrative: true },
    },
    bar: { title: 'spark-lakehouse-etl' },
    body: [
      { kind: 'kicker', text: `${spark.status} · ${spark.stack}`, dot: spark.hue },
      { kind: 'lede', text: spark.one },
      // uiux U91 (owner: the approved cuts): no bullets here; the diagram and the scene already tell the four steps.
      { kind: 'drawing', slug: 'spark-lakehouse-etl', label: 'Ingest, validate with a quarantine, an SCD Type 2 merge, then a reconciliation check' },
      {
        kind: 'scene',
        media: {
          kind: 'scene',
          scene: 'spark',
          illustrative: true,
          caption: SPARK_CAP,
        },
      },
    ],
  },
  board: {
    id: 'board',
    name: 'Projects board',
    tier: 'A',
    card: { kicker: '4 projects', line: 'Drag one into the scanner to read it', phoneLine: 'Tap one to read it' },
    bar: { title: 'Projects', instruction: 'drag a card into the scanner, or press it', phoneInstruction: 'tap one to read it' },
    body: [{ kind: 'board' }],
  },
  forge: {
    id: 'forge',
    name: 'Leena AI Forge',
    tier: 'A',
    card: {
      kicker: 'Leena AI',
      line: 'Forge: I worked on the A2A layer and built the MCP tools.',
      // Our own Forge plate, the picture /experience/ shows for the same work (U61, B8; was Leena's launch still).
      media: { kind: 'scene', scene: 'forge-plate', illustrative: false },
    },
    bar: { title: 'Leena AI Forge' },
    body: [
      // repetition.md: no caption or kicker on Home; the plate and the lede say it once (/experience/ keeps the caption).
      { kind: 'scene', media: { kind: 'scene', scene: 'forge-plate', illustrative: false } },
      // U110: under the plate, /experience/'s other two Forge slides as a strip (read from experience.ts).
      { kind: 'expStrip', exp: 'forge', from: 1 },
      { kind: 'lede', text: "I worked on the agent-to-agent layer and built the MCP tools and connections behind Forge, Leena's platform for shipping AI agents." },
      // Update 8 copy §1 (owner-approved, verbatim).
      {
        kind: 'bullets',
        items: [
          ["Outside agents can use Leena's agent orchestrator, each limited to what it's allowed to touch."],
          ['SAP Joule, Microsoft Copilot Studio, IBM watsonx Orchestrate or any MCP or A2A client can call an AI Colleague as a sub-agent.'],
          ['Three MCP tools, ', { code: 'send_message' }, ', ', { code: 'request_details' }, ' and ', { code: 'cancel' }, ', on A2A 1.0.'],
          ['One OAuth 2.0 app serves both, and every interaction is tied to a specific end user.'],
        ],
      },
      { kind: 'links', links: [{ text: 'Forge on the Experience page ›', href: '/experience/#forge' }] },
      // U110: /experience/'s "What I worked on", stack line and the two approved links (read from experience.ts).
      { kind: 'expFacts', exp: 'forge', links: ['MCP & A2A server', 'Forge MCP in Claude Code'] },
    ],
  },
  worklog: {
    id: 'worklog',
    name: 'Leena work log',
    tier: 'A',
    card: { kicker: 'Leena AI · work log', tile: 'streaming / voice · evals / matching', line: '5 more pieces: streaming, voice, evals, matching, backend' },
    bar: { title: 'Leena AI', instruction: 'the rest of the work log' },
    body: [
      {
        kind: 'metricTiles',
        groups: [
          {
            title: 'Resume-to-role matching',
            tiles: [
              { value: '85%', label: "agreement with recruiters' own picks, on a labelled set from the last 30 days of history" },
              { value: '~½', label: 'the time screening by hand, as recruiters reported it' },
            ],
          },
          {
            title: 'Backend and infrastructure',
            tiles: [
              { value: '~40%', label: 'faster, on the key employee-sync endpoints' },
              { value: '~¼', label: 'less job-server memory, on queue workers' },
              { value: '~15%', label: "off that service's infra cost, on Lambda" },
            ],
          },
        ],
      },
      {
        kind: 'sceneTiles',
        tiles: [
          {
            scene: 'streaming',
            title: 'Streaming knowledge-base answers',
            line: 'Answers used to arrive all at once. Now they reach the user word by word, from the model all the way to the chat window.',
            stack: 'SSE · Redis · WebSockets',
          },
          {
            scene: 'voice',
            title: 'Voice AI pipelines',
            line: 'Voice agents that listen and answer fast enough to hold a conversation.',
            stack: 'STT · TTS · streaming',
          },
          {
            scene: 'evals',
            title: 'LLM evaluation framework',
            line: 'Tells us when an agent gets worse, by scoring it against fixed cases with an LLM judge.',
            stack: 'tool calls · guardrails · LLM-as-judge',
          },
        ],
      },
    ],
  },
};

export { ABOUT_THIS } from './about-this';

export function sectionOf(art: ArtId): SectionId {
  return ART_SECTION[art];
}
