import '@testing-library/jest-dom/vitest';

// jsdom has no IntersectionObserver; components only use it for visual state.
class NoopIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
(globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver ??= NoopIntersectionObserver;

// jsdom has no matchMedia; GSAP's matchMedia and our motion gates need one. Nothing matches (no motion in unit tests).
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({ matches: false, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }) as MediaQueryList;
}
