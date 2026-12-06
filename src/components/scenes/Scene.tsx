import type { SceneId } from '@/content/types';
import { PauseButton } from '../media/PauseButton';
import { SCENE_SVG } from './scene-svg';


type Mock = keyof typeof SCENE_SVG;

/**
 * A still (a card thumbnail) is always under 560 px: the narrow composition only. A live scene carries both, and its slot's
 * container query shows the one that fits (§7.9 scale, Task 44a).
 */
function face(id: SceneId, still: boolean | undefined): string {
  const s = SCENE_SVG[id as Mock];
  if (!s) return '';
  if (still) return s.n;
  return s.n + s.w;
}

/**
 * The markup object, one per face: React 19 re-sets `innerHTML` whenever the `dangerouslySetInnerHTML` object is a new one,
 * so a re-render (a pause toggle) would replace the drawing under a running scene runtime. The same object keeps it.
 */
const HTML = new Map<string, { __html: string }>();
function html(id: SceneId, still: boolean | undefined): { __html: string } {
  const k = `${id}${still ? ':s' : ''}`;
  let h = HTML.get(k);
  if (!h) HTML.set(k, (h = { __html: face(id, still) }));
  return h;
}

/**
 * A scene (§7.9): an SVG drawn in its finished frame, so it is never empty before (or without) the engine; the scene runtime
 * (Task 44a) animates it from there. A `still` is a card thumbnail: no testid, no pause control, and never animated.
 */
export function Scene({
  id,
  still,
  pause,
  pressed,
  onPause,
}: {
  id: SceneId;
  still?: boolean;
  pause?: boolean;
  /** The board's detail screen drives its pause control from React (CP44c B-I2). */
  pressed?: boolean;
  onPause?: () => void;
}) {
  return (
    <div className="scn-wrap">
      <div
        className="scn"
        data-scene={id}
        data-still={still ? '' : undefined}
        data-testid={still ? undefined : `scene-${id}`}
        dangerouslySetInnerHTML={html(id, still)}
      />
      {pause && !still ? <PauseButton id={id as Mock} pressed={pressed} onToggle={onPause} /> : null}
    </div>
  );
}
