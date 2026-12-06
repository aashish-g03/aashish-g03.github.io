import { site } from '@/content/site';
import type { SectionId } from '@/content/types';

export type ChromeRoute = 'home' | 'projects' | 'detail' | 'experience' | 'contact';

/** The section React marks active per route (§4.3); on Home the engine moves the mark as the reader scrolls. */
const ACTIVE: Partial<Record<ChromeRoute, SectionId>> = {
  projects: 'projects',
  detail: 'projects',
  experience: 'experience',
  contact: 'contact',
};

/** The index items (§4.6): plain links, `#<sec>` on Home and `/#<sec>` everywhere else. */
export function IndexList({ route, testids }: { route: ChromeRoute; testids: boolean }) {
  const active = ACTIVE[route];
  return (
    <ul className="idx">
      {site.nav.map((n) => (
        <li key={n.id}>
          <a
            href={route === 'home' ? `#${n.id}` : `/#${n.id}`}
            data-for={n.id}
            // The bar label's section label (§7.7): the engine reads it here, never from a content module.
            data-bar={n.bar}
            data-testid={testids ? `index-item-${n.id}` : undefined}
            aria-current={active === n.id ? 'page' : undefined}
            // On Home the engine moves aria-current as the reader scrolls (Task 35).
            suppressHydrationWarning
          >
            {n.label}
            <small>{n.sub}</small>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function IndexFoot() {
  return (
    <div className="side-foot">
      <a href={`mailto:${site.email}`}>{site.email}</a>
      <a href={site.links.github}>GitHub</a>
      <a href={site.links.linkedin}>LinkedIn</a>
      <a href={site.links.devto}>dev.to</a>
    </div>
  );
}
