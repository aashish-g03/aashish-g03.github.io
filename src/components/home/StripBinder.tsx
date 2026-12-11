'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { bindDeck } from '@/lib/strip/deck';

/** Binds the media deck (lib/strip/deck.ts) to the Experience strip it wraps (Home's Forge Full view, U110). */
export function StripBinder({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = ref.current?.querySelector<HTMLElement>('.exp-strip');
    if (!box) return;
    const deck = bindDeck(box);
    return () => deck.dispose();
  }, []);
  return (
    <div className="pstrip" ref={ref}>
      {children}
    </div>
  );
}
