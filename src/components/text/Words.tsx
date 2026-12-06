import type { ReactNode } from 'react';
import type { Inline, RichText } from '@/content/types';
import { Cite } from './Rich';

/** One `<span data-w>` per word with a plain space text node between, so extracted text keeps its spacing. */
function words(s: string, key: string): ReactNode[] {
  return s
    .split(/(\s+)/)
    .filter(Boolean)
    .map((part, n) => (/^\s+$/.test(part) ? ' ' : <span data-w="" key={`${key}-${n}`}>{part}</span>));
}

function mark(i: Inline, k: number): ReactNode {
  const key = String(k);
  if (typeof i === 'string') return words(i, key);
  if ('em' in i) return <em key={key}>{words(i.em, key)}</em>;
  if ('code' in i) return <code key={key}>{words(i.code, key)}</code>;
  if ('link' in i)
    return (
      <a key={key} href={i.link.href} {...(i.link.ext ? { target: '_blank', rel: 'noopener' } : {})}>
        {words(i.link.text, key)}
      </a>
    );
  // A cited figure streams as one word with its marker.
  return (
    <span data-w="" key={key}>
      <Cite c={i.cite} />
    </span>
  );
}

/** The shared streamed-prose renderer (§9.2): words the engine can reveal one by one; React never renders data-on. */
export function Words({ text }: { text: RichText }) {
  return <>{text.map(mark)}</>;
}
