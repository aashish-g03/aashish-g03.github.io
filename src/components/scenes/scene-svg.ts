// The moving scenes (§7.9, `chat-scenes.js`; U111 added backend and crewmate's replay), each in its finished frame, in two
// compositions (Task 44a), as the site's own stills are (`own-svg.ts`, Task 44d): `n` at 400×250 (≤ 448 px, ≤ 1.12×) for a
// slot under 560 px, and `w` at 560×350 (88% of a wider slot, ≤ 630 px, ≤ 1.125×), the same drawing with its geometry × 1.4
// and its text unchanged. All text is 14 units, so it renders at 11–16 px from a 314 px slot up (labels: 14 units in a narrow
// slot, 11.5 from 372 px; globals.css). Hand-authored. Every string is the copy's, verbatim (src/content: work.ts's handoff,
// crew-run and spark data, experience.ts, answers.ts; CP44c B-I1); U111 built them from real runs and the items' own figures.
// `data-k` marks the parts the scene runtime (`src/lib/scenes`) moves, by attributes only, from this finished frame. Opacity
// is the `opacity` attribute, never an inline style. Word-shaped blocks stand in for a sample answer in voice (diagram trial
// verdict); streaming streams its own sentence (owner, Dec 10).
// Every scene keeps its bottom-right corner (x > 346, y > 196 in the narrow one) clear for the pause control (§7.9: never over
// its text). No corner "diagram" chip and no title row that repeats the panel's or detail's title (owner ruling, 2026-12-03);
// the aria-label keeps "Diagram:" for screen readers.
import type { MOCKUP_SCENE_IDS } from '@/content/ids';
import { crewRunScene, sparkRunScene } from '@/content/work';

type Id = (typeof MOCKUP_SCENE_IDS)[number];
type Comp = 'n' | 'w';
/** A coordinate in the narrow composition, in the given one (text sizes never scale). */
type F = (v: number) => number;

/** 14-unit mono: one character's advance. */
const CH = 8.4;

function frame(c: Comp, alt: string, body: (f: F) => string): string {
  const k = c === 'n' ? 1 : 1.4;
  const f: F = (v) => Math.round(v * k * 100) / 100;
  return `<svg class="scene o-${c}" viewBox="0 0 ${f(400)} ${f(250)}" role="img" aria-label="${alt}">${body(f)}</svg>`;
}


/** A right-pointing arrow from x1 to x2 at y: a shaft and an open head. */
const arrow = (x1: number, x2: number, y: number) => `<path class="sc-arr" d="M${x1} ${y}H${x2 - 1}M${x2 - 5} ${y - 4}L${x2} ${y}L${x2 - 5} ${y + 4}"/>`;

const HANDOFF_ISSUE = ['WSL Webview resources return 401 due to', 'remoteAuthority casing mismatch', '(wsl+Ubuntu vs wsl+ubuntu)'];
const HANDOFF_BARS: [string, number][] = [
  ['@connor4312', 85],
  ['@pwang347', 6],
  ['@mrleemurray', 6],
  ['@aeschli', 3],
  ['@hediet', 0],
];

const handoff = (c: Comp) =>
  frame(
    c,
    'A recorded issue from the Handoff Graph demo is typed in; memory shows @aeschli handed 5 of 151 issues to @connor4312; the candidate bars fill to 85, 6, 6, 3 and 0 percent; it routes to @connor4312, who leads by 0.79',
    (f) => {
      const tw = f(172);
      return (
        `<text class="sc-k" x="${f(16)}" y="${f(24)}">issue routing</text>` +
        HANDOFF_ISSUE.map((s, i) => `<text class="sc-m sc-ink" data-k="i${i}" x="${f(16)}" y="${f(50 + i * 17)}">${s}</text>`).join('') +
        `<text class="sc-m" data-k="mem" x="${f(16)}" y="${f(108)}"><tspan class="sc-ink">@aeschli</tspan> handed 5 of 151 to <tspan class="sc-ink">@connor4312</tspan></text>` +
        HANDOFF_BARS.map(([h, v], i) => {
          const y = f(132 + i * 18);
          return `<g data-k="b${i}"><text class="sc-m sc-ink" x="${f(16)}" y="${y}">${h}</text><rect class="sc-trk" data-k="t${i}" x="${f(124)}" y="${y - f(7)}" width="${tw}" height="${f(6)}" rx="1"/><rect class="sc-bar${i ? '' : ' hi'}" data-k="f${i}" x="${f(124)}" y="${y - f(7)}" width="${Math.round(((tw * v) / 100) * 10) / 10}" height="${f(6)}" rx="1"/><text class="sc-m" data-k="v${i}" x="${f(340)}" y="${y}" text-anchor="end">${v}%</text></g>`;
        }).join('') +
        `<g data-k="rt"><text class="sc-h" x="${f(16)}" y="${f(236)}">Route to @connor4312</text><text class="sc-m" x="${f(184)}" y="${f(236)}">leads by 0.79</text></g>`
      );
    },
  );

/** U111b: spark's real run (work.ts `sparkRunScene`): each batch row lands in its step (ms in the loop). */
const SPARK_ROW_AT = [200, 1700, 2300, 2900, 3900];
// Dropped duplicates are real counts, so plain muted, never struck through (they'd read as retracted).
const SPARK_CLS: Record<string, string> = { ink: 'sc-ink', bad: 'sc-bad', why: 'sc-k', dup: '' };
/** When each step lights (ms in the loop). */
const SPARK_AT = [0, 1500, 3600, 5000];

const spark = (c: Comp) =>
  frame(
    c,
    "Diagram: one batch of the repo's seeded demo, day 2026-04-01, through ingest, validate, merge and check: 1,001 rows in, 4 quarantined (why: null amount 3, negative amount 1), 1 duplicate dropped, 996 written, reconciled to the cent (24,367,723.47). The whole 10-day run: 9,961 clean, 49 quarantined, 10 duplicates removed; SCD2 gives 500 current and 25 historical rows; 10/10 days reconciled. Tests: 26 passed",
    (f) => {
      const r1 = (v: number) => Math.round(v * 100) / 100;
      let x = f(16);
      const steps = sparkRunScene.steps.map((st, i) => {
        const w = st.length * CH;
        const g = `<text class="sc-m ${i === 3 ? 'sc-acc' : 'sc-ink'}" data-k="s${i}" data-t="${SPARK_AT[i]}" x="${r1(x)}" y="${f(20)}">${st}</text>`;
        const a = i < 3 ? arrow(r1(x + w + 5), r1(x + w + f(28)), r1(f(20) - 5)) : '';
        x += w + f(28) + 6;
        return g + a;
      }).join('');
      const batch = sparkRunScene.batch.map(({ n, text: w, kind }, i) => {
        const cls = SPARK_CLS[kind];
        const t = SPARK_ROW_AT[i];
        const y = f([58, 75, 91, 108, 125][i]);
        return `<g data-k="r${i}" data-t="${t}">${n ? `<text class="sc-m ${cls === 'sc-k' ? '' : cls}" x="${f(58)}" y="${y}" text-anchor="end">${n}</text>` : ''}<text class="sc-m ${cls}" x="${f(66)}" y="${y}">${w}</text></g>`;
      }).join('');
      // Two columns: the run (left) and SCD2 then pytest (right); a label row is the first and pytest's.
      const runCls = ['sc-k', 'sc-ink', 'sc-bad', '', 'sc-ok'];
      const run = sparkRunScene.run
        .map(
          (row, i) =>
            `<g data-k="u${i}" data-t="${6600 + i * 260}">` +
            row.map((t, col) => `<text class="sc-m ${col && (i === 3 || i === 0) ? 'sc-k' : col && i === 4 ? 'sc-ok' : col ? 'sc-ink' : runCls[i]}" x="${f(col ? 216 : 16)}" y="${f(164 + i * 17.5)}">${t}</text>`).join('') +
            `</g>`,
        )
        .join('');
      return (
        steps +
        `<text class="sc-k" x="${f(16)}" y="${f(40)}">${sparkRunScene.batchLabel}</text>` +
        batch +
        `<text class="sc-m sc-ok" data-k="ck0" x="${f(16)}" y="${f(142)}">${sparkRunScene.check}</text>` +
        run
      );
    },
  );

/**
 * U111c: voice is a before/after, in the copy's own words ("all at once", "word by word"), under its stack line: word-shaped
 * blocks, the same on both sides; "all at once" shows them together at the end, "word by word" one at a time from the start.
 * (Streaming streams its own sentence instead: owner, Dec 10.)
 */
const BA_WORDS = [
  [30, 20, 40, 26],
  [24, 38, 28, 30],
  [40, 24, 34],
  [28, 36],
];
/** Word-shaped blocks from (x, y), lines `dy` apart, keyed `<k>0…`; `on` = shown in the finished frame. */
function blocks(f: F, k: string, x0: number, y0: number, dy: number, lines: number[][]): string {
  const r1 = (v: number) => Math.round(v * 100) / 100;
  let i = 0;
  return lines
    .map((line, li) => {
      let x = f(x0);
      return line
        .map((w) => {
          const s = `<rect class="sc-wd" data-k="${k}${i++}" x="${r1(x)}" y="${f(y0 + li * dy)}" width="${f(w)}" height="${f(11)}" rx="${f(3)}"/>`;
          x += f(w) + f(8);
          return s;
        })
        .join('');
    })
    .join('');
}
/** The "all at once → word by word" heading pair, at y. */
const beforeAfter = (f: F, y: number, x2: number) =>
  `<text class="sc-m sc-dup" x="${f(16)}" y="${f(y)}">all at once</text>` +
  arrow(Math.round((f(16) + 11 * CH + 8) * 10) / 10, Math.round((f(x2) - 8) * 10) / 10, Math.round((f(y) - 5) * 10) / 10) +
  `<text class="sc-m sc-ink" x="${f(x2)}" y="${f(y)}">word by word</text>`;

/**
 * The streaming item's own sentence (experience.ts, its body, verbatim), streamed into one answer bubble a word at a time
 * (owner, Dec 10: the word-shaped blocks never turned into words). Each word is its own text node (`w0…`) at its mono place,
 * wrapped to the bubble's width in either composition; the runtime only shows them in turn. The finished frame is the whole
 * sentence (reduced motion shows it). "all at once" stays struck through above it: the before is the heading's.
 */
const STREAM_SENTENCE = 'Answers used to arrive all at once. Now they reach the user word by word, from the model all the way to the chat window.';
function streamWords(f: F, x0: number, y0: number, dy: number, width: number): string {
  const max = Math.floor(f(width) / CH);
  const lines: string[][] = [[]];
  let len = 0;
  for (const w of STREAM_SENTENCE.split(' ')) {
    if (len && len + 1 + w.length > max) {
      lines.push([]);
      len = 0;
    }
    len += (len ? 1 : 0) + w.length;
    lines[lines.length - 1].push(w);
  }
  let i = 0;
  return lines
    .map((line, li) => {
      let col = 0;
      return line
        .map((w) => {
          const x = Math.round((f(x0) + col * CH) * 100) / 100;
          col += w.length + 1;
          return `<text class="sc-m sc-ink" data-k="w${i++}" x="${x}" y="${f(y0) + li * dy}">${w}</text>`;
        })
        .join('');
    })
    .join('');
}

const streaming = (c: Comp) =>
  frame(
    c,
    'Diagram: answers used to arrive all at once; now they reach the user word by word, over SSE, Redis and WebSockets',
    (f) =>
      `<text class="sc-k" x="${f(16)}" y="${f(24)}">SSE · Redis · WebSockets</text>` +
      beforeAfter(f, 56, 208) +
      `<rect class="sc-bub" x="${f(16)}" y="${f(70)}" width="${f(368)}" height="${f(98)}" rx="${f(14)}"/>` +
      streamWords(f, 30, 94, 20, 340),
  );

/** The pipeline's three parts (experience.ts: STT · TTS, "a language model"), then the same before/after as streaming. */
const VOICE_NODES = ['STT', 'model', 'TTS'];
const VOICE_WORDS = [[40, 28, 52, 34, 46, 30, 38]];

const voice = (c: Comp) =>
  frame(c, 'Diagram: speech recognition, a language model and speech synthesis; the answer all at once, then word by word', (f) => {
    const r1 = (v: number) => Math.round(v * 10) / 10;
    let x = f(16);
    const y = f(38);
    const h = f(26);
    const nodes = VOICE_NODES.map((n, i) => {
      const w = n.length * CH + f(28);
      const g = `<g><rect class="sc-pill" x="${r1(x)}" y="${y}" width="${r1(w)}" height="${h}" rx="${h / 2}"/><text class="sc-m" x="${r1(x + w / 2)}" y="${r1(y + h / 2 + 5)}" text-anchor="middle">${n}</text></g>`;
      const a = i < 2 ? arrow(r1(x + w + 6), r1(x + w + f(40) - 6), r1(y + h / 2)) : '';
      x += w + f(40);
      return g + a;
    }).join('');
    return (
      `<text class="sc-k" x="${f(16)}" y="${f(24)}">STT · TTS · streaming</text>` +
      nodes +
      `<text class="sc-m sc-dup" x="${f(16)}" y="${f(106)}">all at once</text>` +
      blocks(f, 'a', 16, 118, 0, VOICE_WORDS) +
      `<text class="sc-m sc-ink" x="${f(16)}" y="${f(162)}">word by word</text>` +
      blocks(f, 'w', 16, 174, 0, VOICE_WORDS)
    );
  });

/**
 * U111c: Leena's Evals as the product documents it (experience.ts's context, so captioned "In Leena's product" in the drawing,
 * which Home's work-log tile shows with no caption row): the four case types, each with ten run slots ("up to 10 times").
 * The slots fill as runs, never pass or fail (the copy prints no pattern).
 */
const EVAL_CASES = ['happy path', 'edge case', 'negative', 'adversarial'];

const evals = (c: Comp) =>
  frame(
    c,
    "Diagram: in Leena's product, test cases are happy path, edge case, negative or adversarial, and each can run up to 10 times",
    (f) => {
      let d = 0;
      return (
        `<text class="sc-k" x="${f(16)}" y="${f(24)}">In Leena's product</text>` +
        EVAL_CASES.map((n, i) => {
          const y = f(60 + i * 36);
          return (
            `<text class="sc-m sc-ink" x="${f(16)}" y="${y}">${n}</text>` +
            Array.from({ length: 10 }, (_, j) => `<circle class="sc-ring done" data-k="d${d++}" cx="${f(134 + j * 21)}" cy="${Math.round((y - 5) * 10) / 10}" r="${f(6)}"/>`).join('')
          );
        }).join('') +
        `<text class="sc-m" x="${f(16)}" y="${f(212)}">each can run up to 10 times</text>`
      );
    },
  );

/** A down arrow at x from y1 to y2. */
const down = (x: number, y1: number, y2: number) => `<path class="sc-arr" d="M${x} ${y1}V${y2 - 1}M${x - 4} ${y2 - 5}L${x} ${y2}L${x + 4} ${y2 - 5}"/>`;
/** Pills stacked top to bottom, one down arrow between each, keyed `p0…`; the last one lit in the finished frame. */
function stack(f: F, items: [label: string, y: number][]): string {
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const h = f(26);
  return items
    .map(([n, y], i) => {
      const w = n.length * CH + f(20);
      const pill = `<g data-k="p${i}"${i === items.length - 1 ? ' class="on"' : ''}><rect class="sc-pill" x="${f(16)}" y="${f(y)}" width="${r1(w)}" height="${h}" rx="${f(6)}"/><text class="sc-m" x="${r1(f(16) + f(10))}" y="${r1(f(y) + h / 2 + 5)}">${n}</text></g>`;
      const next = items[i + 1];
      return pill + (next ? down(f(34), r1(f(y) + h + 3), r1(f(next[1]) - 3)) : '');
    })
    .join('');
}

/** U111c: matching's three steps (experience.ts's "How it works", the second cut at its index) and its 85% (the fig). */
const matching = (c: Comp) =>
  frame(
    c,
    "Diagram: resumes and roles as embeddings, ElasticSearch with an HNSW index, checked against recruiters' own picks: 85% agreement with recruiters' own picks",
    (f) =>
      stack(f, [
        ['Resumes and roles as embeddings', 16],
        ['ElasticSearch with an HNSW index', 64],
        ["Checked against recruiters' own picks", 112],
      ]) +
      `<rect class="sc-trk" x="${f(16)}" y="${f(158)}" width="${f(368)}" height="${f(9)}" rx="2"/>` +
      `<rect class="sc-bar" data-k="f0" x="${f(16)}" y="${f(158)}" width="${f(368 * 0.85)}" height="${f(9)}" rx="2"/>` +
      `<text class="sc-m sc-ink" data-k="v0" x="${f(16)}" y="${f(190)}"><tspan class="sc-hi">85%</tspan> agreement with recruiters' own picks</text>`,
  );

/** U111c: backend's before/after shape (scheduled jobs on job servers → queue workers → Lambda) beside its three figures. */
const r1 = (v: number) => Math.round(v * 100) / 100;
const backend = (c: Comp) =>
  frame(
    c,
    "Diagram: about 40% faster on the key employee-sync endpoints; scheduled jobs moved to queue workers, about a quarter less job-server memory, then to Lambda, about 15% off that service's infra cost",
    (f) =>
      `<g data-k="v0"><text class="sc-m sc-hi" x="${f(16)}" y="${f(24)}">~40%</text><text class="sc-m sc-ink" x="${r1(f(16) + 5 * CH)}" y="${f(24)}">faster</text></g>` +
      `<text class="sc-k" data-k="v1" x="${f(16)}" y="${f(42)}">on the key employee-sync endpoints</text>` +
      stack(f, [
        ['scheduled jobs', 64],
        ['queue workers', 112],
        ['Lambda', 160],
      ]) +
      `<g data-k="v2"><text class="sc-m sc-hi" x="${f(160)}" y="${f(130)}">~¼</text><text class="sc-m sc-ink" x="${r1(f(160) + 3 * CH)}" y="${f(130)}">less job-server memory</text></g>` +
      `<g data-k="v3"><text class="sc-m sc-hi" x="${f(98)}" y="${f(178)}">~15%</text><text class="sc-m sc-ink" x="${r1(f(98) + 5 * CH)}" y="${f(178)}">off that service's infra cost</text></g>`,
  );

/** crewmate's README critique run (work.ts `crewRunScene`, U111a); the track spans a little past its last line. */
const CREW_SPAN = 76000;
const CREW_ENDS = crewRunScene.ends.replace(/^ends /, '').split(' · ');

const crewRun = (c: Comp) =>
  frame(
    c,
    "Diagram: a real /crewmate:critique run from crewmate's README, replayed at its recorded pace. Codex and Gemini start together; Codex's failed shell step at 10 s and Gemini's two failed file reads at 22 and 25 s show in red; heartbeats at 30 and 60 s; Codex ends done in 33 s (45784 in / 763 out tokens, tool errors: 1), Gemini done in 75 s (35110 in / 7169 out tokens, tool errors: 2). Every job ends done, failed, timeout or canceled. A read-only agy job's run_command ls -la is refused, and the job lists denied: RunCommand",
    (f) => {
      const r1 = (v: number) => Math.round(v * 100) / 100;
      const tx = f(76);
      const tw = f(176);
      const at = (t: number) => r1(tx + (tw * t) / CREW_SPAN);
      let e = 0;
      // The clock: one glyph per digit, shown by opacity (the runtime never writes text). The finished frame reads 75 s.
      const cx = f(384) - 4 * CH;
      const clock =
        Array.from({ length: 8 }, (_, d) => `<text class="sc-m sc-ink" data-k="ct${d}" x="${r1(cx)}" y="${f(22)}"${d === 7 ? '' : ' opacity="0"'}>${d}</text>`).join('') +
        Array.from({ length: 10 }, (_, d) => `<text class="sc-m sc-ink" data-k="cu${d}" x="${r1(cx + CH)}" y="${f(22)}"${d === 5 ? '' : ' opacity="0"'}>${d}</text>`).join('') +
        `<text class="sc-m" x="${r1(cx + 3 * CH)}" y="${f(22)}">s</text>`;
      const lanes = crewRunScene.lanes.map((l, li) => {
        const y = f(50 + li * 54);
        const ty = r1(y - f(9));
        const th = f(7);
        const end = at(l.done);
        return (
          `<text class="sc-m sc-ink" x="${f(16)}" y="${y}">${l.name}</text>` +
          `<rect class="sc-trk" x="${tx}" y="${ty}" width="${tw}" height="${th}" rx="1"/>` +
          `<rect class="sc-bar" data-k="lf${li}" data-t1="${l.done}" x="${tx}" y="${ty}" width="${r1(end - tx)}" height="${th}" rx="1"/>` +
          l.fails.map((t) => `<rect class="sc-x" data-k="e${e++}" data-t="${t}" x="${r1(at(t) - 1.2)}" y="${r1(ty - f(3))}" width="2.4" height="${r1(th + f(6))}"/>`).join('') +
          `<rect class="sc-end" data-k="e${e++}" data-t="${l.done}" x="${r1(end - f(3))}" y="${r1(ty - f(1.5))}" width="${f(6)}" height="${r1(th + f(3))}"/>` +
          `<text class="sc-m" data-k="e${e++}" data-t="${l.done}" x="${f(262)}" y="${y}">${l.errors}</text>` +
          l.lines
            .map(({ t, text: s, bad }, i) => {
              const u = l.lines[i + 1]?.t;
              const last = i === l.lines.length - 1;
              return `<text class="sc-m ${bad ? 'sc-bad' : 'sc-ink'}" data-k="e${e++}" data-t="${t}"${u ? ` data-until="${u}"` : ''} data-ln="" x="${f(16)}" y="${r1(y + f(18))}"${last ? '' : ' opacity="0"'}>${s}</text>`;
            })
            .join('')
        );
      }).join('');
      // README mermaid: the runners write events.ndjson; watch --brief (Monitor) streams it to Claude Code. Each line pulses both.
      const fy = f(150);
      const w1 = 13 * CH;
      const w2 = 13 * CH;
      const x2 = f(16) + w1 + f(24);
      const x3 = x2 + w2 + f(24);
      const flow =
        `<text class="sc-m sc-ink" data-k="p0" x="${f(16)}" y="${fy}">${crewRunScene.flow[0]}</text>` +
        arrow(r1(f(16) + w1 + 4), r1(x2 - 4), r1(fy - 5)) +
        `<text class="sc-m sc-ink" data-k="p1" x="${r1(x2)}" y="${fy}">${crewRunScene.flow[1]}</text>` +
        arrow(r1(x2 + w2 + 4), r1(x3 - 4), r1(fy - 5)) +
        `<text class="sc-m sc-ink" x="${r1(x3)}" y="${fy}">${crewRunScene.flow[2]}</text>`;
      const ends =
        `<text class="sc-m" x="${f(16)}" y="${f(176)}">ends ` +
        CREW_ENDS.map((n, i) => `<tspan${i ? '' : ` class="sc-hi" data-k="en0" data-t="${crewRunScene.lanes[0].done}"`}>${n}</tspan>`).join(' · ') +
        `</text>`;
      // The refused step in red, the job's ending line in ink.
      const deny = crewRunScene.deny
        .map(({ t, text }, i) => {
          const x = text.indexOf('✗');
          const h = x >= 0 ? `${text.slice(0, x)}<tspan class="sc-bad">${text.slice(x)}</tspan>` : i === crewRunScene.deny.length - 1 ? `<tspan class="sc-ink">${text}</tspan>` : text;
          return `<text class="sc-m" data-k="dn${i}" data-t="${t}" x="${f(16)}" y="${f(202 + i * 18)}">${h}</text>`;
        })
        .join('');
      return (
        `<text class="sc-m sc-ink" x="${f(16)}" y="${f(22)}">${crewRunScene.command}</text>` + clock + lanes + flow + ends + deny
      );
    },
  );

const BUILD: Record<Id, (c: Comp) => string> = { handoff, spark, streaming, voice, evals, matching, backend, 'crew-run': crewRun };

/** Each scene's two compositions; the slot's container query shows one (the other is `display: none`). */
export const SCENE_SVG = Object.fromEntries(Object.entries(BUILD).map(([id, b]) => [id, { n: b('n'), w: b('w') }])) as Record<
  Id,
  { n: string; w: string }
>;
