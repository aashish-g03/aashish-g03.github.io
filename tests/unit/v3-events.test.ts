import { drain, post } from '@/lib/v3-events';

// The queued channel (plan "Events"): commands posted before the board mounts replay once, in order, and never twice.
// Unit-tested because the e2e runs only see its symptoms (a detail that never opens, or opens twice).

beforeEach(() => {
  delete (window as unknown as { __v3q?: unknown }).__v3q;
});

it('replays commands posted before the drainer, in order, then delivers live ones once', () => {
  post('v3:open', { slug: 'crewmate' });
  post('v3:open', { slug: null });
  const seen: unknown[] = [];
  const off = drain('v3:open', (d) => seen.push(d.slug));
  post('v3:open', { slug: 'resume-forge' });
  expect(seen).toEqual(['crewmate', null, 'resume-forge']);
  off();
});

it('a second live drainer keeps the channel live after the first unsubscribes', () => {
  const a: unknown[] = [];
  const b: unknown[] = [];
  const offA = drain('v3:open', (d) => a.push(d.slug));
  const offB = drain('v3:open', (d) => b.push(d.slug));
  offA();
  post('v3:open', { slug: 'crewmate' }); // heard by b; must not be queued for a later replay
  offB();
  const c: unknown[] = [];
  drain('v3:open', (d) => c.push(d.slug))();
  expect(b).toEqual(['crewmate']);
  expect(c).toEqual([]);
});

it('a throw while replaying loses no later command and leaves the drainer listening', () => {
  const err = vi.spyOn(console, 'error').mockImplementation(() => {});
  post('v3:route', { path: '/a/' });
  post('v3:route', { path: '/b/' });
  const seen: string[] = [];
  const off = drain('v3:route', (d) => {
    seen.push(d.path);
    if (d.path === '/a/') throw new Error('boom');
  });
  post('v3:route', { path: '/c/' });
  expect(seen).toEqual(['/a/', '/b/', '/c/']);
  expect(err).toHaveBeenCalledTimes(1);
  err.mockRestore();
  off();
});
