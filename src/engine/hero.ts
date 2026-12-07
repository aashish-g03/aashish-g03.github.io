// The hero hand-off (§7.2; ported from the mockup's heroFrame, barRise and setInert, chat-mockup.html:1121–1155) and the
// reveal it carries (§7.1, Task 24). One module, 'hero', a writer: the soft-failure path disposes it. The frame
// coordinator (frame.ts) drives it: its reads (the boxes, hp) run at the top of each frame, its writes after.
import type { SectionId } from '@/content/types';
import { bezier } from '@/lib/bezier';
import type { Reveal } from '@/lib/hero/reveal';
import { loadChunk, loaded } from './chunks';
import { register, request, scrollOwn } from './frame';
import { refocusWatch, removeEngAttr, setEngAttr, setEngStyle, written } from './dom';
import { atHome, landAt, landing } from './land';
import type { Mount } from './module';
import { use } from './services';

/** The timeline (§7.2), in hero progress. */
const HP = {
  /** The travel lands a few px early, so a short fling still finishes it. */
  early: 0.97,
  /** heroEnd is this share of the small viewport height. */
  end: 0.6,
  bar: [0.12, 0.5],
  text: [0.15, 0.3],
  lo: [0.2, 0.7],
  markFade: [0.88, 1],
  /** The mark's residue (its ghost code, contact shadow and contour rings) fades out here, with the hero text (U16a). */
  residue: [0.15, 0.35],
  /**
   * The reveal's paper ground fades out here, as the chrome starts to slide in under the travelling canvas: from .15 the
   * canvas is the mark alone, and never covers the conversation or the chrome (U106).
   */
  ground: [0, 0.15],
  /** The phone top bar is live from here; under reduced motion the bar appears here. */
  top: 0.6,
  /** Below this a focus entering main is a jump; above it the canvas stops taking the pointer. */
  focus: 0.3,
} as const;

/** The spacer above the conversation is heroEnd plus this (globals.css, `.hero-spacer`). */
const SPACER_PAD = { desktop: 64, phone: 40 };

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const sstep = ([a, b]: readonly [number, number], x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * The mark's travel on scroll (S1): half linear, half smoothstep, so it moves from the first px of scroll and lands softly,
 * at most 1.25× the average speed. `--ease2` (a time curve) stalled for the first third of the scroll, then crossed the
 * screen in two frames.
 */
const ride = (p: number) => 0.5 * p + 0.5 * p * p * (3 - 2 * p);
/** `--ease` (§6.3), handed to the reveal, so `bezier.ts` stays in the engine alone. */
const EASE = bezier(0.16, 1, 0.3, 1);

type Box = { cx: number; cy: number; w: number };

/** The mounted hero's progress, read fresh; null when no hero is mounted. */
let read: (() => number) | null = null;

/**
 * Hero progress now (§7.2), from `scrollY` and the hero's hold (a landing) or written state: what the next frame
 * applies. 1 when no hero is mounted (not Home, or disposed). The beats read it: the intro and the first question.
 */
export function hp(): number {
  return read ? read() : 1;
}

/** Where the hero ends (scrollY at hp 1, §7.2) while it is mounted, else 0: a jump to the Intro glides at least this far. */
let endY = 0;
export function heroEndY(): number {
  return endY;
}

export const mount: Mount = (doc) => {
  const root = atHome() ? doc.querySelector<HTMLElement>('[data-testid=hero]') : null;
  if (!root) return () => {};
  const $ = <T extends Element = HTMLElement>(sel: string) => doc.querySelector<T>(sel);
  const art = root.querySelector<HTMLElement>('.hero-art')!;
  const copy = root.querySelector<HTMLElement>('[data-testid=hero-copy]')!;
  const mark = root.querySelector<HTMLElement>('[data-testid=hero-mark]')!;
  const host = mark.querySelector<HTMLElement>('[data-canvas-host]');
  const spacer = $('.hero-spacer');
  const transcript = $('[data-testid=transcript]');
  const composer = $('[data-testid=composer]');
  const side = $('.side');
  /** The sidebar's words (its heading and index, not the logo the mark lands in): they fade in as the mark lands (U107). */
  const sideWords = side ? [...side.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.matches('.brand')) : [];
  const top = $('.top');
  const sideLogo = $<SVGElement>('[data-testid=logo-slot] svg');
  const topLogo = $<SVGElement>('.top .brand svg');
  const phone = matchMedia('(max-width: 860px)');
  const motion = use('motion');
  let reduced = motion.reduced();
  /** Set by dispose: a callback queued before it (the first frame, the motion rAF) then writes nothing. */
  let disposed = false;

  // ---- writes: through dom.ts only, skipping a write that changes nothing ----
  const wrote = new Map<Element, Map<string, string | null>>();
  const style = (el: HTMLElement | SVGElement | null, prop: string, v: string | null) => {
    if (!el) return;
    const m = wrote.get(el) ?? wrote.set(el, new Map()).get(el)!;
    if (m.has(prop) && m.get(prop) === v) return;
    m.set(prop, v);
    setEngStyle(el, prop, v);
  };
  const flag = (el: Element | null, name: string, on: boolean, value = '') => {
    if (!el) return;
    const key = `@${name}`;
    const m = wrote.get(el) ?? wrote.set(el, new Map()).get(el)!;
    const v = on ? value : null;
    if (m.has(key) && m.get(key) === v) return;
    m.set(key, v);
    if (on) setEngAttr(el, name, value);
    else removeEngAttr(el, name);
  };
  const clearAll = () => {
    for (const [el, m] of wrote)
      for (const k of m.keys()) {
        if (k.startsWith('@')) removeEngAttr(el, k.slice(1));
        else setEngStyle(el as HTMLElement, k, null);
      }
    wrote.clear();
  };

  // ---- the reveal (Task 24): loads lazily; disposed with the hero, by degrade, and when reduced motion turns on ----
  const ctl = new AbortController();
  let reveal: Reveal | null = null;
  const endReveal = () => {
    ctl.abort();
    reveal?.stop();
    reveal = null;
  };
  /** The 3D mark is gone (a lost context): the flat mark stays, and the travel measures from it again. */
  const onLost = () => {
    endReveal();
    if (disposed) return;
    dirty = true;
    frame(true);
  };
  /**
   * The reveal's load (§3.2) starts on the first frame where the hero can show: not written and hp < 1. While it can't
   * (hp 1, a landing's hold, a written page) nothing downloads; it waits, and a later return to the hero starts it.
   */
  let load: 'wait' | 'started' | 'never' = host ? 'wait' : 'never';
  const startReveal = () => {
    load = 'started';
    if (!host) return;
    // The loader is a lazy chunk too, asked for only after `load` (its own waits follow): nothing of the reveal is
    // requested before the first paint.
    loaded(ctl.signal)
      .then(() => (ctl.signal.aborted ? null : import('./hero-load')))
      .then((mod) => mod && mod.loadHero(host, { signal: ctl.signal, reduced: motion.reduced, loadChunk, ease: EASE, onLost }))
      .then((r) => {
        if (ctl.signal.aborted) return r?.stop();
        if (!r) return;
        reveal = r;
        r.away(p > 0);
        r.residue(sstep(HP.residue, p));
        r.ground(1 - sstep(HP.ground, p));
        // The 3D mark reports its own box: travel from it once it is drawn (§7.1).
        r.onFirstFrame(() => {
          if (disposed) return;
          dirty = true;
          frame(true);
        });
      })
      .catch(() => {
        /* loadHero resolves null on every failure it knows; anything else leaves the flat mark too */
      });
  };
  // The test build only (§9.6): the mark's reported box, for the same-box check.
  if (V3_TEST) Object.assign((window as unknown as { __v3: object }).__v3, { heroBox: () => reveal?.box() ?? null });

  // ---- geometry: heroEnd at boot and on width changes only; the mark's and the logo's boxes, untransformed ----
  let heroEnd = 1;
  /** The spacer's height, read with heroEnd: the written branch of progress() compares scrollY with it. */
  let spacerH = innerHeight;
  const measureEnd = () => {
    // heroEnd comes from the CSS-sized spacer, never from innerHeight: §7.2 sizes it in svh (60svh), measured at boot
    // and on width changes only, so a phone's URL bar collapsing (innerHeight grows) does not move it.
    const h = (spacerH = spacer?.offsetHeight ?? innerHeight);
    // The spacer is heroEnd + 64 px (+40 on phones) during the hand-off, and 100svh on a written page.
    heroEnd = Math.max(1, written() ? Math.round(h * HP.end) : h - (phone.matches ? SPACER_PAD.phone : SPACER_PAD.desktop));
    endY = heroEnd;
  };
  let MB: Box = { cx: 0, cy: 0, w: 1 };
  let LB: Box = { cx: 0, cy: 0, w: 1 };
  let dirty = true;
  /** The art layer's transform as last written: translate (tx, ty), then scale s, from the top-left corner. */
  let at = { tx: 0, ty: 0, s: 1 };
  const measure = () => {
    const b = reveal?.box();
    // At hp 1 the hero is display:none and every box reads 0: keep the old boxes, stay dirty, measure once it shows.
    if (!(b && b.w > 0) && mark.offsetWidth === 0) return;
    dirty = false;
    // The reveal's box is on screen, through the art layer's transform: map it back.
    if (b && b.w > 0) MB = { cx: (b.cx - at.tx) / at.s, cy: (b.cy - at.ty) / at.s, w: b.w / at.s };
    // The flat box: offsets ignore transforms; the art layer sits at the viewport's corner, the mark is centred on its offset.
    else MB = { cx: mark.offsetLeft, cy: mark.offsetTop, w: mark.offsetWidth || 1 };
    const chrome = phone.matches ? top : side;
    const logo = phone.matches ? topLogo : sideLogo;
    const r = logo?.getBoundingClientRect();
    if (chrome && r && r.width > 0) {
      const t = getComputedStyle(chrome).transform;
      const m = new DOMMatrixReadOnly(t === 'none' ? undefined : t);
      LB = { cx: r.left + r.width / 2 - m.e, cy: r.top + r.height / 2 - m.f, w: r.width };
    } else LB = { cx: 0, cy: 0, w: 1 };
  };

  // ---- the frame ----
  let hold = landing() !== 'top'; // a landing skips the hero: hp 1 until the visitor's own scroll reaches it
  let lastP = -1;
  let lastReduced = reduced;
  const natural = () => clamp(scrollY / (heroEnd * HP.early));
  /** hp now, without side effects (the exported `hp()`). */
  const now = () => {
    // Nothing hides on a written page: the hero leaves only once the visitor has scrolled past it.
    if (written()) return spacer && scrollY >= spacerH ? 1 : 0;
    return hold ? 1 : natural();
  };
  /** hp for this frame: the visitor's own scroll reaching hp 1 ends a landing's hold. */
  const progress = () => {
    if (hold && !written() && natural() >= 1) hold = false;
    return now();
  };
  read = now;

  /** The hero's hide of the composer (§7.2): the machine owns the state; the hero keeps the per-frame rise. */
  let composerHidden: boolean | null = null;
  function setComposerHidden(hides: boolean) {
    if (composer) use('machine').dispatch({ t: hides ? 'hide' : 'unhide', by: 'hero' });
  }

  function apply(p: number) {
    style(root, '--hp', p.toFixed(4));
    const done = p >= 1;
    style(root, 'display', done ? 'none' : null);
    if (written()) return;
    const e = reduced ? p : ride(p);

    // The mark: FLIP from its box to the logo's on `ride`; under reduced motion it stays and fades (1 − hp).
    if (done || reduced) {
      at = { tx: 0, ty: 0, s: 1 };
      style(art, 'transform', null);
    } else {
      const k = LB.w / MB.w;
      at = { tx: (LB.cx - MB.cx * k) * e, ty: (LB.cy - MB.cy * k) * e, s: 1 + (k - 1) * e };
      style(art, 'transform', `translate(${at.tx.toFixed(1)}px,${at.ty.toFixed(1)}px) scale(${at.s.toFixed(4)})`);
    }
    const markOp = done ? 1 : reduced ? 1 - p : 1 - sstep(HP.markFade, p);
    style(art, 'opacity', markOp >= 1 ? null : markOp.toFixed(3));
    style(art, '--hero-pe', !done && p > HP.focus ? 'none' : null);
    // The logo takes over from the mark as it fades.
    const lp = sstep(HP.markFade, p);
    for (const l of [sideLogo, topLogo]) style(l, 'opacity', lp >= 1 ? null : lp.toFixed(3));

    // The hero text: one fade; hidden and inert at 0.
    const ci = 1 - sstep(HP.text, p);
    style(copy, 'opacity', ci >= 1 ? null : ci.toFixed(3));
    style(copy, 'visibility', ci <= 0 ? 'hidden' : null);
    flag(copy, 'inert', ci <= 0);

    // The conversation fades in. The final properties go on the element that shows them, never an inherited custom
    // property: a custom property set per frame on a container restyles its whole subtree every frame. At 0 it takes
    // no press (a control nobody can see).
    const lo = sstep(HP.lo, p);
    style(transcript, 'opacity', lo >= 1 ? null : lo.toFixed(3));
    style(transcript, 'pointer-events', lo <= 0 ? 'none' : null);

    // The bar rises in (at once at .6 under reduced motion): opacity and translate per frame; hidden (inert and
    // aria-hidden) below .5 (.6 reduced), set only when that changes.
    const rise = +(reduced ? (p >= HP.top ? 1 : 0) : sstep(HP.bar, p)).toFixed(3);
    style(composer, 'opacity', rise >= 1 ? null : String(rise));
    style(composer, 'translate', rise >= 1 ? null : `0 ${((1 - rise) * 32).toFixed(3)}px`);
    const hides = !done && p < (reduced ? HP.top : HP.bar[1]);
    if (hides !== composerHidden) setComposerHidden((composerHidden = hides));

    // The sidebar slides in and is inert until hp 1; the phone top bar is live from .6. Its words fade in only as the
    // mark lands (with the logo, HP.markFade): mid-slide they were cut at the screen's edge, and the shrinking mark
    // crossed them (U107, owner). Opacity on each child, never an inherited property (one restyle per child).
    style(side, 'transform', done ? null : `translateX(${((e - 1) * 100).toFixed(2)}%)`);
    for (const w of sideWords) style(w, 'opacity', lp >= 1 ? null : lp.toFixed(3));
    flag(side, 'inert', !done);
    style(top, 'transform', done ? null : `translateY(${((e - 1) * 100).toFixed(2)}%)`);
    flag(top, 'inert', p < HP.top);
  }

  /** This frame's hp, from read() for write(). */
  let p = 0;
  /** The next coordinator frame writes even if hp is unchanged (a forced read-then-write, in phase). */
  let forceNext = false;
  /** Asks for a forced frame on the coordinator's next tick: its read, then its write. */
  const forceLater = () => {
    forceNext = true;
    request();
  };
  /** The frame's reads: the boxes are measured here, never inside apply. */
  function readFrame() {
    if (disposed) return;
    if (dirty && !written()) measure();
    p = progress();
  }
  function writeFrame(force = false) {
    if (disposed) return;
    if (forceNext) force = true;
    forceNext = false;
    if (!force && p === lastP && reduced === lastReduced) return;
    lastP = p;
    lastReduced = reduced;
    apply(p);
    reveal?.away(p > 0);
    reveal?.residue(sstep(HP.residue, p));
    reveal?.ground(1 - sstep(HP.ground, p));
    // A measure skipped while the hero was hidden: this frame showed it again, so measure and apply on the next one.
    if (dirty && p < 1 && !written()) forceLater();
    if (load === 'wait' && p < 1 && !written()) startReveal();
  }
  /** A forced frame (mount, a jump, a resize, the reveal's first frame): read and write now, not on the next frame. */
  function frame(force = false) {
    readFrame();
    writeFrame(force);
  }

  /**
   * Every scroll the hero itself makes goes through here: the page's own scroll (`scrollOwn`), which hands the machine
   * the move it actually made, and waits while a touch scrolls (§7.4.4.9).
   */
  function heroScrollTo(y: () => number) {
    scrollOwn(y);
  }

  /**
   * Ends the hero at once (§3.3, §7.4.6): hp 1 by scrolling forward to heroEnd, never backward. The target is read when
   * the scroll is written, so one queued behind a touch never pulls back a visitor whose momentum went past it.
   */
  function endHero(to?: number) {
    heroScrollTo(() => to ?? Math.max(scrollY, heroEnd));
    // A scroll queued behind a touch holds hp at 1 until it lands (progress() lets go once scrollY reaches heroEnd).
    hold = natural() < 1;
    frame(true);
  }

  // ---- input ----
  let lastW = innerWidth;
  const onResize = () => {
    if (innerWidth === lastW) return; // heights only (a phone's URL bar): heroEnd stays
    lastW = innerWidth;
    measureEnd();
    dirty = true;
    frame(true);
  };
  /** The skip link on Home: the hero ends, the Intro is written, focus moves to its first line (§3.3). */
  const onClick = (e: MouseEvent) => {
    if (!(e.target as Element | null)?.closest?.('[data-testid=skip-link]')) return;
    const first = doc.getElementById('intro-first');
    if (!first) return;
    e.preventDefault();
    if (written()) return first.focus();
    endHero(heroEnd);
    // Written through the Intro, and the beats hold until the visitor's own scroll (§7.4.6, prep 35 ruling 3).
    landAt('intro');
    first.focus({ preventScroll: true });
  };
  /**
   * A focus entering main while the hero is still up is a jump: the hero ends, its section is written. A window
   * refocus enters nothing, and a click or tap on the bare hero (it focuses main itself) is no jump; Tab is (R6).
   */
  const watch = refocusWatch(doc);
  let byPointer = false;
  const onPointer = () => (byPointer = true);
  const onKey = () => (byPointer = false);
  const onFocus = (e: FocusEvent) => {
    const t = e.target as Element | null;
    if (watch.refocus(e)) return;
    if (!t?.closest?.('main') || written() || lastP >= HP.focus) return;
    if (byPointer && t.matches('main')) return;
    endHero();
    // A focus landing is a jump: written through, and the beats hold (§7.4.6).
    landAt((t.closest('[data-sec]')?.getAttribute('data-sec') as SectionId | null) ?? 'intro');
  };
  const unsubscribe = motion.subscribe((r) => {
    reduced = r;
    if (r) endReveal();
    forceLater(); // the reduced presentation for the current hp, on the next frame
  });
  const unregister = register({ name: 'hero', read: readFrame, write: () => writeFrame() });
  addEventListener('resize', onResize);
  doc.addEventListener('click', onClick, true);
  doc.addEventListener('focusin', onFocus);
  doc.addEventListener('pointerdown', onPointer, true);
  doc.addEventListener('keydown', onKey, true);

  measureEnd();
  frame(true);

  return () => {
    disposed = true;
    if (read === now) read = null;
    endY = 0;
    unregister();
    removeEventListener('resize', onResize);
    doc.removeEventListener('click', onClick, true);
    doc.removeEventListener('focusin', onFocus);
    doc.removeEventListener('pointerdown', onPointer, true);
    doc.removeEventListener('keydown', onKey, true);
    watch.dispose();
    unsubscribe();
    endReveal();
    clearAll();
  };
};
