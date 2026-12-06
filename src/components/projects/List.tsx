import { boardCopy, projects } from '@/content/work';
import type { Media } from '@/content/types';
import { Img } from '../media/Img';
import { Scene } from '../scenes/Scene';
import { FACE_SVG } from './faces';
import WIDTHS from '../media/widths.json';

/** The face's small export (`<name>-thumb.webp`, 240 px, `scripts/export-media.mjs`) when one exists: faces show at 96–120 px. */
const thumb = (src: string) => {
  const t = src.replace(/\.webp$/, '-thumb.webp');
  return t in WIDTHS ? t : src;
};

function Face({ m, svg, eager }: { m: Media | undefined; svg?: string; eager: boolean }) {
  // A vector face (faces.ts) wins over the slide's still: sharp at any DPR and through the card's rotation.
  if (svg)
    return (
      <span className="face vec">
        <span className="fvw" dangerouslySetInnerHTML={{ __html: svg }} />
      </span>
    );
  if (!m)
    return (
      <span className="face wip">
        in progress
      </span>
    );
  if (m.kind === 'img')
    return (
      <span className="face">
        <Img src={thumb(m.src)} alt="" two={thumb(m.src) === m.src} load={eager ? 'eager' : 'lazy'} />
      </span>
    );
  if (m.kind === 'gif' || m.kind === 'video')
    return (
      <span className="face dark">
        <Img src={thumb(m.poster)} alt="" two={thumb(m.poster) === m.poster} load={eager ? 'eager' : 'lazy'} />
      </span>
    );
  return (
    <span className="face">
      <Scene id={m.scene} still />
    </span>
  );
}

/**
 * The projects as a tap-to-open list (§7.13.2): each row a plain link to its page, with the whole purpose sentence. The
 * board (§7.13.1) shows the same nodes as its cards (`cards`: the testids only change; CSS draws them, so nothing moves
 * or reloads when the board switches after mount). A drag never lifts a row: no native link drag either. `eager`: the
 * faces are on the first screen (/projects/), where a card's face can be the LCP image: never lazy there.
 */
export function List({ cards = false, eager = false }: { cards?: boolean; eager?: boolean }) {
  return (
    <ul className="plist">
      {projects.map((p) => (
        <li key={p.slug}>
          <a
            href={`/projects/${p.slug}/`}
            data-testid={cards ? `board-card-${p.slug}` : `list-row-${p.slug}`}
            data-slug={p.slug}
            aria-label={cards ? boardCopy.read(p.title) : undefined}
            draggable={false}
          >
            <Face m={p.slides[0]} svg={FACE_SVG[p.slug]} eager={eager} />
            <span className="pl-t">
              <b>{p.title}</b>
              <small>{p.stack}</small>
              <span>{p.one}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
