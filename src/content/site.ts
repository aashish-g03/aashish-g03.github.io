import { ART_SECTION, ARTS, SLUGS } from './ids';
import type { SectionId } from './types';
import { about } from './about';
import { awards } from './awards';
import { contactUnit, email, emailjs } from './contact-unit';
import { experience } from './experience';
import { projectBySlug } from './work';
import { posts } from './writing';

const name = 'Aashish Gupta';
const role = 'SDE II at Leena AI · I build agent systems and prove they work';
const links = {
  github: 'https://github.com/aashish-g03',
  linkedin: 'https://www.linkedin.com/in/aashish03',
  devto: 'https://dev.to/aashish_g',
} as const;

/** Before Leena's company, from its Experience item. */
const digisigns = experience.find((e) => e.id === 'digisigns')!.title;

/** The Awards row's line, shared by the index and the hero's proof drum. */
const awardsSub = 'HackerRank · AWS · Leena';

/** crewmate's released version, from its project status ("Public repo · v1.1.0"). */
const crewmateVersion = projectBySlug('crewmate').status.match(/v\d+(?:\.\d+)+/)![0];

const homePanels = ARTS.filter((a) => ART_SECTION[a] === 'projects').length;

export const site = {
  name,
  url: 'https://www.aashishgupta.tech',
  email,
  links,
  /** Home's <title> and OG/Twitter title: short for search results (owner, Dec 6; Bing flagged the 80-char one). The hero keeps the full role line. */
  homeTitle: `${name} · SDE II at Leena AI · Agent systems`,
  description: 'Aashish Gupta builds AI agents and proves they work: in production at Leena AI and in his own open projects.',

  /** The first screen (§7.1). */
  hero: {
    name,
    role,
    proof: 'Agents in production: orchestration, tool access over MCP and A2A, and the evals that keep them honest.',
    links: [
      { text: 'GitHub', href: links.github },
      { text: 'LinkedIn', href: links.linkedin },
      { text: email, href: `mailto:${email}` },
    ],
    linksLabel: 'Elsewhere',
    jumps: [
      { text: 'Projects', href: '#projects' },
      { text: 'Experience', href: '#experience' },
      { text: 'Contact', href: '#contact' },
    ],
    jumpsLabel: 'Jump to',
    /**
     * The proof drum under the hero sentence (§7.1, wow-hero): one line rolls through these once, then rests on the first.
     * The first is the static, server-rendered line. Each is a strong lead and its mono rest; read as one sentence,
     * lead then rest. Every fact restates the site: Handoff Graph's figures, Forge in Experience (its stack line
     * "A2A · MCP"), crewmate's status, the Awards row.
     */
    proofs: [
      { lead: '18.4% → 74.3%', rest: 'routing accuracy on 1,133 held-out issues · handoff-graph' },
      { lead: 'A2A · MCP', rest: 'the agent-to-agent layer and MCP tools behind Forge · Leena AI' },
      { lead: `crewmate ${crewmateVersion}`, rest: 'a Claude Code plugin that hands tasks to Codex and Gemini' },
      { lead: 'Awards', rest: awardsSub },
    ],
    proofsLabel: 'Proof',
    cue: 'scroll',
  },

  /**
   * The index (§4.6; SECS, chat-mockup.html:1910). `bar` is the bar label's section label (§7.7, owner 15:10), derived
   * from the data; the engine reads it from the index links' `data-bar`.
   */
  nav: [
    { id: 'intro', label: 'Intro', sub: 'agent systems, proved', bar: 'Intro' },
    // TODO(owner): Q8 derived labels
    { id: 'projects', label: 'Projects', sub: `${SLUGS.length} projects · ${homePanels} panels`, bar: `Projects · ${SLUGS.length}` },
    { id: 'experience', label: 'Experience', sub: 'Leena AI · Jan 2024 → now', bar: `Experience · ${experience[0].org}` },
    { id: 'awards', label: 'Awards', sub: awardsSub, bar: `Awards · ${awards.length}` },
    { id: 'before', label: 'Before Leena', sub: 'Digisigns · 2023', bar: `Before Leena · ${digisigns}` },
    // TODO(owner): Q8 derived labels
    { id: 'writing', label: 'Writing', sub: `${posts.length} posts on dev.to`, bar: `Writing · ${posts.length} posts` },
    { id: 'about', label: 'About', sub: 'Delhi NCR · DTU', bar: 'About' },
    { id: 'contact', label: 'Contact', sub: 'a message form, below', bar: 'Contact' },
  ] satisfies { id: SectionId; label: string; sub: string; bar: string }[],

  /** About's paragraph: `about.ts`. */
  about,

  /** The composer (§7.6.3, §7.6.6): `contact-unit.ts`. */
  contactUnit,

  gaId: 'G-TEC5KTT70E',
  // The share image of every route but the project pages and /experience/, which have their own (SEO T12, `pageOgImage`).
  ogImage: { url: '/og.jpg', width: 1200, height: 630, alt: `${name} · ${role}` },
  emailjs,
} as const;
