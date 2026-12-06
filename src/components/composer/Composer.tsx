import { panels } from '@/content/conversation';
import { ARTS } from '@/content/ids';
import { panelActs, stripTiles } from '@/content/panel-acts';
import { site } from '@/content/site';
import type { ArtId } from '@/content/types';
import type { ChromeRoute } from '../chrome/IndexList';
import { Img } from '../media/Img';
import { Scene } from '../scenes/Scene';
import { isOwnScene, OwnStill } from '../scenes/OwnScene';

const cu = site.contactUnit;

/** One filmstrip tile (§7.7): its still (after the LCP), the scene's finished frame, or a one-word ink tile. */
function Tile({ art, w }: { art: ArtId; w: string }) {
  const t = stripTiles[art];
  if ('img' in t) return <Img src={t.img} alt="" load="deferred" sizes={w} two={!t.one} />;
  if ('scene' in t) return isOwnScene(t.scene) ? <OwnStill id={t.scene} /> : <Scene id={t.scene} still />;
  return <span className="tx">{t.word}</span>;
}

/**
 * The filmstrip (§7.7), Home only: a rail of one thumbnail button per panel, in Home order, with a playhead and the
 * label at the rail's end; above it, the hover preview with every panel's tile rendered (the strip module marks the one
 * shown, `data-shown`, as the TOPIC header does: the engine writes no node, §9.2). The strip module shows it (≥ bp-list,
 * in PLATE, while an artifact is on screen) and places the playhead; CSS keeps it out of the layout (absolute, above A).
 */
function Strip() {
  return (
    <div className="strip" data-testid="strip" suppressHydrationWarning>
      <div className="rail">
        {ARTS.map((art) => (
          <button
            key={art}
            type="button"
            className="th"
            data-testid={`strip-th-${art}`}
            data-strip-art={art}
            aria-label={panelActs.jump(panels[art].name)}
            suppressHydrationWarning
          >
            <Tile art={art} w="45px" />
          </button>
        ))}
        <span className="ph" aria-hidden="true" suppressHydrationWarning />
      </div>
      {/* The label at the rail's end in PLATE (§7.7): the strip module's text; not a live region (§3.3). */}
      <span className="sl" aria-hidden="true">
        <span data-testid="strip-label" suppressHydrationWarning />
      </span>
      <div className="pvw" data-testid="strip-preview" aria-hidden="true" suppressHydrationWarning>
        {ARTS.map((art) => (
          <div key={art} className="pvi" data-strip-art={art} suppressHydrationWarning>
            <div className="pi">
              <Tile art={art} w="142px" />
            </div>
            <span className="n">{panels[art].name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The composer (§7.6): one tree for BAR, PLATE and FORM, ported from the mockup's #composer (spike-plate.html's metal).
 * Static markup only: the engine's machine (Task 28) sets data-state and the morph values; it is JS only, and without
 * JS a plain mailto link stands in (§3.5). Never a <form>: the FORM fields sit in a labelled group.
 */
export function Composer({ route }: { route: ChromeRoute }) {
  const state = route === 'contact' ? 'form' : 'bar';
  return (
    <>
      {/* The page's polite region (engine `announce`): outside the composer root, so FORM (which hides the trace) and the
          hero's hide never take it out of the accessibility tree. Written by the engine only after hydration. */}
      <div className="sr-only" data-testid="announce" aria-live="polite" suppressHydrationWarning />
      <div className="composer js-only" data-testid="composer" data-state={state} data-route={route} suppressHydrationWarning>
        {route === 'home' ? <Strip /> : null}
        <div className="mc">
          <div className="m" data-testid="plate-anchor">
            <span className="screw s1" aria-hidden="true" />
            <span className="screw s2" aria-hidden="true" />
            <span className="screw s3" aria-hidden="true" />
            <span className="screw s4" aria-hidden="true" />
            <div className="panes">
              <div className="scr">
                <div className="ask">
                  <div className="qrow">
                    <b aria-hidden="true">›</b>
                    <input
                      data-testid="ask-field"
                      aria-label={cu.aria.field}
                      placeholder={cu.placeholder.first}
                      maxLength={160}
                      enterKeyHint="send"
                      autoComplete="off"
                      suppressHydrationWarning
                    />
                    {/* The beat overlay line (§7.6.2): engine-owned; its text is the beat's, never React's. */}
                    <div className="beat-line" data-testid="beat-line" aria-hidden="true" suppressHydrationWarning />
                  </div>
                  <button type="button" className="wm" data-act="write">
                    {cu.writeMessage}
                  </button>
                </div>
                {/* The starters as keys (ask bar A): shown by the engine's data-keys on the root, in PLATE with the
                    field empty (or holding one of them, pressed). A press fills the field and arms the knob; it asks nothing. */}
                <div className="stk">
                  {cu.starters.map((q, i) => (
                    <button key={q} type="button" className="sk" data-starter={i} aria-pressed="false" suppressHydrationWarning>
                      {q}
                    </button>
                  ))}
                </div>
                <div id="trace" className="trace" data-testid="trace" aria-live="polite" suppressHydrationWarning />
                {/* EMAIL's hint (ask bar A): painted over the trace while the key is hovered or keyboard-focused (the
                    engine's data-hint on the root). Not the live trace: the key's own name says it to a screen reader. */}
                <span className="hint" data-testid="trace-hint" aria-hidden="true">
                  {cu.aria.email}
                </span>
                <div className="cf" role="group" aria-label={cu.aria.formGroup}>
                  <div className="hd">
                    {/* Every topic is rendered; the engine's data-topic on the root picks the one that shows (TOPIC). */}
                    <span className="tp" data-topic-header="">
                      about ·{' '}
                      {cu.topics.map((t, i) => (
                        <b key={t} data-t={i}>
                          {t}
                        </b>
                      ))}
                    </span>
                    {/* The wide FORM's topics as keys (ask bar A): a press picks the topic, as TOPIC does. "about" is not
                        painted (with it the three keys don't fit one row, batch F item 5): it names the row's group for a
                        screen reader, and is not read again as text (bffix item 5). */}
                    <span className="tpk" role="group" aria-labelledby="tpk-ab">
                      <span className="ab" id="tpk-ab" aria-hidden="true">
                        about
                      </span>
                      {cu.topics.map((t, i) => (
                        <button
                          key={t}
                          type="button"
                          className="sk tk"
                          data-topic-key={i}
                          aria-pressed={i === 0 ? 'true' : 'false'}
                          suppressHydrationWarning
                        >
                          {t}
                        </button>
                      ))}
                    </span>
                  </div>
                  <div className="two">
                    <span className="fl">
                      <label className="fh" htmlFor="form-name">
                        Name
                      </label>
                      <input
                        id="form-name"
                        data-testid="form-name"
                        aria-label="Name"
                        placeholder="Name"
                        autoComplete="name"
                        suppressHydrationWarning
                      />
                    </span>
                    <span className="fl">
                      <label className="fh" htmlFor="form-email">
                        Email
                      </label>
                      <input
                        id="form-email"
                        data-testid="form-email"
                        type="email"
                        aria-label="Email"
                        placeholder="Email"
                        autoComplete="email"
                        suppressHydrationWarning
                      />
                    </span>
                    {/* PB6 U62: the inline reason wraps under the Email field (in the topic line, nowrap, it slid the form). */}
                    <p className="cerr" role="alert" suppressHydrationWarning />
                  </div>
                  <span className="fl">
                    <label className="fh" htmlFor="form-message">
                      Message
                    </label>
                    <textarea
                      id="form-message"
                      data-testid="form-message"
                      aria-label="Message"
                      placeholder="Message"
                      rows={3}
                      suppressHydrationWarning
                    />
                  </span>
                </div>
              </div>
              {/* The section's name as a readout on the case, between the screen and the metal, in BAR (§7.7; ask bar A). */}
              <span className="slbl" aria-hidden="true">
                <span data-testid="bar-label" suppressHydrationWarning />
              </span>
              <div className="metal">
                <div className="field">
                  <span className="well">
                    <button
                      type="button"
                      className="knob"
                      data-testid="knob"
                      aria-label={state === 'form' ? cu.aria.send : cu.aria.ask}
                      suppressHydrationWarning
                    >
                      <span className="dash" aria-hidden="true" />
                      <span className="kl kl-a" aria-hidden="true">
                        {cu.legends.ask}
                      </span>
                      <span className="kl kl-s" aria-hidden="true">
                        {cu.legends.send}
                      </span>
                    </button>
                  </span>
                  {/* The engraving under the knob on the wide PLATE and FORM (ask bar A); the bezel's copy below elsewhere. */}
                  <span className="eng eng-m" aria-hidden="true" data-text={cu.engraving} />
                </div>
                {/* The left key is SUGGEST in BAR and PLATE, TOPIC in FORM: both legends are rendered, CSS shows one. */}
                <button
                  type="button"
                  className="key t"
                  data-testid="key-left"
                  aria-label={state === 'form' ? cu.aria.topic(cu.topics[0]) : cu.aria.suggest}
                  suppressHydrationWarning
                >
                  <i aria-hidden="true" />
                  <span className="kt kt-s">{cu.legends.suggest}</span>
                  <span className="kt kt-t">{cu.legends.topic}</span>
                </button>
                <button type="button" className="key c" data-testid="key-email" aria-label={cu.aria.email} suppressHydrationWarning>
                  <i aria-hidden="true" />
                  {/* Both legends are React's; the engine's data-copy on the root shows COPIED for 1.5 s (owner, EMAIL feedback). */}
                  <span className="ktw">
                    <span className="kt kt-e">{cu.legends.email}</span>
                    <span className="kt kt-c" aria-hidden="true">
                      {cu.legends.copied}
                    </span>
                  </span>
                </button>
              </div>
            </div>
            <div className="bzl">
              {/* An engraved marking (§6.2): generated content, so it is paint, not text in the tree. */}
              <span className="eng" aria-hidden="true" data-text={cu.engraving} />
            </div>
            <button
              type="button"
              className="minb"
              data-testid="minimise"
              aria-label={state === 'form' ? cu.aria.closeForm : cu.aria.minimise}
              aria-expanded={state !== 'bar'}
              suppressHydrationWarning
            >
              <span className="f">{cu.aria.closeForm}</span>
            </button>
          </div>
        </div>
      </div>
      <p className="nojs-only nojs-mail">
        <a href={`mailto:${site.email}`} data-testid="composer-mailto">
          {site.email}
        </a>
      </p>
    </>
  );
}
