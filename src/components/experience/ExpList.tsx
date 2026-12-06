import { expById, expGroups, expRows } from '@/content/experience';
import { site } from '@/content/site';

/**
 * The Experience list (§7.14): nine links to their articles' hashes, in list order, under a quiet label per company (owner
 * ruling, 2026-12-03, U33). At or below bp-drawer each label, item and article take their own grid row (`expRows`).
 */
export function ExpList() {
  const rows = expRows();
  return (
    <nav className="exp-list" aria-label={site.contactUnit.aria.expNav} suppressHydrationWarning>
      {expGroups.map((g, gi) => [
        <p key={`g-${gi}`} className="exp-grp" style={{ ['--r-item' as string]: rows.labels[gi] }}>
          {g.label}
        </p>,
        ...g.ids.map((id) => {
          const x = expById(id);
          return (
            <a key={x.id} href={`#${x.id}`} data-testid={`exp-item-${x.id}`} style={{ ['--r-item' as string]: rows.item[x.id] }} suppressHydrationWarning>
              <b>{x.title}</b>
            </a>
          );
        }),
      ])}
    </nav>
  );
}
