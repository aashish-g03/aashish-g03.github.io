import { experience } from '@/content/experience';
import { ExpArticle } from './ExpArticle';
import { ExpList } from './ExpList';

/**
 * The one Experience DOM for every layout (§7.14; plan call P5): the list, then the nine articles. CSS alone places
 * them: stacked with no JS; two columns above bp-drawer; at or below it, each article in the grid row after its item.
 * The nodes the reading frame may write before hydration carry suppressHydrationWarning (§9.2; attributes only).
 */
export function ExpGrid() {
  return (
    <div className="exp-grid" data-testid="exp-grid" suppressHydrationWarning>
      <ExpList />
      <div className="exp-frame" data-testid="reading-frame" suppressHydrationWarning>
        {experience.map((x) => (
          <ExpArticle key={x.id} x={x} />
        ))}
      </div>
    </div>
  );
}
