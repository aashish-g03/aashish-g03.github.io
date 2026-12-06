import { llmsTxt } from '@/content/seo';

export const dynamic = 'force-static';

/** /llms.txt (owner-approved SEO, Dec 6): the site for agents, as Markdown (src/content/seo.ts). */
export function GET() {
  return new Response(llmsTxt(), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
}
