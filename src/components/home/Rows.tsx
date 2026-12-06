import type { Row } from '@/content/types';
import { plain } from '@/content/text';
import { Rich } from '../text/Rich';

/**
 * A short list of label · value rows (roles, Digisigns, posts). A row with an href is an external link, its value plain
 * text (a link or cite inside it would nest links); a row with an iso has a date label.
 */
export function Rows({ rows }: { rows: Row[] }) {
  return (
    <ul className="rows" data-u="rows" suppressHydrationWarning>
      {rows.map((r) => (
        <li key={r.label}>
          <span>{r.iso ? <time dateTime={r.iso}>{r.label}</time> : r.label}</span>
          <span>
            {r.href ? (
              <a href={r.href} target="_blank" rel="noopener">
                {plain(r.value)}
              </a>
            ) : (
              <Rich text={r.value} />
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
