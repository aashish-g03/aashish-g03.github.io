import type { ExperienceItem } from '@/content/types';

/**
 * "What I worked on" (owner's pick, Dec 10: the list): one row per piece of work, its right side the one fact the item
 * ties to it (a label its own media shows, or one of its figures moved onto the row).
 */
export function WorkedOn({ x, h: H }: { x: ExperienceItem; h: 'h3' | 'h4' }) {
  if (!x.worked?.length) return null;
  return (
    <section className="wiw">
      <H>What I worked on</H>
      <table className="dp-tab wiw-list">
        <tbody>
          {x.worked.map((m) => {
            const f = m.fig !== undefined ? x.figs?.[m.fig] : undefined;
            return (
              <tr key={m.what}>
                <td>{m.what}</td>
                <td>{f ? `${f.value} ${f.label}` : (m.fact ?? '')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
