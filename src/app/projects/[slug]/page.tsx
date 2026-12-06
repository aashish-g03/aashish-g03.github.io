import { JsonLd } from '@/components/JsonLd';
import { ProjectsPage } from '@/components/projects/ProjectsPage';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageMeta } from '@/app/meta';
import { SLUGS } from '@/content/ids';
import type { ProjectSlug } from '@/content/types';
import { projectKind, projectLd } from '@/content/seo';
import { projects } from '@/content/work';

export function generateStaticParams() {
  return SLUGS.map((slug) => ({ slug }));
}

const find = (slug: string) => projects.find((p) => p.slug === (slug as ProjectSlug));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = find((await params).slug);
  return p ? pageMeta(`/projects/${p.slug}/`, `${p.title} · ${projectKind[p.slug]}`, p.sum) : {};
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const p = find((await params).slug);
  if (!p) notFound();
  return (
    <>
      <ProjectsPage open={p.slug} />
      <JsonLd data={projectLd(p)} />
    </>
  );
}
