// The scene runtimes (§7.9, Task 44a; the mockup's `chat-scenes.js`): one per moving scene, animating the server-rendered SVG
// skeleton (`scene-svg.ts`) by attributes only. It never adds, removes or rewrites a node or a text node: typing is a clip that
// opens, counting is a fade. Every value it moves toward is read from the skeleton, which is the finished frame, so one runtime
// drives either composition, and `finish()` puts back exactly what the server rendered.
//
// A lazy leaf (it is imported by the engine's lazy scene controller): types only from the rest of the code base.
import type { SceneId } from '@/content/types';

export type SceneRuntime = {
  /** Run (or resume) the loop: it starts on the finished frame. */
  play(): void;
  /** Stop on the current frame. */
  hold(): void;
  /** Stop on the finished frame; the next `play()` starts from it again. */
  finish(): void;
  /** `finish()`, and never run again. */
  dispose(): void;
  /** Whether its driver ticks it now (the test build's drift check, r17). */
  running(): boolean;
  /** Whether it has played one whole loop since it last left its finished frame (a hold keeps the count; `finish()` clears it). */
  lapped(): boolean;
};

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const out3 = (k: number) => 1 - (1 - k) ** 3;

type Parts = Record<string, SVGElement>;
type Draw = (t: number) => void;
/** A scene: its loop length P, its finished frame `still`, where the loop starts `from` (a populated frame, §7.9 "never empty"). */
type Def = { P: number; still: number; from: number; make(r: Parts, set: Set): Draw };
type Set = (el: Element, name: string, v: string | number | null) => void;

const num = (el: Element, name: string) => Number(el.getAttribute(name)) || 0;
/** Opens a typed line: the share `k` of it shows, from the left. */
const wipe = (set: Set, el: Element, k: number) => set(el, 'clip-path', k >= 1 ? null : `inset(-30% ${((1 - k) * 100).toFixed(1)}% -30% 0)`);
/** Types `lines` in order over [a, b]: each line opens as its characters are reached. */
function typeLines(set: Set, lines: Element[], t: number, a: number, b: number) {
  const lens = lines.map((l) => (l.textContent ?? '').length);
  const total = lens.reduce((x, y) => x + y + 1, -1);
  let n = Math.round(total * seg(t, a, b));
  lines.forEach((l, i) => {
    wipe(set, l, clamp(n / lens[i]));
    n -= lens[i] + 1;
  });
}
const keys = (r: Parts, p: string) =>
  Object.keys(r)
    .filter((k) => new RegExp(`^${p}\\d+$`).test(k))
    .sort((a, b) => Number(a.slice(p.length)) - Number(b.slice(p.length)))
    .map((k) => r[k]);

/** A before/after (streaming, voice): the `w` blocks open one at a time over [a, b]; the `a` blocks all at once at b. */
function beforeAfter(r: Parts, set: Set, a: number, b: number): Draw {
  const words = keys(r, 'w');
  const whole = keys(r, 'a');
  return (t) => {
    // Word i shows from a + i/n of the reveal, so the last one shows a whole step before b and stays through the finished
    // frame (with floor(n·k) it only showed at exactly b: a frame sampled just before the end lacked "window.").
    const shown = t < a ? 0 : Math.min(words.length, Math.floor(words.length * seg(t, a, b)) + 1);
    words.forEach((w, i) => set(w, 'opacity', i < shown ? 1 : 0));
    whole.forEach((w) => set(w, 'opacity', t >= b ? 1 : 0));
  };
}
/** Pills `p0…` lit one at a time, each from its time in `at` (the last stays lit). */
function lightInTurn(r: Parts, set: Set, t: number, at: number[]) {
  const on = at.filter((a) => t >= a).length - 1;
  keys(r, 'p').forEach((p, i) => set(p, 'class', i === on ? 'on' : null));
}

const DEFS: Partial<Record<SceneId, Def>> = {
  handoff: {
    P: 8000,
    still: 6200,
    from: 2000,
    make(r, set) {
      const issue = keys(r, 'i');
      const bars = keys(r, 'b');
      const fills = keys(r, 'f');
      const vals = keys(r, 'v');
      const fw = fills.map((f) => num(f, 'width'));
      return (t) => {
        typeLines(set, issue, t, 200, 1900);
        set(r.mem, 'opacity', out3(seg(t, 2000, 2500)));
        bars.forEach((b, i) => {
          set(b, 'opacity', seg(t, 2500 + i * 120, 2800 + i * 120));
          set(fills[i], 'width', (fw[i] * out3(seg(t, 2600 + i * 120, 3900 + i * 120))).toFixed(1));
          set(vals[i], 'opacity', out3(seg(t, 3300 + i * 120, 3900 + i * 120)));
        });
        const e = out3(seg(t, 4400, 5000));
        set(r.rt, 'opacity', e);
        set(r.rt, 'transform', e >= 1 ? null : `translate(0 ${((1 - e) * 10).toFixed(1)})`);
      };
    },
  },
  // U111b: the real batch's rows land with their step (`data-t`), the reconciliation types in, then the 10-day run.
  spark: {
    P: 10400,
    still: 9000,
    from: 400,
    make(r, set) {
      const steps = keys(r, 's').map((el) => ({ el, a: num(el, 'data-t') }));
      const rows = [...keys(r, 'r'), ...keys(r, 'u')].map((el) => ({ el, a: num(el, 'data-t') }));
      return (t) => {
        const st = steps.filter((s) => t >= s.a).length - 1;
        steps.forEach((s, i) => set(s.el, 'class', `sc-m ${i === st ? 'sc-acc' : 'sc-ink'}`));
        for (const { el, a } of rows) set(el, 'opacity', seg(t, a, a + 400) >= 1 ? null : seg(t, a, a + 400).toFixed(2));
        typeLines(set, [r.ck0], t, 5000, 6200);
      };
    },
  },
  // The item's own sentence, one word at a time over 7.33 s (0.6× the first pace, owner 13:01; words, not blocks, owner
  // Dec 10). Voice keeps U111c's before/after: "all at once" shows nothing until the end, then every block together.
  streaming: {
    P: 10667,
    still: 8667,
    from: 300,
    make: (r, set) => beforeAfter(r, set, 667, 8000),
  },
  voice: {
    P: 8000,
    still: 6600,
    from: 300,
    make: (r, set) => beforeAfter(r, set, 500, 5400),
  },
  evals: {
    P: 7600,
    still: 6600,
    from: 500,
    make(r, set) {
      // Each ring's finished state is the skeleton's (`done`): a run slot fills once its run is over. Row by row, left to right.
      const rings = keys(r, 'd');
      return (t) => {
        rings.forEach((d, i) => {
          const a = 300 + i * 120;
          set(d, 'class', t > a + 200 ? 'sc-ring done' : t > a ? 'sc-ring run' : 'sc-ring');
        });
      };
    },
  },
  matching: {
    P: 7200,
    still: 5800,
    from: 600,
    make(r, set) {
      const fw = num(r.f0, 'width');
      return (t) => {
        lightInTurn(r, set, t, [300, 1200, 2100]);
        set(r.f0, 'width', (fw * out3(seg(t, 2900, 4300))).toFixed(1));
        set(r.v0, 'opacity', seg(t, 3900, 4400) >= 1 ? null : seg(t, 3900, 4400).toFixed(2));
      };
    },
  },
  backend: {
    P: 7600,
    still: 6200,
    from: 900,
    make(r, set) {
      const figs: [SVGElement, number][] = [
        [r.v0, 200],
        [r.v1, 400],
        [r.v2, 2700],
        [r.v3, 4100],
      ];
      return (t) => {
        lightInTurn(r, set, t, [1200, 2400, 3800]);
        for (const [el, a] of figs) set(el, 'opacity', seg(t, a, a + 500) >= 1 ? null : seg(t, a, a + 500).toFixed(2));
      };
    },
  },
  // crewmate's README recording at its true pace: every timed part carries the recording's own ms (`data-t`, and `data-until` when
  // a later line replaces it); the lanes' bars grow with the clock to their ■ done; each line pulses events.ndjson → watch.
  'crew-run': {
    P: 82000,
    still: 80000,
    from: 0,
    make(r, set) {
      const timed = Object.keys(r)
        .filter((k) => /^(e|dn)\d+$|^en0$/.test(k))
        .map((k) => ({ el: r[k], a: num(r[k], 'data-t'), b: r[k].hasAttribute('data-until') ? num(r[k], 'data-until') : Infinity, cls: r[k].getAttribute('class') }));
      const fills = keys(r, 'lf').map((el) => ({ el, w: num(el, 'width'), t1: num(el, 'data-t1') }));
      const tens = keys(r, 'ct');
      const units = keys(r, 'cu');
      const beats = timed.filter((x) => x.el.hasAttribute('data-ln')).map((x) => x.a);
      const pulse = [r.p0, r.p1].filter(Boolean).map((el) => ({ el, cls: el.getAttribute('class') }));
      return (t) => {
        for (const x of timed) {
          if (x.el === r.en0) set(x.el, 'class', t >= x.a ? x.cls : null);
          else set(x.el, 'opacity', t >= x.a && t < x.b ? null : 0);
        }
        for (const { el, w, t1 } of fills) set(el, 'width', ((w * Math.min(t, t1)) / t1).toFixed(2));
        const sec = Math.min(75, Math.floor(t / 1000));
        tens.forEach((el, d) => set(el, 'opacity', sec >= 10 && Math.floor(sec / 10) === d ? null : 0));
        units.forEach((el, d) => set(el, 'opacity', sec % 10 === d ? null : 0));
        const on = beats.some((a) => t >= a && t < a + 600);
        for (const p of pulse) set(p.el, 'class', on ? 'sc-m sc-acc' : p.cls);
      };
    },
  },
};

/** Every attribute a runtime may write: what `finish()` puts back. */
const ATTRS = ['opacity', 'width', 'x1', 'x2', 'cx', 'transform', 'class', 'clip-path'];

export type Inst = { u: number; last: number | null; tick(now: number): void };
/**
 * What advances the playing runtimes, one tick each per frame: the engine hands in its frame coordinator's (§9.3: one rAF for
 * every per-frame module); without one (the board's detail screen, in React) the runtimes share one rAF of their own.
 */
export type Driver = { add(i: Inst): void; remove(i: Inst): void; has(i: Inst): boolean };
const live = new Set<Inst>();
let raf = 0;
function frame(now: number) {
  raf = 0;
  for (const i of live) i.tick(now);
  if (live.size) raf = requestAnimationFrame(frame);
}
const kick = () => {
  if (!raf) raf = requestAnimationFrame(frame);
};

/** The runtime for one composition of a scene. A scene with no runtime (a still) never moves. */
const own: Driver = {
  add(i) {
    live.add(i);
    kick();
  },
  remove: (i) => void live.delete(i),
  has: (i) => live.has(i),
};

export function sceneRuntime(id: SceneId, svg: SVGSVGElement, drv: Driver = own): SceneRuntime {
  const def = DEFS[id];
  const parts: Parts = {};
  for (const el of svg.querySelectorAll<SVGElement>('[data-k]')) parts[el.dataset.k!] = el;
  const saved = [svg, ...Object.values(parts)].map((el) => ({ el, a: ATTRS.map((n) => el.getAttribute(n)) }));
  const set: Set = (el, name, v) => {
    const s = v === null ? null : String(v);
    if (el.getAttribute(name) === s) return;
    if (s === null) el.removeAttribute(name);
    else el.setAttribute(name, s);
  };
  const restore = () => {
    for (const { el, a } of saved) ATTRS.forEach((n, i) => set(el, n, a[i]));
  };
  if (!def) return { play() {}, hold() {}, finish() {}, dispose() {}, running: () => false, lapped: () => false };
  const span = def.P - def.from;
  // The loop starts on the finished frame, never an empty one (mockup round F1).
  const u0 = Math.min(def.still - def.from, span - 700);
  const draw = def.make(parts, set);
  let wrapped = false;
  let dead = false;
  /** Time played since the finished frame (ms): a whole loop is `span`. */
  let played = 0;
  const inst: Inst = {
    u: u0,
    last: null,
    tick(now) {
      // A long gap (a background tab) never jumps the loop: at most one 50 ms step.
      const dt = inst.last === null ? 0 : Math.min(50, now - inst.last);
      inst.last = now;
      played += dt;
      const u = inst.u + dt;
      if (u >= span) wrapped = true;
      inst.u = u % span;
      // The wrap dips to 70% rather than to nothing (§7.9 "never empty"), and comes back over 250 ms.
      const v = inst.u;
      set(svg, 'opacity', v > span - 400 ? (1 - (0.3 * (v - span + 400)) / 400).toFixed(3) : wrapped && v < 250 ? (0.7 + (0.3 * v) / 250).toFixed(3) : null);
      draw(def.from + v);
    },
  };
  const hold = () => {
    drv.remove(inst);
    inst.last = null;
  };
  const finish = () => {
    hold();
    inst.u = u0;
    wrapped = false;
    played = 0;
    restore();
  };
  return {
    play() {
      if (dead || drv.has(inst)) return;
      drv.add(inst);
    },
    hold,
    finish,
    dispose() {
      finish();
      dead = true;
    },
    running: () => drv.has(inst),
    lapped: () => played >= span,
  };
}
