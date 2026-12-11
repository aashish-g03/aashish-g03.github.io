// The only way the engine writes a hide or focus attribute or an inline style, so restoreReadableState can undo it.

const list = (el: Element, key: string) => (el.getAttribute(key) || '').split(' ').filter(Boolean);

function remember(el: Element, key: string, name: string) {
  const names = list(el, key);
  if (!names.includes(name)) el.setAttribute(key, [...names, name].join(' '));
}

function forget(el: Element, key: string, name: string) {
  const names = list(el, key).filter((n) => n !== name);
  if (names.length) el.setAttribute(key, names.join(' '));
  else el.removeAttribute(key);
}

export function setEngAttr(el: Element, name: string, value: string): void {
  el.setAttribute(name, value);
  remember(el, 'data-eng-attrs', name);
}

export function removeEngAttr(el: Element, name: string): void {
  el.removeAttribute(name);
  forget(el, 'data-eng-attrs', name);
}

/**
 * A control out of the Tab order (`tabindex="-1"`), and back in. A control with its own tabindex (React's: a strip's
 * scroller, `tabIndex={0}`) keeps it in `data-tab0` while out and gets it back in (U110: without it, a Full view's strip
 * lost its tabindex, and with it its focus stop and the strip layout CSS keys on it); restoreReadableState puts it back too.
 */
export function tabOut(el: Element): void {
  if (el.hasAttribute('tabindex') && !list(el, 'data-eng-attrs').includes('tabindex')) el.setAttribute('data-tab0', el.getAttribute('tabindex')!);
  setEngAttr(el, 'tabindex', '-1');
}

export function tabIn(el: Element): void {
  removeEngAttr(el, 'tabindex');
  const t0 = el.getAttribute('data-tab0');
  if (t0 === null) return;
  el.setAttribute('tabindex', t0);
  el.removeAttribute('data-tab0');
}

/** `null` removes the property. `prop` is kebab-case or a custom property (setProperty ignores camelCase). */
export function setEngStyle(el: HTMLElement | SVGElement, prop: string, value: string | null): void {
  if (!/^(--|[a-z-]+$)/.test(prop)) throw new Error(`setEngStyle: use a kebab-case or custom property, not ${prop}`);
  if (value === null) {
    el.style.removeProperty(prop);
    forget(el, 'data-eng-style', prop);
    return;
  }
  el.style.setProperty(prop, value);
  remember(el, 'data-eng-style', prop);
}

/** True once the page is written (the failsafe or a failure ran): writers then write nothing that hides. */
export function written(): boolean {
  return document.documentElement.getAttribute('data-written') === 'all';
}

/**
 * A window refocus (an app or tab switch and back) re-fires focusin on the element that held focus when the window
 * lost it. That focus enters nothing (§3.3): `refocus(e)` is true for that one focusin, and every focusin clears it.
 */
export function refocusWatch(doc: Document) {
  const win = doc.defaultView!;
  let held: Element | null = null;
  const onBlur = (e: FocusEvent) => {
    if (e.target === win) held = doc.activeElement;
  };
  win.addEventListener('blur', onBlur);
  return {
    refocus(e: FocusEvent): boolean {
      const was = held !== null && e.target === held;
      held = null;
      return was;
    },
    dispose: () => win.removeEventListener('blur', onBlur),
  };
}
