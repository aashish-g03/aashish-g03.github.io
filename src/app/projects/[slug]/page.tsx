import { JsonLd } from '@/components/JsonLd';
import { ProjectsPage } from '@/components/projects/ProjectsPage';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { pageMeta, pageOgImage } from '@/app/meta';
import { SLUGS } from '@/content/ids';
import type { ProjectSlug } from '@/content/types';
import { projectKind, projectLd } from '@/content/seo';
import { projects } from '@/content/work';

export function generateStaticParams() {
  return SLUGS.map((slug) => ({ slug }));
}

/**
 * The projects with their own share image (SEO T12, public/og/). spark-lakehouse-etl and resume-forge share og.jpg until
 * their new visuals land (owner, Dec 9): then add them here and to scripts/make-og-pages.mjs, and re-run `npm run og:pages`.
 */
const OWN_OG: readonly ProjectSlug[] = ['handoff-graph', 'crewmate', 'spark-lakehouse-etl', 'resume-forge'];

const find = (slug: string) => projects.find((p) => p.slug === (slug as ProjectSlug));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = find((await params).slug);
  return p ? pageMeta(`/projects/${p.slug}/`, `${p.title} · ${projectKind[p.slug]}`, p.sum, OWN_OG.includes(p.slug) ? pageOgImage(p.slug, p.title) : undefined) : {};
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
