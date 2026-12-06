import type { Media } from '@/content/types';
import { Img } from './Img';
import { PauseButton } from './PauseButton';

const ID: Record<string, 'crewmate-critique' | 'crewmate-ask'> = {
  '/media/crewmate-critique-brief.gif': 'crewmate-critique',
  '/media/crewmate-ask.gif': 'crewmate-ask',
};

/** The GIF's id (`GIF_IDS`): its pause control's testid and the engine's handle. */
export const gifId = (m: Extract<Media, { kind: 'gif' }>) => ID[m.src];

/** A GIF at rest: its last-frame still, with the trimmed GIF in data-src for the engine to swap in (Task 44b). */
export function Gif({ m, pause }: { m: Extract<Media, { kind: 'gif' }>; pause?: boolean }) {
  const id = gifId(m);
  return (
    <div className="gif-wrap" data-gif-id={id}>
      <Img src={m.lastFrame} alt={m.alt} two={false} width={m.w} height={m.h} data-src={m.trim} />
      {pause && id ? <PauseButton id={id} /> : null}
    </div>
  );
}
