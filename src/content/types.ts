// The v3 content model (spec §8.1). The id unions come from ids.ts, so a list and its type never drift apart.
import type { ARTS, EXP_IDS, SCENE_IDS, SECTIONS, SLUGS } from './ids';

/** Inline text. A string is plain text; objects are the only inline marks. */
export type Inline =
  | string
  | { em: string } // a number or term set at weight 600 (never italic)
  | { code: string } // inline code, mono
  | { link: { text: string; href: string; ext?: boolean } }
  | { cite: { text?: string; marker: string; source: string; href: string } }; // a cited figure (optional: a bare source chip) + its source marker (§7.10)
export type RichText = Inline[];

export type AgentId = 'router' | 'projects' | 'experience' | 'writing' | 'aashish';
export type SectionId = (typeof SECTIONS)[number];
export type ArtId = (typeof ARTS)[number];
export type ProjectSlug = (typeof SLUGS)[number];
export type ExpId = (typeof EXP_IDS)[number];
export type SceneId = (typeof SCENE_IDS)[number];
export type ItemId = ProjectSlug | ExpId | 'board' | 'worklog';

export type Row = { label: string; value: RichText; href?: string; iso?: string }; // iso: the label is a date, rendered as <time>
export type LinkRef = { text: string; href: string; ext?: boolean };
export type Media =
  | { kind: 'img'; src: string; alt: string; fit?: 'cover' | 'contain'; dark?: boolean; bg?: string; caption?: RichText }
  | { kind: 'gif'; src: string; trim: string; poster: string; lastFrame: string; w?: number; h?: number; alt: string; caption?: RichText } // w×h: the last frame's intrinsic size, so its box is reserved before it loads
  | { kind: 'video'; src: string; webm?: string; poster: string; lastFrame: string; alt: string; caption?: RichText } // muted, looping, playsinline (§7.9)
  | { kind: 'scene'; scene: SceneId; illustrative: boolean; caption?: RichText };

/** One item of the Home script (CONVS.home). */
export type ConvItem =
  | { kind: 'rule'; sec: SectionId }
  | { kind: 'question'; text: string }
  | { kind: 'agent'; agent: AgentId; read?: string } // read: the item an "aashish"/"experience" line names
  | { kind: 'bare'; agent: AgentId } // a bare heading: the agent's eyebrow alone, no question or heading row (the intro)
  | { kind: 'heading'; text: string; sub: string; agent: AgentId }
  | { kind: 'prose'; text: RichText; lead?: boolean; phoneText?: RichText } // phoneText: the < bp-list variant
  | { kind: 'panel'; art: ArtId }
  | { kind: 'rows'; rows: Row[] }
  | { kind: 'awards' }
  | { kind: 'linkRow'; text: string; href: string };

/** A Home panel's body: an ordered list of blocks. */
export type PanelBlock =
  | { kind: 'kicker'; text: string; dot?: ProjectDetail['hue'] } // a mono kicker line ("Public repo · v1.1.0 · Node.js · Claude Code plugin"); dot: the project's status dot
  | { kind: 'drawing'; slug: ProjectSlug; label: string } // the project's flow diagram (mockup pjBody .dfig), labelled for the tree
  | { kind: 'lede'; text: string } // the panel's one-line lede, set as its h3
  | { kind: 'fig'; value: string; label: string }
  | { kind: 'compare'; heading: string; rows: { label: string; from: string; to: string; fromPct: number; toPct: number }[] }
  | { kind: 'bullets'; items: RichText[] }
  | { kind: 'prose'; text: RichText }
  | { kind: 'shot'; media: Extract<Media, { kind: 'img' }> }
  | { kind: 'gif'; media: Extract<Media, { kind: 'gif' }> }
  | { kind: 'video'; media: Extract<Media, { kind: 'video' }> }
  | { kind: 'scene'; media: Extract<Media, { kind: 'scene' }> }
  | { kind: 'metricTiles'; groups: { title: string; tiles: { value: string; label: string }[] }[] }
  | { kind: 'sceneTiles'; tiles: { scene: SceneId; title: string; line: string; stack: string }[] }
  | { kind: 'board' }
  | { kind: 'links'; links: LinkRef[] }
  // An Experience item's own parts, read from experience.ts (never copied): its strip from slide `from` (U110), and its
  // "What I worked on" list, stack line and the links named in `links` (by their text).
  | { kind: 'expStrip'; exp: ExpId; from: number }
  | { kind: 'expFacts'; exp: ExpId; links: string[] };
export type Panel = {
  id: ArtId;
  name: string;
  tier: 'A' | 'B';
  card: { kicker: string; line: string; phoneLine?: string; media?: Media; tile?: string }; // phoneLine: the < bp-list variant
  bar: { title: string; instruction?: string; phoneInstruction?: string };
  body: PanelBlock[];
};

export type Pill = { text: string; filled?: boolean };
export type DeepSection = { title: string; body: (PanelBlock | { kind: 'er'; text: string; label: string })[] };

export type ProjectDetail = {
  slug: ProjectSlug;
  title: string;
  tier: 'A' | 'B';
  hue: 'teal' | 'mint' | 'sun' | 'pink';
  one: string;
  stack: string;
  status: string;
  how: RichText[];
  sum: string;
  pills: Pill[];
  link: LinkRef | null;
  slides: Media[];
  figs: { value: string; label: string }[];
  stages?: boolean;
  /** A real test run shown as text in place of media (Resume Forge, update 8 §2). */
  test?: ProjectTest;
  deep: DeepSection[];
};

/** A real test, as text: its source lines, the values the code printed, and the runner's pass line. */
export type ProjectTest = { source: string; code: string[]; printed: string; values: { label: string; value: string }[]; pass: string[] };

export type ExperienceItem = {
  id: ExpId;
  title: string;
  org: string;
  tag?: string;
  area?: string;
  roleLine: string; // the reading frame's role and dates line (§7.14)
  body: RichText;
  stack?: string;
  /** A slide's caption: its source link, or a plain line for a diagram (no "Diagram:" prefix, owner ruling 2026-12-03). */
  slides: (Media & { cap?: LinkRef | string })[];
  figs?: { value: string; label: string }[];
  stages?: boolean;
  pills?: Pill[];
  /**
   * "What I worked on" (owner's pick, Dec 10): one row per piece of work, its right side only the fact the item already ties
   * to it (`fact`, a string the item's own media shows; or `fig`, the index of one of its figures, moved onto the row, so
   * its tile is not shown).
   */
  worked?: { what: string; fact?: string; fig?: number }[];
  /** The deep section the "What I worked on" list was built from: not shown (the list carries it). */
  workedFrom?: string;
  context?: { title: string; body: RichText; source: LinkRef }[]; // Leena product context, always with its docs link
  links: (LinkRef & { kind: string })[];
  deep: DeepSection[];
  aliases?: string[]; // '#mcp' → forge
};

export type Award = {
  id: string;
  title: string;
  when: string;
  /** `contain`: the whole picture shows in the card's frame, on its black ground (a certificate that must not be cut). */
  /** `phone`: the picture phones show in the 128 px column (≤ 860 px), its own crop and fit (A2b); the alt holds for both. */
  image: { src: string; alt: string; fit?: 'contain'; phone?: { src?: string; fit?: 'contain' } };
  line: RichText;
  body?: RichText;
  links: LinkRef[];
};

/** A long answer to an owned item or a topic (ANS). */
export type Answer = {
  key: ItemId | 'projects' | 'experience' | 'writing' | 'awards' | 'contact' | 'home' | 'about' | 'why-leena' | 'drive' | 'human';
  open?: { label: string; href: string };
  text: RichText;
  links: LinkRef[];
  short?: string; // the one-line lead-slot reply (§4.4, §7.11.3); required when the off-Home destination is /projects/* or /experience/
  shortPhone?: string; // the < bp-list variant of short
};

/** The router's direct sentences (§7.11.1). */
export type DirectRule = {
  item: ItemId;
  keys: RegExp; // keyword trigger for the neutral fact
  neutral: string; // plain fact, never "Yes"/"No"
  intent?: RegExp;
  polar?: string; // both or neither; polar alone may open "Yes:", "No:", "Not yet:"
  evidence: string[]; // phrases that occur verbatim (case-insensitive) in the item's rendered content; every figure in neutral and polar sits inside one
};
export type Alias = { agent: 'projects' | 'experience'; item: ItemId; name: string; phrases: string[] };
export type Topic = { id: 'home' | 'projects' | 'awards' | 'experience' | 'writing' | 'contact'; description: string };

/** A writing post (the mockup's WRITING tuple, chat-mockup.html:818; plan call P3). */
export type Post = { date: string; iso: string; title: string; href: string }; // date as shown; iso for <time dateTime>
