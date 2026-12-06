import { Fragment } from 'react';

/**
 * One span per word (kept whole: `white-space: nowrap`), one per letter inside it, with plain spaces between words. A
 * hyphenated word is one span per part, so the line may still break after its hyphen ("knowledge-|base", phones).
 * Shared by the Experience reading frame's title and the project detail's (§7.13.4, §7.14: letter by letter).
 */
export function Letters({ text }: { text: string }) {
  return (
    <>
      {text.split(' ').map((w, i) => (
        <Fragment key={i}>
          {i ? ' ' : null}
          {w.split(/(?<=-)/).map((part, k) => (
            <span className="wd" key={k}>
              {[...part].map((ch, j) => (
                <span className="l" key={j}>
                  {ch}
                </span>
              ))}
            </span>
          ))}
        </Fragment>
      ))}
    </>
  );
}
