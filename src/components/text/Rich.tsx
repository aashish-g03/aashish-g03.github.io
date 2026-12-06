import type { Inline, RichText } from '@/content/types';

const host = (href: string) => href.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];

/** A cited figure: the number at 600, then its source marker on the baseline, a link worded "replay ↗", with a popover (U73). */
export function Cite({ c }: { c: Extract<Inline, { cite: unknown }>['cite'] }) {
  return (
    <>
      {c.text ? <b className="num">{c.text}</b> : null}
      <a className="cite" href={c.href} target="_blank" rel="noopener" aria-label={`${c.marker}, source: ${c.source}`}>
        <span className="cm">{c.marker} ↗</span>
        <span className="pop" aria-hidden="true">
          <b>{c.source}</b>
          <span>{host(c.href)}</span>
        </span>
      </a>
    </>
  );
}

export function InlineMark({ i }: { i: Inline }) {
  if (typeof i === 'string') return <>{i}</>;
  if ('em' in i) return <em>{i.em}</em>;
  if ('code' in i) return <code>{i.code}</code>;
  if ('link' in i)
    return i.link.ext ? (
      <a href={i.link.href} target="_blank" rel="noopener">
        {i.link.text}
      </a>
    ) : (
      <a href={i.link.href}>{i.link.text}</a>
    );
  return <Cite c={i.cite} />;
}

/** Inline marks as markup (§8.1): em at 600 (never italic), code, links (external ones open a new tab), cites. */
export function Rich({ text }: { text: RichText }) {
  return (
    <>
      {text.map((i, k) => (
        <InlineMark key={k} i={i} />
      ))}
    </>
  );
}
