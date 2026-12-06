import { pageMeta } from '@/app/meta';
import { Chrome } from '@/components/chrome/Chrome';
import { AnswerTemplates } from '@/components/home/AnswerTemplates';
import { Hero } from '@/components/home/Hero';
import { Transcript } from '@/components/home/Transcript';
import { JsonLd } from '@/components/JsonLd';
import { profilePageLd } from '@/content/seo';
import { site } from '@/content/site';
import { LEGACY_SCRIPT } from '@/lib/redirect';

export const metadata = pageMeta('/', { absolute: site.homeTitle }, site.description);

export default function Home() {
  return (
    <Chrome route="home">
      {/* Outside main: its links come between the skip link and main in the Tab order (§3.3). */}
      <Hero />
      <main id="content" tabIndex={-1}>
        <script dangerouslySetInnerHTML={{ __html: LEGACY_SCRIPT }} />
        {/* The first screen's room: 100svh on a static page, heroEnd + 64 px (+40 on phones) during the hand-off (§7.2). */}
        <div className="hero-spacer" aria-hidden="true" />
        <Transcript />
        <AnswerTemplates lead />
        <JsonLd data={profilePageLd} />
      </main>
    </Chrome>
  );
}
