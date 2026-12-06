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
  spark: {
    P: 9600,
    still: 8200,
    from: 2400,
    make(r, set) {
      const steps = keys(r, 's');
      const rows = keys(r, 't');
      const res = keys(r, 'r');
      return (t) => {
        const st = t < 1600 ? 0 : t < 3800 ? 1 : t < 6000 ? 2 : 3;
        steps.forEach((s, i) => set(s, 'class', i === st ? 'on' : null));
        rows.forEach((row, i) => {
          set(row, 'opacity', seg(t, 300 + i * 300, 700 + i * 300));
          set(res[i], 'opacity', seg(t, 1900 + i * 550, 2300 + i * 550));
        });
        set(r.m0, 'opacity', seg(t, 4000, 4400));
        set(r.m1, 'opacity', seg(t, 4900, 5300));
        set(r.m0, 'class', t > 5300 ? 'dim' : null);
        typeLines(set, [r.ck0, r.ck1].filter(Boolean), t, 6200, 7600);
      };
    },
  },
  // At 0.6× its first pace (owner 13:01: word by word, calm): every time in its loop is the first one ÷ 0.6.
  streaming: {
    P: 10667,
    still: 8667,
    from: 5000,
    make(r, set) {
      const x0 = num(r.dot, 'data-x0');
      const x1 = num(r.dot, 'data-x1');
      const nodes = keys(r, 'n').map((g) => {
        const rect = g.querySelector('rect')!;
        const w = num(rect, 'width');
        return { g, c: num(rect, 'x') + w / 2, half: w / 2 };
      });
      const words = keys(r, 'w');
      return (t) => {
        const x = x0 + ((t % 1167) / 1167) * (x1 - x0);
        const live = t < 8333;
        set(r.dot, 'cx', x.toFixed(1));
        set(r.dot, 'opacity', live ? 1 : 0);
        for (const n of nodes) set(n.g, 'class', live && Math.abs(x - n.c) < n.half ? 'on' : null);
        const shown = Math.floor(words.length * seg(t, 667, 8000));
        words.forEach((w, i) => set(w, 'opacity', i < shown ? 1 : 0));
      };
    },
  },
  voice: {
    P: 6000,
    still: 4800,
    from: 2400,
    make(r, set) {
      const X = num(r.tr, 'x');
      const W = num(r.tr, 'width');
      const lanes = keys(r, 'l').map((l) => {
        const a = (num(l, 'x') - X) / W;
        return { l, a, b: a + num(l, 'width') / W };
      });
      return (t) => {
        const k = seg(t, 200, 4600);
        const x = (X + W * k).toFixed(1);
        set(r.ph, 'x1', x);
        set(r.ph, 'x2', x);
        for (const { l, a, b } of lanes) set(l, 'width', Math.max(0, W * (clamp(k, a, b) - a)).toFixed(1));
      };
    },
  },
  evals: {
    P: 6400,
    still: 5400,
    from: 1800,
    make(r, set) {
      // Each ring's finished state is the skeleton's (`done`, or `ok`/`bad`): it is reached once the case has run.
      const rings = keys(r, 'd').map((d) => ({ d, end: [...d.classList].filter((c) => c !== 'sc-ring').join(' ') }));
      const res = keys(r, 'r');
      return (t) => {
        rings.forEach(({ d, end }, i) => {
          const a = 300 + i * 700;
          const done = t > a + 450;
          if (res[i]) set(res[i], 'opacity', done ? 1 : 0);
          set(d, 'class', `sc-ring${t > a && !done ? ' run' : ''}${done && end ? ` ${end}` : ''}`);
        });
      };
    },
  },
  matching: {
    P: 6000,
    still: 4600,
    from: 1200,
    make(r, set) {
      let top = 0;
      const rows = keys(r, 'r').map((g) => {
        const m = /translate\(([-\d.]+)/.exec(g.getAttribute('transform') ?? '');
        return { g, dx: m ? Number(m[1]) : 0, top: g.classList.contains('on') ? top++ : -1 };
      });
      return (t) => {
        for (const { g, dx, top: k } of rows) {
          if (k < 0) {
            set(g, 'opacity', (1 - 0.6 * seg(t, 1800, 2400)).toFixed(3));
            continue;
          }
          const e = out3(seg(t, 1800 + k * 250, 2700 + k * 250));
          set(g, 'transform', e > 0 ? `translate(${(dx * e).toFixed(1)} 0)` : null);
          set(g, 'class', e > 0.5 ? 'on' : null);
        }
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
