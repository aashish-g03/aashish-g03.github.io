import { pageMeta, pageOgImage } from '@/app/meta';
import { Chrome } from '@/components/chrome/Chrome';
import { ExpGrid } from '@/components/experience/ExpGrid';
import { AnswerTemplates } from '@/components/home/AnswerTemplates';
import { Rich } from '@/components/text/Rich';
import { JsonLd } from '@/components/JsonLd';
import { experiencePage } from '@/content/experience';
import { pageCopy, personPageLd } from '@/content/seo';

export const metadata = pageMeta(
  '/experience/',
  pageCopy.experience.title,
  pageCopy.experience.description,
  pageOgImage('experience', pageCopy.experience.title),
);

export default function Experience() {
  return (
    <Chrome route="experience">
      <main id="content" tabIndex={-1} className="exp-main">
        <div data-lead-slot="" data-testid="lead-slot" />
        <div className="exp-head">
          <div className="exp-hl">
            <h1>Experience</h1>
            <span className="exp-cue-w">{experiencePage.meta}</span>
            <span className="exp-cue-n">{experiencePage.metaPhone}</span>
          </div>
          <p className="exp-line">
            <Rich text={experiencePage.line} />
          </p>
        </div>
        <ExpGrid />
        <AnswerTemplates lead />
        <JsonLd data={personPageLd} />
      </main>
    </Chrome>
  );
}
