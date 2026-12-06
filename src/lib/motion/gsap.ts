'use client';
import { gsap } from 'gsap';

/** The board's motion gate (Task 41: no wish for reduced motion), from `query.ts` so a reader need not load GSAP. */
export { MOTION_QUERY } from './query';

/** GSAP core for the board only; no plugins are registered in v3. */
export function setupGsap(): typeof gsap {
  return gsap;
}

export { gsap };
