import { site } from '@/content/site';
import { boardCopy, projectBySlug, projects } from '@/content/work';
import type { Media, ProjectSlug, ProjectTest, RichText } from '@/content/types';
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
  const face = p.slides.length || p.test ? undefined : FACE_SVG[slug];
  return (
    <MediaProvider value={media}>
    <section
      ref={root}
      className={`dsc${p.slides.length || face || p.test ? '' : ' nomedia'}${p.tier === 'B' ? ' tb' : ''}`}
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
        {p.slides.length > 1 ? (
          // The deck (owner, Dec 10; as on /experience/, §7.14): every slide a card in one stack, the top one whole, the next
          // one or two behind it as offset edges; beside it (under it at bp-drawer and below) one caption row and the counter
          // and keys. lib/strip/deck.ts drives it (bound by detail-strip.ts); without JS the slides sit in a row, each with
          // its own caption. Each card's `data-d` is its place (0 on top), rendered at slide 1.
          <div className="dsc-sbox" suppressHydrationWarning>
            <div className="exp-strip" suppressHydrationWarning>
              <div className="exp-media" tabIndex={0} role="group" aria-label={`${p.title}: media`} suppressHydrationWarning>
                {p.slides.map((m, k) => (
                  <div className="exp-slide" data-d={Math.min(k, 3)} key={`${slug}-${k}`} suppressHydrationWarning>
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
              <div className="exp-caps js-only" data-testid="strip-caps" suppressHydrationWarning>
                {p.slides.map((m, k) => (
                  <DeckCap key={k} m={m} on={k === 0} />
                ))}
              </div>
              <StripKeys n={p.slides.length} />
            </div>
          </div>
        ) : p.slides.length ? (
          // A lone slide (U43: spark): centred in the band at its full height, in a paper frame, its caption beside it.
          <div className="dsc-sbox">
            <div className="dsc-strip" tabIndex={0} role="group" aria-label={`${p.title}: media`}>
              <div className="dsc-track one">
                <div className="dsi">
                  <DetailSlide
                    m={p.slides[0]}
                    load={live ? 'lazy' : firstImage === 0 && p.slides[0].kind === 'gif' ? 'eager' : 'deferred'}
                    now={!live && firstImage === 0 && p.slides[0].kind !== 'gif' ? WIDE : undefined}
                    sizes={STRIP_SIZES}
                  />
                  <SlideCap m={p.slides[0]} />
                </div>
              </div>
            </div>
          </div>
        ) : p.test ? (
          <div className="dsc-sbox">
            <TestRun t={p.test} title={p.title} />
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
 * A real test run as text (Resume Forge, update 8 §2): the test's source lines, the values the code printed for that input,
 * and the runner's pass line, in the terminal language of crewmate's recording. Real text (a screen reader reads it as
 * code), sized by its lines, never a picture or a skeleton.
 */
function TestRun({ t, title }: { t: ProjectTest; title: string }) {
  return (
    // tabIndex: in a low band the box scrolls, so a keyboard can reach and scroll it (axe scrollable-region-focusable).
    <figure className="dtest" tabIndex={0} aria-label={`${title}: the scoring test and its run`}>
      <figcaption className="dtest-src">{t.source}</figcaption>
      <pre className="dtest-code">
        <code>
          {t.code.map((l, k) => {
            const c = l.indexOf('//');
            return (
              <span key={k} className="ln">
                {c < 0 ? l : l.slice(0, c)}
                {c < 0 ? null : <span className="cm">{l.slice(c)}</span>}
                {'\n'}
              </span>
            );
          })}
        </code>
      </pre>
      <div className="dtest-out">
        <p className="dtest-vals" title={t.printed}>
          {t.values.map((v, k) => (
            <span key={v.label}>
              {k ? <i aria-hidden="true"> · </i> : null}
              {v.label} <b>{v.value}</b>
            </span>
          ))}
        </p>
        <p className="dtest-printed">{t.printed}</p>
        <p className="dtest-pass">
          <span>{t.pass[0]}</span> <span className="n">{t.pass[1]}</span>
        </p>
      </div>
    </figure>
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

/**
 * The deck's caption row entry for a slide (with JS; the deck shows the top card's): the same words as its SlideCap, in
 * full (it wraps, never clamps). An alt text stands hidden from the screen reader (the image already says it).
 */
function DeckCap({ m, on }: { m: Media; on: boolean }) {
  const t = m.caption ? plain(m.caption) : m.kind === 'scene' ? '' : m.alt;
  return (
    <p className="exp-cap" data-on={on ? '' : undefined} aria-hidden={m.caption ? undefined : true} suppressHydrationWarning>
      {t}
    </p>
  );
}

/** A caption's words without their marks: code and links as their text, without a link's "↗" (U67: plain text, no link). */
const plain = (t: RichText) =>
  t
    .map((x) => (typeof x === 'string' ? x : 'em' in x ? x.em : 'code' in x ? x.code : 'link' in x ? x.link.text.replace(/\s*↗$/, '') : (x.cite.text ?? '')))
    .join('');
