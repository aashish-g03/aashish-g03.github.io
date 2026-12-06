import type { ConvItem, SectionId } from '@/content/types';
import { AgentGlyph } from '../glyphs';
import { Words } from '../text/Words';
import { AgentLine } from './AgentLine';
import { AwardCards } from './AwardCards';
import { Panel } from './Panel';
import { Rows } from './Rows';

function Item({ it, sec, first }: { it: ConvItem; sec: SectionId; first: boolean }) {
  switch (it.kind) {
    case 'rule':
      // The intro draws no rule (the mockup's log starts with the bare heading, which takes data-rule instead).
      return sec === 'intro' ? null : <div className="secrule" data-rule="" aria-hidden="true" />;
    case 'question':
      return (
        <div className="msg you" data-u="q" suppressHydrationWarning>
          <p>
            <Words text={[it.text]} />
          </p>
        </div>
      );
    case 'agent':
      return <AgentLine agent={it.agent} read={it.read} />;
    case 'bare':
      // A bare heading (mockup .sech.bare): the eyebrow alone. A head unit with no words: it fades in as it plays. It
      // carries data-rule, so the layout model's ruleTop for the intro is where its zero-height rule used to be.
      return (
        <header className="sech bare" data-u="h" data-rule="" suppressHydrationWarning>
          <span className="eb">
            <AgentGlyph agent={it.agent} />
            {it.agent}
          </span>
        </header>
      );
    case 'heading':
      return (
        <div className="sech" data-u="h" suppressHydrationWarning>
          <div className="hr">
            <h2>
              <Words text={[it.text]} />
            </h2>
            <span className="sub">{it.sub}</span>
          </div>
        </div>
      );
    case 'prose': {
      const cls = `msg tw${it.lead ? ' lead' : ''}`;
      const intro = first && sec === 'intro' ? { id: 'intro-first', tabIndex: -1 } : {};
      if (!it.phoneText)
        return (
          <div className={cls} data-u="p" suppressHydrationWarning {...intro}>
            <p>
              <Words text={it.text} />
            </p>
          </div>
        );
      return (
        <>
          <div className={`${cls} ge-list`} data-u="p" suppressHydrationWarning {...intro}>
            <p>
              <Words text={it.text} />
            </p>
          </div>
          <div className={`${cls} lt-list`} data-u="p" suppressHydrationWarning>
            <p>
              <Words text={it.phoneText} />
            </p>
          </div>
        </>
      );
    }
    case 'panel':
      return <Panel art={it.art} />;
    case 'rows':
      return <Rows rows={it.rows} />;
    case 'awards':
      return <AwardCards />;
    case 'linkRow':
      return (
        <div className="msg more" data-u="p" suppressHydrationWarning>
          <p>
            <a href={it.href}>{it.text} ›</a>
          </p>
        </div>
      );
  }
}

/** One Home section: its rule, question, agent line, heading and answer, in CONVS.home order (§4.5, §9.6). */
export function Section({ sec, items }: { sec: SectionId; items: ConvItem[] }) {
  const firstProse = items.findIndex((i) => i.kind === 'prose');
  return (
    <section data-sec={sec} id={sec} suppressHydrationWarning aria-label={sec === 'intro' ? 'Intro' : undefined}>
      {items.map((it, k) => (
        <Item key={k} it={it} sec={sec} first={k === firstProse} />
      ))}
    </section>
  );
}
