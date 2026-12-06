import { OWN_SCENE_IDS } from '@/content/ids';
import type { SceneId } from '@/content/types';
import { OWN_SVG } from './own-svg';

type OwnId = (typeof OWN_SCENE_IDS)[number];

export const isOwnScene = (id: SceneId): id is OwnId => (OWN_SCENE_IDS as readonly string[]).includes(id);

/**
 * One of the site's own Experience stills (Task 44d) as a 16:10 slide, at its designed scale (`.scn[data-own]`): both compositions
 * are in the HTML and a container query shows the one that fits the slot (the other is `display: none`, out of the tree). Server-only:
 * the board's client bundle (Detail → Slide → Scene) never carries these drawings.
 */
export function OwnScene({ id }: { id: OwnId }) {
  return (
    <figure className="dsl sc">
      <div className="scn-wrap">
        <div className="scn" data-scene={id} data-own="" data-testid={`scene-${id}`} dangerouslySetInnerHTML={{ __html: OWN_SVG[id].n + OWN_SVG[id].w }} />
      </div>
    </figure>
  );
}

/**
 * One of the site's own stills as a thumbnail or a panel tile (U61: Home's Forge card, panel and filmstrip tile): the narrow
 * composition only, as `Scene`'s `still`. Server-only, like `OwnScene`.
 */
export function OwnStill({ id }: { id: OwnId }) {
  return (
    <div className="scn-wrap">
      <div className="scn" data-scene={id} data-own="" data-still="" dangerouslySetInnerHTML={{ __html: OWN_SVG[id].n }} />
    </div>
  );
}
