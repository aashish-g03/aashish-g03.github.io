import { site } from '@/content/site';

/**
 * A media strip's counter and previous/next keys (strip A, owner, research 2 A; §7.14, §7.13.4): "k / n" (or "1–2 / n"
 * where two slides show) in Plex Mono, then two keys in the bezel style, dimmed to 35% at an end (`aria-disabled`, so a
 * key keeps its focus there). Rendered at the strip's start; JS only (CSS hides it without JS and on a written page), and
 * the strip's behaviour keeps it current: the reading frame's on /experience/, detail-strip.ts on a project detail.
 */
export function StripKeys({ n, shown = 1 }: { n: number; shown?: number }) {
  return (
    <div className="strip-keys js-only" suppressHydrationWarning>
      {/* Polite (rstrip minor 3): a key press's new position is spoken, never over what is being read. */}
      <span className="strip-count" data-testid="strip-count" data-n={n} data-shown={shown} aria-live="polite" suppressHydrationWarning>
        {/* Where two slides show above bp-drawer and one at or below it, both counts are in the HTML and CSS shows the
            one for the width, so first paint is already right (no text change after load). */}
        {shown > 1 ? (
          <>
            <span className="sc-wide">{`1–${shown} / ${n}`}</span>
            <span className="sc-narrow">{`1 / ${n}`}</span>
          </>
        ) : (
          `1 / ${n}`
        )}
      </span>
      <button type="button" className="strip-key" data-testid="strip-prev" data-dir="-1" aria-label={site.contactUnit.aria.prevSlide} aria-disabled="true" suppressHydrationWarning>
        <span aria-hidden="true">‹</span>
      </button>
      <button type="button" className="strip-key" data-testid="strip-next" data-dir="1" aria-label={site.contactUnit.aria.nextSlide} aria-disabled={n <= shown ? 'true' : 'false'} suppressHydrationWarning>
        <span aria-hidden="true">›</span>
      </button>
    </div>
  );
}
