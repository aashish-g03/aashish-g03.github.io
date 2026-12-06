import type { PAUSE_IDS } from '@/content/ids';
import { site } from '@/content/site';

/**
 * The pause control for a moving thing (§7.9, R17): JS only. It shows its item's real state (U31/U32): II (aria-pressed
 * false, "Pause animation") only on the item moving now; ▶ ("Play animation") on every other, paused or simply not the one
 * in focus. Outside the board the engine sets its state (Task 44c), even
 * before hydration; in the board's detail screen React does (`pressed`, `onToggle`; CP44c B-I2).
 */
export function PauseButton({ id, pressed, onToggle }: { id: (typeof PAUSE_IDS)[number]; pressed?: boolean; onToggle?: () => void }) {
  return (
    <button
      type="button"
      className="pause js-only"
      data-testid={`pause-${id}`}
      aria-label={pressed ? site.contactUnit.aria.play : site.contactUnit.aria.pause}
      aria-pressed={pressed ? 'true' : 'false'}
      onClick={onToggle}
      suppressHydrationWarning
    >
      {/* Both glyphs; CSS shows II while its item moves and ▶ while it doesn't (aria-pressed, U31). */}
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path className="ic-pause" d="M5.5 3.5v9M10.5 3.5v9" />
        <path className="ic-play" d="M5 3.5l7 4.5-7 4.5z" />
      </svg>
    </button>
  );
}
