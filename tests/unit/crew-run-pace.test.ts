// U111a: crewmate's critique recording replays at its TRUE pace (the README's own milliseconds), not sped up or slowed to fit
// a loop. Failure modes: a line lands before its recorded time (a compressed timeline), a failed step that is not red, the clock
// out of step with the lines. The real runtime drives the real server-rendered skeleton, ticked by hand at 50 ms frames.
import { SCENE_SVG } from '@/components/scenes/scene-svg';
import { sceneRuntime, type Inst } from '@/lib/scenes';

function mount() {
  document.body.innerHTML = SCENE_SVG['crew-run'].n;
  const svg = document.querySelector('svg')!;
  let inst: Inst | null = null;
  const run = sceneRuntime('crew-run', svg, { add: (i) => void (inst = i), remove: () => void (inst = null), has: (i) => inst === i });
  run.play();
  let now = 0;
  inst!.tick(now);
  // The loop starts on its finished frame (80 s) and wraps at 82 s: scene time t is reached 2 s + t after play.
  const to = (t: number) => {
    const end = 2000 + t;
    while (now < end) inst!.tick((now = Math.min(end, now + 50)));
  };
  const line = (s: string) => [...svg.querySelectorAll('text')].find((t) => t.textContent === s)!;
  const shown = (el: Element) => el.getAttribute('opacity') !== '0';
  const clock = () =>
    ['ct', 'cu']
      .map((p) => [...svg.querySelectorAll(`[data-k^=${p}]`)].filter(shown).map((e) => e.textContent).join(''))
      .join('');
  return { svg, to, line, shown, clock };
}

describe('crew-run replays the README recording at its recorded pace', () => {
  it('codex: started at 33 ms, the failed shell step at 10,466 ms, in red, the heartbeat at 30 s, done at 33 s', () => {
    const { to, line, shown, clock } = mount();
    const fail = line('✗ shell nl -ba calc.js; rg --files …');
    const done = line('■ done in 33s; 45784 in / 763 out tokens');
    to(100);
    expect(shown(line('● started'))).toBe(true);
    to(10400);
    expect(shown(fail), 'not before its recorded 10,466 ms').toBe(false);
    expect(clock()).toBe('10');
    to(10500);
    expect(shown(fail)).toBe(true);
    expect(fail.getAttribute('class')).toContain('sc-bad');
    expect(clock()).toBe('10');
    to(30200);
    expect(shown(line('… 2 tool steps so far (30s)'))).toBe(false);
    to(30300);
    expect(shown(line('… 2 tool steps so far (30s)'))).toBe(true);
    expect(clock()).toBe('30');
    to(33000);
    expect(shown(done), 'not before its recorded 33,079 ms').toBe(false);
    to(33100);
    expect(shown(done)).toBe(true);
  });

  it('gemini: failed reads at 21.7 s and 25.1 s, still running at 60 s, done at 75 s; the clock stops at 75 s', () => {
    const { to, line, shown, clock } = mount();
    const done = line('■ done in 75s; 35110 in / 7169 out tokens');
    to(21600);
    expect(shown(line('✗ read_file package.json'))).toBe(false);
    to(21700);
    expect(shown(line('✗ read_file package.json'))).toBe(true);
    to(25100);
    expect(shown(line('✗ read_file README.md'))).toBe(true);
    to(60200);
    expect(shown(line('… still running (60s)'))).toBe(false);
    to(60300);
    expect(shown(line('… still running (60s)'))).toBe(true);
    to(75300);
    expect(shown(done), 'not before its recorded 75,413 ms').toBe(false);
    expect(clock()).toBe('75');
    to(75500);
    expect(shown(done)).toBe(true);
    to(79000);
    expect(clock()).toBe('75');
    expect(shown(line('permission check failed: user denied'))).toBe(true);
  });
});
