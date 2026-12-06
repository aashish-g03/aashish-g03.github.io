// The mockup's six scenes (§7.9, `chat-scenes.js`), each in its finished frame, in two compositions (Task 44a), as the site's
// own stills are (`own-svg.ts`, Task 44d): `n` at 400×250 (≤ 448 px, ≤ 1.12×) for a slot under 560 px, and `w` at 560×350
// (88% of a wider slot, ≤ 630 px, ≤ 1.125×), the same drawing with its geometry × 1.4 and its text unchanged. All text is 14
// units, so it renders at 11–16 px from a 314 px slot up (labels: 14 units in a narrow slot, 11.5 from 372 px; globals.css).
// Hand-authored. Every string is the copy's, verbatim (src/content: work.ts's handoff data and spark steps, experience.ts,
// answers.ts; CP44c B-I1): where the copy names nothing (spark's records, evals' cases, matching's resumes) the scene draws an
// unlabelled shape. `data-k` marks the parts the scene
// runtime (`src/lib/scenes`) moves, by attributes only, from this finished frame. Opacity is the `opacity` attribute, never an
// inline style. Streaming (diagram trial verdict): no header and no "diagram" pill, arrows that show direction, the one accent on
// the travelling dot, word-shaped blocks instead of a sample answer, and the copy's "all at once" → "word by word". Every scene
// keeps its bottom-right corner (x > 346, y > 196 in the narrow one) clear for the pause control (§7.9: never over its text).
// No corner "diagram" chip and no title row that repeats the panel's or detail's title (owner ruling, 2026-12-03); the
// aria-label keeps "Diagram:" for screen readers.
import type { MOCKUP_SCENE_IDS } from '@/content/ids';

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

const SPARK_STEPS = ['ingest', 'validate', 'merge', 'check'];
/** What validate does to the records it sets aside (work.ts, figs and how): each beside an unlabelled record. */
const SPARK_ROWS: [string, string][] = [
  ['bad records quarantined', 'bad'],
  ['duplicates dropped', 'dup'],
];

const spark = (c: Comp) =>
  frame(
    c,
    "Diagram: a nightly batch goes through ingest, validate, merge and check: bad records quarantined, duplicates dropped, SCD Type 2 history (expire, then append), reconciled against a daily manifest",
    (f) =>
      SPARK_STEPS.map(
        (s, i) =>
          `<g data-k="s${i}"${i === 3 ? ' class="on"' : ''}><rect class="sc-pill" x="${f(16 + i * 92)}" y="${f(38)}" width="${f(85)}" height="${f(26)}" rx="${f(13)}"/><text class="sc-m" x="${f(58.5 + i * 92)}" y="${f(56)}" text-anchor="middle">${s}</text></g>`,
      ).join('') +
      SPARK_ROWS.map(
        ([b, k], i) =>
          `<g data-k="t${i}"><rect class="sc-rec" x="${f(16)}" y="${f(84 + i * 21)}" width="${f(58)}" height="${f(11)}" rx="${f(3)}"/><text class="sc-m sc-${k}" data-k="r${i}" x="${f(88)}" y="${f(94 + i * 21)}">${b}</text></g>`,
      ).join('') +
      `<text class="sc-m sc-ink" x="${f(16)}" y="${f(152)}">SCD Type 2 history (expire, then append)</text>` +
      `<g data-k="m0" class="dim"><rect class="sc-rec" x="${f(16)}" y="${f(164)}" width="${f(150)}" height="${f(11)}" rx="${f(3)}"/></g>` +
      `<g data-k="m1"><rect class="sc-rec cur" x="${f(16)}" y="${f(181)}" width="${f(150)}" height="${f(11)}" rx="${f(3)}"/></g>` +
      `<text class="sc-m sc-ink" data-k="ck0" x="${f(16)}" y="${f(222)}">Reconciled against a daily manifest</text>`,
  );

/** The hops, in today's order (an open owner question; not changed here). Pill widths fit each word at 14 units. */
const STREAM_NODES = ['model', 'SSE', 'Redis', 'WebSocket', 'chat'];
/** Word-shaped blocks, three lines, streamed one by one (no sample sentence: the verdict's ruling 3). */
const STREAM_WORDS = [
  [42, 26, 58, 30, 46, 34],
  [30, 50, 26, 62, 38, 44],
  [46, 30, 54],
];

const streaming = (c: Comp) =>
  frame(c, 'Diagram: an answer travels from the model through SSE, Redis and a WebSocket, and appears in the chat word by word', (f) => {
    const ws = STREAM_NODES.map((n) => n.length * CH + 16);
    const gap = (f(368) - ws.reduce((a, b) => a + b, 0)) / 4;
    const xs: number[] = [];
    let x = f(16);
    for (const w of ws) {
      xs.push(Math.round(x * 10) / 10);
      x += w + gap;
    }
    const y = f(32);
    const h = f(28);
    const cy = y + h / 2;
    const r1 = (v: number) => Math.round(v * 10) / 10;
    let wi = 0;
    return (
      STREAM_NODES.map(
        (n, i) =>
          `<g data-k="n${i}"><rect class="sc-pill" x="${xs[i]}" y="${y}" width="${r1(ws[i])}" height="${h}" rx="${h / 2}"/><text class="sc-m" x="${r1(xs[i] + ws[i] / 2)}" y="${r1(cy + 5)}" text-anchor="middle">${n}</text></g>`,
      ).join('') +
      STREAM_NODES.slice(1)
        .map((_, i) => arrow(r1(xs[i] + ws[i] + 3), r1(xs[i + 1] - 3), r1(cy)))
        .join('') +
      `<circle class="sc-dot" data-k="dot" data-x0="${r1(xs[0] + ws[0] / 2)}" data-x1="${r1(xs[4] + ws[4] / 2)}" cx="${r1(xs[4] + ws[4] / 2)}" cy="${f(74)}" r="${f(3.5)}" opacity="0"/>` +
      `<rect class="sc-bub" x="${f(16)}" y="${f(90)}" width="${f(368)}" height="${f(118)}" rx="${f(14)}"/>` +
      STREAM_WORDS.map((line, li) => {
        let wx = f(34);
        return line
          .map((w) => {
            const s = `<rect class="sc-wd" data-k="w${wi++}" x="${r1(wx)}" y="${f(108 + li * 30)}" width="${f(w)}" height="${f(12)}" rx="${f(3)}"/>`;
            wx += f(w) + f(9);
            return s;
          })
          .join('');
      }).join('') +
      `<text class="sc-m sc-dup" x="${f(16)}" y="${f(236)}">all at once</text>` +
      arrow(f(16) + 11 * CH + 10, f(16) + 11 * CH + 34, r1(f(236) - 5)) +
      `<text class="sc-m sc-ink" x="${r1(f(16) + 11 * CH + 42)}" y="${f(236)}">word by word</text>`
    );
  });

/** The pipeline's three parts (experience.ts: STT · TTS, "a language model"); the first lane, the call itself, is unlabelled. */
const VOICE_ROWS = ['', 'STT', 'model', 'TTS'];
/** Each lane's span of the turn, as fractions of the track (no durations). */
const VOICE_SPAN = [
  [0, 0.42],
  [0.1, 0.56],
  [0.36, 0.8],
  [0.55, 1],
];

const voice = (c: Comp) =>
  frame(c, 'Diagram: speech recognition, a language model and speech synthesis run as one pipeline', (f) => {
    const tx = f(80);
    const tw = f(264);
    const r1 = (v: number) => Math.round(v * 10) / 10;
    return (
      `<text class="sc-k" x="${f(16)}" y="${f(24)}">STT · TTS · streaming</text>` +
      VOICE_ROWS.map((n, i) => {
        const yb = f(74 + i * 42);
        const [a, b] = VOICE_SPAN[i];
        return `${n ? `<text class="sc-m sc-ink" x="${f(16)}" y="${yb}">${n}</text>` : ''}<rect class="sc-trk"${i ? '' : ' data-k="tr"'} x="${tx}" y="${yb - f(13)}" width="${tw}" height="${f(16)}" rx="3"/><rect class="sc-bar${i ? '' : ' g'}" data-k="l${i}" x="${r1(tx + tw * a)}" y="${yb - f(13)}" width="${r1(tw * (b - a))}" height="${f(16)}" rx="3"/>`;
      }).join('') +
      `<line class="sc-head" data-k="ph" x1="${tx + tw}" y1="${f(48)}" x2="${tx + tw}" y2="${f(212)}"/>`
    );
  });

/** Six fixed cases as unlabelled lines (the copy names none, and prints no pass/fail pattern: each is judged, nothing more). */
const EVAL_LINES = [176, 232, 148, 204, 120, 188];

const evals = (c: Comp) =>
  frame(
    c,
    'Diagram: fixed cases scored pass or fail',
    (f) =>
      `<text class="sc-k" x="${f(16)}" y="${f(24)}">fixed cases</text>` +
      EVAL_LINES.map((w, i) => {
        const yb = f(66 + i * 30);
        return `<g data-k="c${i}"><circle class="sc-ring done" data-k="d${i}" cx="${f(24)}" cy="${yb - 5}" r="${f(6)}"/><rect class="sc-rec" x="${f(42)}" y="${yb - f(11)}" width="${f(w)}" height="${f(11)}" rx="${f(3)}"/></g>`;
      }).join(''),
  );

/** Six resumes (the copy names none of them) and three pulled toward the role: the ranking's shape, no stacks. */
const RESUMES = Array.from({ length: 6 }, () => 'resume');
const TOP = [0, 2, 4];

const matching = (c: Comp) =>
  frame(
    c,
    'Diagram: resumes ranked against a role',
    (f) =>
      `<rect class="sc-role" x="${f(16)}" y="${f(92)}" width="${f(92)}" height="${f(72)}" rx="${f(10)}"/>` +
      `<text class="sc-b sc-rt" x="${f(62)}" y="${f(133)}" text-anchor="middle">role</text>` +
      RESUMES.map((s, i) => {
        const top = TOP.includes(i);
        return `<g data-k="r${i}"${top ? ` class="on" transform="translate(${f(-20)} 0)"` : ' opacity="0.4"'}><rect class="sc-pill" x="${f(132)}" y="${f(30 + i * 33)}" width="${f(214)}" height="${f(26)}" rx="${f(6)}"/><text class="sc-m" x="${f(132) + 9}" y="${f(48 + i * 33)}">${s}</text></g>`;
      }).join(''),
  );

const BUILD: Record<Id, (c: Comp) => string> = { handoff, spark, streaming, voice, evals, matching };

/** Each scene's two compositions; the slot's container query shows one (the other is `display: none`). */
export const SCENE_SVG = Object.fromEntries(Object.entries(BUILD).map(([id, b]) => [id, { n: b('n'), w: b('w') }])) as Record<
  Id,
  { n: string; w: string }
>;
