import { panels } from '@/content/conversation';
import { panelActs } from '@/content/panel-acts';
import type { ArtId, Media, PanelBlock } from '@/content/types';
import { Img } from '../media/Img';
import { Scene } from '../scenes/Scene';
import { isOwnScene, OwnStill } from '../scenes/OwnScene';
import { DRAWINGS } from '../ui/drawings';
import { Block } from './PanelBlocks';

const FORGE_DRAWING = { __html: DRAWINGS['resume-forge'] };

/**
 * The board card's four tilted stills (the mockup's `.minis`, ART.board, chat-mockup.html:848): the handoff scene still,
 * the crewmate poster, the spark scene still and the resume-forge drawing. Decorative: the card's text names it.
 */
function Minis() {
  const poster = panels.crewmate.card.media;
  return (
    <span className="minis" aria-hidden="true">
      <span>
        <Scene id="handoff" still />
      </span>
      {/* 40 × 52, cover, of a 2.13:1 poster: 111 px of its width shows */}
      <span>{poster?.kind === 'img' ? <Img src={poster.src} alt="" sizes="111px" /> : null}</span>
      <span>
        <Scene id="spark" still />
      </span>
      <span className="drw" dangerouslySetInnerHTML={FORGE_DRAWING} />
    </span>
  );
}

/**
 * A project panel's text column (the mockup's pjBody, chat-mockup.html:824): the run of blocks from its kicker up to
 * its flow diagram is one `.pjt` block. A body with no diagram renders block by block.
 */
function groups(body: PanelBlock[]): (PanelBlock | PanelBlock[])[] {
  const end = body.findIndex((b) => b.kind === 'drawing');
  const start = body.findIndex((b) => b.kind === 'kicker');
  if (end < 0 || start < 0 || start > end) return body;
  return [...body.slice(0, start), body.slice(start, end + 1), ...body.slice(end + 1)];
}

function Thumb({ m, txt }: { m: Media | undefined; txt?: string }) {
  // A text tile (the worklog card's "streaming / voice · evals / matching", mockup .thumb.txt): one line per ` / `.
  if (txt)
    return (
      <span className="thumb txt">
        {txt.split(' / ').map((l) => (
          <span key={l}>{l}</span>
        ))}
      </span>
    );
  if (!m) return null;
  if (m.kind === 'scene')
    return (
      <span className="thumb">
        {isOwnScene(m.scene) ? <OwnStill id={m.scene} /> : <Scene id={m.scene} still />}
      </span>
    );
  if (m.kind === 'img')
    return (
      <span className="thumb">
        {/* 112 × 63, cover: a 2.13:1 poster shows 134 px of its width (a wider image, less) */}
        <Img src={m.src} alt={m.alt} sizes="134px" />
      </span>
    );
  return null;
}

/**
 * A Home panel (§7.8; the mockup's artEl, chat-mockup.html:1183): `.frame` (the box whose height the panel engine tweens
 * and the grow-in clips) holds the hairline `.edge` and the `.fill` with the card (`.pv`) and the full panel (`.full`);
 * the action row follows the frame. With no JS, on a written page and until the engine collapses it, the body shows in
 * full and the card is hidden (globals.css). The engine writes only attributes and inline styles here (§9.2): `data-p`
 * and `--e` on the section, the open geometry on the inner boxes, `tabindex` on a closed body's controls, and
 * `data-copied` on the copy button, whose two labels are both React's.
 */
export function Panel({ art }: { art: ArtId }) {
  const p = panels[art];
  // A card tile with ` / ` is the text tile (worklog); any other tile is a figure (handoff's "18.4% → 74.3%").
  const txt = p.card.tile?.includes(' / ') ? p.card.tile : undefined;
  const big = p.card.tile && !txt ? p.card.tile : undefined;
  return (
    <section
      className={`art panel p-${art}`}
      data-u="panel"
      suppressHydrationWarning
      data-art={art}
      id={`a-${art}`}
      data-testid={`panel-${art}`}
      aria-label={p.name}
    >
      <div className="frame" suppressHydrationWarning>
        <div className="edge" aria-hidden="true" suppressHydrationWarning />
        <div className="fill" suppressHydrationWarning>
          <div className="pv" data-card="" role="button" tabIndex={0} aria-label={panelActs.open(p.name)} suppressHydrationWarning>
            {art === 'board' ? <Minis /> : <Thumb m={p.card.media} txt={txt} />}
            {/* A card with a figure tile is a figure (R18 reads it whole): the tile is its value, the line its label. */}
            <span className="pv-txt" data-tile={big ? '' : undefined}>
              <span className="k">{p.card.kicker}</span>
              {big ? (
                <span className="big" data-tile-value="">
                  {big}
                </span>
              ) : null}
              <span className={`s${big ? '' : ' b'}${p.card.phoneLine ? ' ge-list' : ''}`} data-tile-label={big ? '' : undefined}>
                {p.card.line}
              </span>
              {p.card.phoneLine ? <span className="s b lt-list">{p.card.phoneLine}</span> : null}
            </span>
          </div>
          <div className="full" suppressHydrationWarning>
            {/* The takeover (§7.8): this panel's full-screen sheet, in place (the engine never moves React's nodes, §9.2). At
                rest both wrappers are `display: contents`; open, the engine marks `data-open` and the dialog's role, modal
                flag and name, and the bar shows Close instead of Open. */}
            <div className="take" data-testid="takeover" data-art={art} suppressHydrationWarning>
              <div className="sheet">
                <div className="bar">
                  <span className="t">
                    <b>{p.bar.title}</b>
                    {p.bar.instruction ? <span className={p.bar.phoneInstruction ? 'ge-list' : undefined}> · {p.bar.instruction}</span> : null}
                    {p.bar.phoneInstruction ? <span className="lt-list"> · {p.bar.phoneInstruction}</span> : null}
                  </span>
                  <button type="button" className="open js-only" data-testid={`panel-open-${art}`}>
                    {/* The mockup's ico.open (chat-mockup.html:774). */}
                    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                      <path d="M9 3h4v4M13 3 8 8M7 4H3v9h9V9" />
                    </svg>
                    <span>{panelActs.fullView}</span>
                  </button>
                  <button type="button" className="close js-only" data-testid={`takeover-close-${art}`}>
                    {/* The mockup's ico.close (chat-mockup.html:774). */}
                    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                      <path d="M4 4l8 8M12 4l-8 8" />
                    </svg>
                    <span>{panelActs.close}</span>
                  </button>
                </div>
                <div className="body">
                  {groups(p.body).map((g, k) =>
                    Array.isArray(g) ? (
                      <div className="pjt" key={k}>
                        {g.map((b, j) => (
                          <Block key={j} b={b} />
                        ))}
                      </div>
                    ) : (
                      <Block key={k} b={g} />
                    ),
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="acts js-only">
        <button type="button" data-act="copy" suppressHydrationWarning>
          <span className="a-idle">{panelActs.copy}</span>
          <span className="a-done">{panelActs.copied}</span>
        </button>
        <button type="button" data-act="ask">
          {panelActs.ask}
        </button>
      </div>
    </section>
  );
}
