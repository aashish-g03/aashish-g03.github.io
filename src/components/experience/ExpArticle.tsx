import { experience, expRows } from '@/content/experience';
import { site } from '@/content/site';
import type { ExperienceItem } from '@/content/types';
import { Deep } from '../projects/Deep';
import { Slide } from '../projects/Slide';
import { isOwnScene, OwnScene } from '../scenes/OwnScene';
import { Letters } from '../text/Letters';
import { Rich } from '../text/Rich';
import { StripKeys } from '../media/StripKeys';

/** The slide's measured width: vw − 64 px up to bp-drawer, then vw − 708 px beside the list. */
const SLIDE_SIZES = '(max-width: 860px) calc(100vw - 64px), calc(100vw - 708px)';

/** One Experience detail (§7.14 "The reading frame"; §8.6): every part in order, empty ones omitted. */
export function ExpArticle({ x }: { x: ExperienceItem }) {
  const k = experience.indexOf(x) + 1;
  const n = x.slides.length;
  const media = (
    <div className="exp-media" suppressHydrationWarning {...(n > 1 ? { tabIndex: 0, role: 'group', 'aria-label': `${x.title}: media` } : {})}>
      {x.slides.map((s, i) => (
        <div className="exp-slide" key={i} suppressHydrationWarning>
          {/* The first article's first slide is /experience/'s LCP image (§3.2); every other slide waits for load. */}
          {s.kind === 'scene' && isOwnScene(s.scene) ? (
            <OwnScene id={s.scene} />
          ) : (
            <Slide m={s} load={k === 1 && i === 0 ? 'lcp' : 'deferred'} sizes={SLIDE_SIZES} />
          )}
          {s.cap ? (
            <p className="exp-cap">
              {typeof s.cap === 'string' ? (
                s.cap
              ) : (
                <a href={s.cap.href} target="_blank" rel="noopener">
                  {s.cap.text} ↗
                </a>
              )}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
  return (
    <article
      id={x.id}
      className="exp-art"
      data-testid={`exp-article-${x.id}`}
      style={{ ['--r-art' as string]: expRows().art[x.id] }}
      aria-labelledby={`exp-t-${x.id}`}
      suppressHydrationWarning
    >
      <div className="exp-eb">
        <span>
          Experience · {k} of {experience.length}
        </span>
        <a className="exp-x" data-testid="reading-close" href="/experience/" aria-label={site.contactUnit.aria.close}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </a>
      </div>
      {/* Letter spans for the switch's entrance (§7.14), named by aria-label so a reader hears the word, not the letters.
          They are plain inline text at rest (the engine makes them inline blocks only while they enter), so the title
          stays one text block: it is /experience/'s LCP at 1440. */}
      <h2 className="exp-t" id={`exp-t-${x.id}`} tabIndex={-1} aria-label={x.title}>
        <Letters text={x.title} />
      </h2>
      <p className="exp-rl">{x.roleLine}</p>
      {n > 1 ? (
        // Strip A (owner, research 2 A): one whole slide; behind it a blank card edge per slide still to come (two at
        // most, `data-left`); the counter and keys at the caption row's end. Rendered at slide 1, as the reading frame
        // leaves it on landing; deck and keys show only with JS (the reading frame drives them).
        <div className="exp-strip" data-left={Math.min(2, n - 1)} suppressHydrationWarning>
          <span className="exp-deck" aria-hidden="true">
            <i />
            <i />
          </span>
          {media}
          <StripKeys n={n} />
        </div>
      ) : n ? (
        media
      ) : null}
      <p className="exp-sum">
        <Rich text={x.body} />
      </p>
      {x.figs?.length ? (
        <dl className="exp-figs">
          {x.figs.map((f) => (
            <div key={f.value} data-tile="">
              <dt data-tile-value="">{f.value}</dt>
              <dd data-tile-label="">{f.label}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {x.pills?.length ? (
        <div className="dsc-pills">
          {x.pills.map((p) => (
            <span key={p.text} className={p.filled ? 'pill f' : 'pill'}>
              {p.text}
            </span>
          ))}
        </div>
      ) : null}
      <div className="exp-deep">
        {x.mine?.length ? (
          <section>
            <h3>What was mine</h3>
            <table className="dp-tab">
              <tbody>
                {x.mine.map((m) => (
                  <tr key={m.what}>
                    <td>{m.what}</td>
                    <td>{m.who}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}
        <Deep sections={x.deep} />
        {x.context?.map((c) => (
          <section key={c.title}>
            <h3>{c.title}</h3>
            <p>
              <Rich text={c.body} />
            </p>
            <p className="exp-src">
              <a href={c.source.href} target="_blank" rel="noopener">
                {c.source.text} ↗
              </a>
            </p>
          </section>
        ))}
        {x.stack ? (
          <section>
            <h3>Stack</h3>
            <p className="exp-stack">{x.stack}</p>
          </section>
        ) : null}
        {x.links.length ? (
          <section>
            <h3>Links</h3>
            <ul className="dp-arts">
              {x.links.map((l) => (
                <li key={l.href}>
                  <a href={l.href} target="_blank" rel="noopener">
                    {l.text} ↗
                  </a>
                  <span>{l.kind}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      <div className="dsc-more" data-testid="scroll-cue" aria-hidden="true">
        <span>scroll for more ↓</span>
      </div>
    </article>
  );
}
