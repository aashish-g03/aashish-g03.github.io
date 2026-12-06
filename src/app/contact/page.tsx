import { pageMeta } from '@/app/meta';
import { Chrome } from '@/components/chrome/Chrome';
import { Rich } from '@/components/text/Rich';
import { WRITE_DIRECTLY } from '@/content/conversation';
import { JsonLd } from '@/components/JsonLd';
import { pageCopy, personPageLd } from '@/content/seo';
import { site } from '@/content/site';

export const metadata = pageMeta('/contact/', pageCopy.contact.title, pageCopy.contact.description);

/** /contact/ (§4.1, §7.6.6): its own line, then the composer in FORM from load. */
export default function Contact() {
  return (
    <Chrome route="contact">
      <main id="content" tabIndex={-1}>
        <div className="col">
          <h1 className="page-h">Get in touch</h1>
          {/* proposed (§7.6.6) */}
          <p className="page-line js-only">{site.contactUnit.pageLine}</p>
          {/* uiux U70 (owner): Home's direct-email line, the same copy; the no-JS line already names the address. */}
          <p className="page-line js-only" data-testid="contact-direct">
            <Rich text={WRITE_DIRECTLY} />
          </p>
          <p className="page-line nojs-only">{site.contactUnit.pageLineNoJs}</p>
        </div>
        <JsonLd data={personPageLd} />
      </main>
    </Chrome>
  );
}
