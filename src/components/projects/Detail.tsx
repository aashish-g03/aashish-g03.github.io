import { site } from '@/content/site';
import { boardCopy, projectBySlug, projects } from '@/content/work';
import type { Media, ProjectSlug, RichText } from '@/content/types';
import { Deep } from './Deep';
import { FACE_SVG } from './faces';
import { useRef, type CSSProperties } from 'react';
import { DetailSlide, MediaProvider, useDetailMedia } from './DetailMedia';
import { Letters } from '../text/Letters';
import { StripKeys } from '../media/StripKeys';

/** The strip slide's measured width: 0.9 × vw − 29 px up to bp-drawer, then 629 px (rounded up). */
export const STRIP_SIZES = '(max-width: 860px) 90vw, 630px';
/** Above bp-drawer (§0.4). */
const WIDE = '(min-width: 861px)';

/**
 * The project detail screen (§7.13.4): the poster frame with the media strip on top, the copy band below (a huge title
 * bottom-left, summary and pills, the figures), then the deep section. Rendered final; the board opens it as a layer.
 * `live`: rendered by the board after load, so its images load lazily (a deferred image is swapped in only at `load`).
 * `still`: the closing read, whose media stays on its finished frame. Its scenes, GIFs and pause controls are React's
 * (`DetailMedia`; the engine never writes inside the board, §9.2).
 */
export function Detail({ slug, open, live = false, still = false, h1 = false }: { slug: ProjectSlug; open: boolean; live?: boolean; still?: boolean; h1?: boolean }) {
  const p = projectBySlug(slug);
  // The project's own page (a direct load of /projects/<slug>/) names it in its <h1>; a read opened over a board is an <h2>.
  const T = h1 ? 'h1' : 'h2';
  const root = useRef<HTMLElement>(null);
  const media = useDetailMedia(root, slug, { live, still });
  const firstImage = p.slides.findIndex((m) => m.kind !== 'scene');
  // No empty media area, ever (owner, 2026-11-29): an item with no slides shows its own card face, the vector drawing,
  // as its one slide (Resume Forge). Never invented content: only a face the board already shows.
  const face = p.slides.length ? undefined : FACE_SVG[slug];
  return (
    <MediaProvider value={media}>
    <section
      ref={root}
      className={`dsc${p.slides.length || face ? '' : ' nomedia'}`}
      data-testid="detail"
      data-slug={slug}
      data-open={open ? '' : undefined}
      aria-labelledby={`dsc-t-${slug}`}
    >
      <div className="dsc-first">
        <p className="dsc-k">Projects</p>
        <a className="dsc-x" data-testid="detail-close" href="/projects/" aria-label={site.contactUnit.aria.close}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </a>
        {p.slides.length ? (
          // Strip A (owner, research 2 A; §7.13.4): two whole slides above bp-drawer (one at and below it) and nothing of
          // the rest, which wait as blank card edges behind the last one shown (two at most, `data-left`); the counter and
          // keys at the caption row's end; the edge fades only while it moves. Its behaviour is the board's
          // (detail-strip.ts); without JS the deck and keys don't show. A lone slide shows none of it.
          <div className="dsc-sbox" data-left={Math.min(2, Math.max(0, p.slides.length - 2))} suppressHydrationWarning>
            <div className="dsc-strip" tabIndex={0} role="group" aria-label={`${p.title}: media`}>
              <div className={p.slides.length === 1 ? 'dsc-track one' : 'dsc-track'}>
                {p.slides.map((m, k) => (
                  // data-keys: the caption under the counter and keys (the second slide at rest; detail-strip.ts moves it).
                  <div className="dsi" key={`${slug}-${k}`} data-keys={k === 1 ? '' : undefined} suppressHydrationWarning>
                    {/* Every slide waits for load, except the first with an image above bp-drawer, where it is the detail's
                        LCP image (§3.2). A first GIF still is a plain image (in a <picture> the source would override the
                        GIF swap's src, 44b) loaded at once at every width: since U51 a phone's direct load lands on the
                        detail, and as a lazy image it loaded only then and painted as the LCP after the deferred files had
                        started. */}
                    <DetailSlide
                      m={m}
                      load={live ? 'lazy' : k === firstImage && m.kind === 'gif' ? 'eager' : 'deferred'}
                      now={!live && k === firstImage && m.kind !== 'gif' ? WIDE : undefined}
                      sizes={STRIP_SIZES}
                    />
                    <SlideCap m={m} />
                  </div>
                ))}
              </div>
            </div>
            {p.slides.length > 1 ? (
              <>
                <span className="dsc-deck" aria-hidden="true">
                  <i />
                  <i />
                </span>
                <span className="dsc-fade l" aria-hidden="true" />
                <span className="dsc-fade r" aria-hidden="true" />
                <StripKeys n={p.slides.length} shown={2} />
              </>
            ) : null}
          </div>
        ) : face ? (
          <div className="dsc-sbox">
            <div className="dsc-strip" role="group" aria-label={`${p.title}: media`}>
              <div className="dsc-track one">
                <div className="dsi">
                  <figure className="dsl fvs" dangerouslySetInnerHTML={{ __html: face }} />
                </div>
              </div>
            </div>
          </div>
        ) : null}
        {/* The copy band: one row whose height CSS knows, so the strip above takes what it leaves before first paint (no
            script-written height, no layout shift: gate:lh CLS). At bp-drawer and below it is `display: contents`. */}
        <div className="dsc-copy">
        {/* --lw: the longest word's letters, so CSS sizes the title to keep it on one line (U45). */}
        <T className="dsc-t" id={`dsc-t-${slug}`} style={{ '--lw': Math.max(...p.title.split(' ').map((w) => w.length)) } as CSSProperties}>
          <Letters text={p.title} />
        </T>
        <div className="dsc-side">
          <p className="dsc-sum">{p.sum}</p>
          <div className="dsc-pills">
            {p.pills.map((pl) => (
              <span key={pl.text} className={pl.filled ? 'pill f' : 'pill'}>
                {pl.text}
              </span>
            ))}
            {p.link ? (
              // The link labelled by its own name (U39): "Live demo ↗" / "Repo ↗", the visible words inside its accessible name.
              <a className="pill rd" href={p.link.href} target="_blank" rel="noopener" aria-label={`${p.link.text} (opens in a new tab)`}>
                {p.link.text}
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M5 11 11 5M6 5h5v5" />
                </svg>
              </a>
            ) : null}
          </div>
        </div>
        {p.figs.length ? (
          <dl className={p.stages ? 'dsc-figs st' : 'dsc-figs'}>
            {p.figs.map((f) => (
              <div key={f.value} data-tile="">
                <dt data-tile-value="">{f.value}</dt>
                <dd data-tile-label="">{f.label}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        </div>
      </div>
      <div className="dsc-more" data-testid="scroll-cue" aria-hidden="true">
        <span>scroll for more ↓</span>
      </div>
      <Deep sections={p.deep}>
        {/* "Read another" (§7.13.1 "Swap inside the screen"): the other projects; with a read open the board swaps the
            screen to one, else each is the plain link to its page. */}
        <section className="dsc-swap">
          <h3>{boardCopy.another}</h3>
          <div className="links-row">
            {projects
              .filter((q) => q.slug !== slug)
              .map((q) => (
                <a key={q.slug} className="pill" href={`/projects/${q.slug}/`} data-swap={q.slug} data-testid={`read-another-${q.slug}`}>
                  {q.title}
                </a>
              ))}
          </div>
        </section>
      </Deep>
    </section>
    </MediaProvider>
  );
}

/**
 * A slide's caption row (U42; two lines at most, U67, the whole text in its title), from strings already in src/content only: its own caption (the one Home's panel
 * shows for the same media), else its alt text verbatim, shown and hidden from the screen reader (the image already says
 * it). A scene with no caption shows an empty row, so the strip's slides stay level.
 */
function SlideCap({ m }: { m: Media }) {
  // Plain text: a one-line row cut by an ellipsis must hold no link (it would be a focus stop half out of sight, and
  // focusing it scrolled the strip under r17's paused GIF).
  if (m.caption) {
    const t = plain(m.caption);
    return (
      <p className="dcap" title={t}>
        {t}
      </p>
    );
  }
  const alt = m.kind === 'scene' ? '' : m.alt;
  return (
    <p className="dcap" aria-hidden="true" title={alt || undefined}>
      {alt}
    </p>
  );
}

/** A caption's words without their marks: code and links as their text, without a link's "↗" (U67: plain text, no link). */
const plain = (t: RichText) =>
  t
    .map((x) => (typeof x === 'string' ? x : 'em' in x ? x.em : 'code' in x ? x.code : 'link' in x ? x.link.text.replace(/\s*↗$/, '') : (x.cite.text ?? '')))
    .join('');
