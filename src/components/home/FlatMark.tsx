import glyphs from '@/content/signature-glyphs.json';

type Cmd = (string | number)[];

/**
 * The signature as one static path, built at render from the glyph outlines (y-up units, flipped). `square` fits the
 * box to a square around the outlines (the 16 px agent glyph).
 */
function build(list: Cmd[][], square = false) {
  let d = '';
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const pt = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, -y);
    y1 = Math.max(y1, -y);
    return `${x.toFixed(1)} ${(-y).toFixed(1)}`;
  };
  for (const g of list)
    for (const c of g) {
      const n = c.slice(1) as number[];
      if (c[0] === 'M' || c[0] === 'L') d += c[0] + pt(n[0], n[1]);
      else if (c[0] === 'Q') d += 'Q' + pt(n[0], n[1]) + ' ' + pt(n[2], n[3]);
      else if (c[0] === 'C') d += 'C' + pt(n[0], n[1]) + ' ' + pt(n[2], n[3]) + ' ' + pt(n[4], n[5]);
      else if (c[0] === 'Z') d += 'Z';
    }
  if (square) {
    const side = Math.max(x1 - x0, y1 - y0);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    [x0, x1, y0, y1] = [cx - side / 2, cx + side / 2, cy - side / 2, cy + side / 2];
  }
  const w = x1 - x0 + 8;
  const h = y1 - y0 + 8;
  return { d, viewBox: `${(x0 - 4).toFixed(1)} ${(y0 - 4).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`, ratio: h / w };
}

const MARK = build(glyphs.glyphs as Cmd[][]);
/** The signature's first letter alone (glyphs[0], the capital "A"): the aashish agent glyph (polish U6). */
const INITIAL = build((glyphs.glyphs as Cmd[][]).slice(0, 1), true);

/** The mark's height over its width: the hero sizes its fixed aspect-ratio box with it (§3.2), so no script measures. */
export const MARK_RATIO = Number(MARK.ratio.toFixed(4));

// TODO(owner): Q1 signature (the placeholder is "Aashish" in Mr Dafoe, pre-baked into signature-glyphs.json).
/** The static signature mark: the logo, the 404 and the hero's no-WebGL, no-JS and reduced-motion still. */
export function FlatMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={MARK.viewBox} aria-hidden="true" focusable="false">
      <path d={MARK.d} fill="currentColor" />
    </svg>
  );
}

/**
 * The aashish agent glyph (§7.5 "a small path of his signature mark", polish U6): the signature's first letter alone,
 * fitted to the lucide glyphs' 16 px box. A placeholder until Q1 swaps signature-glyphs.json; it follows the file.
 */
export function SigGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={INITIAL.viewBox} aria-hidden="true" focusable="false">
      <path d={INITIAL.d} fill="currentColor" />
    </svg>
  );
}
