import { experience, expRows } from '@/content/experience';
import { site } from '@/content/site';
import type { ExperienceItem } from '@/content/types';
import { Deep } from '../projects/Deep';
import { Letters } from '../text/Letters';
import { Rich } from '../text/Rich';
import { ExpStrip } from './ExpStrip';
import { WorkedOn } from './WorkedOn';

/** One Experience detail (§7.14 "The reading frame"; §8.6): every part in order, empty ones omitted. */
export function ExpArticle({ x }: { x: ExperienceItem }) {
  const k = experience.indexOf(x) + 1;
  // A figure the "What I worked on" list carries on its row is not repeated as a tile.
  const figs = (x.figs ?? []).filter((_, i) => !x.worked?.some((w) => w.fig === i));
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
      <ExpStrip title={x.title} slides={x.slides} lcp={k === 1} />
      <p className="exp-sum">
        <Rich text={x.body} />
      </p>
      {figs.length ? (
        <dl className="exp-figs">
          {figs.map((f) => (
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
        <WorkedOn x={x} h="h3" />
        <Deep sections={x.deep.filter((d) => d.title !== x.workedFrom)} />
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

