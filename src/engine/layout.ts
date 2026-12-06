// The cached layout model (§9.3): document offsets, the band lines and A, measured once and refreshed by
// `ResizeObserver`, `document.fonts.ready`, the composer machine's published geometry and `invalidate()`, never per
// frame. Per frame, positions come from `scrollY` and these offsets. The formulas are §7.4.2 and §0.3 with `lines.ts`.
import type { SectionId } from '@/content/types';
import type { ComposerGeom } from '@/lib/v3-events';
import { hp } from './hero';
import type { Band, Model } from './layout-types';
import { beforeReads } from './frame';
import { BAND_E, INDEX, LABEL, MIN_SPAN, SNAP } from './lines';
import { pacing } from './pacing';
import { has, use, type LayoutService, type Unsubscribe } from './services';

/** The phone chrome's height (§5.3): the reading band starts below it at ≤ bp-drawer. */
const TOP_PHONE = 56;
const DRAWER = '(max-width: 860px)';

/** Offsets cached per refresh: a new generation drops them all. */
let gen = 0;
const tops = new WeakMap<Element, [number, number]>();

/** An element's document top (its viewport top plus `scrollY`), cached until the layout model next refreshes. */
export function unitTop(el: Element): number {
  const c = tops.get(el);
  if (c && c[0] === gen) return c[1];
  const v = el.getBoundingClientRect().top + scrollY;
  tops.set(el, [gen, v]);
  return v;
}

/**
 * The reading band to use now (§5.3, §0.3): from the top chrome to A − 8 px, or to H while the hero is up (hp < 1),
 * with the label and index lines at .45 and .40 of it. Beats, the index and panels read the band here, never
 * `model().band` directly.
 */
export function viewBand(): Band {
  const m = use('layout').model();
  const bot = hp() < 1 ? m.H : m.A - 8;
  return { ...m.band, top: m.top, bot, label: m.top + LABEL * (bot - m.top), index: m.top + INDEX * (bot - m.top) };
}

/**
 * The layout service. Its `ResizeObserver` is made here, so a browser without one fails the engine's start (the
 * hard-failure path, R2). The machine is provided after this service, so it is subscribed to from the first `model()`
 * or `subscribe()`, never at construction; and its subscriber only marks the model stale (it never asks the machine
 * for anything, which would publish again).
 */
export function createLayout(): LayoutService {
  const phone = matchMedia(DRAWER);
  const subs = new Set<(m: Model) => void>();
  let m: Model | null = null;
  let dirty = true;
  /** A refresh is queued on the coordinator's next frame. */
  let queued = false;
  let disposed = false;
  let geom: ComposerGeom | null = null;
  let offMachine: Unsubscribe | null = null;

  const measure = (): Model => {
    gen++;
    const H = innerHeight;
    const top = phone.matches ? TOP_PHONE : 0;
    // A: the plate's top edge at the end of any morph, as the machine publishes it (never the plate's own --ph). No
    // composer (the 404's inert machine, or before the machine exists): the band runs to the viewport's bottom.
    const A = geom && geom.height > 0 ? geom.top : H;
    const band = {
      label: top + LABEL * (A - 8 - top),
      index: top + INDEX * (A - 8 - top),
      snap: SNAP * H,
      E: Math.min(BAND_E * H, A - MIN_SPAN),
      // E′: .60 H by default on this branch, .40 H with `?stream=40` or `?wow=0` (§7.4.2, §7.4.8).
      Ep: Math.min(pacing().stream * H, A - MIN_SPAN),
    };
    const els = [...document.querySelectorAll<HTMLElement>('[data-sec]')];
    const secs = {} as Model['secs'];
    els.forEach((el, i) => {
      const t = unitTop(el);
      const rule = el.querySelector('[data-rule]');
      const next = els[i + 1];
      secs[el.dataset.sec as SectionId] = {
        el,
        top: t,
        ruleTop: rule ? unitTop(rule) : t,
        // A section runs to the next one's top (its ask slot included); the last one to its own bottom.
        end: next ? unitTop(next) : el.getBoundingClientRect().bottom + scrollY,
      };
    });
    const pad = document.querySelector<HTMLElement>('[data-about-pad]');
    return { H, top, A, band, secs, aboutPad: pad ? pad.offsetHeight : 0 };
  };

  const notify = (model: Model) => {
    for (const fn of [...subs]) {
      try {
        fn(model);
      } catch (err) {
        console.error('[v3] layout subscriber failed', err);
      }
    }
  };
  const refresh = (): Model => {
    dirty = false;
    const model = (m = measure());
    notify(model);
    return model;
  };
  /**
   * Marks the model stale. With subscribers it refreshes on the next frame (or sooner, on the next `model()`); with none,
   * the next `model()` measures, so nothing reads layout for a model nobody uses.
   */
  const stale = () => {
    if (disposed) return;
    dirty = true;
    gen++; // unitTop's cache goes stale with the model
    // On the coordinator's next frame, before its reads: never a rAF of its own, out of the read/write phases.
    if (subs.size && !queued) {
      queued = true;
      beforeReads(() => {
        queued = false;
        if (dirty && !disposed) refresh();
      });
    }
  };
  const listenMachine = () => {
    if (offMachine || disposed || !has('machine')) return;
    offMachine = use('machine').subscribe((_s, g) => {
      geom = g;
      stale();
    });
  };

  const ro = new ResizeObserver(stale);
  ro.observe(document.documentElement);
  // Section tops move when something above them changes size, which neither <html> nor the transcript may show (the
  // hero spacer on a written page): observe those boxes too.
  for (const el of document.querySelectorAll('[data-testid=transcript], .hero-spacer, [data-sec], [data-about-pad]')) ro.observe(el);
  addEventListener('resize', stale);
  document.fonts?.ready.then(stale, () => {});

  return {
    model() {
      listenMachine();
      return dirty || !m ? refresh() : m;
    },
    invalidate: stale,
    subscribe(fn) {
      listenMachine();
      subs.add(fn);
      if (dirty) stale();
      return () => void subs.delete(fn);
    },
    dispose() {
      disposed = true;
      ro.disconnect();
      removeEventListener('resize', stale);
      offMachine?.();
      offMachine = null;
      subs.clear();
    },
  };
}
