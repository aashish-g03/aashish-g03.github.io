import type { ReactNode } from 'react';
import type { DeepSection, PanelBlock } from '@/content/types';
import { Rich } from '../text/Rich';

function Block({ b }: { b: PanelBlock | { kind: 'er'; text: string; label: string } }) {
  switch (b.kind) {
    case 'prose':
      return (
        <p>
          <Rich text={b.text} />
        </p>
      );
    case 'bullets':
      return (
        <ul className="dsc-list">
          {b.items.map((it, k) => (
            <li key={k}>
              <Rich text={it} />
            </li>
          ))}
        </ul>
      );
    case 'compare':
      return (
        <div className="dsc-nums">
          {b.rows.map((r) => (
            <div key={r.label} data-tile="">
              <b data-tile-value="">
                {r.from} → {r.to}
              </b>
              <span data-tile-label="">
                {r.label}, {b.heading}
              </span>
            </div>
          ))}
        </div>
      );
    case 'links':
      return (
        <div className="links-row">
          {b.links.map((l) => (
            <a key={l.href} href={l.href} {...(l.ext ? { target: '_blank', rel: 'noopener' } : {})}>
              {l.text}
              {l.ext ? ' ↗' : ''}
            </a>
          ))}
        </div>
      );
    case 'er':
      return (
        <pre className="dsc-er" tabIndex={0} role="group" aria-label={b.label}>
          {b.text}
        </pre>
      );
    default:
      return null;
  }
}

/** The long story below the two bands (§7.13.4): its sections in order, empty ones omitted; `children` after them. */
export function Deep({ sections, children }: { sections: DeepSection[]; children?: ReactNode }) {
  return (
    <div className="dsc-deep">
      {sections
        .filter((d) => d.body.length > 0)
        .map((d) => (
          <section key={d.title}>
            <h3>{d.title}</h3>
            {d.body.map((b, k) => (
              <Block key={k} b={b} />
            ))}
          </section>
        ))}
      {children}
    </div>
  );
}
