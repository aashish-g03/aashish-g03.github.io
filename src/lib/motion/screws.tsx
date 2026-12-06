'use client';
import { useEffect } from 'react';

/**
 * Turning screws (contact unit design): every `[data-screw]` turns 36° per click and lifts on hover (CSS). A press on a
 * screw never reaches its host — card links, board drags, wheel cards — so the capture-phase listeners swallow it first.
 */
export function ScrewTurner() {
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    // A press that starts on a screw and ends elsewhere fires its click on the common ancestor (often the card link), so
    // the click that follows a screw press is swallowed wherever it lands.
    let pressed = false;
    const swallow = (e: Event) => {
      const screw = (e.target as Element | null)?.closest?.<HTMLElement>('[data-screw]');
      if (e.type === 'pointerdown') pressed = Boolean(screw);
      if (e.type === 'pointercancel') { pressed = false; return; }
      // Keyboard clicks (detail 0) never follow a pointer press, so they are never swallowed.
      const follows = (e.type === 'click' || e.type === 'auxclick') && pressed && (e as MouseEvent).detail !== 0;
      if (e.type === 'click' || e.type === 'auxclick') pressed = false;
      if (!screw && !follows) return;
      e.preventDefault();
      e.stopPropagation();
      if (screw && e.type === 'click' && (e as MouseEvent).button === 0 && !still.matches) {
        const turn = parseFloat(screw.style.getPropertyValue('--turn')) || 0;
        screw.style.setProperty('--turn', `${turn + 36}deg`);
      }
    };
    const types = ['pointerdown', 'pointercancel', 'mousedown', 'click', 'auxclick'] as const;
    types.forEach((t) => window.addEventListener(t, swallow, true));
    return () => types.forEach((t) => window.removeEventListener(t, swallow, true));
  }, []);
  return null;
}
