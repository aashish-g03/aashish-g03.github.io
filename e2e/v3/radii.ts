import type { Page } from '@playwright/test';
import { expect } from './fixtures';

/**
 * Concentric corners (owner, 2026-12-04, spec §6): a rounded layer inside a rounded layer takes the outer's radius less
 * the inset between them (floor 0; an uneven inset takes its smaller side). One helper for every surface: a pair names
 * an outer layer and the inner one inside it, and the corners they share. Everything is read on screen: the inner's
 * radius is scaled by any transform on it (a scaled preview), and `flat` lifts rotations (the tilted cards) while
 * reading, so the insets are the layout's, not a rotated box's.
 *
 * A layer floating with a gap ≥ its own radius reads as an object on its ground and starts a new chain (owner ruling,
 * 2026-12-04: board A's dock 20 → slot 12 → glass 5 → picture 4). A pair marked `floating` is such a chain root: it
 * passes when its inset is at least its own radius, and fails only if it has crept tight.
 *
 * Copied from wow-v4 0116bb8 (generic: no board A selectors), plus `floating`.
 */
export type Corner = 'tl' | 'tr' | 'br' | 'bl';
export type Pair = {
  name: string;
  /** Every match is checked, with the first `inner` match inside it. */
  outer: string;
  inner: string;
  corners: Corner[];
  /** 'padding': the outer is the layer inside the outer element's border (a bezel's glass), radius less the border. */
  outerBox?: 'border' | 'padding';
  /** Elements whose transform is lifted while reading (rotated cards). */
  flat?: string[];
  /** A chain root (above): the inner floats on the outer, so only inset ≥ its own radius is checked. */
  floating?: boolean;
  /** 'parent': the inner is found from the outer's parent (a sibling layer, as a panel's hairline box and its surface). */
  scope?: 'parent';
};
export type Reading = {
  name: string;
  corner: Corner;
  outer: number;
  inset: number;
  inner: number;
  want: number;
  floating?: boolean;
};

export async function readPairs(page: Page, pairs: Pair[]): Promise<Reading[]> {
  return page.evaluate((pairs) => {
    const out: Reading[] = [];
    const longhand = { tl: 'borderTopLeftRadius', tr: 'borderTopRightRadius', br: 'borderBottomRightRadius', bl: 'borderBottomLeftRadius' } as const;
    for (const p of pairs) {
      const lifted: [HTMLElement, string, string][] = [];
      for (const sel of p.flat ?? [])
        for (const el of document.querySelectorAll<HTMLElement>(sel)) {
          lifted.push([el, el.style.transform, el.style.transition]);
          el.style.transition = 'none';
          el.style.transform = 'none';
        }
      const outers = [...document.querySelectorAll<HTMLElement>(p.outer)];
      if (!outers.length) out.push({ name: `${p.name}: no ${p.outer}`, corner: 'tl', outer: NaN, inset: NaN, inner: NaN, want: NaN });
      for (const o of outers) {
        const i = (p.scope === 'parent' ? o.parentElement! : o).querySelector<HTMLElement>(p.inner);
        if (!i) {
          out.push({ name: `${p.name}: no ${p.inner}`, corner: 'tl', outer: NaN, inset: NaN, inner: NaN, want: NaN });
          continue;
        }
        const oc = getComputedStyle(o);
        const ic = getComputedStyle(i);
        const or = o.getBoundingClientRect();
        const ir = i.getBoundingClientRect();
        const os = or.width / (o.offsetWidth || or.width);
        const is = ir.width / (i.offsetWidth || ir.width);
        const bw = p.outerBox === 'padding';
        const bt = bw ? parseFloat(oc.borderTopWidth) * os : 0;
        const bl = bw ? parseFloat(oc.borderLeftWidth) * os : 0;
        const box = { l: or.left + bl, t: or.top + bt, r: or.right - bl, b: or.bottom - bt };
        for (const c of p.corners) {
          const dx = c === 'tl' || c === 'bl' ? ir.left - box.l : box.r - ir.right;
          const dy = c === 'tl' || c === 'tr' ? ir.top - box.t : box.b - ir.bottom;
          const inset = Math.min(dx, dy);
          const outer = Math.max(0, parseFloat(oc[longhand[c]]) * os - Math.max(bt, bl));
          const inner = parseFloat(ic[longhand[c]]) * is;
          out.push({ name: p.name, corner: c, outer, inset, inner, want: Math.max(0, outer - inset), floating: p.floating });
        }
      }
      for (const [el, t, tr] of lifted) {
        el.style.transform = t;
        el.style.transition = tr;
      }
    }
    return out;
  }, pairs);
}

/** inner = outer − inset, ±0.5 px, at every listed corner; a floating pair's inset ≥ its inner radius, which must be a
 *  real radius (a square inner would pass any inset, so the check would say nothing). Name floating pairs up front; never
 *  derive the flag from the reading (that made every reading pass). */
export function expectConcentric(rs: Reading[]) {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const bad = rs
    .filter((r) => (r.floating ? !(r.inner > 0.5 && r.inset >= r.inner - 0.5) : !(Math.abs(r.inner - r.want) <= 0.5)))
    .map((r) =>
      r.floating
        ? `${r.name} ${r.corner}: floating, but its inset ${r1(r.inset)} is under its radius ${r1(r.inner)} (or it has none)`
        : `${r.name} ${r.corner}: outer ${r1(r.outer)} − inset ${r1(r.inset)} = ${r1(r.want)}, inner is ${r1(r.inner)}`,
    );
  expect(bad, 'nested corners not concentric').toEqual([]);
}
