// One Drawing per project and area (design-system note §6): viewBox 320×200, boxes and arrows,
// main / secondary / connector strokes and exactly one accent node. Colours come from CSS classes.
import type { ProjectSlug } from '@/content/types';

export type DrawingId = ProjectSlug | 'area-infra' | 'area-voice' | 'area-evals' | 'area-search';

const box = (x: number, y: number, w: number, h: number, cls: 'm' | 's' | 'a', label?: string) =>
  `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/>` +
  (label ? `<text x="${x + w / 2}" y="${y + h / 2 + 4}" text-anchor="middle"${cls === 'a' ? ' class="on"' : ''}>${label}</text>` : '');
const ln = (d: string, cls: 'm' | 'c' = 'm') => `<path class="${cls}" d="${d}"/>`;
const svg = (inner: string, h = 200) => `<svg class="drw" viewBox="0 0 320 ${h}" aria-hidden="true">${inner}</svg>`;

export const DRAWINGS: Record<DrawingId, string> = {
  'handoff-graph': svg(
    box(16, 82, 64, 36, 'm', 'issue') + ln('M80 100H120') + box(120, 82, 72, 36, 'm', 'router') +
      ln('M156 118V146', 'c') + box(120, 146, 72, 32, 's', 'memory') +
      ln('M192 100H216M216 40V160M216 40H236M216 100H236M216 160H236') +
      box(236, 22, 68, 36, 's', 'a') + box(236, 82, 68, 36, 'a', 'b') + box(236, 142, 68, 36, 's', 'c'),
  ),
  // The mockup's DRAW.crewmate (chat-mockup.html:761): the ask, the runner, the vendor CLI, the event log, and the
  // conversation it streams back into.
  crewmate: svg(
    box(8, 16, 108, 36, 'm', '/crewmate:ask') + ln('M116 34H136') + box(136, 16, 80, 36, 'm', 'runner') + ln('M216 34H232') +
      box(232, 16, 80, 36, 'a', 'codex · agy') + ln('M272 52V80') + box(200, 80, 112, 32, 's', 'events.ndjson') +
      ln('M256 112V160H152', 'c') + '<text x="204" y="152" text-anchor="middle">watch --brief</text>' +
      box(8, 142, 144, 36, 'm', 'the conversation'),
    196,
  ),
  'spark-lakehouse-etl': svg(
    box(8, 70, 64, 36, 'm', 'ingest') + ln('M72 88H88') + box(88, 70, 64, 36, 'm', 'validate') + ln('M152 88H168') +
      box(168, 70, 64, 36, 'a', 'merge') + ln('M232 88H248') + box(248, 70, 64, 36, 'm', 'check') +
      ln('M120 106V136', 'c') + box(80, 136, 80, 32, 's', 'quarantine'),
  ),
  'resume-forge': svg(
    box(16, 40, 76, 36, 'm', 'job') + box(16, 124, 76, 36, 'm', 'resume') + ln('M92 58H124V100H140M92 142H124V100') +
      box(140, 82, 72, 36, 'a', 'match') + ln('M212 100H232') +
      box(232, 52, 72, 28, 's', 'v1') + box(232, 86, 72, 28, 's', 'v2') + box(232, 120, 72, 28, 'm', 'v3'),
  ),
  'area-infra': svg(
    box(16, 82, 76, 36, 'm', 'agent') + ln('M92 100H140') + box(140, 82, 52, 36, 's', 'a2a') + ln('M192 100H228') +
      box(228, 82, 76, 36, 'a', 'agent') + ln('M166 118V146', 'c') + box(128, 146, 76, 32, 's', 'mcp tools'),
  ),
  'area-voice': svg(
    box(8, 82, 56, 36, 's', 'speech') + ln('M64 100H80') + box(80, 82, 56, 36, 'm', 'stt') + ln('M136 100H152') +
      box(152, 82, 56, 36, 'a', 'llm') + ln('M208 100H224') + box(224, 82, 56, 36, 'm', 'tts') + ln('M280 100H296', 'c'),
  ),
  'area-evals': svg(
    box(16, 82, 64, 36, 's', 'cases') + ln('M80 100H112') + box(112, 82, 64, 36, 'm', 'agent') + ln('M176 100H208') +
      box(208, 82, 64, 36, 'a', 'judge') + ln('M240 118V146', 'c') + box(196, 146, 88, 32, 's', 'regression'),
  ),
  'area-search': svg(
    box(16, 82, 64, 36, 'm', 'role') + ln('M80 100H104') + box(104, 82, 64, 36, 's', 'embed') + ln('M168 100H192') +
      box(192, 82, 52, 36, 'm', 'index') + ln('M244 100H256M256 50V150M256 50H264M256 100H264M256 150H264') +
      box(264, 34, 44, 32, 'a', 'top') + box(264, 84, 44, 32, 's', '2') + box(264, 134, 44, 32, 's', '3'),
  ),
};
