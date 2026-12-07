// The scenes module (§7.9; Tasks 44a–c): the moving scenes and GIFs. A writer, so the soft-failure path drops it. This eager
// part only decides whether the page has anything that moves outside the board (the board's detail runs its own media in
// React, DetailMedia.tsx), and after `load` hands
// over to the lazy controller (`scenes-run.ts`), which the runtimes (`src/lib/scenes`) ride in. Its services come in as
// arguments, so the lazy chunk shares nothing with the engine entry (build-engine's check).
import { contactUnit } from '@/content/contact-unit';
import { loaded } from './chunks';
import { setEngStyle, written } from './dom';
import { register, request } from './frame';
import type { Mount } from './module';
import { has, use } from './services';

/**
 * What moves: a live scene (not a card still, not one of the site's own stills) or a GIF, outside the board: the board's
 * detail screen runs its own (React, §9.2; CP44c B-I2).
 */
const MOVING = '.scn[data-scene]:not([data-still]):not([data-own]), [data-gif-id]';

export const mount: Mount = (doc) => {
  if (!doc.querySelector(MOVING)) return () => {};
  const motion = use('motion');
  const ctl = new AbortController();
  let stop: (() => void) | null = null;
  // After `load` and the frame after it: the controller's fetch and start never land before the first paint (the LCP).
  loaded(ctl.signal)
    .then(() => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0))))
    .then(() => (ctl.signal.aborted ? null : import('./scenes-run')))
    .then((mod) => {
      if (!mod || ctl.signal.aborted) return;
      stop = mod.run(doc, {
        reduced: motion.reduced,
        onReduced: (fn) => motion.subscribe(fn),
        written,
        setStyle: setEngStyle,
        labels: { pause: contactUnit.aria.pause, play: contactUnit.aria.play },
        // The px of the viewport's bottom the composer covers (U100): from the plate's top (A, as the machine publishes it at
        // the end of any morph) down, plus the band's 8 px above it (viewBand's A − 8). Nothing while the composer is hidden
        // (the hero, a drawer, a takeover) or on a page without one (the 404's inert machine).
        onCover: (fn) =>
          has('machine')
            ? use('machine').subscribe((s, g) => fn(s === 'hidden' || g.height <= 0 ? 0 : Math.max(0, innerHeight - g.top + 8)))
            : (fn(0), () => {}),
        register,
        request,
      });
    })
    .catch(() => {
      /* nothing moves: every scene and GIF stays on its finished frame */
    });
  return () => {
    ctl.abort();
    stop?.();
  };
};
