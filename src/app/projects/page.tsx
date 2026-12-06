import { pageMeta } from '@/app/meta';
import { JsonLd } from '@/components/JsonLd';
import { ProjectsPage } from '@/components/projects/ProjectsPage';
import { pageCopy, personPageLd } from '@/content/seo';

export const metadata = pageMeta('/projects/', pageCopy.projects.title, pageCopy.projects.description);

export default function Projects() {
  return (
    <>
      <ProjectsPage />
      <JsonLd data={personPageLd} />
    </>
  );
}
