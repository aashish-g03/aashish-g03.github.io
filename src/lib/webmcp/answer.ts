// The tool's answers (register.ts), loaded only when the tool runs. The ask bar's routed answer as plain text: the
// first sentence by kind, the long answer, and where to read more. The two answers that point at the message form
// ("human", "contact") are rebuilt for an agent from the site's own lines, since the tool fills no form.
import { answers } from '@/content/answers';
import { WRITE_DIRECTLY } from '@/content/conversation';
import { site } from '@/content/site';
import { plain, sentences } from '@/content/text';
import { destination, route } from '@/lib/router';

const writeDirectly = () => plain(WRITE_DIRECTLY).replace(/^Or write/, 'Write');

/** The hand-off: the human answer's first sentence, then his address (owner-approved, Dec 6). */
export const handoff = () => `${sentences(plain(answers.human.text))[0]} ${writeDirectly()}`;
const contact = () => `${sentences(plain(answers.contact.text))[0]} ${writeDirectly()}`;

export function answerFor(q: string): string {
  if (!q) return "Ask me about my projects, my work at Leena, or what I've written.";
  const r = route(q);
  if (r.kind === 'human' || r.agent === 'human') return handoff();
  if (r.answerKey === 'contact') return contact();
  const a = answers[r.answerKey];
  const body = [r.first, plain(a.text)].filter(Boolean).join(' ');
  // The answer's own "Open …" page where it has one (a project's page, an Experience piece), else where the ask bar goes.
  const more = [`More: ${new URL(a.open?.href ?? destination(r), site.url).href}`, ...a.links.map((l) => `${l.text}: ${l.href}`)];
  return `${body}\n\n${more.join('\n')}`;
}
