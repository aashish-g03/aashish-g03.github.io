// The engine entry (the `engine` chunk, §9.1.3). The head script injects it as an async module; it imports no React.
import type { ArtId } from '@/content/types';
import { restoreReadableState } from '@/lib/boot/restore';
import { mount as historyAdapter } from '@/lib/history';
import { setChunkFailure } from './chunks';
import { removeEngAttr, setEngAttr, setEngStyle, written } from './dom';
import { mount as beats } from './beats';
import { mount as composer } from './composer';
import { mount as drum } from './drum';
import { mount as mail } from './mail-copy';
import { mount as frame } from './frame';
import { mount as hero } from './hero';
import { mount as index, padAbout } from './index-sync';
import { atHome, landAt, landing, mount as land } from './land';
import { createLayout } from './layout';
import { createMotionPolicy } from './motion-policy';
import { disposeModules, failed, guard, mountAll, runAfterRestore, step, type ModuleName } from './module';
import { provide, resetServices, use } from './services';
import { mount as strip } from './strip';
import { mount as acts } from './panel-acts';
import { mount as ask } from './ask';
import { mount as panels, poseArt } from './panels';
import { mount as takeover } from './takeover';
import { mount as reading } from '@/lib/experience/reading';
import { mount as scenes } from './scenes';
import { createMachine, type Route } from '@/lib/composer/machine';
import type { ComposerState } from '@/lib/v3-events';

/** One panel's pose (R5's reference, §9.6): `e` is the eased open progress (--e on the section), 0 = card, 1 = open; `h` its height. */
export type PanelPose = { p: 'card' | 'opening' | 'open' | 'closing'; h: number; e: number };
/**
 * One measured frame's pose (Task 33a's contract): what R5's reference must show. `t` is the logging rAF's own timestamp
 * (performance.now()'s timebase), `y` its scrollY; the composer's state and morph values, and `rest` (no morph running,
 * no question typing or flying); each panel's state.
 */
export type Pose = {
  t: number;
  y: number;
  composer: { state: ComposerState; ph: number; mw: number; kh: number; lblw: number; rest: boolean };
  panels: Partial<Record<ArtId, PanelPose>>;
};

/** The writers (plan "Writers and the failure state"): the soft-failure path disposes these and keeps the rest. */
const WRITERS: readonly ModuleName[] = ['hero', 'beats', 'panels', 'reading', 'scenes'];

/**
 * Services, in the plan's order: motion, layout, machine. Reset first, so a re-mount (any second start)
 * re-provides instead of throwing on a second `provide`. The machine reads its route from the composer's
 * `data-route`; a page with no composer (the 404) gets a machine that does nothing.
 */
function provideServices(): void {
  resetServices();
  provide('motion', createMotionPolicy());
  provide('layout', createLayout());
  const root = document.querySelector<HTMLElement>('[data-testid=composer]');
  provide('machine', createMachine(root, { route: (root?.dataset.route as Route | undefined) ?? 'home' }));
}

let degraded = false;

/**
 * The soft-failure path, for a rejected lazy chunk: show everything, drop the writers, keep the composer machine,
 * index, history adapter, takeover and ask (which loads the `router` chunk itself: the field's first focus, or idle past
 * the hero), which then re-apply their state (`afterRestore`). `data-engine` stays `on`
 * (the no-beats mode of §9.1 rule 4). Each step is guarded, so one that throws never skips the rest. Runs once.
 */
export function degrade(_reason: string): void {
  if (degraded) return;
  degraded = true;
  step(() => restoreReadableState());
  step(() => disposeModules(WRITERS));
  step(runAfterRestore);
}

/**
 * One synchronous task from DOM readiness (boot patch r4): if the failsafe has run, start in no-beats mode (no `data-b`,
 * nothing hidden); otherwise set `data-b` on every unit, then `data-engine="on"`, then land. Then mount the modules.
 */
function start(): void {
  if (V3_TEST)
    (window as unknown as { __v3: Record<string, unknown> }).__v3 = { marker: 'v3-test-build', layout: () => use('layout').model() };
  setChunkFailure(degrade);
  guard('services', provideServices);
  if (failed()) return;
  const html = document.documentElement;
  if (written()) {
    html.setAttribute('data-engine', 'on');
  } else {
    // Home only: off Home the engine sets no data-b and hides nothing.
    if (atHome()) document.querySelectorAll('[data-u]').forEach((u) => setEngAttr(u, 'data-b', 'pending'));
    html.setAttribute('data-engine', 'on');
    // The About pad before a deep link lands (§4.5): the landing may need the page it adds below About.
    guard('land', () => {
      const at = landing();
      if (at !== 'top') padAbout();
      landAt(at);
    });
    if (failed()) return;
  }
  const engine = mountAll({ frame, land, history: historyAdapter, composer, index, strip, hero, beats, panels, acts, takeover, reading, scenes, ask, drum, mail });
  if (V3_TEST) testHooks(engine.dispose);
}

/**
 * The test build's R5 reference hooks (§9.6), compiled out of the release build. `freeze()` stops every module (the frame
 * loop, the hero, the beats, the machine's timers) and every transition and animation; `data-engine=on` stays, so the
 * page keeps the engine's geometry. `pose(p)` then writes the page as that frame's reference: every unit written, the
 * hero gone, the composer at the pose's state and morph values, each panel at its pose, scrolled to `y`. It never calls
 * restoreReadableState: `data-written=all` changes the spacer and the hero's layout, so the geometry would differ.
 */
function testHooks(stop: () => void): void {
  const w = window as unknown as { __v3: Record<string, unknown> };
  let frozen = false;
  const freeze = () => {
    if (frozen) return;
    frozen = true;
    stop();
    const st = document.createElement('style');
    st.setAttribute('data-v3-freeze', '');
    st.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}';
    document.head.append(st);
    for (const a of document.getAnimations()) a.pause();
  };
  const pose = (p: Pose) => {
    if (!frozen) freeze();
    for (const u of document.querySelectorAll('[data-u]')) {
      setEngAttr(u, 'data-b', 'written');
      for (const k of ['data-b-cur', 'data-phase', 'data-b-flow']) removeEngAttr(u, k);
    }
    for (const el of document.querySelectorAll('[data-w]')) {
      setEngAttr(el, 'data-on', '');
      removeEngAttr(el, 'data-b-cur');
    }
    for (const s of document.querySelectorAll('[data-sec]')) setEngAttr(s, 'data-beat', 'done');
    const hero = document.querySelector<HTMLElement>('[data-testid=hero]');
    if (hero) {
      setEngStyle(hero, '--hp', '1');
      setEngStyle(hero, 'display', 'none');
    }
    const root = document.querySelector<HTMLElement>('[data-testid=composer]');
    const m = root?.querySelector<HTMLElement>('.m');
    if (root && m) {
      for (const k of ['data-hidden-by', 'inert', 'aria-hidden', 'data-typing', 'data-fly']) removeEngAttr(root, k);
      root.classList.remove('morph');
      root.closest('.chrome')?.removeAttribute('data-morph');
      root.setAttribute('data-state', p.composer.state === 'hidden' ? 'bar' : p.composer.state);
      // The morph's values live on the plate (registered properties, globals.css); at rest its state rule sets them.
      const c = p.composer;
      for (const [k, v] of [
        ['--ph', c.ph],
        ['--mw', c.mw],
        ['--kh', c.kh],
        ['--lblw', c.lblw],
      ] as const)
        setEngStyle(m, k, c.rest ? null : `${v}px`);
      // The transcript's bottom padding follows the plate (§5.3), as the machine writes it: the page's end matches.
      const t = document.querySelector<HTMLElement>('[data-testid=transcript]');
      if (t) setEngStyle(t, '--pad', `${Math.max(0, Math.round(innerHeight - (root.offsetTop + m.offsetTop)))}px`);
    }
    // Each panel at its pose: the card, the full panel at its natural height, or mid-open/close at e and h (Task 38).
    for (const [art, pp] of Object.entries(p.panels) as [ArtId, PanelPose][]) poseArt(art, pp.p, pp.e, pp.h);
    scrollTo(0, p.y);
  };
  Object.assign(w.__v3, { freeze, pose });
}

/** An async module may run before <body> is parsed: start at DOMContentLoaded, or now if it has passed. */
function boot(): void {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}

boot();
