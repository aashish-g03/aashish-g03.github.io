// The layer stack (§9.4), stateless: it reads the DOM. An open layer's root carries data-layer="<n>", n one more than
// the highest open layer's when it opened. Only the top layer handles Escape, so one Escape closes one layer.

function depth(el: Element): number {
  const v = Number(el.getAttribute('data-layer'));
  return Number.isFinite(v) ? v : 0;
}

function highest(): number {
  let max = 0;
  document.querySelectorAll('[data-layer]').forEach((el) => (max = Math.max(max, depth(el))));
  return max;
}

export function openLayer(el: HTMLElement): void {
  if (el.hasAttribute('data-layer')) return;
  el.setAttribute('data-layer', String(highest() + 1));
}

export function closeLayer(el: HTMLElement): void {
  el.removeAttribute('data-layer');
}

export function isTopLayer(el: Element): boolean {
  return el.hasAttribute('data-layer') && depth(el) === highest();
}
