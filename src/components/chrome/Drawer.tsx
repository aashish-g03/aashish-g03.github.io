import { IndexFoot, IndexList, type ChromeRoute } from './IndexList';

/** The phone index drawer (≤ bp-drawer): a modal dialog, closed until the engine sets data-open (index-sync.ts). */
export function Drawer({ route }: { route: ChromeRoute }) {
  return (
    <>
      <div className="scrim" data-testid="drawer-scrim" suppressHydrationWarning />
      <div id="drawer" className="drawer" data-testid="drawer" role="dialog" aria-modal="true" aria-label="Index" suppressHydrationWarning>
        <p className="side-h">In this conversation</p>
        <nav aria-label="Sections">
          <IndexList route={route} testids={false} />
        </nav>
        <IndexFoot />
      </div>
    </>
  );
}
