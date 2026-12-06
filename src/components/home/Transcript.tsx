import { Fragment } from 'react';
import { home } from '@/content/conversation';
import type { ConvItem, SectionId } from '@/content/types';
import { Section } from './Section';

/** CONVS.home split at its section rules. */
const sections = home.reduce<{ sec: SectionId; items: ConvItem[] }[]>((out, it) => {
  if (it.kind === 'rule') out.push({ sec: it.sec, items: [it] });
  else out[out.length - 1].items.push(it);
  return out;
}, []);

/**
 * The Home transcript, rendered written (§3.5, §9.2): each section, then its empty ask slot as the next sibling, where
 * a typed question's answer lands. The About pad after it is 0 in the export; the layout model sizes it (§4.5).
 */
export function Transcript() {
  return (
    <>
      <div className="col" data-testid="transcript" suppressHydrationWarning>
        {sections.map((s) => (
          <Fragment key={s.sec}>
            <Section sec={s.sec} items={s.items} />
            <div data-ask-slot="" data-after={s.sec} data-testid={`ask-slot-${s.sec}`} />
          </Fragment>
        ))}
      </div>
      <div data-about-pad="" aria-hidden="true" style={{ height: 0 }} suppressHydrationWarning />
    </>
  );
}
