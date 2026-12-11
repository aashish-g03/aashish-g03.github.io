import { experience } from '@/content/experience';
import type { ExpId, PanelBlock } from '@/content/types';
import { ExpStrip } from '../experience/ExpStrip';
import { WorkedOn } from '../experience/WorkedOn';
import { StripBinder } from './StripBinder';
import { Gif } from '../media/Gif';
import { Img } from '../media/Img';
import { Board } from '../projects/Board';
import { Scene } from '../scenes/Scene';
import { isOwnScene, OwnScene } from '../scenes/OwnScene';
import { Rich } from '../text/Rich';
import { DRAWINGS } from '../ui/drawings';

// One stable `{ __html }` per drawing, so a re-render never replaces the SVG (as in Drawing.tsx).
const DRAWING_HTML = Object.fromEntries(Object.entries(DRAWINGS).map(([k, v]) => [k, { __html: v }])) as Record<string, { __html: string }>;

/** A Home Full view strip slide's width: the column's (vw − 32 px on a phone, about half the sheet above bp-drawer). */
const STRIP_SIZES = '(max-width: 860px) calc(100vw - 32px), 640px';

const expItem = (id: ExpId) => experience.find((x) => x.id === id)!;

/** One renderer per PanelBlock kind (§7.8; mockup ART bodies). Figures and tiles carry data-tile for R18. */
export function Block({ b }: { b: PanelBlock }) {
  switch (b.kind) {
    case 'kicker':
      // With a status dot it is the mockup's pjBody kicker (.pjt .k: the dot in the project's hue, then the line).
      return b.dot ? (
        <p className="pk k">
          <i style={{ background: `var(--${b.dot})` }} />
          {b.text}
        </p>
      ) : (
        <p className="pk">{b.text}</p>
      );
    case 'drawing':
      return <div className="dfig" role="img" aria-label={b.label} dangerouslySetInnerHTML={DRAWING_HTML[b.slug]} />;
    case 'lede':
      return <h3 className="pl">{b.text}</h3>;
    case 'fig':
      return (
        <div className="pfig" data-tile="">
          <b data-tile-value="">{b.value}</b>
          <span data-tile-label="">{b.label}</span>
        </div>
      );
    case 'compare':
      return (
        <div className="fig">
          <h3>{b.heading}</h3>
          {b.rows.map((r) => (
            <div className="cmp" key={r.label}>
              <span className="lab">{r.label}</span>
              <div className="nums">
                <span className="from">{r.from}</span>
                <span className="arr" aria-hidden="true">
                  →
                </span>
                <span>{r.to}</span>
              </div>
              <div className="bars" aria-hidden="true">
                <i>
                  without memory
                  <s style={{ ['--v' as string]: `${r.fromPct}%` }} />
                </i>
                <i>
                  with memory
                  <s style={{ ['--v' as string]: `${r.toPct}%`, ['--c' as string]: 'var(--teal)' }} />
                </i>
              </div>
            </div>
          ))}
        </div>
      );
    case 'bullets':
      return (
        <ul className="pbul">
          {b.items.map((it, k) => (
            <li key={k}>
              <Rich text={it} />
            </li>
          ))}
        </ul>
      );
    case 'prose':
      return (
        <p className="pprose">
          <Rich text={b.text} />
        </p>
      );
    case 'shot':
      return (
        <figure className={`shot${b.media.dark ? ' dark' : ''}`}>
          <div className="im">
            <Img src={b.media.src} alt={b.media.alt} />
          </div>
          {b.media.caption ? (
            <figcaption>
              <Rich text={b.media.caption} />
            </figcaption>
          ) : null}
        </figure>
      );
    case 'gif':
      return (
        <figure className="shot gifr">
          <div className="im">
            <Gif m={b.media} pause />
          </div>
          {b.media.caption ? (
            <figcaption>
              <Rich text={b.media.caption} />
            </figcaption>
          ) : null}
        </figure>
      );
    case 'video':
      return (
        <figure className="shot dark">
          <div className="im">
            <Img src={b.media.poster} alt={b.media.alt} />
          </div>
        </figure>
      );
    case 'scene':
      return (
        <figure className="shot sc">
          <div className="im">
            {isOwnScene(b.media.scene) ? <OwnScene id={b.media.scene} /> : <Scene id={b.media.scene} pause />}
          </div>
          {b.media.caption ? (
            <figcaption>
              <Rich text={b.media.caption} />
            </figcaption>
          ) : null}
        </figure>
      );
    case 'metricTiles':
      return (
        <div className="wlf">
          {b.groups.map((g) => (
            <section className="wg" key={g.title} style={{ ['--n' as string]: g.tiles.length }}>
              <h3>{g.title}</h3>
              <div className="wt">
                {g.tiles.map((t) => (
                  <div key={t.value} data-tile="">
                    <b data-tile-value="">{t.value}</b>
                    <span data-tile-label="">{t.label}</span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      );
    case 'sceneTiles':
      return (
        <ul className="wls">
          {b.tiles.map((t) => (
            <li key={t.scene}>
              <div className="im">
                <Scene id={t.scene} pause />
              </div>
              <b>{t.title}</b>
              <p>{t.line}</p>
              <span className="st">{t.stack}</span>
            </li>
          ))}
        </ul>
      );
    case 'board':
      return <Board where="home" />;
    case 'expStrip': {
      // U110: an Experience item's own strip (its slides from `from`), with strip A's caption row, counter and keys.
      const x = expItem(b.exp);
      return (
        <StripBinder>
          <ExpStrip title={x.title} slides={x.slides.slice(b.from)} sizes={STRIP_SIZES} />
        </StripBinder>
      );
    }
    case 'expFacts': {
      // U110: the item's "What I worked on" (the owner's mock, Dec 10), stack line and the named links, as /experience/ prints them.
      const x = expItem(b.exp);
      const links = b.links.map((t) => x.links.find((l) => l.text === t)).filter((l) => l !== undefined);
      return (
        <div className="pfacts">
          <WorkedOn x={x} h="h4" />
          {x.stack ? (
            <section>
              <h4>Stack</h4>
              <p className="exp-stack">{x.stack}</p>
            </section>
          ) : null}
          {links.length ? (
            <section>
              <h4>Links</h4>
              <ul className="dp-arts">
                {links.map((l) => (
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
      );
    }
    case 'links':
      return (
        <div className="links-row">
          {b.links.map((l) => (
            <a key={l.href} href={l.href} {...(l.ext ? { target: '_blank', rel: 'noopener' } : {})}>
              {l.text}
            </a>
          ))}
        </div>
      );
  }
}
