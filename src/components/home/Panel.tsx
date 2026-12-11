import { panels } from '@/content/conversation';
import { panelActs } from '@/content/panel-acts';
import type { ArtId, Media, PanelBlock } from '@/content/types';
import { Img } from '../media/Img';
import { Scene } from '../scenes/Scene';
import { isOwnScene, OwnStill } from '../scenes/OwnScene';
import { FACE_SVG } from '../projects/faces';
import { Block } from './PanelBlocks';

// B7: the fourth still is Resume Forge's card face, its real scoring run (was the job → resume → match drawing).
const FORGE_DRAWING = { __html: FACE_SVG['resume-forge'] ?? '' };

/**
 * U109: the two "more" panels (the board, the rest of the work log) close to a footer row under their section's last
 * lead panel, not a second card: one slim row of the card's own strings (and the board's stills at 40 px), with the
 * section's one action row after it. The lead panel above each draws no action row of its own, so the stack under the
 * lead panels reads panel → footer → one chip row, never card → chips → card → chips. B2 (owner): the lead panel keeps
 * its own row, inside its frame (in the bar, beside Full view); at bp-drawer and below, where the bar has no room, under it. Both stay panels (ids, order,
 * deep links, open, takeover): only the closed card and the chip rows are drawn differently.
 */
/**
 * The action row (§7.8): "copy link" and "ask about this" (the engine's panel-acts.ts finds its panel by `closest`).
 * `in`: inside the bar, beside Full view (B2: a footed lead panel, above bp-drawer); `out`: its under-frame twin, shown only
 * at bp-drawer and below. Exactly one of the two shows at any width.
 */
function Acts({ cls }: { cls?: 'in' | 'out' }) {
  return (
    <div className={`acts js-only${cls ? ` ${cls}` : ''}`}>
      <button type="button" data-act="copy" suppressHydrationWarning>
        <span className="a-idle">{panelActs.copy}</span>
        <span className="a-done">{panelActs.copied}</span>
      </button>
      <button type="button" data-act="ask">
        {panelActs.ask}
      </button>
    </div>
  );
}

const FOOT: ReadonlySet<ArtId> = new Set<ArtId>(['board', 'worklog']);
const FOOTED: ReadonlySet<ArtId> = new Set<ArtId>(['spark', 'forge']);

/**
 * The board card's four tilted stills (the mockup's `.minis`, ART.board, chat-mockup.html:848): the handoff scene still,
 * the crewmate poster, the spark scene still and Resume Forge's face (its scoring run). Decorative: the card's text names it.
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
 * its flow diagram is one `.pjt` block; with no diagram (crewmate since U111a: its replay is media), the run of text
 * blocks from the kicker. A body with no kicker renders block by block.
 */
const TEXT = new Set<PanelBlock['kind']>(['kicker', 'lede', 'bullets', 'prose']);
function groups(body: PanelBlock[]): (PanelBlock | { cls: string; blocks: PanelBlock[] })[] {
  // U110: a picture with an Experience strip after it is one column (Forge's Full view: the plate, the strip under it).
  const strip = body.findIndex((b, i) => b.kind === 'expStrip' && body[i - 1]?.kind === 'scene');
  if (strip > 0) return [...body.slice(0, strip - 1), { cls: 'pcol', blocks: body.slice(strip - 1, strip + 1) }, ...body.slice(strip + 1)];
  const start = body.findIndex((b) => b.kind === 'kicker');
  let end = body.findIndex((b) => b.kind === 'drawing');
  if (end < 0 && start >= 0) for (end = start; end + 1 < body.length && TEXT.has(body[end + 1].kind); end++);
  if (end < 0 || start < 0 || start > end) return body;
  return [...body.slice(0, start), { cls: 'pjt', blocks: body.slice(start, end + 1) }, ...body.slice(end + 1)];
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
      className={`art panel p-${art}${FOOT.has(art) ? ' foot' : ''}`}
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
            {art === 'board' ? <Minis /> : FOOT.has(art) ? null : <Thumb m={p.card.media} txt={txt} />}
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
            {FOOT.has(art) ? (
              <svg className="go" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            ) : null}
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
                  {FOOTED.has(art) ? <Acts cls="in" /> : null}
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
                    'cls' in g ? (
                      <div className={g.cls} key={k}>
                        {g.blocks.map((b, j) => (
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
      {/* B2 (owner): a footed lead panel keeps its row too, under its frame only at bp-drawer and below (its bar has no room
          there); above it the row sits in the bar (globals.css .acts.out). */}
      <Acts cls={FOOTED.has(art) ? 'out' : undefined} />
    </section>
  );
}
