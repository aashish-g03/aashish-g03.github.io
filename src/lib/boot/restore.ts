/**
 * The one idempotent restore (spec §9.1 rule 5). Self-contained (no imports, no closures): the head script inlines it
 * with `.toString()`. It shows everything, in the reduced-motion presentation, and marks the page written.
 */
export function restoreReadableState(doc: Document = document): void {
  const html = doc.documentElement;
  // Above what the visitor reads, boxes grow when the gate goes off: the spacer above the conversation (the hand-off's
  // heroEnd + 64 px to 100svh) and every panel card (to its full body, Task 38). If the visitor is past the spacer, the
  // unit they read is kept where it is: of the units that start on screen and are not panels (a panel grows itself),
  // the one whose top is nearest the reading line (.4 of the viewport); failing that, the first unit still on screen.
  // Idempotent: a second call sees no growth.
  const win = doc.defaultView;
  const spacer = doc.querySelector('.hero-spacer') as HTMLElement | null;
  const was = spacer ? spacer.offsetHeight : 0;
  const y = win ? win.scrollY : 0;
  let anchor: Element | null = null;
  let anchorTop = 0;
  if (win && y > was) {
    const units = doc.querySelectorAll('[data-u]');
    const line = 0.4 * win.innerHeight;
    let best = Infinity;
    for (let i = 0; i < units.length; i++) {
      const r = units[i].getBoundingClientRect();
      if (r.height <= 0 || r.bottom <= 0) continue;
      if (r.top >= win.innerHeight) break;
      const d = r.top >= 0 && units[i].getAttribute('data-u') !== 'panel' ? Math.abs(r.top - line) : Infinity;
      if (!anchor || d < best) {
        anchor = units[i];
        anchorTop = r.top;
        best = d;
      }
    }
  }
  html.classList.remove('beats');
  html.setAttribute('data-written', 'all');
  // The written first screen hides the sidebar, the top bar and the composer until the hero is passed (globals.css). A
  // control there that holds focus would be hidden with it: move focus to the content, without scrolling.
  const active = doc.activeElement as HTMLElement | null;
  if (
    win &&
    active &&
    active !== doc.body &&
    active.closest('.side, .top, .composer') &&
    win.getComputedStyle(active).visibility === 'hidden'
  ) {
    const content = doc.getElementById('content');
    if (content) content.focus({ preventScroll: true });
    else active.blur();
  }
  const marks = ['data-b', 'data-on', 'data-beat', 'data-phase', 'data-typing', 'data-p'];
  doc.querySelectorAll('[data-u], [data-w], [data-sec], [data-art]').forEach((el) => {
    Array.from(el.attributes).forEach((a) => {
      if (marks.indexOf(a.name) >= 0 || a.name.indexOf('data-b-') === 0) el.removeAttribute(a.name);
    });
  });
  doc.querySelectorAll('[data-eng-attrs]').forEach((el) => {
    (el.getAttribute('data-eng-attrs') || '').split(' ').forEach((n) => n && el.removeAttribute(n));
    el.removeAttribute('data-eng-attrs');
  });
  // A control's own tabindex, kept while the engine held it out of the Tab order (engine/dom.ts tabOut).
  doc.querySelectorAll('[data-tab0]').forEach((el) => {
    el.setAttribute('tabindex', el.getAttribute('data-tab0') || '0');
    el.removeAttribute('data-tab0');
  });
  doc.querySelectorAll('[data-eng-style]').forEach((el) => {
    const style = (el as HTMLElement).style;
    (el.getAttribute('data-eng-style') || '').split(' ').forEach((p) => p && style.removeProperty(p));
    el.removeAttribute('data-eng-style');
  });
  html.removeAttribute('data-lock');
  html.style.removeProperty('overflow');
  if (doc.body) doc.body.style.removeProperty('overflow');
  // Every running animation stops, except the CSS ones that keep the chrome out of the written first screen
  // (`past-hero-*`, globals.css): they start with this very restore and must run.
  doc.getAnimations().forEach((a) => {
    const name = (a as Animation & { animationName?: string }).animationName;
    if (!name || name.indexOf('past-hero') !== 0) a.cancel();
  });
  // From where the page is now, not scrollBy from y: Chromium's scroll anchoring may already have moved it.
  if (anchor && win) {
    const moved = anchor.getBoundingClientRect().top - anchorTop;
    if (moved) win.scrollTo(win.scrollX, win.scrollY + moved);
  }
}
