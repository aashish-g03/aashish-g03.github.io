import type { ExperienceItem } from '@/content/types';
import { Slide } from '../projects/Slide';
import { isOwnScene, OwnScene } from '../scenes/OwnScene';
import { StripKeys } from '../media/StripKeys';
import type { Load } from '../media/Img';

type Slides = ExperienceItem['slides'];

/** The slide's measured width on /experience/: vw − 64 px up to bp-drawer, then vw − 708 px beside the list. */
const SLIDE_SIZES = '(max-width: 860px) calc(100vw - 64px), calc(100vw - 708px)';

/** A slide's caption: plain text, or its source link with the "↗" mark. */
function capText(cap: NonNullable<Slides[number]['cap']>) {
  return typeof cap === 'string' ? (
    cap
  ) : (
    <a href={cap.href} target="_blank" rel="noopener">
      {cap.text} ↗
    </a>
  );
}

/**
 * An Experience item's media (§7.14): one slide as a plain figure, or several as a deck (owner, Dec 10): every slide is a
 * card in one stack, the top one whole; behind it the next one or two as offset blank edges (each card's `data-d`, its
 * place from the top: 0 on top, 1–3 behind, -1 gone by); under it one row of the top card's caption, the counter and the
 * keys. Rendered at slide 1 (first paint is final); the stack, caption row and keys only with JS (without it every slide
 * shows, one under another, each with its own caption). lib/strip/deck.ts drives it: /experience/'s reading frame binds it
 * there, StripBinder on Home's Forge Full view (U110). `lcp`: the first slide is the page's LCP image.
 */
export function ExpStrip({ title, slides, lcp = false, sizes = SLIDE_SIZES }: { title: string; slides: Slides; lcp?: boolean; sizes?: string }) {
  const n = slides.length;
  const media = (
    <div className="exp-media" suppressHydrationWarning {...(n > 1 ? { tabIndex: 0, role: 'group', 'aria-label': `${title}: media` } : {})}>
      {slides.map((s, i) => (
        <div className="exp-slide" key={i} data-d={n > 1 ? Math.min(i, 3) : undefined} suppressHydrationWarning>
          {/* The first article's first slide is /experience/'s LCP image (§3.2); every other slide waits for load. */}
          {s.kind === 'scene' && isOwnScene(s.scene) ? (
            <OwnScene id={s.scene} />
          ) : (
            <Slide m={s} load={(lcp && i === 0 ? 'lcp' : 'deferred') as Load} sizes={sizes} />
          )}
          {s.cap ? <p className="exp-cap">{capText(s.cap)}</p> : null}
        </div>
      ))}
    </div>
  );
  if (n < 2) return n ? media : null;
  return (
    <div className="exp-strip" suppressHydrationWarning>
      {media}
      {/* The deck's one caption row, beside the counter and keys: every caption sits in the same grid cell (the row is the
          tallest one's height, so it never jumps); the deck shows the top card's and hides the rest (visibility: out of
          the tab order and the accessibility tree). With JS only: without it, or on a written page, each slide keeps its
          own caption. */}
      <div className="exp-caps js-only" data-testid="strip-caps" suppressHydrationWarning>
        {slides.map((s, i) => (
          <p className="exp-cap" key={i} data-on={i === 0 ? '' : undefined} suppressHydrationWarning>
            {s.cap ? capText(s.cap) : null}
          </p>
        ))}
      </div>
      <StripKeys n={n} />
    </div>
  );
}
