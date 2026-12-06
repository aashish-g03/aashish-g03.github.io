import { pageMeta } from '@/app/meta';
import { ProjectsPage } from '@/components/projects/ProjectsPage';

export const metadata = pageMeta(
  '/projects/',
  'Projects',
  'Four projects by Aashish Gupta: Handoff Graph, crewmate, spark-lakehouse-etl and Resume Forge, side by side.',
);

export default function Projects() {
  return <ProjectsPage />;
}
