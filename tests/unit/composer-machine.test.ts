// The composer machine's publishing and its zone rules (checkpoint 6, B1–B4, B6, B7): the parts no e2e test reaches
// before Tasks 31 and 37 (no layout subscriber, no zone events yet). jsdom has no layout and no Web Animations, so the
// plate's size is stubbed per test.
import { createMachine, type Route } from '@/lib/composer/machine';
import type { Machine } from '@/lib/composer/types';
import { provide, resetServices } from '@/engine/services';
import type { ComposerState } from '@/lib/v3-events';

let plateH = 48;
let machine: Machine | null = null;

function make(route: Route): Machine {
  document.body.innerHTML = `<div data-testid="composer" data-route="${route}"><div class="m"><input data-testid="ask-field" /><textarea data-testid="form-message"></textarea></div></div>`;
  const m = document.querySelector<HTMLElement>('.m')!;
  Object.defineProperty(m, 'offsetHeight', { configurable: true, get: () => plateH });
  machine = createMachine(document.querySelector<HTMLElement>('[data-testid=composer]'), { route });
  return machine;
}

const scrollTo = (y: number) => Object.defineProperty(window, 'scrollY', { configurable: true, value: y });

beforeAll(() => {
  (Element.prototype as unknown as { getAnimations: () => Animation[] }).getAnimations ??= () => [];
});
beforeEach(() => {
  plateH = 48;
  scrollTo(0);
  sessionStorage.clear();
  localStorage.clear();
  resetServices();
  provide('motion', { reduced: () => true, subscribe: () => () => {}, dispose() {} });
});
afterEach(() => {
  machine?.dispose();
  machine = null;
});

describe('subscribe and publish', () => {
  it('calls a new subscriber once at once with the current state and geometry (B2)', () => {
    const m = make('home');
    const seen: [ComposerState, number][] = [];
    m.subscribe((s, g) => seen.push([s, g.height]));
    expect(seen).toEqual([['bar', 48]]);
  });

  it('answers a geometry request to its subscribers too, so a later apply() that finds no change hides nothing (B1)', () => {
    const m = make('home');
    const seen: number[] = [];
    m.subscribe((_, g) => seen.push(g.height));
    plateH = 60; // CSS moved the composer since the last change, with no state change
    dispatchEvent(new CustomEvent('v3:composer-request', { detail: {} }));
    expect(seen).toEqual([48, 60]);
    expect(m.geometry().height).toBe(60);
  });

  it('never nests: a subscriber that dispatches makes the publish run again after, so everyone ends on the last state (B6)', () => {
    const m = make('home');
    const log: string[] = [];
    let first = true;
    m.subscribe((s) => {
      log.push(`a:${s}`);
      if (s === 'plate' && first) {
        first = false;
        m.dispatch({ t: 'write-message' });
      }
    });
    m.subscribe((s) => log.push(`b:${s}`));
    log.length = 0;
    m.dispatch({ t: 'focus' });
    expect(log).toEqual(['a:plate', 'b:plate', 'a:form', 'b:form']);
  });
});

describe('the FORM rules', () => {
  it('a routed question on /contact/ keeps the FORM through more than 1 H of visitor scroll (B3)', () => {
    const m = make('contact');
    m.dispatch({ t: 'route-form', q: 'can I hire you?' });
    scrollTo(innerHeight * 2);
    m.dispatch({ t: 'scroll', dy: innerHeight * 2, own: false });
    expect(m.state()).toBe('form');
  });

  it('a routed question on Home outside the zone closes after 1 H of visitor scroll', () => {
    const m = make('home');
    m.dispatch({ t: 'route-form', q: 'can I hire you?' });
    expect(m.state()).toBe('form');
    scrollTo(innerHeight + 10);
    m.dispatch({ t: 'scroll', dy: innerHeight + 10, own: false });
    expect(m.state()).toBe('bar');
  });

  it('the zone reopens FORM on every entry; after a confirmed send it stays closed for the visit (owner, 2026-11-29)', () => {
    let m = make('home');
    m.dispatch({ t: 'contact-enter' });
    expect(m.state()).toBe('bar');
    m.dispatch({ t: 'contact-written' });
    expect(m.state()).toBe('form');
    m.dispatch({ t: 'contact-leave' });
    expect(m.state()).toBe('bar');
    m.dispatch({ t: 'contact-enter' });
    expect(m.state()).toBe('form');
    m.dispatch({ t: 'sent' });
    expect(sessionStorage.getItem('v3.formSent')).toBe('1');
    m.dispatch({ t: 'contact-leave' });
    m.dispatch({ t: 'contact-enter' });
    expect(m.state()).toBe('bar');
    // A reload in the same tab: still sent.
    m.dispose();
    m = make('home');
    m.dispatch({ t: 'contact-enter' });
    m.dispatch({ t: 'contact-written' });
    expect(m.state()).toBe('bar');
  });

  it('"Close form" in the zone stores v3.formClosed; "Write a message" removes it (B7)', () => {
    const m = make('home');
    m.dispatch({ t: 'contact-enter' });
    m.dispatch({ t: 'write-message' });
    m.dispatch({ t: 'close-form' });
    expect(sessionStorage.getItem('v3.formClosed')).toBe('1');
    m.dispatch({ t: 'write-message' });
    expect(m.state()).toBe('form');
    expect(sessionStorage.getItem('v3.formClosed')).toBeNull();
  });
});
