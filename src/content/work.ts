import type { ProjectDetail, ProjectSlug, ProjectTest, RichText } from './types';

// Cite marks: `text` is the cited figure (absent for a bare source chip), `marker` the label after ↗, `source` the host.
// The four project details, in board order (§8.9 wins; sources P, chat-mockup.html:792–809, and SP, chat-detail.js:23–62).

const HANDOFF_LIVE = 'https://handoff-graph.up.railway.app/';
const HANDOFF_REPO = 'https://github.com/aashish-g03/handoff-graph';
const HANDOFF_HACKATHON = 'https://www.wemakedevs.org/hackathons/falkordb';
const VIDEO = 'https://youtu.be/zMDPJWjogcw';
const CREW = 'https://github.com/aashish-g03/crewmate';
const SPARK = 'https://github.com/aashish-g03/spark-lakehouse-etl';
const W1 = 'https://dev.to/aashish_g/i-gave-claude-code-a-crew-codex-and-gemini-found-a-race-in-the-plugin-that-runs-them-10jn';
const W3 = 'https://dev.to/aashish_g/same-ai-with-and-without-memory-a-falkordb-graph-took-issue-routing-from-18-to-74-3812';

/** docs/data_model.md in the spark-lakehouse-etl repo (the mockup's ER constant). */
const ER = "                         ┌─────────────────────┐\n                         │    dim_customer      │\n                         │  (SCD Type 2)        │\n                         ├─────────────────────┤\n                         │ customer_sk  (SK)    │\n                         │ customer_id  (NK) ◄──┼────┐\n                         │ name                 │    │\n                         │ email                │    │\n                         │ address              │    │\n                         │ city                 │    │\n                         │ country              │    │\n                         │ tier                 │    │\n                         │ effective_from       │    │\n                         │ effective_to         │    │\n                         │ is_current           │    │\n                         └─────────────────────┘    │\n                                                     │\n┌─────────────────────────────────┐                  │\n│      fact_transactions          │                  │\n│  (partitioned by event_date)    │                  │\n├─────────────────────────────────┤                  │\n│ transaction_id  (SK, UUID)      │                  │\n│ customer_id     (FK) ───────────┼──────────────────┘\n│ amount                          │\n│ amount_usd                      │\n│ currency                        │\n│ transaction_type                │\n│ merchant_category               │\n│ event_date      (partition key) │\n│ event_timestamp                 │\n│ channel                         │\n│ customer_name   (denormalized)  │\n│ customer_country                │\n│ customer_tier                   │\n└─────────────────────────────────┘";

const handoffHow = [
  ['A learner agent records every handoff in FalkorDB'],
  ['A read-only router reads memory as of the moment an issue arrives'],
  ['A decision model answers one narrow question per candidate'],
  ['Code decides whether to route, keep or ask a human'],
];

const crewmateHow = [
  ['One background runner per job, started on demand: no daemon, no pool'],
  ['Codex through codex exec, Gemini through the Antigravity CLI, agy'],
  ['Live, tool-by-tool progress in the conversation'],
  ['Ends done, failed, timeout or canceled, with the reason and any denied tools'],
  ['Read-only by default; --write or --yolo opt in'],
];

/** Captions shared by Home's panels and the detail strip (U42): one string, one place. */
export const ROUTE_CAP: RichText = ['The live demo routing a recorded issue, with every candidate the graph considered'];
export const CRITIQUE_CAP: RichText = [
  'A real ',
  { code: '/crewmate:critique' },
  ' run, from the ',
  { link: { text: 'launch post ↗', href: W1, ext: true } },
  '. Both end done: Codex in 33 s, Gemini in 75 s.',
];
/** The crew-run scene's source line, worded from crewmate's README ("Real output … recorded on 2026-11-01"). */
export const CREW_RUN_CAP: RichText = ['Real output from ', { code: 'crewmate' }, ' against the real ', { code: 'codex' }, ' and ', { code: 'agy' }, ' CLIs, recorded on 2026-11-01.'];
export const SPARK_CAP: RichText = ['One batch through the four steps.'];
const sparkOne = "A pipeline for financial transactions that sets bad records aside, keeps history, and checks the result against the day's manifest.";
const sparkHow = [
  ['Schema validation, with bad records quarantined'],
  ['Deduplication'],
  ['SCD Type 2 history (expire, then append)'],
  ['Reconciled against a daily manifest'],
];

/** Resume Forge (update 8 copy §2, approved Dec 9). */
const rfOne = 'Reads a job description, scores how well a resume covers it, and suggests edits you approve one by one.';
const rfHow = [
  ["The model's output must pass a schema check. If it fails, the call is retried with the error included."],
  ['Two model providers, OpenAI and Gemini, with fallback from one to the other.'],
  ["The score is 70% must-haves and 30% nice-to-haves, capped at 49 when must-have coverage is under 50%, so a resume can't look like a fit on extras alone."],
  ['Skill aliases (k8s → kubernetes) and whole-word matching for short names like "go" and "sql".'],
  ['ATS-friendly PDFs, rendered from HTML by headless Chrome.'],
];
/**
 * The real scoring test (copy §2 "Visual"): match.test.ts:249–262 in the private resume-forge-backend, run Dec 9 (vitest
 * 3.2.7, read-only clone). The source lines as written, the fixture (sampleResume) left out; the values computeMatch
 * printed for this input; vitest's own pass line.
 */
const rfTest: ProjectTest = {
  source: 'resume-forge-backend · match.test.ts',
  code: [
    "it('should calculate weighted overall score correctly', () => {",
    '  const jdWeightTest: JDParsedType = {',
    '    ...sampleJobDescription,',
    "    mustHave: ['JavaScript'], // 1 skill that matches (100% score)",
    "    niceToHave: ['Rust', 'Go'], // 2 skills that don't match (0% score)",
    '  }',
    '  const result = computeMatch(sampleResume, jdWeightTest)',
    '  // Expected: 100 * 0.7 + 0 * 0.3 = 70',
    '  expect(result.overallScore).toBe(70)',
    '  expect(result.mustHaveScore).toBe(100)',
    '  expect(result.niceToHaveScore).toBe(0)',
    '})',
  ],
  printed: '{"overallScore":70,"mustHaveScore":100,"niceToHaveScore":0}',
  values: [
    { label: 'overall', value: '70' },
    { label: 'must', value: '100' },
    { label: 'nice', value: '0' },
  ],
  pass: ['✓ … should calculate weighted overall score correctly', '1 passed'],
};

export const projects: ProjectDetail[] = [
  {
    slug: 'handoff-graph',
    title: 'Handoff Graph',
    tier: 'A',
    hue: 'teal',
    one: 'Routes an issue to the right person by remembering who usually passes what to whom.',
    stack: 'Python · FalkorDB · MCP',
    status: 'Live demo',
    how: handoffHow,
    sum: 'Routes an issue to the right person by remembering who usually passes what to whom.',
    pills: [{ text: 'Solo · Graph Hacks', filled: true }, { text: 'Oct 2026' }, { text: 'Evals' }],
    link: { text: 'Live demo', href: HANDOFF_LIVE, ext: true },
    slides: [
      { kind: 'scene', scene: 'handoff', illustrative: false },
      {
        kind: 'img',
        src: '/media/handoff-video-16x10.webp',
        alt: 'A still from the 2:51 video walkthrough: asking a human, 66% without memory and 4% with it',
        dark: true,
      },
      {
        kind: 'img',
        src: '/media/handoff-cover.webp',
        alt: 'The cover of the dev.to write-up: same AI, with and without memory',
        fit: 'contain',
        dark: true,
        bg: '#1B2230',
      },
      {
        kind: 'img',
        src: '/media/handoff-route-16x10.webp',
        alt: 'The demo routing a VS Code issue to @connor4312, who leads by 0.79, with the candidates the graph considered',
        dark: true,
        caption: ROUTE_CAP,
      },
    ],
    figs: [
      { value: '74.3%', label: 'right first time, from 18.4%' },
      { value: '3.7%', label: 'asked a human, from 66.5%' },
      { value: '1,133', label: 'held-out VS Code issues' },
    ],
    deep: [
      {
        title: 'What I built',
        body: [
          {
            kind: 'prose',
            text: [
              'Two agents share one FalkorDB graph. A learner is the only writer and records every handoff with a timestamp. A read-only router looks at memory as of the moment an issue arrives, so it can never see the future.',
            ],
          },
        ],
      },
      // repetition.md: bullets 1–2 restated "What I built" right above; Home doesn't render `how` either way.
      { title: 'How it works', body: [{ kind: 'bullets', items: handoffHow.slice(2) }] },
      {
        title: 'Evidence',
        // repetition.md: no compare block; the figs at the top of the page state the result.
        body: [
          {
            kind: 'prose',
            text: [
              'A second held-out period, 3,064 issues, replicated the gain. ',
              { cite: { marker: 'write-up', source: 'dev.to', href: W3 } },
              ' ',
              { cite: { marker: 'live demo', source: 'handoff-graph.up.railway.app', href: HANDOFF_LIVE } },
            ],
          },
        ],
      },
      {
        title: 'Limits and decisions',
        body: [
          {
            kind: 'prose',
            text: [
              "A replay on public VS Code data, not deployed at Microsoft. On a first guess it doesn't beat VS Code's own classifier, 74.3% against 76.9%. A pre-registered attempt to beat it looked good on development data and failed on unseen data, and I reported it. Memory about people also goes stale: the best alternative owner was right 38% of the time in development data, and 13% a month later.",
            ],
          },
        ],
      },
      {
        title: 'Artefacts',
        body: [
          {
            kind: 'links',
            links: [
              { text: 'Live demo', href: HANDOFF_LIVE, ext: true },
              { text: 'Repo', href: HANDOFF_REPO, ext: true },
              { text: 'Write-up', href: W3, ext: true },
              { text: 'Video 2:51', href: VIDEO, ext: true },
              { text: 'Graph Hacks', href: HANDOFF_HACKATHON, ext: true },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'crewmate',
    title: 'crewmate',
    tier: 'A',
    hue: 'mint',
    // repetition.md: the lede's last two clauses were bullets 3–4 right under it (Home panel and board card read `one`).
    one: 'A Claude Code plugin that hands tasks to Codex and Gemini as background jobs.',
    stack: 'Node.js · Claude Code plugin',
    status: 'Public repo · v1.1.0',
    how: crewmateHow,
    sum: 'A Claude Code plugin that hands tasks to Codex and Gemini as background jobs, streams every step back, and reports how each job really ended.',
    // repetition.md: no version pill; the fig beside it says "v1.1.0, released 2026-11-03".
    pills: [{ text: 'Personal project', filled: true }, { text: 'Node.js · Claude Code plugin' }],
    link: { text: 'Repo', href: CREW, ext: true },
    slides: [
      {
        kind: 'gif',
        src: '/media/crewmate-critique-brief.gif',
        trim: '/media/crewmate-critique-brief-trim.gif',
        poster: '/media/crewmate-critique-brief-poster.webp',
        lastFrame: '/media/crewmate-critique-brief-last.webp',
        w: 720,
        h: 338,
        alt: 'A real /crewmate:critique run: Codex and Gemini start together, failed steps show in red, and both end done, Codex in 33 s and Gemini in 75 s',
        caption: CRITIQUE_CAP,
      },
      {
        kind: 'gif',
        src: '/media/crewmate-ask.gif',
        trim: '/media/crewmate-ask-trim.gif',
        poster: '/media/crewmate-ask-poster.webp',
        lastFrame: '/media/crewmate-ask-last.webp',
        w: 720,
        h: 315,
        alt: 'A real /crewmate:ask run: Codex streams each tool step and ends done in 15 s',
      },
      // U111a: the README's critique recording replayed at its real pace, its four end states and the fixture's denied tool.
      { kind: 'scene', scene: 'crew-run', illustrative: false, caption: CREW_RUN_CAP },
      {
        kind: 'img',
        src: '/media/crewmate-architecture.webp',
        alt: "crewmate's architecture: one background runner per job drives a vendor CLI and writes the job's events, which stream back into the conversation",
        fit: 'contain',
        dark: true,
        bg: '#000',
      },
      {
        kind: 'img',
        src: '/media/crewmate-lock-race.webp',
        alt: "Evidence: the race in crewmate's own lock that Codex and Gemini both found, now fixed",
        fit: 'contain',
        dark: true,
        bg: '#000',
      },
    ],
    figs: [
      { value: 'v1.1.0', label: 'released 2026-11-03' },
      { value: '2', label: 'vendors: Codex and Gemini' },
      { value: '0', label: 'dependencies' },
    ],
    deep: [
      {
        title: 'What I built',
        body: [
          {
            kind: 'prose',
            text: [
              'A Claude Code plugin around one zero-dependency Node.js CLI. It hands a task to Codex or Gemini as a background job that outlives the session.',
            ],
          },
        ],
      },
      {
        title: 'How it works',
        body: [
          {
            kind: 'bullets',
            items: [
              ['Each job is a detached runner process, started on demand: no daemon, no pool'],
              ['The runner drives one vendor CLI, ', { code: 'codex exec --json' }, ' or ', { code: 'agy' }, ", and is the only writer of that job's state"],
              ['Jobs end done, failed, timeout or canceled, with the reason and any denied tools'],
              [{ code: 'critique' }, ' runs a zero-context review by both vendors in parallel; ', { code: '--resume' }, ' picks a job back up'],
            ],
          },
        ],
      },
      {
        title: 'Commands',
        body: [
          // Two lines (Fable, rating round 2): the slash commands, then the runner's own `watch` modes, never run together.
          { kind: 'prose', text: [{ code: '/crewmate:ask · /crewmate:critique · /crewmate:status · /crewmate:result · /crewmate:cancel · /crewmate:setup · /crewmate:models' }] },
          { kind: 'prose', text: [{ code: 'watch · watch --brief' }] },
        ],
      },
      {
        title: 'Evidence',
        body: [
          {
            kind: 'prose',
            text: [
              "Codex and Gemini critiqued the plugin that runs them, and both flagged the same race in its lock. It's fixed now; the launch post walks through it. ",
              // repetition.md: no repo marker; the header link and Artefacts link the repo.
              { cite: { marker: 'launch post', source: 'dev.to', href: W1 } },
            ],
          },
        ],
      },
      {
        title: 'Limits and decisions',
        body: [
          {
            kind: 'prose',
            text: [
              'Read-only by default; ',
              { code: '--write' },
              ' or ',
              { code: '--yolo' },
              ' opt in. One lock file and a short mutex allow one writing job per folder, while read-only jobs run in parallel. Processes are tracked by pid plus start time.',
            ],
          },
        ],
      },
      {
        title: 'Artefacts',
        body: [
          {
            kind: 'links',
            links: [
              { text: 'Repo', href: CREW, ext: true },
              { text: 'Launch post', href: W1, ext: true },
            ],
          },
          // The two install commands, one per line (Fable, rating round 2).
          { kind: 'prose', text: [{ code: '/plugin marketplace add aashish-g03/crewmate' }] },
          { kind: 'prose', text: [{ code: '/plugin install crewmate@crewmate' }] },
        ],
      },
    ],
  },
  {
    // TODO(owner): Q5 dates
    slug: 'spark-lakehouse-etl',
    title: 'spark-lakehouse-etl',
    tier: 'A',
    hue: 'sun',
    one: sparkOne,
    stack: 'PySpark · Iceberg',
    status: 'Public repo',
    how: sparkHow,
    sum: 'A pipeline for financial transactions that sets bad records aside, keeps history and checks itself.',
    pills: [{ text: 'Personal project', filled: true }, { text: 'PySpark · Iceberg' }],
    link: { text: 'Repo', href: SPARK, ext: true },
    slides: [{ kind: 'scene', scene: 'spark', illustrative: true, caption: SPARK_CAP }],
    figs: [
      { value: 'ingest', label: 'a nightly batch, partitioned by date' },
      { value: 'validate', label: 'bad records quarantined, duplicates dropped' },
      { value: 'merge', label: 'SCD Type 2 history (expire, then append)' },
      { value: 'check', label: "against the day's manifest" },
    ],
    stages: true,
    deep: [
      // repetition.md: no "What I built" (= the sum above it) or "How it works" (= the four stage figs).
      { title: 'Data model', body: [{ kind: 'er', text: ER, label: 'The entity relationship diagram from docs/data_model.md' }] },
      {
        title: 'Limits',
        body: [
          {
            kind: 'prose',
            text: [
              'It runs on synthetic financial data that the repo generates, not on a real ledger. Tables are Iceberg, and the fact table is partitioned by event date. The code has 26 tests.',
            ],
          },
        ],
      },
      { title: 'Artefacts', body: [{ kind: 'links', links: [{ text: 'Repo', href: SPARK, ext: true }] }] },
    ],
  },
  {
    // TODO(owner): Q5 dates
    slug: 'resume-forge',
    title: 'Resume Forge',
    tier: 'B',
    hue: 'pink',
    one: rfOne,
    stack: 'Next.js · Fastify · Postgres · Redis',
    status: 'In progress',
    how: rfHow,
    sum: rfOne,
    pills: [{ text: 'Personal project', filled: true }, { text: 'In progress' }],
    link: null,
    slides: [],
    // Update 8 copy §2: the real scoring test is the visual (`rfTest`, Detail), shown as text.
    test: rfTest,
    figs: [
      { value: '70 / 30', label: 'the must-have / nice-to-have weighting' },
      { value: '79', label: 'test files in the backend' },
    ],
    deep: [
      {
        title: 'What it does',
        body: [
          {
            kind: 'prose',
            text: [
              'I paste a job description and a model pulls out the must-haves and nice-to-haves. Plain code, not the model, scores the resume against them, then the model proposes edits that I approve or reject per bullet. Every saved version can be compared and restored.',
            ],
          },
          // Owner ruling (Dec 8–9): the kanban tracker line stays as it was.
          { kind: 'bullets', items: [['A kanban tracker for applications']] },
        ],
      },
      {
        title: 'How it works',
        body: [
          { kind: 'bullets', items: rfHow },
          { kind: 'prose', text: ["The model never writes the score, and it isn't allowed to invent experience."] },
        ],
      },
      { title: 'Stack', body: [{ kind: 'bullets', items: [['Next.js'], ['Fastify'], ['Postgres'], ['Redis']] }] },
    ],
  },
];

export function projectBySlug(slug: ProjectSlug): ProjectDetail {
  const p = projects.find((x) => x.slug === slug);
  if (!p) throw new Error(`no project ${slug}`);
  return p;
}

/**
 * The crew-run scene's data (U111a): crewmate's public README recording of a real `/crewmate:critique` run
 * (`assets/readme/recordings/critique-brief.json`, recorded on 2026-11-01), each line at its own milliseconds from launch.
 * Home-folder paths are cut to the repo file and the shell command to its own words; nothing else is changed. Then the four
 * end states (README "Honest endings", names only) and the real denied tool from the public fixture
 * `tests/fixtures/agy2.ndjson`, as `watch` prints it. update8-copy-proposal §3.
 */
export const crewRunScene = {
  command: '/crewmate:critique',
  lanes: [
    {
      name: 'codex',
      done: 33079,
      errors: 'tool errors: 1',
      fails: [10466],
      lines: [
        { t: 33, text: '● started' },
        { t: 10466, text: '✗ shell nl -ba calc.js; rg --files …', bad: true },
        { t: 30252, text: '… 2 tool steps so far (30s)' },
        { t: 33079, text: '■ done in 33s; 45784 in / 763 out tokens' },
      ],
    },
    {
      name: 'gemini',
      done: 75413,
      errors: 'tool errors: 2',
      fails: [21666, 25053],
      lines: [
        { t: 35, text: '● started' },
        { t: 21666, text: '✗ read_file package.json', bad: true },
        { t: 25053, text: '✗ read_file README.md', bad: true },
        { t: 30255, text: '… 3 tool steps so far (30s)' },
        { t: 60262, text: '… still running (60s)' },
        { t: 75413, text: '■ done in 75s; 35110 in / 7169 out tokens' },
      ],
    },
  ],
  /** README mermaid: the runners write events.ndjson; watch --brief (Monitor) streams it to Claude Code. */
  flow: ['events.ndjson', 'watch --brief', 'Claude Code'],
  ends: 'ends done · failed · timeout · canceled',
  /** After the run: the fixture is its own job, not timed against this one. */
  deny: [
    { t: 76500, text: 'read-only agy job: ✗ run_command ls -la' },
    { t: 77300, text: 'permission check failed: user denied' },
    { t: 78100, text: 'denied: RunCommand' },
  ],
};

/**
 * The spark scene's data (U111b): one real batch of the repo's seeded demo (`data_generator.py --small`, day 2026-04-01),
 * the whole 10-day run and the test suite (update8-copy-proposal §3, verbatim numbers). The quarantine reasons are derived
 * (re-checked against the ingest rules; the pipeline doesn't record them), so they read "why".
 */
export const sparkRunScene = {
  steps: ['ingest', 'validate', 'merge', 'check'],
  batchLabel: 'one batch · 2026-04-01 · seeded demo',
  batch: [
    { n: '1,001', text: 'rows in', kind: 'ink' },
    { n: '4', text: 'quarantined', kind: 'bad' },
    { n: '', text: 'why: null amount 3 · negative amount 1', kind: 'why' },
    { n: '1', text: 'duplicate dropped', kind: 'dup' },
    { n: '996', text: 'written', kind: 'ink' },
  ],
  check: 'reconciled to the cent (24,367,723.47)',
  run: [
    ['whole 10-day run', 'SCD2'],
    ['9,961 clean', '500 current'],
    ['49 quarantined', '25 historical'],
    ['10 duplicates removed', 'pytest'],
    ['10/10 days reconciled', '26 passed'],
  ],
};

/** The handoff scene's real demo data (§7.9). */
export const handoffScene = {
  issue: 'WSL Webview resources return 401 due to remoteAuthority casing mismatch (wsl+Ubuntu vs wsl+ubuntu)',
  memory: '@aeschli handed 5 of 151 to @connor4312',
  bars: [
    { handle: '@connor4312', pct: 85 },
    { handle: '@pwang347', pct: 6 },
    { handle: '@mrleemurray', pct: 6 },
    { handle: '@aeschli', pct: 3 },
    { handle: '@hediet', pct: 0 },
  ],
  routed: 'Route to @connor4312 · leads by 0.79',
} as const;

/** The board's own words (§7.13.1; the mockup's dock, readout and card labels, chat-mockup.html:849–851, chat-detail.js:432–458). */
export const boardCopy = {
  scanner: 'Scanner',
  empty: 'empty',
  near: 'drop here to read',
  idle: 'no card yet',
  /** The magnet holds a card (scanner-review: the readout said "no card yet" under a captured card). */
  release: (title: string) => `release to read ${title}`,
  read: (title: string) => `${title}: read it`,
  reading: (title: string) => `reading ${title}`,
  finding: 'finding what I said about it',
  putBack: 'press × or Escape to put it back',
  /** The detail's last deep section: the other projects (the mockup's chat-detail.js:97). */
  another: 'Read another',
};
