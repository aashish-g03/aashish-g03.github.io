// Vector card faces (Task 44d, owner: the crewmate face was a raster poster, pixelated once scaled and tilted on the board;
// Resume Forge had a grey "in progress" box). Inline SVG, so they stay sharp at any DPR and through a card's rotation.
// crewmate: only the poster's own lines (crewmate-critique-brief-poster.webp, cut where the poster cuts them).
// Resume Forge: its real scoring run (B7), the input and the values printed, as on its page.
// Decorative, as the raster faces were (alt ""): the card's title and one-liner name it.
import type { ProjectSlug } from '@/content/types';

const ln = (y: number, parts: [string, string][]) =>
  `<text x="18" y="${y}">${parts.map(([c, t]) => `<tspan class="${c}">${t}</tspan>`).join('')}</text>`;

export const FACE_SVG: Partial<Record<ProjectSlug, string>> = {
  crewmate: `<svg class="fv fv-t" viewBox="0 0 400 250" aria-hidden="true">
    <rect width="400" height="250" fill="#0B0E12"/><rect width="400" height="30" fill="#151A20"/><path d="M0 30.5H400" stroke="#232A33"/>
    <circle cx="18" cy="15" r="4.5" fill="#3A424C"/><circle cx="33" cy="15" r="4.5" fill="#3A424C"/><circle cx="48" cy="15" r="4.5" fill="#3A424C"/>
    <text class="fv-m" x="200" y="20" text-anchor="middle">claude code · crewmate</text>
    <g class="fv-l">${ln(58, [['fv-p', '> '], ['fv-b', '/crewmate:critique --diff']])}${ln(82, [['fv-c', 'codex:pzdz'], ['fv-w', ' #1 '], ['fv-ok', '● started']])}${ln(104, [['fv-g', 'gemini:6qgm'], ['fv-w', ' #1 '], ['fv-ok', '● started']])}${ln(126, [['fv-c', 'codex:pzdz'], ['fv-w', ' #6 '], ['fv-x', '✗ shell /bin/zsh -lc …']])}${ln(148, [['fv-g', 'gemini:6qgm'], ['fv-w', ' #5 '], ['fv-x', '✗ read_file package.json']])}${ln(170, [['fv-g', 'gemini:6qgm'], ['fv-w', ' #7 '], ['fv-x', '✗ read_file README.md']])}${ln(196, [['fv-c', 'codex:pzdz'], ['fv-w', ' #9 '], ['fv-b', '■ done in 33s; 45784 in …']])}${ln(220, [['fv-g', 'gemini:6qgm'], ['fv-w', ' #10 '], ['fv-b', '■ done in 75s; 35110 in …']])}</g>
  </svg>`,
  // B7 (owner): the real scoring run (match.test.ts's weighting test, run Dec 9; the detail's test box): its input and the
  // values computeMatch printed, in the detail's terminal language. Not a mock: the same numbers as the page.
  'resume-forge': `<svg class="fv fv-t fv-rf" viewBox="0 0 400 250" aria-hidden="true">
    <rect width="400" height="250" fill="#0D1116"/>
    <text class="fv-m" x="24" y="34">resume-forge-backend · match.test.ts</text>
    <text class="fv-in" x="24" y="76"><tspan class="fv-w">must: </tspan><tspan class="fv-b">JavaScript</tspan></text>
    <text class="fv-in" x="24" y="108"><tspan class="fv-w">nice: </tspan><tspan class="fv-b">Rust, Go</tspan></text>
    <path d="M24 130.5H376" stroke="#2A313B"/>
    <text class="fv-ov" x="24" y="184"><tspan class="fv-w">→ overall </tspan><tspan class="fv-ok">70</tspan></text>
    <text class="fv-in" x="24" y="222"><tspan class="fv-w">must </tspan><tspan class="fv-b">100</tspan><tspan class="fv-w"> · nice </tspan><tspan class="fv-b">0</tspan></text>
  </svg>`,
};
