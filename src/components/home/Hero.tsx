import type { CSSProperties } from 'react';
import { site } from '@/content/site';
import CUE from './cue-glyphs.json';
import { FlatMark, MARK_RATIO } from './FlatMark';

const { hero } = site;
const [roleAt, roleWhat] = hero.role.split(' · ');

/**
 * The first screen (§7.1): static HTML painted on the first frame, positioned by CSS alone (§3.2). Two layers over the
 * ground: the mark in its fixed aspect-ratio box (the flat SVG now; the reveal mounts in the canvas host, Task 24), and
 * the text above it, solid ink on the ground, drawn in difference while the reveal is live so it reads light on the dark
 * reveal too (§6.1). The root is a plain wrapper: it must never become a stacking context, or the blend would
 * composite against nothing.
 * It sits outside `main`, so Tab goes skip link → hero links → main (§3.3, R6).
 */
export function Hero() {
  return (
    <div className="hero" data-testid="hero" style={{ '--mark-r': MARK_RATIO } as CSSProperties}>
      <div className="hero-art" aria-hidden="true">
        <div className="hero-mark" data-testid="hero-mark">
          <FlatMark className="flat" />
          <div data-canvas-host="" />
        </div>
      </div>
      <div className="hero-copy" data-testid="hero-copy">
        <section className="hero-id" aria-labelledby="hero-name">
          <h1 id="hero-name">{hero.name}</h1>
          <p className="hero-role">
            {roleAt}
            <span className="sep"> · </span>
            {roleWhat}
          </p>
        </section>
        <p className="hero-proof">{hero.proof}</p>
        <div className="hero-lk" role="group" aria-label={hero.linksLabel}>
          {hero.links.map((l) => (
            <a key={l.href} href={l.href}>
              {l.text}
            </a>
          ))}
        </div>
        {/* The proof drum (§7.1): screen readers get the plain list; the rolling copy is hidden from them, so nothing
            announces. The first face is the static line; the others turn in only under JS with motion allowed (CSS).
            After the hero links in the DOM, so Tab runs links → ticks → jumps, top to bottom as it shows. The ticks are
            the control (WCAG 2.2.2): a press jumps to that proof and stops the roll for good (engine `drum`). */}
        <div className="hero-drum" data-testid="proof-drum" suppressHydrationWarning>
          <ul className="sr-only" aria-label={hero.proofsLabel}>
            {hero.proofs.map((p) => (
              <li key={p.lead}>
                {p.lead}: {p.rest}
              </li>
            ))}
          </ul>
          <div className="hero-drum-view" aria-hidden="true">
            <div className="hero-drum-wheel">
              {hero.proofs.map((p, i) => (
                <p key={p.lead} className="hero-drum-face" style={{ '--i': i } as CSSProperties}>
                  <strong className="hero-drum-lead">{p.lead}</strong> <span className="hero-drum-rest">{p.rest}</span>
                </p>
              ))}
            </div>
          </div>
          <div className="hero-drum-ticks" role="group" aria-label={hero.proofsLabel}>
            {hero.proofs.map((p, i) => (
              <button
                key={p.lead}
                type="button"
                className="hero-drum-tick"
                data-drum-to={i}
                aria-label={`${hero.proofsLabel} ${i + 1} of ${hero.proofs.length}`}
                style={{ '--i': i } as CSSProperties}
              />
            ))}
          </div>
        </div>
        <nav className="hero-jl" aria-label={hero.jumpsLabel} data-testid="jump-links">
          {hero.jumps.map((j) => (
            <a key={j.href} href={j.href}>
              {j.text}
            </a>
          ))}
        </nav>
        <span className="hero-cue" data-testid="hero-cue" aria-hidden="true">
          {/* The handwritten word as an outline of its Mr Dafoe glyphs (scripts/cue-glyphs.mjs), so no web font loads. */}
          <svg
            className="hero-cue-w"
            viewBox={`0 0 ${CUE.width} ${CUE.upm}`}
            style={{ width: `${CUE.width / CUE.upm}em` }}
            data-word={CUE.word}
          >
            <path d={CUE.d} />
          </svg>
          <svg className="hero-cue-a" viewBox="0 0 30 22">
            <path d="M3 4c6 2 12 6 14 14M17 18l-4-4M17 18l3-5" />
          </svg>
        </span>
      </div>
    </div>
  );
}
