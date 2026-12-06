import { awards } from '@/content/awards';
import { plain } from '@/content/text';
import { Img, imgSources } from '../media/Img';

/** The phone layout's query (the 128 px thumbnail column, §5.1). */
const PHONE = '(max-width: 860px)';
/** A phone crop's srcset at the 128 px column (a <source> takes no src: its file is in the srcset). */
const phoneSet = (src: string) => {
  const s = imgSources(src, true, '128px');
  return { srcSet: s.srcSet ?? src, sizes: s.sizes };
};
import { Rich } from '../text/Rich';

/** The three award cards, newest first (§7.10): each at its own height, tops aligned (owner, 2026-12-05). */
export function AwardCards() {
  return (
    <div className="awards" data-u="card" suppressHydrationWarning>
      {awards.map((a) => {
        const [first, ...rest] = a.line;
        const figure = typeof first === 'object' && 'em' in first;
        return (
          <article className="aw" key={a.id}>
            <div className="aw-m" data-fit={a.image.fit} data-phone-fit={a.image.phone?.fit} data-phone-crop={a.image.phone?.src ? '' : undefined}>
              {/* At most a third of the 720 px column less its two 12 px gaps; a 128 px thumbnail on phones (§5.1). A
                  phone crop of its own (A2b) is art direction: a <source> for the phone query, the card's picture else. */}
              {a.image.phone?.src ? (
                <picture>
                  <source media={PHONE} srcSet={phoneSet(a.image.phone.src).srcSet} sizes={phoneSet(a.image.phone.src).sizes} />
                  <Img src={a.image.src} alt={a.image.alt} sizes="232px" />
                </picture>
              ) : (
                <Img src={a.image.src} alt={a.image.alt} sizes="(max-width: 860px) 128px, 232px" />
              )}
            </div>
            <div className="aw-t">
              <span className="k">{a.when}</span>
              <b>{a.title}</b>
              {figure ? (
                <span className="rk" data-tile="">
                  <b data-tile-value="">{first.em}</b> <span data-tile-label="">{plain(rest)}</span>
                </span>
              ) : (
                <span className="rk">
                  <Rich text={a.line} />
                </span>
              )}
              {a.body ? (
                <p>
                  <Rich text={a.body} />
                </p>
              ) : null}
              <span className="aw-l">
                {a.links.map((l) => (
                  <a key={l.href} href={l.href} target="_blank" rel="noopener">
                    {l.text} ↗
                  </a>
                ))}
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
}
