import { cleanup, render } from '@testing-library/react';
import { vi } from 'vitest';
import { Analytics } from '@/lib/analytics';
import { emit, post } from '@/lib/v3-events';

// §9.4: one page_view on mount for location.pathname, then one per v3:route whose path differs from the last one sent.

let gtag: ReturnType<typeof vi.fn>;
const views = () => gtag.mock.calls.filter((c) => c[0] === 'event' && c[1] === 'page_view').map((c) => c[2]);

beforeEach(() => {
  delete (window as unknown as { __v3q?: unknown }).__v3q;
  gtag = vi.fn();
  vi.stubGlobal('gtag', gtag);
  history.replaceState(null, '', '/');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('sends one page_view on mount and one per v3:route path change', () => {
  history.replaceState(null, '', '/projects/');
  render(<Analytics />);
  emit('v3:route', { path: '/projects/crewmate/' });
  emit('v3:route', { path: '/projects/crewmate/' });
  emit('v3:route', { path: '/projects/' });
  expect(views().map((v) => v.page_path)).toEqual(['/projects/', '/projects/crewmate/', '/projects/']);
});

it('a Home detail open counts as /projects/<slug>/', () => {
  render(<Analytics />);
  post('v3:route', { path: '/projects/crewmate/' });
  const v = views();
  expect(v.map((x) => x.page_path)).toEqual(['/', '/projects/crewmate/']);
  // GA4 reads the page from page_location, so the virtual view must carry the project's URL, not Home's.
  expect(new URL(v[1].page_location).pathname).toBe('/projects/crewmate/');
});

it('a v3:route posted before Analytics mounts is still sent', () => {
  post('v3:route', { path: '/projects/crewmate/' });
  render(<Analytics />);
  expect(views().map((v) => v.page_path)).toEqual(['/', '/projects/crewmate/']);
});
