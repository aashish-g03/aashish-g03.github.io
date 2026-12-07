// What search engines and agents read besides the pages' text (owner-approved SEO, Dec 6): each page's meta title and
// description, the JSON-LD and /llms.txt. Existing facts and one-liners only: no email, no phone. The content backstop
// reads every string here.
import { SLUGS } from './ids';
import { site } from './site';
import type { ProjectDetail, ProjectSlug } from './types';
import { projects } from './work';

/** The meta title (Next appends " · Aashish Gupta" off Home) and description of each written page. */
export const pageCopy = {
  projects: {
    title: 'Projects',
    description: 'Four projects by Aashish Gupta: Handoff Graph, crewmate, spark-lakehouse-etl and Resume Forge, side by side.',
  },
  experience: {
    title: 'Experience',
    description:
      "Aashish Gupta's work at Leena AI since January 2024, from Forge's agent-to-agent layer to evals, and Digisigns before it.",
  },
  contact: {
    title: 'Contact',
    description: 'Write to Aashish Gupta about building agents. The message form delivers to his inbox.',
  },
} as const;

/**
 * Each project page's kind, between its name and his in the <title> (owner, Dec 6): existing tagline and stack words only,
 * the whole title ≤ 60 chars.
 */
export const projectKind: Record<ProjectSlug, string> = {
  'handoff-graph': 'FalkorDB issue router',
  crewmate: 'Claude Code plugin',
  'spark-lakehouse-etl': 'PySpark pipeline',
  'resume-forge': 'resume vs job description',
};

const PERSON_ID = `${site.url}/#person`;

/**
 * What he works on (SEO T4, owner pick Dec 7): terms the site already uses, verbatim. "AI agents" is from
 * `site.description`; MCP, FalkorDB from Handoff Graph's stack; PySpark from spark-lakehouse-etl's; A2A from Forge's;
 * LLM-as-judge from the evals item's (experience.ts).
 */
export const knowsAbout = ['AI agents', 'MCP', 'A2A', 'LLM-as-judge', 'FalkorDB', 'PySpark'];

/** The Person (every page): his public title, employer, school, city and profiles. No image yet (owner's call). */
export const personLd = {
  '@type': 'Person',
  '@id': PERSON_ID,
  name: site.name,
  url: `${site.url}/`,
  description: site.description,
  jobTitle: 'Software Development Engineer II',
  knowsAbout,
  worksFor: { '@type': 'Organization', name: 'Leena AI', url: 'https://leena.ai/' },
  alumniOf: { '@type': 'CollegeOrUniversity', name: 'Delhi Technological University', url: 'https://dtu.ac.in/' },
  address: { '@type': 'PostalAddress', addressLocality: 'Delhi NCR', addressCountry: 'IN' },
  sameAs: [site.links.github, site.links.linkedin, site.links.devto],
};

const ctx = <T extends object>(o: T) => ({ '@context': 'https://schema.org', ...o });

/** Home: a profile page about him. */
export const profilePageLd = ctx({
  '@type': 'ProfilePage',
  url: `${site.url}/`,
  name: site.homeTitle,
  description: site.description,
  mainEntity: personLd,
});

/** Every page but Home and the project pages: the Person on its own. */
export const personPageLd = ctx(personLd);

/** The project's public repo, if it has one (its link, or a Repo link in its Artefacts). */
function repoOf(p: ProjectDetail): string | undefined {
  const hrefs = [p.link?.href, ...Array.from(JSON.stringify(p).matchAll(/"href":"(https:\/\/github\.com\/[^"]+)"/g), (m) => m[1])];
  return hrefs.find((h): h is string => !!h && /^https:\/\/github\.com\/aashish-g03\/[^/]+$/.test(h));
}

/** A project page: its code (SoftwareSourceCode) where the repo is public, else a CreativeWork. */
export function projectLd(p: ProjectDetail) {
  const repo = repoOf(p);
  return ctx({
    '@type': repo ? 'SoftwareSourceCode' : 'CreativeWork',
    name: p.title,
    description: p.sum,
    url: `${site.url}/projects/${p.slug}/`,
    ...(repo ? { codeRepository: repo } : {}),
    keywords: p.stack.split(' · ').join(', '),
    creativeWorkStatus: p.status,
    author: { '@id': PERSON_ID, '@type': 'Person', name: site.name, url: `${site.url}/` },
  });
}

/** /llms.txt (llmstxt.org): Markdown, an H1, a summary blockquote, then sections of links with their one-liners. */
export function llmsTxt(): string {
  const u = site.url;
  const bySlug = new Map(projects.map((p) => [p.slug, p]));
  return [
    `# ${site.name}`,
    '',
    `> ${site.description}`,
    '',
    `${site.hero.role}.`,
    '',
    '## Pages',
    '',
    `- [Home](${u}/): ${site.hero.proof}`,
    `- [${pageCopy.projects.title}](${u}/projects/): ${pageCopy.projects.description}`,
    `- [${pageCopy.experience.title}](${u}/experience/): ${pageCopy.experience.description}`,
    `- [${pageCopy.contact.title}](${u}/contact/): ${pageCopy.contact.description}`,
    '',
    '## Projects',
    '',
    ...SLUGS.map((s) => bySlug.get(s)!).map((p) => `- [${p.title}](${u}/projects/${p.slug}/): ${p.sum} (${p.stack}; ${p.status})`),
    '',
    '## Elsewhere',
    '',
    `- [GitHub](${site.links.github})`,
    `- [LinkedIn](${site.links.linkedin})`,
    `- [dev.to](${site.links.devto})`,
    '',
  ].join('\n');
}
