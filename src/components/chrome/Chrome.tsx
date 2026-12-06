import type { ReactNode } from 'react';
import { Composer } from '../composer/Composer';
import { Drawer } from './Drawer';
import type { ChromeRoute } from './IndexList';
import { SecBar } from './SecBar';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export type { ChromeRoute };

/** Every route's frame (§4.3): the index, the phone top bar and drawer, the sticky header, the page and the composer. */
export function Chrome({ route, children }: { route: ChromeRoute; children: ReactNode }) {
  return (
    <div className="chrome" data-route={route}>
      <Sidebar route={route} />
      <TopBar route={route} />
      <Drawer route={route} />
      {route === 'home' ? <SecBar /> : null}
      {children}
      <Composer route={route} />
      {/* The section announcer (§3.3): the engine writes the active section's name here, at most once a second. */}
      <div className="sr-only" aria-live="polite" data-announce="" suppressHydrationWarning />
    </div>
  );
}
