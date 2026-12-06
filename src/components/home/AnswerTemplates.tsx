import { answers } from '@/content/answers';
import { leadHtml, turnHtml } from './answer-html';

/**
 * Every router answer prerendered as a <template> (§9.2): the engine clones one into an ask slot and fills only its
 * empty nodes with textContent, so the export holds every answer and typed answers never carry HTML strings. The
 * inner markup is a string (answer-html.ts): React can't hydrate a <template>'s children (#418 and a full re-render).
 */
export function AnswerTemplates({ lead }: { lead?: boolean }) {
  return (
    <>
      {Object.values(answers).map((a) => (
        <template key={a.key} data-answer={a.key} dangerouslySetInnerHTML={{ __html: turnHtml(a) }} />
      ))}
      {lead ? <template data-answer="lead" dangerouslySetInnerHTML={{ __html: leadHtml }} /> : null}
    </>
  );
}
