import { Chrome } from '../chrome/Chrome';
import { AnswerTemplates } from '../home/AnswerTemplates';
import type { ProjectSlug } from '@/content/types';
import { Board } from './Board';

/**
 * `/projects/` and each `/projects/<slug>/` (§4.1, §3.5): the lead slot, the line, the board panel; on a slug page the
 * board renders that detail open (a layer with JS, in the page without) and a plain link back to `/projects/`.
 */
export function ProjectsPage({ open }: { open?: ProjectSlug }) {
  return (
    <Chrome route={open ? 'detail' : 'projects'}>
      <main id="content" tabIndex={-1}>
        <div className="col">
          <div data-lead-slot="" data-testid="lead-slot" />
          {/* On a project's page its name is the <h1> (the detail's title, SEO T5a); "Projects" is the page's label there. */}
          {open ? <p className="page-h">Projects</p> : <h1 className="page-h">Projects</h1>}
          <p className="page-line">These are the four I&apos;d show you.</p>
          <Board
            where={open ? 'slug' : 'projects'}
            slug={open}
            bar={
              <div className="bar">
                <b>Projects</b>
                <span className="ge-list"> · drag a card into the scanner, or press it</span>
                <span className="lt-list"> · tap one to read it</span>
              </div>
            }
          />
          {open ? (
            <p className="page-back">
              <a href="/projects/">Back to the projects</a>
            </p>
          ) : null}
        </div>
        <AnswerTemplates lead />
      </main>
    </Chrome>
  );
}
