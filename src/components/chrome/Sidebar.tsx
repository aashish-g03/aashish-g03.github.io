import { FlatMark } from '../home/FlatMark';
import { IndexFoot, IndexList, type ChromeRoute } from './IndexList';

/** The desktop index (> bp-drawer): a fixed 264 px column (§4.6, §5.1). */
export function Sidebar({ route }: { route: ChromeRoute }) {
  return (
    <aside className="side" aria-label="Conversation index">
      <a className="brand" href={route === 'home' ? '#intro' : '/'} aria-label="Aashish Gupta, back to the start" data-testid="logo-slot">
        <FlatMark />
      </a>
      <p className="side-h">In this conversation</p>
      <nav data-testid="index" aria-label="Sections">
        <IndexList route={route} testids />
      </nav>
      <IndexFoot />
    </aside>
  );
}
