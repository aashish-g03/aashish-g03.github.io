import { FlatMark } from '../home/FlatMark';
import type { ChromeRoute } from './IndexList';

/** The phone top bar (≤ bp-drawer): 56 px, the logo and the Index button (JS only: without JS there is no drawer). */
export function TopBar({ route }: { route: ChromeRoute }) {
  return (
    <header className="top">
      <a className="brand" href={route === 'home' ? '#intro' : '/'} aria-label="Aashish Gupta, back to the start">
        <FlatMark />
      </a>
      <button
        type="button"
        className="index-btn js-only"
        aria-controls="drawer"
        aria-expanded="false"
        data-testid="index-button"
        suppressHydrationWarning
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 5h12M2 11h12" />
        </svg>
        Index
      </button>
    </header>
  );
}
