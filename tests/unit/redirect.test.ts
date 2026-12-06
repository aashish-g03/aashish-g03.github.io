import { mapLegacyHash, LEGACY_SCRIPT } from '@/lib/redirect';

it.each([
  ['#/home', '/'],
  ['#/', '/'],
  ['', '/'],
  ['#/HOME', '/'],
  ['#/about', '/#about'],
  ['#/works', '/projects/'],
  ['#/works?x=1', '/projects/'],
  ['#/project', '/projects/'],
  ['#/project-detail', '/projects/'],
  ['#/project-detail/foo', '/projects/'],
  ['#/experience', '/experience/'],
  ['#/resume', '/experience/'],
  ['#/contact', '/contact/'],
  ['#/message-me', '/contact/'],
  ['#/getintouch', '/contact/'],
  ['#/services', '/'],
  ['#/certifications', '/'],
  ['#/whatever', '/'],
])('%s → %s', (hash, target) => {
  expect(mapLegacyHash(hash)).toBe(target);
});

it('leaves normal anchors alone', () => {
  expect(mapLegacyHash('#about')).toBeNull();
  expect(mapLegacyHash('#work')).toBeNull();
});

describe('LEGACY_SCRIPT', () => {
  const run = (hash: string) => {
    const replaced: string[] = [];
    const listeners: Record<string, () => void> = {};
    const loc = { pathname: '/', hash, replace: (u: string) => replaced.push(u) };
    new Function('location', 'addEventListener', LEGACY_SCRIPT)(loc, (t: string, f: () => void) => { listeners[t] = f; });
    return { replaced, loc, fire: () => listeners.hashchange?.() };
  };
  it('redirects a legacy hash on load', () => {
    expect(run('#/works').replaced).toEqual(['/projects/']);
  });
  it('also redirects a hash change that happens before the app hydrates', () => {
    const r = run('#about');
    expect(r.replaced).toEqual([]);
    r.loc.hash = '#/contact';
    r.fire();
    expect(r.replaced).toEqual(['/contact/']);
  });
});

it('LEGACY_SCRIPT also redirects from /index.html', () => {
  const replaced: string[] = [];
  new Function('location', 'addEventListener', LEGACY_SCRIPT)({ pathname: '/index.html', hash: '#/works', replace: (u: string) => replaced.push(u) }, () => {});
  expect(replaced).toEqual(['/projects/']);
});

it('LEGACY_SCRIPT trusts the hashchange event over location (Next rewrites the URL back to its canonical one on hydration)', () => {
  const replaced: string[] = [];
  const listeners: Record<string, (e: { newURL?: string }) => void> = {};
  const loc = { pathname: '/', hash: '#about', replace: (u: string) => replaced.push(u) };
  new Function('location', 'addEventListener', LEGACY_SCRIPT)(loc, (t: string, f: (e: { newURL?: string }) => void) => { listeners[t] = f; });
  // The hash changed to #/contact, then Next's HistoryUpdater replaced the URL with /#about before the event ran.
  listeners.hashchange({ newURL: 'http://localhost/#/contact' });
  expect(replaced).toEqual(['/contact/']);
});
