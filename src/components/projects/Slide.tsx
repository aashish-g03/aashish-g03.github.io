import type { Media } from '@/content/types';
import { gifId } from '../media/Gif';
import { Img, type Load } from '../media/Img';
import { PauseButton } from '../media/PauseButton';
import { Scene } from '../scenes/Scene';
import { Rich } from '../text/Rich';

/**
 * One 16:10 media slide. A scene renders in its finished frame with its pause control (the runtime moves it, Task 44a); a GIF
 * rests on its last frame, with the trimmed GIF in data-src for the engine to swap in (§7.9, Task 44b), as Home's Gif does.
 */
/** `load` and `now` are how its image loads (`Img`; `lcp` only on an image slide); `sizes` is the slide's slot width. */
export function Slide({ m, load, now, sizes }: { m: Media; load?: Load; now?: string; sizes?: string }) {
  if (m.kind === 'scene')
    return (
      <figure className="dsl sc">
        <Scene id={m.scene} pause />
      </figure>
    );
  if (m.kind === 'gif')
    return (
      <figure className="dsl gif">
        <div className="gif-wrap" data-gif-id={gifId(m)}>
          <Img src={m.lastFrame} alt={m.alt} two={false} load={load === 'lcp' ? 'eager' : load} now={now} data-src={m.trim} />
          {gifId(m) ? <PauseButton id={gifId(m)} /> : null}
        </div>
      </figure>
    );
  if (m.kind === 'video')
    return (
      <figure className="dsl dark">
        <Img src={m.poster} alt={m.alt} load={load === 'lcp' ? 'eager' : load} now={now} sizes={sizes} />
      </figure>
    );
  return (
    <figure className={`dsl${m.dark ? ' dark' : ''}${m.fit === 'contain' ? ' fit' : ''}`} style={m.bg ? { background: m.bg } : undefined}>
      <Img src={m.src} alt={m.alt} load={load} now={now} sizes={sizes} />
      {m.caption ? (
        <figcaption>
          <Rich text={m.caption} />
        </figcaption>
      ) : null}
    </figure>
  );
}
