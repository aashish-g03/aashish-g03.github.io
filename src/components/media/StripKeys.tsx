import { site } from '@/content/site';

/**
 * A media deck's counter and previous/next keys (§7.14, §7.13.4): "k / n" in Plex Mono, then two keys in the bezel style,
 * dimmed to 35% at an end (`aria-disabled`, so a key keeps its focus there). JS only (CSS hides it without JS and on a
 * written page); the deck (lib/strip/deck.ts) keeps it current.
 */
export function StripKeys({ n }: { n: number }) {
  return (
    <div className="strip-keys js-only" suppressHydrationWarning>
      {/* Polite (rstrip minor 3): a key press's new position is spoken, never over what is being read. */}
      <span className="strip-count" data-testid="strip-count" data-n={n} aria-live="polite" suppressHydrationWarning>
        {`1 / ${n}`}
      </span>
      <button type="button" className="strip-key" data-testid="strip-prev" data-dir="-1" aria-label={site.contactUnit.aria.prevSlide} aria-disabled="true" suppressHydrationWarning>
        <span aria-hidden="true">‹</span>
      </button>
      <button type="button" className="strip-key" data-testid="strip-next" data-dir="1" aria-label={site.contactUnit.aria.nextSlide} aria-disabled={n <= 1 ? 'true' : 'false'} suppressHydrationWarning>
        <span aria-hidden="true">›</span>
      </button>
    </div>
  );
}
