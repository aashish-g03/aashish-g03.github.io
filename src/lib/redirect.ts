import { HOME_PATHS } from '@/lib/home';

const MAP: Record<string, string> = {
  '': '/',
  home: '/',
  about: '/#about',
  works: '/projects/',
  project: '/projects/',
  'project-detail': '/projects/',
  experience: '/experience/',
  resume: '/experience/',
  contact: '/contact/',
  'message-me': '/contact/',
  getintouch: '/contact/',
};

/** Maps an old Flutter hash route (`#/works`) to its new URL (§4.1); null for ordinary anchors. */
export function mapLegacyHash(hash: string): string | null {
  if (hash === '') return '/';
  if (!hash.startsWith('#/')) return null;
  const segment = hash.slice(2).toLowerCase().split(/[?/]/)[0];
  return MAP[segment] ?? '/';
}

/**
 * Inline, dependency-free copy of mapLegacyHash for <head>; runs before analytics loads, and listens for hash changes
 * itself so a legacy hash set before the app hydrates still redirects. On hashchange it reads the event's `newURL`, not
 * `location`: Next's HistoryUpdater rewrites the URL to its canonical one on hydration, which can land between the hash
 * change and the event (the old flaky redirect).
 */
export const LEGACY_SCRIPT = `(function(){var m=${JSON.stringify(MAP)},H=${JSON.stringify(
  HOME_PATHS,
)};function r(e){var u=e&&e.newURL,i=u?u.indexOf('#'):-1,h=u?(i<0?'':u.slice(i)):location.hash;if(H.indexOf(location.pathname)<0||h.indexOf('#/')!==0)return;var s=h.slice(2).toLowerCase().split(/[?\\/]/)[0];location.replace(m[s]||'/');}r();addEventListener('hashchange',r);})();`;
