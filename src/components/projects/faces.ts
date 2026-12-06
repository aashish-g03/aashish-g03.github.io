// Vector card faces (Task 44d, owner: the crewmate face was a raster poster, pixelated once scaled and tilted on the board;
// Resume Forge had a grey "in progress" box). Inline SVG, so they stay sharp at any DPR and through a card's rotation.
// crewmate: only the poster's own lines (crewmate-critique-brief-poster.webp, cut where the poster cuts them).
// Resume Forge: only what its one-liner says: reads a job description, shows what a resume is missing, keeps every version.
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
  'resume-forge': `<svg class="fv" viewBox="0 0 400 250" aria-hidden="true">
    <rect width="400" height="250" fill="#F8F9FB"/>
    <text class="fv-k" x="20" y="30">job description</text>
    <rect class="fv-card" x="20" y="40" width="160" height="186" rx="8"/>
    <rect class="fv-bar d" x="34" y="58" width="96" height="7" rx="1.5"/><rect class="fv-bar" x="34" y="76" width="124" height="6" rx="1.5"/><rect class="fv-bar" x="34" y="90" width="108" height="6" rx="1.5"/>
    <rect class="fv-hit" x="30" y="108" width="132" height="16" rx="3"/><rect class="fv-bar d" x="36" y="113" width="78" height="6" rx="1.5"/>
    <rect class="fv-bar" x="34" y="134" width="118" height="6" rx="1.5"/><rect class="fv-hit" x="30" y="148" width="132" height="16" rx="3"/><rect class="fv-bar d" x="36" y="153" width="96" height="6" rx="1.5"/>
    <rect class="fv-bar" x="34" y="176" width="100" height="6" rx="1.5"/><rect class="fv-bar" x="34" y="190" width="122" height="6" rx="1.5"/>
    <text class="fv-k" x="212" y="30">resume</text>
    <rect class="fv-card" x="224" y="52" width="160" height="186" rx="8" opacity=".55"/><rect class="fv-card" x="218" y="46" width="160" height="186" rx="8" opacity=".8"/>
    <rect class="fv-card" x="212" y="40" width="160" height="186" rx="8"/>
    <rect class="fv-bar d" x="226" y="58" width="72" height="7" rx="1.5"/><rect class="fv-bar" x="226" y="76" width="118" height="6" rx="1.5"/><rect class="fv-bar d" x="226" y="113" width="78" height="6" rx="1.5"/>
    <rect class="fv-bar" x="226" y="90" width="104" height="6" rx="1.5"/><rect class="fv-gap" x="222" y="146" width="140" height="20" rx="3"/><text class="fv-miss" x="292" y="160" text-anchor="middle">missing</text>
    <rect class="fv-bar" x="226" y="178" width="112" height="6" rx="1.5"/><rect class="fv-bar" x="226" y="192" width="92" height="6" rx="1.5"/>
    <path class="fv-ln" d="M162 116H222"/><path class="fv-ln x" d="M162 156H222"/>
    <text class="fv-k" x="384" y="246" text-anchor="end">every version kept</text>
  </svg>`,
};
