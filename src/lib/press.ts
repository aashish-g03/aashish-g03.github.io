'use client';
import { useEffect, type RefObject } from 'react';
import { bindPress } from './press-dom';

export { bindPress };

/** The press feel on a React-rendered element (see `bindPress`, which holds the behaviour). */
export function usePress(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    return bindPress(el);
  }, [ref]);
}
