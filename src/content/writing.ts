import type { Post } from './types';

/** Writing, newest first (§8.7; the mockup's WRITING tuple, chat-mockup.html:818). */
export const posts: Post[] = [
  {
    date: 'Nov 1, 2026',
    iso: '2026-11-01',
    title: 'I gave Claude Code a crew. Codex and Gemini found a race in the plugin that runs them',
    href: 'https://dev.to/aashish_g/i-gave-claude-code-a-crew-codex-and-gemini-found-a-race-in-the-plugin-that-runs-them-10jn',
  },
  {
    date: 'Oct 31, 2026',
    iso: '2026-10-31',
    title: 'I stopped re-explaining my work to Claude Code every time the context filled up',
    href: 'https://dev.to/aashish_g/i-stopped-re-explaining-my-work-to-claude-code-every-time-the-context-filled-up-1bo0',
  },
  {
    date: 'Oct 18, 2026',
    iso: '2026-10-18',
    title: 'Same AI, with and without memory: a FalkorDB graph took issue routing from 18% to 74%',
    href: 'https://dev.to/aashish_g/same-ai-with-and-without-memory-a-falkordb-graph-took-issue-routing-from-18-to-74-3812',
  },
];

/** Writing renders only when there is something in it. */
export function showWriting(): boolean {
  return posts.length > 0;
}
