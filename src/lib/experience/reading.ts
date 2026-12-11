// The Experience reading frame (§7.14, §7.15, §4.1, §4.2, §9.2; the mockup's openExp, sizeX, expOpen and expClose,
// chat-mockup.html:1004–1041 and chat-detail.js:481–522). Module 'reading', a writer: the soft-failure path disposes it.
// It changes no structure (Task 18's one DOM serves every layout): the selected article shows, the others get `hidden`;
// the list items carry `aria-current`. The hash selects the item (`#mcp` → forge; none or unknown → the first, Forge);
// a click or Enter on an item selects it with `replaceState` of the hash and moves focus to the article's title.
// Above bp-drawer the frame and the list column are each a scroller whose height (`--frame-h`) ends 16 px above the
// composer, following the machine's geometry; the media narrows (16:10, left-aligned, never below min(360 px, its
// column)) so the title, role line, media and first summary line show in the first view. At or below bp-drawer CSS
// places the selected article under its item and nothing is sized. × (and Escape with focus in the detail) closes it:
// the URL goes back to /experience/, focus to the item, and the list widens across the content area.
import { replaceHash } from '@/lib/history';
import { liquidOpen } from '@/lib/motion/liquid';
import { machine } from '@/engine/composer';
import { removeEngAttr, setEngAttr, setEngStyle, written } from '@/engine/dom';
import { bindDeck, type Deck } from '@/lib/strip/deck';
import type { Mount } from '@/engine/module';
import { has, use } from '@/engine/services';

/** `#mcp` names Forge (§4.1, `G-G7`): the old link to the merged MCP item. */
const ALIAS: Record<string, string> = { mcp: 'forge' };
/** The frame's bottom above the composer's top (§7.14: 16–32 px; the mockup's 16). */
const GAP = 16;
/** The frame never gets shorter than this (the mockup's floor), whatever the composer does (FORM is not sized for). */
const MIN_H = 280;
/** bp-drawer (§0.4): at or below it the grid places the article and nothing is sized. */
const WIDE = '(min-width: 861px)';
/** The media cap (§7.14): the cue's band at the frame's bottom, and room to spare under the summary's first line. */
const CUE = 48;
const SPARE = 8;
/** The narrowest media: min(360 px, its column). */
const MEDIA_MIN = 360;
/**
 * The site's own stills (Task 44d; r01): the narrow drawing caps at 448 px and must fill 85% of its slot (448 / 527 is
 * .8501, so 520 keeps a margin); the wide one (from a 560 px slot, at 88%) sets its 11.5-unit labels at 11 px only from a
 * 609 px slot. A capped width between the two drops to 520.
 */
const STILL_GAP: [number, number] = [520, 609];
/** The cue fades after this much scroll (§7.15), at once under reduced motion; it returns at the top. */
const CUE_AWAY = 40;
const AT_TOP = 2;
/** Switching (§7.14): the old detail out, then the new one in; the scan line over the new media. */
const OUT_MS = 200;
const SCAN_MS = 300;
const EASE2 = 'cubic-bezier(.625,.05,0,1)';
const QIN = 'cubic-bezier(.55,.085,.68,.53)';

let api: { select(id: string, focus: boolean): void; close(): void } | null = null;

/** Selects an Experience item (unknown ids select the first). `focus` moves focus to its title. */
export function select(id: string, opts?: { focus?: boolean }): void {
  api?.select(id, !!opts?.focus);
}

/** Closes the detail: no item selected, the URL back to /experience/, focus to the item it showed. */
export function closeDetail(): void {
  api?.close();
}

export const mount: Mount = (root) => {
  const grid = root.querySelector<HTMLElement>('.exp-grid');
  const frame = grid?.querySelector<HTMLElement>('.exp-frame');
  const list = grid?.querySelector<HTMLElement>('.exp-list');
  if (!grid || !frame || !list) return () => {};
  const arts = [...frame.querySelectorAll<HTMLElement>(':scope > article[id]')];
  if (!arts.length) return () => {};
  const ids = arts.map((a) => a.id);
  const item = (id: string) => list.querySelector<HTMLElement>(`a[href="#${id}"]`);
  const art = (id: string) => arts.find((a) => a.id === id) ?? null;
  const known = (h: string): string | null => {
    const id = ALIAS[h] ?? h;
    return ids.includes(id) ? id : null;
  };
  const wide = matchMedia(WIDE);
  const reduced = () => has('motion') && use('motion').reduced();

  let current: string | null = null;
  let gen = 0;
  const anims = new Set<Animation>();
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number) => {
    const t = window.setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };
  const play = (el: Element | null, kf: Keyframe[], o: KeyframeAnimationOptions) => {
    if (!el) return null;
    const a = el.animate(kf, { fill: 'backwards', easing: EASE2, ...o });
    anims.add(a);
    // An animation that holds its end (the old detail's exit, opacity 0) stays tracked until stopMotion cancels it: its
    // 200 ms ends on the same tick as the switch's 200 ms timer, and when it won (a busy main thread) the dropped exit
    // kept the article at opacity 0, so re-selecting that item showed an empty frame (owner 00:55, Forge → Backend → Forge).
    if (o.fill === 'forwards') return a;
    const drop = () => anims.delete(a);
    a.finished.then(drop, drop);
    return a;
  };
  const stopMotion = () => {
    for (const a of anims) a.cancel();
    anims.clear();
    for (const t of timers) clearTimeout(t);
    timers.clear();
    for (const a of arts) {
      removeEngAttr(a, 'data-entering');
      a.querySelectorAll('[data-scan]').forEach((s) => removeEngAttr(s, 'data-scan'));
    }
  };

  // ---- the frame's height: from the grid's page top to 16 px above the composer's top (BAR or PLATE) ----
  let composerTop = innerHeight;
  let composerState: string = 'hidden';
  let disposed = false;
  const size = () => {
    if (!wide.matches || written()) {
      setEngStyle(frame, '--frame-h', null);
      setEngStyle(list, '--frame-h', null);
      return;
    }
    // The grid's page offset, not its viewport rect: the frame is sized for the page at its top (it never scrolls
    // above bp-drawer unless the lead slot's answer makes it taller than the screen).
    const top = grid.getBoundingClientRect().top + scrollY;
    // Clearance wins over the floor in BAR and PLATE (§7.14: nothing under the composer); the floor only holds against
    // FORM (or a hidden composer), which the frame doesn't size for.
    const fit = Math.floor(composerTop - GAP - top);
    const h = `${composerState === 'bar' || composerState === 'plate' ? Math.max(120, fit) : Math.max(MIN_H, fit)}px`;
    if (frame.style.getPropertyValue('--frame-h') !== h) {
      setEngStyle(frame, '--frame-h', h);
      setEngStyle(list, '--frame-h', h);
    }
  };

  // ---- the media cap: narrow the media until the summary's first line clears the cue's band ----
  const cap = () => {
    const a = current ? art(current) : null;
    const media = a?.querySelector<HTMLElement>('.exp-media');
    if (!a || !media) return;
    if (!wide.matches || written() || !frame.clientHeight) {
      setEngStyle(a, '--media-w', null);
      setEngStyle(a, '--pills-drop', null);
      return;
    }
    // 'auto' (full width) to measure, not null: unset, the CSS's first-paint estimate of the cap applies.
    setEngStyle(a, '--media-w', 'auto');
    const sum = a.querySelector<HTMLElement>('.exp-sum');
    if (!sum) return;
    const full = media.offsetWidth;
    const lh = parseFloat(getComputedStyle(sum).lineHeight) || 27;
    const floor = Math.min(full, MEDIA_MIN);
    // Layout offsets (the article and frame are positioned), not rects: an entrance's 12 px rise never counts. Up to
    // three passes, since a caption may re-wrap at the narrower width and move the summary further than predicted.
    let w = full;
    for (let pass = 0; pass < 3; pass++) {
      const over = a.offsetTop + sum.offsetTop + lh + SPARE - (frame.clientHeight - CUE);
      if (over <= 0 || w <= floor) break;
      let next = Math.max(floor, Math.floor(w - over / 0.625));
      if (next > STILL_GAP[0] && next < STILL_GAP[1]) next = Math.max(floor, STILL_GAP[0]);
      if (next >= w) break;
      w = next;
      setEngStyle(a, '--media-w', `${w}px`);
    }
    // The pill row never rests across the cue's fade (batch 7: a 6 px sliver of pill tops above the solid ground read as cut
    // shapes): straddling it, the row drops under the fade's solid half (`--pills-drop`). Not by narrowing the media: that
    // moved the whole article after first paint (r13's deep-link CLS).
    const pills = a.querySelector<HTMLElement>('.dsc-pills');
    if (pills) {
      setEngStyle(a, '--pills-drop', null);
      const top = a.offsetTop + pills.offsetTop;
      const band = frame.clientHeight - CUE;
      if (top + pills.offsetHeight > band && top < band + CUE / 2) setEngStyle(a, '--pills-drop', `${Math.ceil(band + CUE / 2 - top)}px`);
    }
  };

  // ---- the cue: "scroll for more ↓" while the frame has more below ----
  let away = false;
  const cue = () => {
    if (!wide.matches || written() || !current) {
      removeEngAttr(frame, 'data-more');
      return;
    }
    const st = frame.scrollTop;
    if (st > (reduced() ? AT_TOP : CUE_AWAY)) away = true;
    else if (st <= AT_TOP) away = false;
    const rest = frame.scrollHeight - frame.clientHeight - st;
    // A remainder the cue's own band would cover is not "more below" (U112; the detail screen's rule, detail-strip.ts).
    if (rest > CUE && !away) setEngAttr(frame, 'data-more', '');
    else removeEngAttr(frame, 'data-more');
  };

  // ---- the media decks (owner, Dec 10; lib/strip/deck.ts): each article's strip, bound once, at its first card ----
  const decks = new Map<HTMLElement, Deck>();
  for (const a of arts) {
    const box = a.querySelector<HTMLElement>('.exp-strip');
    if (box) decks.set(a, bindDeck(box));
  }
  const relayout = () => {
    if (disposed) return; // a late fonts.ready after a re-mount must not write over the new instance
    size();
    cap();
    cue();
  };

  // ---- selection ----
  const mark = (id: string | null) => {
    for (const a of arts) {
      if (a.id === id) {
        removeEngAttr(a, 'hidden');
        setEngAttr(a, 'data-selected', '');
      } else {
        if (!written()) setEngAttr(a, 'hidden', '');
        removeEngAttr(a, 'data-selected');
      }
    }
    for (const x of ids) {
      const it = item(x);
      if (!it) continue;
      if (x === id) setEngAttr(it, 'aria-current', 'true');
      else removeEngAttr(it, 'aria-current');
    }
    if (id) removeEngAttr(grid, 'data-closed');
    else setEngAttr(grid, 'data-closed', '');
    current = id;
  };

  /** Phones: the item at the top of the reading band, under the top bar (instant on a landing, a glide on a press). */
  const seat = (id: string, animate: boolean) => {
    if (wide.matches) return;
    const it = item(id);
    if (!it) return;
    const bar = root.querySelector<HTMLElement>('.top')?.offsetHeight || 56;
    const y = Math.max(0, Math.round(it.getBoundingClientRect().top + scrollY - bar - 12));
    scrollTo({ top: y, behavior: animate && !reduced() ? 'smooth' : 'instant' });
  };

  /** The new detail's entrance: the title letter by letter, then the summary, figures and pills (the mockup's copyIn). */
  const enter = (a: HTMLElement, t0: number, g: number) => {
    setEngAttr(a, 'data-entering', '');
    const letters = [...a.querySelectorAll('.exp-t .l')];
    letters.forEach((l, j) => play(l, [{ transform: 'translateY(108%)' }, { transform: 'none' }], { duration: 640, delay: t0 + j * 22 }));
    play(a.querySelector('.exp-eb'), [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: t0 + 100 });
    play(a.querySelector('.exp-rl'), [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: t0 + 80 });
    play(a.querySelector('.exp-sum'), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: t0 + 50 });
    a.querySelectorAll('.exp-figs > div').forEach((f, k) =>
      play(f, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: t0 + 120 + k * 80 }),
    );
    a.querySelectorAll('.dsc-pills > *').forEach((p, k) =>
      play(p, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: t0 + 150 + k * 70 }),
    );
    play(a.querySelector('.exp-deep'), [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: t0 + 300 });
    later(
      () => {
        if (g === gen) removeEngAttr(a, 'data-entering');
      },
      t0 + letters.length * 22 + 660,
    );
  };

  const show = (id: string, focus: boolean, how: 'load' | 'open' | 'switch') => {
    const a = art(id)!;
    const g = gen;
    mark(id);
    frame.scrollTop = 0;
    const media = a.querySelector<HTMLElement>('.exp-media');
    decks.get(a)?.go(0, { instant: true });
    relayout();
    if (focus) a.querySelector<HTMLElement>('.exp-t')?.focus({ preventScroll: true });
    if (how === 'load') {
      // A deep link: the browser's anchor scroll ran while all nine could show. A reload or Back/Forward keeps the
      // position the browser restores.
      const nav = (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type;
      if (nav === 'reload' || nav === 'back_forward') return;
      if (!wide.matches && id !== ids[0]) seat(id, false);
      else scrollTo(0, 0);
      return;
    }
    if (focus) seat(id, true);
    if (reduced()) return;
    enter(a, how === 'switch' ? 120 : 180, g);
    if (!media) return;
    if (how === 'switch') {
      // The media cross-fades in with one 1 px accent line sweeping it top to bottom (§7.14, E §8), adding no delay.
      play(media, [{ opacity: 0 }, { opacity: 1 }], { duration: 340, easing: 'linear' });
      const slide = media.querySelector<HTMLElement>('.exp-slide');
      if (slide) {
        setEngAttr(slide, 'data-scan', '');
        later(() => removeEngAttr(slide, 'data-scan'), SCAN_MS + 40);
      }
    } else {
      // Opened from the closed list: the media grows in through the liquid edge from its bottom-left corner.
      later(() => {
        if (g !== gen) return;
        const r = media.getBoundingClientRect();
        const an = liquidOpen(media, { x: 0, y: r.height }, 900);
        anims.add(an);
        const drop = () => anims.delete(an);
        an.finished.then(drop, drop);
      }, 380);
      play(media, [{ opacity: 0 }, { opacity: 0 }], { duration: 380, easing: 'linear' });
    }
  };

  /** The item a running switch will show (during the old detail's 200 ms fade-out), else null. */
  let pending: string | null = null;

  const doSelect = (raw: string, focus: boolean) => {
    const id = known(raw) ?? ids[0];
    replaceHash(`#${id}`);
    const focusTitle = () => focus && art(id)?.querySelector<HTMLElement>('.exp-t')?.focus({ preventScroll: true });
    if (id === (pending ?? current)) {
      focusTitle();
      return;
    }
    gen += 1;
    stopMotion();
    // Pressed again while it fades out: the switch is dropped and it stays (stopMotion brought it back to full).
    if (pending && id === current) {
      pending = null;
      focusTitle();
      return;
    }
    pending = null;
    const old = current ? art(current) : null;
    if (!old || reduced()) {
      show(id, focus, old ? 'switch' : 'open');
      return;
    }
    // The old detail fades and slides out (~200 ms), then the new one comes in; a newer press supersedes both.
    const g = gen;
    pending = id;
    play(old, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: OUT_MS, easing: QIN, fill: 'forwards' });
    later(() => {
      if (g !== gen) return;
      pending = null;
      stopMotion();
      show(id, focus, 'switch');
    }, OUT_MS);
  };

  const doClose = () => {
    if (!current) return;
    const id = current;
    pending = null;
    gen += 1;
    stopMotion();
    mark(null);
    relayout();
    replaceHash('');
    const it = item(id);
    it?.focus({ preventScroll: true });
    if (it && !wide.matches) {
      const r = it.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) seat(id, false);
    }
  };

  api = { select: doSelect, close: doClose };

  // ---- events ----
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const t = e.target as Element;
    const x = t.closest<HTMLAnchorElement>('[data-testid=reading-close]');
    if (x && frame.contains(x)) {
      e.preventDefault();
      doClose();
      return;
    }
    const a = t.closest<HTMLAnchorElement>('a[href^="#"]');
    if (a && list.contains(a)) {
      const id = known(a.hash.slice(1));
      if (!id) return;
      e.preventDefault();
      doSelect(id, true);
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !current || e.defaultPrevented) return;
    const a = art(current);
    if (a && document.activeElement && a.contains(document.activeElement)) {
      e.preventDefault();
      doClose();
    }
  };
  // A hash followed by other means (an answer's "Open …" link in the lead slot, a typed hash): only an item's hash (or
  // `#mcp`) selects, as a press does (focus to the title, on phones the item to the top); the skip link's never does.
  const onHash = () => {
    const id = known(location.hash.slice(1));
    if (id && id !== (pending ?? current)) doSelect(id, true);
  };
  const onScroll = () => cue();
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKey);
  addEventListener('hashchange', onHash);
  frame.addEventListener('scroll', onScroll, { passive: true });

  // The composer's geometry (BAR, PLATE, a morph's end), the viewport, the lead slot filling above the grid, fonts.
  const unsub = machine().subscribe((_s, g) => {
    composerState = g.state;
    composerTop = g.state === 'hidden' ? innerHeight : g.top;
    relayout();
  });
  const onResize = () => relayout();
  addEventListener('resize', onResize);
  wide.addEventListener('change', onResize);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => relayout()) : null;
  const above = [...(grid.parentElement?.children ?? [])].filter((el) => el !== grid && el.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING);
  for (const el of [frame, ...above]) ro?.observe(el);
  void document.fonts?.ready.then(() => relayout());

  // The landing: the hash's item, or the first. Instant: first paint is final, so the LCP is the text as rendered.
  const h = location.hash.slice(1);
  const first = known(h) ?? ids[0];
  // The landing writes no hash: `#mcp` and an unknown hash stay as the visitor's link until a press replaces them (a
  // write here, before Next's hydration, was reset to the loaded URL anyway).
  mark(first);
  show(first, false, 'load');

  return () => {
    disposed = true;
    gen += 1;
    stopMotion();
    api = null;
    for (const d of decks.values()) d.dispose();
    unsub();
    ro?.disconnect();
    root.removeEventListener('click', onClick);
    root.removeEventListener('keydown', onKey);
    removeEventListener('hashchange', onHash);
    removeEventListener('resize', onResize);
    wide.removeEventListener('change', onResize);
    frame.removeEventListener('scroll', onScroll);
  };
};
