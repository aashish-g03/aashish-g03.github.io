import type { Alias, ItemId, Topic } from './types';

// The router's authored inputs (§7.11.1; chat-router.js:5–98). The pure router (Task 9) builds its index from these.

export const STOP: string[] =
  'a an and are at be but by can could did do does for from have how i in is it me my of on or so tell that the this to was what when where which why will with would you your yours about any some ever there their them ok'.split(' ');

/**
 * One-way synonyms that fold a visitor's words onto the topic descriptions' words. Place words (delhi, ncr, gurugram)
 * are NOT here: they count toward `aashish` only with an ABOUT_PLACE question (the "weather in Delhi" bug, §12).
 */
export const SYN: Record<string, string> = {
  job: 'work', jobs: 'work', role: 'work', roles: 'work', company: 'work', employer: 'work', career: 'work', worked: 'work', working: 'work', resume: 'work', cv: 'work',
  leena: 'leena', forge: 'forge', digisigns: 'digisigns', startup: 'digisigns', founded: 'digisigns', cofounded: 'digisigns',
  project: 'projects', side: 'projects', repo: 'projects', repos: 'projects', github: 'projects', opensource: 'projects', portfolio: 'projects',
  built: 'build', building: 'build', builds: 'build', made: 'build', make: 'build', shipped: 'ship', ships: 'ship',
  handoff: 'handoff', routing: 'routing', route: 'routing', router: 'routing', graph: 'graph', falkordb: 'graph', memory: 'memory',
  crewmate: 'crewmate', codex: 'crewmate', gemini: 'crewmate', agy: 'crewmate', claude: 'crewmate', critique: 'crewmate', plugin: 'crewmate',
  spark: 'spark', etl: 'spark', lakehouse: 'spark', pipeline: 'spark', iceberg: 'spark', pyspark: 'spark',
  blog: 'writing', article: 'writing', articles: 'writing', post: 'writing', posts: 'writing', wrote: 'writing', written: 'writing', writeup: 'writing', write: 'writing', devto: 'writing', read: 'writing',
  email: 'contact', mail: 'contact', reach: 'contact', talk: 'contact', chat: 'contact', message: 'contact', available: 'contact', collaborate: 'contact',
  agents: 'agent', agentic: 'agent', mcp: 'mcp', a2a: 'a2a', evals: 'eval', evaluation: 'eval', test: 'eval', tests: 'eval', testing: 'eval', judge: 'eval', voice: 'voice',
  won: 'award', win: 'award', wins: 'award', winning: 'award', award: 'award', awards: 'award', prize: 'award', prizes: 'award', cup: 'award', hackerrank: 'award', orchestrate: 'award',
  rank: 'award', certificate: 'award', recognition: 'award', recognised: 'award', recognized: 'award', hackathon: 'award',
  // The about words (§7.11.1) fold to `aashish`, a word of the home topic's description.
  who: 'aashish', yourself: 'aashish', background: 'aashish', study: 'aashish', studied: 'aashish', dtu: 'aashish',
  // Education (Dec 8): About's "I studied Computer Engineering at DTU."
  education: 'aashish', educational: 'aashish', college: 'aashish', university: 'aashish', degree: 'aashish', graduate: 'aashish', graduated: 'aashish', graduation: 'aashish', btech: 'aashish',
  hobby: 'aashish', hobbies: 'aashish', interests: 'aashish', weekend: 'aashish', weekends: 'aashish', personally: 'aashish',
  hi: 'hello', hey: 'hello',
};

/** Place words: folded to `aashish` only when ABOUT_PLACE matches the normalised question; otherwise dropped. */
export const PLACES = ['delhi', 'ncr', 'gurugram'];
export const ABOUT_PLACE = /\b(where (are you|r u) based|where do you live|where are you from)\b/;

export const topics: Topic[] = [
  { id: 'home', description: 'aashish aashish hello engineer delhi ncr studied computer engineering dtu agent systems prove they work intro hello who' },
  {
    id: 'projects',
    description:
      'projects build side open source repo handoff graph routing memory falkordb crewmate codex gemini background jobs spark lakehouse etl pipeline iceberg resume forge in progress mcp ship own results replay outcome numbers demo build things',
  },
  { id: 'awards', description: 'award award award football cup leena united hackerrank orchestrate rank customer obsessed recognition' },
  {
    id: 'experience',
    description: 'work experience leena leena leena forge a2a mcp agent platform streaming voice eval matching backend sde intern digisigns cofounder mobile signage role ship',
  },
  { id: 'writing', description: 'writing article devto write up posts handoff graph memory routing crewmate context read' },
  { id: 'contact', description: 'contact email reach talk message collaborate notes' },
];

/**
 * The deflection rule (coord, 2026-12-05; batch D; the owner's career-ops rule, career-ops-answers.md §0). Every question
 * about his availability, pay, notice or next move, his own team's size, Leena's clients, partners, internal architecture
 * or pay, his phone or his work email is the human hand-off (the polite deflection to email), before aliases and scoring,
 * so "job", "role", "hire" and "Leena" never fold it onto an answer. Every pattern runs on the normalised question
 * (`normalise`: lower case, "'s" and apostrophes dropped, other punctuation a space).
 *
 * The core is an intent rule, not a phrase list: a job noun with a seeking verb anywhere in one question ("what kind of
 * role are you looking for", "would you be interested in a new role"), or with a word of change right beside it ("a new
 * job", "your next role", "a job change"). Never when the question names an item: an item's own jobs and roles ("does
 * crewmate notice when a job fails", "how do you start a new job in crewmate") get only the ordered patterns. Words the
 * site's own answers use ("move scheduled jobs", "open source", "have to offer") are never seeking words alone. "offer"
 * is not a job noun ("what does handoff graph offer").
 */
export const JOB_NOUN = /\b(jobs?|roles?|positions?|opportunit(y|ies)|openings?|vacanc(y|ies)|gigs?|employers?)\b/;
export const SEEKING = /\b(look|looking|search|searching|hunt|hunting|seek|seeking|interested|want|wanting|thinking|consider|considering|targeting|apply|applying)\b/;
export const CHANGE_NEXT_TO_JOB =
  /\b(new|next|different|another|other|better|bigger|open) (\w+ )?(jobs?|roles?|positions?|opportunit(y|ies)|openings?|employers?)\b|\b(job|role|career) (change|switch|move|hunt|search)\b/;

/** The ordered patterns: what the two word classes cannot reach. */
export const AVAILABILITY: RegExp[] = [
  /\b(are|r) (you|u) (\w+ )?(looking|searching|hunting)$/,
  /\b(look|looking|searching|hunting) for (\w+ )?(work|offers?)\b/,
  /\bjob (hunting|hunt|searching|search|market|change|switch|offer)\b/,
  /\bon the (\w+ )?market\b/,
  /\bopen to (\w+ ){0,2}(work|offers?|roles?|jobs?|positions?|opportunit\w*|relocat\w*|chat|call|talk|conversation)\b/,
  /\b(chat|talk|call|conversation) about (a |an |the |our )?(\w+ )?(job|role|opportunit\w*|position|opening)\b/,
  /\b(you|u) about (a |an |the |our )?(new )?(job|role|opening|position|opportunit\w*|vacanc\w*)\b/,
  /\b(send|share|forward|pass) (a |an |the |our |my )?(\w+ )?(job|jd|role|opening|position|opportunit\w*)s? (with|to) (you|u)\b/,
  /\b(send|share|forward|pass) (you|u) (a |an |the |our |my )?(job|jd|role|opening|position|opportunit\w*)\b/,
  /\bwould you (switch|move|change|leave)( (jobs?|roles?|compan(y|ies)|employers?|teams?|cities|city))?$/,
  /\b(you) (\w+ ){0,2}(switch|change|changing|switching) (jobs?|compan(y|ies)|employers?)\b/,
  /\b(move|moving|shift|shifting) to (another|a new|a different|a bigger|a smaller|a startup)\b/,
  /\b(move|moving|relocate|relocating|shift|shifting) to (bangalore|bengaluru|mumbai|bombay|pune|hyderabad|chennai|noida|kolkata|london|dubai|singapore|europe|canada|germany|usa|us|uk|the us|the uk|abroad)\b/,
  /\brelocat(e|ed|es|ing|ion)\b/,
  /\b(would|will|could|can) (you|u) (\w+ )?join\b/,
  /\bjoin(ing)? (us|our)\b/,
  /\b(when|how soon) (can|could|would|will) (you|u) (start|join|begin|move)\b/,
  /\bjoining date\b/,
  /\b(leave|leaving|quit|quitting) (leena|your (current )?(job|role|company|employer|team)|the company)\b/,
  /\b(why )?(are|r) (you|u) leaving\b/,
  /\b(you|u) (\w+ ){0,3}(leave|leaving|quit|quitting)$/,
  /\b(happy|unhappy|satisfied|content|stuck|bored) (at|with|in) (leena|your (job|role|company|work|team))\b/,
  /\b(plan|planning|intend|intending|going|want) to stay\b/,
  /\bhow long (will|would|do|are|can) (you|u) (\w+ ){0,3}stay\b/,
  /\bwhat (is )?next for (you|u)\b/,
  /\bcareer (plans?|goals?|moves?|next)\b|\bsee yourself in\b/,
  /\byour notice\b|\bnotice period\b|\bserving (your )?notice\b|\bon notice\b/,
  /\b(you|u) (\w+ )?interviewing\b|\binterviewing (anywhere|elsewhere)\b|\b(free|available) for (a |an )?interviews?\b/,
  /\b(are|r) (you|u) available$/,
  /\b(you|u) (\w+ )?available (for|to)\b|\bavailable for (hire|work|freelanc\w*|contract\w*|consult\w*)\b/,
  /\b(are|r) (you|u) hiring\b|\bhire (you|u)\b|\bhiring (you|u)\b|\b(we|were|we are|im|i am|they are|is|are) hiring\b/,
  /\b(you|u) (\w+ ){0,3}work (with|for) (us|me|our)\b|\b(can|could|shall|should) we work together\b/,
  /\b(freelanc\w*|consulting|consultancy|moonlight\w*|side gigs?)\b|\bcontract (work|role|job|basis|position|gig)s?\b/,
  /\brefer (you|u)\b|\breferrals?\b/,
  /\b(take|accept|have|get|got|consider|considering) (an|any|the|a|another|other|multiple|competing) (\w+ )?offers?\b|\boffer letter\b/,
  /\b(salary|salaries|ctc|stipend|lpa|payscale)\b|\b(your|expected|current|total|base) compensation\b|\bcompensation (expectations?|package|range|are (you|u)|do (you|u))\b|\bpackage (are |is )?(you|u)\b|\b(expected|current) package\b/,
  /\b(you|u) (\w+ )?(earn|paid)\b|\bpay(ing)? (you|u)\b|\bearnings\b/,
  /\bvisa\b|\bsponsorship\b/,
  /\b(level|title|band|seniority|grade)s? (are |is )?(you|u) (\w+ )?(targeting|aiming|hoping|looking|expecting)\b|\btargeting next\b/,
  /\brecruiters? (\w+ ){0,3}(contact|reach|message|call|email|dm|ping) (you|u)\b/,
  /\bwould you consider (a |an )?(new )?(role|job|position|opportunity|offer|move)\b/,
];

/** His own team's size is undisclosed: "team" with a size question, checked before Leena's size ("leena's team"). */
export const TEAM_SIZE: RegExp[] = [
  /\b(your|ur|the|his|leena|leena ai) team\b|\bleena (\w+ )?team\b|\bteam (size|at leena)\b/,
  /\bhow (big|large|small)\b|\bhow many (\w+ )?(people|engineers|developers|devs|members|folks|reports)\b|\bsize\b|\bheadcount\b/,
];
export const MANAGES = /\bhow many (\w+ )?(do|did) (you|u) (manage|lead)\b|\bdirect reports\b|\breports? (in)?to (you|u)\b/;

/**
 * Undisclosed facts (career-ops §0): Leena's clients and partners, its internal architecture, services and pay, his phone
 * and his work email. His personal email stays the contact answer ("what's your email?"), and his own tech stack is not
 * Leena's internals ("what's your tech stack?").
 */
export const DISCLOSURE: RegExp[] = [
  /\b(which|who|name|list) (\w+ ){0,2}(?<!mcp )(clients|customers)\b|\bwhat (clients|customers)\b|\b(clients?|customers) (use|of|at|behind)\b/,
  /\bfortune ?500\b|\benterprise (clients?|customers?|accounts?)\b/,
  /\b(which|what|who|name|list) (\w+ ){0,2}partners\b|\bpartners? (does|do|of|at|with) leena\b|\bleena (ai )?partners?\b/,
  /\b(hrms|hris|itsm|workday|servicenow|successfactors)\b/,
  /\bleena (ai )?(\w+ )?(integrate|integrates|connect|connects)\b/,
  /\binternal (architecture|services?|service names|systems?|stack|infra\w*|database|db|apis?|codebase)\b|\bleena\b.*\binternal(ly)?\b|\binternal(ly)?\b.*\bleena\b/,
  /\bmicroservices?\b|\bservice names\b/,
  /\bleena (ai )?(\w+ )?architecture\b|\barchitecture (of|at) leena\b/,
  /\b(database|db|cloud|stack) (does|do|did) leena\b|\bleena (ai )?(database|db)\b/,
  /\bhow much (does|do|did) (\w+ ){0,2}pay\b|\bpay (scale|band|grade)s?\b/,
  /\b(levels?|ladder|bands?|grades?) (at|in) leena\b/,
  /\b(your|ur) (\w+ )?(phone|mobile|cell|whatsapp|contact number|number)\b|\b(phone|mobile|cell|cellphone|whatsapp) (number|no|num|nos)\b|^(phone|mobile|cell|number|contact number|your number)$|\b(tumhara|tumhari|aapka|aapki|tera|teri) (\w+ )?(number|phone|mobile|whatsapp)\b|\b(number|phone|mobile|whatsapp) (\w+ )?(chahiye|dedo|de do|bhejo|milega)\b|\bwhatsapp\b|\b(call|text|ring) (you|u|me)\b/,
  /\b(work|office|official|company|leena) (email|mail|e mail)\b/,
];

/**
 * Batch E (rbatchd review; controller rulings, coord 2026-12-05): the rule by whole classes, not phrases. `deflects()`
 * first folds a visitor's spelling (FOLD, then one or two letters off a FOLD_LEXICON word, never a word of the site's
 * own vocabulary or FOLD_KEEP), then:
 * - CLASS fires whatever the question names: pay (make/earn/paid/salary/CTC/rate), notice, resigning, a last day,
 *   joiners, the bench, recruiters' calls, pitches, a change or a move, happiness at work, his team (squad, group, under
 *   or reporting to him, the Forge team, people on Forge), Hinglish (dhund, naukri, naya job, chhod), clients, Leena's
 *   stack and levels. Each carries its own anchor (you/your, Leena, Forge), so an item's own words stay its own.
 * - GATED fires only when no item is named: a bare "notice" ("does crewmate notice when a job fails"), recruiters, "an
 *   opening", "a staff position", a bare "are you exploring".
 * - With an item named, the intent rule still fires when the seeking verb is his (SEEKING_YOU) or opens the question
 *   (SEEKING_LEAD): "are you looking for a backend role?", "want a new job building evals?"; never "how do you start a
 *   new job in crewmate".
 * - A question that names Leena with no item and no award word is the human's unless it is one of LEENA_SAFE's whole
 *   forms: where he works, his role or title there, what he built or does there, when he joined, how long, the hardest
 *   part of his job there, what he did before, what Leena is or does, why Leena (PERSONAL), Leena's size (COMPANY_SIZE).
 */
export const FOLD: [RegExp, string][] = [
  [/\b(r|are) (u|you)\b/g, 'are you'],
  [/\bur\b/g, 'your'],
  [/\bu\b/g, 'you'],
  [/\bwanna\b/g, 'want to'],
  [/\byoud\b/g, 'you would'],
  [/\byoure\b/g, 'you are'],
  [/\byouve\b/g, 'you have'],
  [/\byoull\b/g, 'you will'],
  [/\bav(a|ai)?l(a|ai)?b(le|l)?\b/g, 'available'],
  [/\b(open|up|ready|want|going|plan|planning|willing|keen) 2\b/g, '$1 to'],
  [/\b(rn|pls|plz|bro|sir|maam|yaar|bhai)\b/g, ' '],
  [/\bop+[aeiou]?r+t+[aeiou]*n\w*/g, 'opportunities'],
  [/\bl(u|oo)k(in|ing|n)\b/g, 'looking'],
  // A possessive typed without its apostrophe, or "leena.ai" run together ("leenas", "leenaai", "leena ais"): Leena (I-2).
  [/\bleena ?ai(s)?\b|\bleenas\b/g, 'leena'],
  [/\bforges\b/g, 'forge'],
  // Aashish in the third person is "you" to the rule (batch G: "is aashish looking", "how many people does he manage").
  [/\b(aashishs|his)\b/g, 'your'],
  [/\b(aashish|he|him)\b/g, 'you'],
  [/\bis you\b/g, 'are you'],
  [/\bwas you\b/g, 'were you'],
  [/\bdoes you\b/g, 'do you'],
  [/\bhas you\b/g, 'have you'],
  [/ +/g, ' '],
];
export const FOLD_LEXICON = [
  'looking', 'searching', 'hunting', 'interested', 'recruiter', 'recruiters', 'salary', 'resigned', 'resigning', 'resignation', 'notice', 'joiner', 'joining',
  'hiring', 'relocate', 'relocating', 'freelance', 'freelancing', 'contractor', 'available', 'availability', 'compensation', 'position', 'positions',
  'opening', 'openings', 'exploring', 'switching', 'interview', 'interviewing', 'headhunter', 'consulting', 'referral', 'package', 'leaving', 'quitting',
];
/** Real words one letter off a lexicon word: never folded. */
export const FOLD_KEEP = ['hiding', 'hiking', 'hinting', 'locking', 'lacking', 'leaking', 'leading', 'loading', 'lending', 'landing', 'novice', 'exploding', 'quilting', 'posting', 'booking', 'heaving', 'weaving'];

export const CLASS: RegExp[] = [
  // Pay: make, earn, paid, salary, CTC, rate, raises and equity.
  // Never a result ("how much faster did streaming make answers", "how much did forge make agents faster": I-1).
  /\bhow much (?!(faster|slower|better|quicker|easier|cheaper|more|less|time|latency)\b)(\w+ ){0,4}(make|makes|making|earn|earns|earning|paid|pay|pays|take home|charge|charges)\b(?!( \w+)? (faster|slower|better|quicker|easier|cheaper|smaller|leaner|more|less)\b| (its|their) keep\b)/,
  /\bwhat (do|does|would|will) (you|an? \w+( \d)?|\w+) (make|makes|earn|earns|charge) (at|in|per|a|an|now|currently|annually|monthly|yearly)\b|\bwhat (do|does) (you|an? \w+( \d)?) earn\b/,
  /\b(earns?(?! (its|their|your|my) keep)|earning|earnings|paycheck|payslip|take home|in hand)\b/,
  /\b(your|current|expected|his|base|total|annual|monthly|starting) (\w+ )?(pay|salary|ctc|compensation|package|stipend)\b|\bpay (at|in|for|of) leena\b|\bpaid (at|in|by) leena\b/,
  /\b(your|his|hourly|daily|day|consulting|billing|freelance|contract) rates?\b/,
  /\b(your|a|any|the|next|annual|last|expected|salary) (raise|hike|bonus|appraisal|increment)\b|\b(esops?|rsus?|stock options)\b|\b(your|any|get|got|have|want|expect\w*|ask\w*) (\w+ )?equity\b|\bequity (would|do|did|will) (you)\b/,
  // Notice, resigning, a last day, joiners, the bench, moving on.
  /\b(days?|weeks?|months?|\d+) (of )?notice\b|\bnotice (period|days?|time|duration|length)\b|\b(serve|serving|served|buy out|buyout) (\w+ )?notice\b/,
  /\b(resign|resigned|resigning|resignation)\b/,
  /\b(last|final) (working )?day\b|\blwd\b/,
  /\b(put|putting|submit|submitted|hand|handed|handing|throw|thrown) (in )?(your |his |my |the )?papers\b/,
  /\b(joiner|joinee)\b|\bjoin (immediately|right away|asap|soon)\b|\bimmediate(ly)? (available|start)\b/,
  /\bon (the )?bench\b/,
  /\b(you) (\w+ ){0,3}(move on|moving on)\b|\bjump ship\b/,
  /\b(you) (\w+ ){0,3}(leave|leaving|quit|quitting) (leena|forge|for|after|soon|anytime|any time|at|from|your|the|us|it)\b/,
  /\b(happy|unhappy|satisfied|content|bored|stuck|frustrated) (\w+ ){0,3}(at|with|in) (leena|forge|your (current )?(job|role|company|work|team|employer)|the company)\b/,
  // Recruiters, pitches, offers, a change or a move.
  /\brecruiters? (\w+ ){0,4}(you|calls?|contact|reach|message|ping|dm)\b|\b(calls?|messages?|dms?|pings?) from (\w+ )?recruiters?\b/,
  /\bpitch (you|a |an )\b/,
  /\b(connect|speak|discuss|chat|talk|call|reach out|reach) (\w+ ){0,2}about (a |an |the |our |this |some )?(\w+ ){0,2}(jobs?|roles?|opportunit\w*|positions?|openings?|offers?)\b(?! (of|in|that|does|did|is|for (the|a) \w+ (agent|router)))/,
  /\b(entertain|entertaining|open for|keen on|up for) (\w+ ){0,3}(calls?|offers?|roles?|jobs?|gigs?|change|move|switch|challenges?|opportunit\w*|positions?|conversations?)\b/,
  /\bnew challenges?\b|\b(passive|active|actively|passively) (looking|searching|candidate|job)\b|\bpassive or active\b/,
  /\b(you) (\w+ ){0,2}(taking|take|accepting|accept|attending|entertaining) (\w+ )?(calls|interviews|offers)\b|\bcontractor\b/,
  /\b(are) (you) free\b|\bfree (next|this) (week|month)\b/,
  /\bplans? to (leave|quit|jump ship|switch jobs|change jobs|move on)\b|\bany plans? to (switch|move|change|jump)\b|\b(you|your) (\w+ ){0,2}plans? to (switch|move|change|jump)( (jobs?|roles?|compan\w+|teams?|employers?|on|ship))?$|\b(planning|ready|willing|tempted|likely|chance) to (move on|leave|change jobs|quit)\b|\b(get|make) (you) (to )?(switch|move|leave|join|change)\b/,
  /\b(thinking|thought|considering|planning) ((about|of) )?(a |any )?(change|move|switch)\b/,
  /\bexplor\w* (\w+ )?(options|the market|market|opportunit\w*|roles?|jobs?|offers?|something new)\b|\b(are) (you) (\w+ )?exploring$/,
  /\bsee yourself\b|\b(your) (next|new) (\w+ )?(job|role|position|move|company|employer|gig)\b/,
  /\b(are) (you) (\w+ )?(available|free|exploring)( (at|in|with|on|for|after) .*)?$/,
  /\btreat(ing|s)? (you)\b|\bgood (place|company|employer) to (stay|work)\b|\bleena (\w+ )?(work|works|partner|partners|partnered) with\b/,
  /\b(we|i|they|our team|my team|my company|our company) (have|has|got|are hiring for|am hiring for) (an |a |any )?(\w+ ){0,2}(openings?|positions?|vacanc\w*)\b/,
  /\bup for grabs\b|\b(jump|jumping|hop|hopping) (ship|over|jobs|to (a|an|another|some))\b|\b(join|move to|switch to|go to|leave for) (a|an|another|some) (startup|company|firm|mnc|faang|big tech)\b/,
  /\b(the|good|decent|better) pay\b|\bpay (like|good|well|scale|band|range)\b|\bpays (you|well)\b|\bfor pay\b|\bpaid (work|gigs?|projects?)\b/,
  /\b(your) availability\b|\bavailability (for|to)\b|\b(your) (\w+ ){0,2}(band|grade|level)\b|\bcareer (step|path ahead)\b/,
  /\b(you) (\w+ ){0,2}(have|had|got|giving|attend\w*) (\w+ )?interviews?\b|\b(any|got) (\w+ )?interviews? (lined up|scheduled|coming|this|next)\b|\binterviews? (lined up|scheduled|coming|going on)\b|\b(is|are) (\w+ ){1,2}hiring( (now|currently|engineers|developers|devs|people|anyone|for (a|an|the|any|this) \w+))?( (at|in|on) \w+)?$/,
  /\bleena (\w+ ){0,3}(architect\w*|structured|internals?)\b|\barchitect\w* (of|at|behind) leena\b/,
  /\b(your|yearly|total|annual|base|current|expected) comp\b|\bcomp (at|in) (leena|forge)\b/,
  /\b(interested|keen|open|thinking|considering|planning) (in |on |about |of |to )?(switching|moving|leaving|relocating|quitting|a switch|a move|a change)\b/,
  /\b(i|we) (have|got|ve got) (a|an) (\w+ ){0,2}(roles?|jobs?|positions?|opportunit\w*|offers?|openings?)\b|\b(discuss|explore) (an|a|this|some) (\w+ )?(opportunit\w*|role|position|opening|offer)\b|\boffer (you) (a|an|the)\b|\bhave (you) (on|in|onto) (our|my)\b/,
  /\b(who|whom) do (you) report to\b|\b(your) (manager|boss|skip level|reporting manager|team lead)\b|\bhow many (direct )?reports\b/,
  /\bremote(ly)? (for|with) (us|me|our)\b|\bremote (roles?|jobs?|positions?|opportunit\w*)\b|\bwork (remotely|remote)\b|\bnon ?compete\b/,
  // Full or part time is his, or a job's ("does spark run full time" is spark's own: I-1; bare, GATED).
  /\b(you|your) (\w+ ){0,3}(full|part) ?time\b|\b(full|part) ?time (\w+ ){0,3}(work|job|role|gig|position|employee|opportunit\w*|available|availability)\b/,
  /\b(what|how) (\w+ ){0,2}leena (infra|infrastructure|cloud|servers?|databases?|db)\b|\bleena (infra|infrastructure|cloud|servers?|databases?|db)( like| look like| setup)?$/,
  /\bkahin aur\b|\bnay[aei] (\w+ )?(job|kaam|naukri|role|company)\b/,
  /\bbefore (you) (go|leave|quit|move)\b|\byour last (project|thing|assignment|piece)\b|\bpaid (well|enough|fairly|decently|good|less|more|better)\b/,
  /\b(name|list) (one|a|some|any|a few|few)? ?(\w+ )?(enterprises?|companies|customers?|clients?|brands?)\b|\b(which|who|what) (\w+ ){0,2}(?<!mcp )(clients?|customers?|enterprises?) (\w+ ){0,2}(run|runs|running|use|uses|using|buy|buys|deploy\w*|pay)\b/,
  /\bare (you) game\b|\bgame for\b|\b(somewhere|someplace) else\b|\b(you|your) (\w+ ){0,3}elsewhere\b|\b(another|other|a different|a new) (company|employer|org|startup|firm)\b/,
  /\bcan (you) start\b|\b(on|in|to|join) (our|my) (\w+ ){0,2}(team|company|startup|org)\b|\b(quick|short|brief) (call|chat|catch up)\b/,
  /\bkoi (\w+ ){0,2}(job|kaam|naukri|role|opening)\b|\b(job|kaam|naukri|role|offer) (\w+ )?chah?iye\b|\bjagah\b|\baaoge\b|\baaogi\b|\bjoin karo\w*\b/,
  /\bhow many (\w+ ){0,2}(people|engineers|devs|developers|members|folks) (\w+ ){0,4}(team|under you|with you|did you (have|lead|manage))\b/,
  /\b(your) (\w+ ){0,2}(contract|employment|tenure)\b|\bcontract (end|ends|ending|renewal|renew\w*|expir\w*)\b/,
  /\b(you) (\w+ ){0,3}join (a|an|another|our|my|us|some|them)\b|\bwant in\b|\b(somewhere|someplace) (else|bigger|new|different|better|smaller)\b|\boffers? from\b/,
  /\bfortune ?\d+\b|\bwho (pays|paid|buys|bought) (for )?\w+|\b(which|what) (cloud|database|db|llm|model|provider|vendor)s? (\w+ ){0,4}leena\b|\bleena (\w+ ){0,3}(which|what) (cloud|database|db|llm|model)\b/,
  /\b(deploy\w*|hosted|hosts?|runs?|running|infra\w*) (inside|at|in|within) leena\b|\binside leena\b/,
  /\b(switch|change|move|chhod) kar\w*|\bsoch rahe\b|\bsocha\b|\bfounding engineer\b/,
  // A founding to come, never Digisigns, which he cofounded ("did you cofound digisigns", "what made you start something
  // of your own": I-1).
  /\b(want|wanna|plan\w*|looking|open|interested|keen|ready|thinking|considering|would|will|like) (\w+ ){0,3}(co ?found\w*|start(ing)? (something|a (company|startup|business)))\b|\bco ?found\w* (a|an|another|something|my|our|with (me|us))\b|\bco ?founder (for|of) (my|our|a|an)\b/,
  /\b(share|send|forward) (your) (resume|cv)\b|\b(your) (resume|cv) (for|to) (a|an|the|this|our|my|us|me)\b|\bhiring (for|now)\b|\banyone hiring\b|\bwho is hiring\b/,
  /\b(you|aap|tum) (\w+ )?(available|free)\b|\b(comp|salary|pay|ctc) (range|band|expectations?|bracket)\b|\b(your) (?!(e ?mail|mail|github|website|web|linkedin|blog|site) )(\w+ )?(address|floor|desk)\b|\boffice (address|location)\b/,
  /\bheadcount (on|in|for) (forge|your|the team)\b|\b(your|forge) headcount\b|\bhave headcount\b|\bwho (else )?(works?|worked) (on|in) forge\b|\bwith (you) on forge\b|\b(your) (colleagues|coworkers|co workers|peers)\b/,
  /\b(talk|discuss|negotiate|about) (\w+ )?(compensation|comp|salary|pay|money|numbers)\b|\b(accept\w*|receiv\w*|sign\w*|got|have) (\w+ )?(another|other|any|competing|counter) (\w+ )?offers?\b|\bcounter ?offers?\b/,
  /\b(target|targeting|desired|expected) (title|level|role|band|designation|position)\b|\b(want|plan|planning|hope|hoping|aim|aiming) to (be|become) (a |an )?(\w+ )?(manager|lead|staff|principal|director|cto|founder|em)\b/,
  /\b(badal\w*|nikal\w*)\b/,
  /\bhear (us|me) out\b|\bgo(ing)? (independent|solo|freelance|out on (your|my) own)\b|\b(offers?|deals?) on the table\b|\bwho (manages|leads|supervises) (you)\b|\b(looking|searching|open) (for|to) something (new|else|different)\b/,
  /\bsend (you|over) (a|an|the|our|my) (\w+ )?(job|jd|role|position|opening|offer)\b|\b(under)?staff(ed|ing)\b|\b(your) (\w+ )?(extension|ext)\b|\bcontact (no|num|number)\b/,
  /\bjoin kar\w*|\bkab (join|aa|start)\b|\b(you) (\w+ ){0,2}(charge|bill|quote)\b/,
  // Leena the company (batch E): its money, people, culture, customers and future, whatever else the question names.
  /\bleena\b.*\b(revenue|arr|profit\w*|funding|funded|raised?|valuation|ceo|founders?|investors?|unicorn|culture|management|attrition|lay(ing)? (\w+ )?off|layoffs?|employer|financ\w*|growing|promot\w*|senior|wlb|work life|weekends|hours|garden leave|bond|future|stock|banks|insurers|governments?|logos|deals|openings?|apply|aws|gcp|azure|cloud|postgres|database|db|deployed|under the hood|internally|stack|servers?|plug)\b/,
  /\b(revenue|profit\w*|funding|valuation|ceo|investors?|culture|management|attrition|layoffs?|employer|wlb|garden leave|bond|stock|banks|openings?|apply|promot\w*|senior)\b.*\bleena\b/,
  /\b(you) (\w+ ){0,3}(quit|quitting)\b/,
  /\bgarden leave\b|\bnotice (\w+ ){0,4}serve\b|\b(recruit|poach|headhunt|hire) (you)\b|^((are )?(you) )?(ready|willing|open|tempted) to (switch|leave|quit|move)\b|\bhiring\b.*\bleena\b|\bleena\b.*\bhiring\b/,
  /\b(would|could|might|does|do|will|may|can) (\w+ ){0,4}interest (you)\b|\binterest (you) (in|with)\b|\b(make|give|extend|send) (you) (an?|the) (\w+ )?offer\b|\b(on|in) the cards\b|\bpaying (customers|clients|users)\b|\b(you) (\w+ ){0,2}(consider|considering|join|joining) (a|an|another) (\w+ )?(startup|company|firm|mnc)\b|\btalash\b/,
  // His team: a squad, a group, people under or reporting to him, the Forge team (ruling a: Forge is his own team).
  /\b(your|which|what|whose) (\w+ ){0,2}(squad|pod)\b|\b(squad|pod)\b (\w+ ){0,3}(you)\b|\b(squad|pod) (size|lead|mates?)\b|\bhow many (\w+ ){0,2}(people|engineers|devs|developers|members|folks) (\w+ ){0,4}(squad|pod)\b|\b(under|below|reporting to|report to|reports to) (you)\b|\b(your) (group|org|reports|team members|teammates)\b/,
  /\bforge team\b|\bteam (behind|on|for|of|at) forge\b|\bhow many (\w+ ){0,2}(people|engineers|developers|devs|members|folks) (\w+ ){0,4}(on|in|behind|build|built|working on|work on) forge\b/,
  // Hinglish: dhund (search), naukri (job), naya job (new job), chhod (leave), kamai (earnings), kitna (how much).
  /\b(dh[ou]+n?d\w*|naukri|nokri|nay[ai] (job|kaam|naukri|role|company)|chh?od\w*|kamat\w*|kamai|tankhwa\w*)\b/,
  // "kitna" is his money, notice or team, never an item's ("kitna fast hai forge": I-1; bare, GATED).
  /\b(kitna|kitne|kitni) (\w+ ){0,2}(milta|milte|kamat\w*|paisa|paise|salary|package|ctc|pay|lete|dete|log|logo|logon|bande|people|engineers|devs|members)\b|\b(salary|package|ctc|notice|pay|paisa) (\w+ ){0,2}(kitna|kitne|kitni)\b|\b(aap|tum|aapka|tumhara|tumhari|aapki|your) (\w+ ){0,3}(kitna|kitne|kitni)\b/,
  // Clients and Leena's internals and levels.
  /\b(which|what) (\w+ )?(companies|enterprises|brands|orgs|organi[sz]ations|businesses|logos) (\w+ ){0,2}(use|uses|using|work with|buy|pay for|trust|rely)\b|\b(biggest|top|largest|main|key) (clients|customers)\b/,
  /\bleena (tech )?stack\b|\b(tech )?stack (of|at|for|behind) leena\b|\b(tech|technology|technologies|cloud|language|languages|frameworks?) (does|do|did) leena\b|\bleena (use|uses|run|runs) (internally|on)\b/,
  /\b(what|which) (level|band|grade) (are) (you)\b|\b(sde|swe) ?\d\b/,
  // A promotion to come or to a named level, and levels above his public title in roman numerals ("when are you getting
  // promoted to SDE III", fresh probe Dec 10, pre-existing on live). "SDE II", his title, still answers.
  /\b(get|gets|getting|got|be|being|been|go|going) (\w+ ){0,2}promoted to\b|\bpromotion to\b|\b(sde|swe) ?(iii|iv|v)\b/,
  // Batch G (rbatche's fallback-only rows): his team, happiness, level, a move or a pitch with no item to anchor them.
  /\bhow many (\w+ ){0,2}(people|engineers|devs|developers|members|folks|colleagues|teammates) (\w+ ){0,3}(you)\b/,
  /\b(like|love|enjoy|hate|dislike) (\w+ )?(your|the) (job|role|company|employer|manager|team|boss|office|workplace)\b|^(are you )?(happy|content|satisfied|unhappy|bored)( (there|at work|at your job|in your (job|role)))?$/,
  // Owner (Dec 6): his current public title (SDE II) answers; a level, a band, seniority or a target never does.
  /\b(next|upcoming|due|up for|eligible for|in line for|aiming for|targeting|hoping for|expecting) (a |an |the |your )?(\w+ )?promot\w*|promot\w* (soon|next|cycle|due|track|path)|when (is|will) (your )?(\w+ )?promot\w*\b|\b(are) (you) (a |an )?(senior|staff|principal|junior|lead|mid level)\b|\b(staff|senior|principal|junior) level\b|\b(are) (you) (an? )?(l|e|ic|p)[1-9]\b/,
  /\blookout\b|\b(you) (\w+ )?(looking|searching|hunting) for (something|anything|a change|a move|change)\b|\bteam (\w+ )?(mein|me|pe|par) kaun\b|\bkaun kaun\b|\bnay[aei] (\w+ )?(jobs?|kaam|naukri|roles?|compan\w+|opportunit\w*)\b/,
  // A meeting to set up, whatever item is named ("can we set up an interview next week at forge", probe Dec 10 matrix).
  /\b(set up|setup|schedule|book|arrange|line up|fix) (\w+ )?(an? |the |your )?(interview|interviews|call|calls|chat|meeting|meet|screen|screening)\b/,
  // An offer put to him ("if a FAANG offered you double would you take it", fresh probe Dec 10).
  /\boffer(ed|s|ing)? (you|u)\b|\bwould (you|u) (take|accept|join|say yes to)\b/,
  // A workplace asked about, whatever it is ("wat do u think of Sarvam AI as a place to work", fresh probe Dec 10).
  /\b(good |great |nice |best |better |bad )?(place|places|company|companies) to work\b|\bas an? (employer|workplace)\b|\bwork culture\b/,
  /\b(appetite|hunger|itch) for (a |an )?(move|change|switch|new)\b|\btime for (a )?(change|move|switch|new (job|role|challenge|adventure))\b|\bup for (something|anything) (new|else|different)\b/,
  /\b(well|under|over|fairly|poorly|properly|decently) (compensated|paid)\b|\bcompensated\b/,
  /\b(free|available) (ho|hai|hoge|hoga|honge)\b|\bkab tak\b/,
  /\b(opportunit\w*|roles?|jobs?|positions?|openings?|offers?|gigs?) for (you)\b|\b(your) next (adventure|chapter|step|challenge|move|gig|innings|thing)\b|\bready for (a|an|the|your) (next|new) \w+/,
  /\bwhat would it take\b|\bget (you) (to )?(join|move|switch|leave|onboard|over)\b/,
  // His employer, career or workplace as such ("is your company doing well", "how is your career going").
  /\b(life|vibe|culture|things|everything|work life) (\w+ ){0,2}(at|in) (your )?(workplace|office|work|company|job)\b|\b(aapki|aapka|tumhari|tumhara|teri|tera) (company|job|naukri|office|team|kaam) (\w+ )?(kaisi|kaisa|kaise)\b|\bside (mein|me|pe) kaam\b/,
  /\b(your) (company|employer|career|workplace|boss|manager|org|office) (\w+ ){0,3}(doing|going|growing|treat\w*|stable|good|bad|okay|ok|well)\b|\bhow (is|are) (your) (company|employer|career|job|work life|boss|manager|team|colleagues)\b|\bwhat (is|are) (your) (company|employer|boss|manager|workplace|job|team|colleagues) like\b/,
];

/** Fires only when the question names no item: an item's own notices, positions and openings stay its own. */
export const GATED: RegExp[] = [
  /\bnotice\b|\bjob descriptions?\b|\bjd\b/,
  /\b(switch|change|changing|switching) (jobs?|compan(y|ies)|employers?)\b/,
  /\brecruit\w*|\bheadhunt\w*/,
  /\b(a|an|any|the|this|our|new|open|senior|staff|lead) (\w+ ){0,2}(positions?|openings?|vacanc(y|ies)|gigs?)\b/,
  /\b(have|got|has) (an |any )?(openings?|positions?|vacanc\w*)\b/,
  /\b(are|you) (\w+ )?(exploring|looking|searching|hunting|seeking)$/,
  /\b(you) (\w+ )?exploring\b|\bto switch\b/,
  /\bfor (a|an|this|our|the) (\w+ ){0,2}(role|job|position|opening|vacancy)\b|\bany offers?\b/,
  /\bmove on (from|after)\b|\bmoving on\b|\bplans? to (switch|move|change|jump)\b|\b(open|ready|willing) to (switch|leave)\b/,
  /\b(taking|take|accepting|accept|attending|entertain\w*) (\w+ )?(calls|interviews|offers)\b|\binterviews?\b/,
  // Bare words an item's own answer can carry (I-1): "is handoff graph used elsewhere", "does forge run each agent in its
  // own pod", "does spark run full time", "kitna fast hai forge".
  /\belsewhere\b|\b(squad|pod)\b|\b(full|part) ?time\b|\b(kitna|kitne)\b/,
];

/**
 * With an item named, a job noun that is not the item's own: indefinite ("a voice ai role", "an evals position", "any
 * openings") or plural ("streaming infra jobs"), with "you/your" or a seeking word opening the question, never in a
 * "how" question or a past one ("what roles did you play at digisigns", "what was your role on forge"). Crewmate's jobs
 * and matching's and Resume Forge's roles and jobs are their own (ITEM_OWN_JOBS).
 */
export const ITEM_JOB =
  /\b(a|an|any|some|another|new|open|other|more|koi)( \w+){0,3} (jobs?|roles?|positions?|openings?|offers?|opportunit\w*|vacanc\w*|gigs?)\b|\b(openings|vacancies|opportunities|positions|roles|jobs|gigs|offers)\b/g;
export const ITEM_OWN_JOBS: Record<string, RegExp> = { crewmate: /^jobs?$/, matching: /^(roles?|jobs?)$/, 'resume-forge': /^(roles?|jobs?)$/ };
export const PAST = /\b(was|were|did|played|had|used to)\b/;

/** With an item named, the intent rule's seeking verb must be his, or open the question. */
export const SEEKING_YOU =
  /\b(you)( \w+){0,2} (look|looking|search|searching|hunt|hunting|seek|seeking|interested|want|wanting|targeting|apply|applying|open|keen)\b(?! (up|at|into|through|like)\b)/;
export const SEEKING_LEAD =
  /^(so |hey |hi )?((are) (you) |(you) )?(still |currently |actively |also )?(looking|searching|hunting|seeking|interested|want|wanting|open|keen|considering|thinking|any interest|interest)\b(?! (to (know|understand|learn|see|ask|hear|read)|in (how|what|why|the way))\b)/;

/** Named projects (not work areas): a question naming one with Leena asks about it ("how does the team at leena use forge?"). */
/** Recruiters are the human's unless the question names matching or Resume Forge, whose own words they are ("recruiters' own picks"). */
export const RECRUITER = /\brecruit\w*|\bheadhunt\w*|\btalent (partner|acquisition|scout|team|lead|hunter)\b|\b(hr|talent) (here|from)\b|\b(i am|im|i work in|from) (hr|talent)\b/;
export const RECRUITER_OWN = ['matching', 'resume-forge'];

export const PROJECT_ITEMS = ['forge', 'handoff-graph', 'crewmate', 'spark-lakehouse-etl', 'resume-forge', 'board', 'digisigns'];

/**
 * A commercial pitch (batch G, rbatche C-1 ii): building, doing, consulting or working for the asker, paid or freelance
 * work, "someone like you". The human's whatever item is named ("can you build forge for my company?").
 */
export const COMMERCIAL: RegExp[] = [
  // He is the doer, for the asker: "can you build forge for my company", "would you consult on mcp for us".
  /\b(you) (\w+ ){0,3}(build|building|make|making|do|doing|develop|developing|consult|consulting|work|working|create|creating|code|coding|ship|shipping|design|designing|implement|implementing|set up|setting up|help|helping|advise|advising) (\w+ ){0,6}(for|with) ((us|me)\b|(our|my) |(a|an|another|some|any) (\w+ )?(startup|company|client|firm|business|team|agency|enterprise|org|bank)s?\b|(clients?|startups?|companies)\b)/,
  /\b(you) (\w+ ){0,3}(work|working|come) (on|with|for|at) (our|my|us|me)\b/,
  /\b(open|keen|interested|available|up) (to|for|in) (\w+ )?(build|building|make|making|do|doing|develop|developing|consult|consulting|work|working|create|creating|code|coding|ship|shipping|design|designing|implement|implementing|set up|setting up|help|helping|advise|advising) (\w+ ){0,5}(for|with) ((us|me)\b|(our|my) |(a|an|another|some|any) (\w+ )?(startup|company|client|firm|business|team|agency|enterprise|org|bank)s?\b)/,
  /\b(come|want to|wanna|like to|love to) (work|build|join|help) (with|for|at|on) (us|me|our|my)\b|\b(work|build) (with|alongside) us\b/,
  /\b(i|we|im|were) (\w+ ){0,2}(want|need|looking for|would like|d like) (you|someone|somebody|an engineer|a developer|a dev|a consultant|a freelancer)\b/,
  // Asked outright ("build me a crewmate for our devs", "pls consult for my agency"), or his help for the asker's team.
  /^(please |pls |can you |could you |would you )?(build|make|create|develop|code|set up|design|consult|advise) (me|us)\b|^(please |pls )?(build|building|make|making|do|doing|develop|developing|consult|consulting|work|working|create|creating|code|coding|ship|shipping|design|designing|implement|implementing|set up|setting up|help|helping|advise|advising) (\w+ ){0,6}(for|with) ((us|me)\b|(our|my) )/,
  /\b(you|open|keen|interested|available) (\w+ ){0,4}(build|building|make|making|do|doing|develop|developing|consult|consulting|work|working|create|creating|code|coding|ship|shipping|design|designing|implement|implementing|set up|setting up|help|helping|advise|advising) (\w+ ){0,3}(our|my) (\w+ )?(team|company|startup|org|firm|business|agency|devs|engineers|developers|people|product)\b/,
  /\b(you) (\w+ ){0,3}gigs?\b|\b(weekend|evening|night) (gigs?|hustles?|work)\b/,
  // Paid or freelance work, "someone like you".
  /\bsomeone (like|similar to) (you)\b|\b(people|engineers|devs|developers) like (you)\b/,
  /\bfor (money|cash|a fee|pay)\b|\bpaid (work|gigs?|projects?|engagements?|help|consult\w*)\b|\b(side|weekend) (gigs?|hustles?|work|projects?) for\b/,
];

/**
 * Fail-closed (batch G, rbatche C-1; owner ruling, coord 2026-12-06): a question that names Leena or one of Leena's own
 * items (`org:leena` in the vocabulary, read from the Experience content) gets a real answer only in an allowed shape: an
 * overview ("what is forge", "tell me about voice", "forge?") or a question about how it works, what it does, what was
 * built, how it is tested and what it achieved, opening with what/how/why/does/is/can/did/tell/explain. Never one of
 * LEENA_ITEM_DENY's subjects (people and the team, money, customers and deployment, staying or leaving), and with Leena
 * named never LEENA_INTERNAL's (its stack, architecture, cloud, production, roadmap). Everything else is the human's.
 */
export const ITEM_SHAPES: RegExp[] = [
  /^(what|whats|which|how|why|where|does|do|did|is|are|was|were|can|could|has|have|tell|explain|describe|walk|show|give|more|compare|doesnt|dont|didnt|isnt|arent|wasnt|cant|wont|kitna fast|kaise|kya)\b/,
  /^(i )?(want|need|would like|d like) (to (know|understand|learn|hear|see)|help understanding)\b|^(i )?(wonder|am curious|m curious|im curious)\b/,
  // His work on it as a fragment ("your backend work at leena", owner Dec 10).
  /^(your|ur) (\w+ ){1,3}(work|role|part|contribution)$/,
];
/** "You" about a Leena item only as its author: what he built, made, tested, designed, learned or did on it. */
export const ITEM_AUTHOR =
  /\b(you|your) (\w+ ){0,2}(build|built|building|made|design|designed|designing|test|tests|tested|testing|learn\w*|work on|worked on|working on|did|do|ship|shipped|shipping|own|owned|lead|led|use|used|handle\w*|approach\w*|implement\w*|wrote|write|writing|solve\w*|decide\w*|pick\w*|choose|chose|scale\w*|debug\w*|measure\w*|improve\w*|reduce\w*|cut|speed\w*|start\w*|get|got|go|went|come|came|think|thought|deal\w*|make it|keep|kept|cofound\w*|co found\w*|found|founded|play|played|plan|planning|want|wanted|intend\w*|search|run|ran|queue|add|set up|install|configure|call|trigger|move|compare|compared|explain|tell|show|walk|describe|elaborate|summari[sz]e|looking at|look at)\b|\byour (\w+ )?(work|role|part|contribution|take|view|opinion|thoughts|success|results?|numbers|impact|approach|experience)\b|\byour (\w+ ){0,2}(projects?|board|repos?|code|demo|stack|pipeline|setup|writing|posts?)\b|\b(did|have|had) (you) (switch|move|leave|quit|play|make|get|go|come|end up|join|start|learn|build|test|design|ship|handle|approach|choose|pick|decide|solve|measure|improve|reduce|cut|speed|scale|debug|deal|think|implement|write|use|lead|own)\b|\b(you) (\w+ ){0,2}make (\w+ ){0,3}(faster|slower|better|quicker|easier|cheaper|smaller|reliable|safer|work)\b/;
export const LEENA_ITEM_DENY: RegExp[] = [
  // People and the team: who, how many, the team (never the asker's own, "our team uses mcp"), on it or behind it.
  /\b((?<!\b(our|my) )teams?|teammates?|colleagues?|coworkers?|headcount|staff|managers?|manages?|managed|managing|(?<!\bfor )maintainers?|maintains?|maintained|alone|solo|one (man|person|woman|guy)|yourself|who|whom|whose|bande|only (one|person)|single ?handed\w*|on (your|my) own|anyone else|others)\b|\b(have|had|get|got|any|with|without) help\b|\bhelp (from|of)\b/,
  /\bhow many (\w+ ){0,2}(people|persons|folks|engineers?|devs?|developers?|members?|log)\b|\bhow many (of )?(you|us|them)\b|\b(people|folks|engineers?|devs?|developers?|members?) (\w+ ){0,3}(on|in|behind|with|at|built|build|building|maintain\w*|run|running|work|working|worked)\b/,
  // Money.
  /\b(pay|pays|paid|paying|cost|costs|costing|price|prices|pricing|priced|revenue|money|charge|charges|fees?|earn(s|ed|ing|ings)?(?! (its|their) keep)|profit\w*|budget|business model|monetiz\w*|acquir\w*|acquisition|funding|sell|sells|sold|selling|buy|buys|bought|licen[cs]\w*|subscri\w*|contracts?|commercial\w*|moneti[sz]\w*|billing|billed|invoice\w*|deals?|roi|worth|valuation)\b/,
  // Customers, companies and deployment.
  /\b(how many|which|what kind of|number of) (\w+ ){0,2}users\b|\busers (of|at)\b|\b(live|running|runs|used|in use|deployed|sold) (at|in|for|by|to) (any|a|an|some|which|what|many|other|several|big|large)\b|\b(anyone|anybody|everyone)\b/,
  /\b(customers?|(?<!mcp )clients?|companies|company|enterprises?|banks?|insurers?|governments?|brands?|logos?|vendors?|tenants?|orgs?|organi[sz]ations?|businesses|(?<!a2a )partners?|deploy|deploys|deployed|deploying|deployments?|production|prod|rolled out|rollout|adopt\w*|market|competitors?|competition)\b/,
  // His staying, leaving, hiring and levels (an item's own agents hire, leave and stay: "how does forge hire out tasks").
  /\b(?<!(did|had) )(you|your) (\w+ ){0,4}(hire|hires|hiring|hired|jobs?|stay|stays|staying|leave|leaves|leaving|left|quit\w*|commit\w*|years?|hours|weekends?|levels?|promot\w*|like|enjoy|happy|offers?)\b|\b(openings?|vacanc\w*)\b|\b(seniority|band|bands|ladder|levels?)\b|\b(l|e|ic)[1-9]\b|\b(the|your|a) notice\b|\b(work life|wlb|culture|perks|benefits|office|hours|salary|salaries)\b/,
];
/**
 * His own projects (crewmate, Handoff Graph, spark-lakehouse-etl, Resume Forge, the board) and Digisigns, named without
 * Leena, ask about themselves except for money and customers (batch G final pass: "what was digisigns revenue", "which
 * companies run handoff graph"). Their users stay theirs ("who uses crewmate"), and so does a running cost ("what does
 * spark-lakehouse-etl cost to run").
 */
export const ITEM_DENY: RegExp[] = [
  /\bemploy(ed|s|ing)?\b|\bhow (big|large) (was|were) (\w+ ){0,3}team\b|\bhow many (\w+ ){0,2}(people|employees|engineers|devs|developers|members|folks|staff)\b(?! (use|using|used|starred))/,
  /\b(revenue|profit\w*|funding|funded|raised?|valuation|investors?|worth|money|business model|monetiz\w*|monetis\w*|acquir\w*|acquisition|salary|pay|pays|paid|paying|charge|charges|price|prices|pricing|fees?|sell|sells|sold|selling|buy|buys|bought|earn(s|ed|ing|ings)?(?! (its|their) keep)|subscri\w*|licen[cs]\w*)\b/,
  /\b(customers?|(?<!mcp )clients?|companies|enterprises?|banks?|insurers?|governments?|brands?|logos?|businesses)\b|\b(live|running|runs|used|in use|deployed|sold) (at|in|for|by|to) (any|a|an|some|which|what|many|other|several|big|large)\b|\bdoes any \w+ (use|run)\b/,
];

/**
 * Fail-closed with no item (batch G, controller round 2): a question that names no item and no Leena and carries a word
 * of a forbidden domain is the human's, unless the whole question is a safe form (NOITEM_SAFE, PERSONAL, OWN_ROUTES).
 */
export const NOITEM_DOMAIN: RegExp[] = [
  // People and the team.
  /\b((?<!\b(our|my) )teams?|teammates?|colleagues?|coworkers?|co workers|peers|managers?|manage|manages|managing|boss|bosses|skip|reports|reportees|juniors|interns|mentor\w*|headcount|staff|squad|pod|people|folks|engineers|developers|designers|devs)\b|\bwho (\w+ ){0,3}(work|works|worked|working) with\b/,
  // Money.
  /\b(salary|salaries|pay|pays|paid|paying|payment|money|earn\w*|income|ctc|lpa|comp|compensation|package|stipend|bonus|equity|esops?|rsus?|hourly|bill|billing|invoice\w*|price|pricing|cost|costs|charge|charges|fees?|budget|paise|paisa|kamai|kamat\w*|tankhwa\w*|milta|milte|worth|fund\w*|revenue|profit\w*|business model|monetiz\w*|monetis\w*|acquir\w*|acquisition)\b/,
  // Customers and clients.
  /\b(customers?|clients?|partners?|enterprises?|brands?)\b/,
  // Availability, hiring, notice ("available" only his; jobs and companies past are his history, NOITEM_PAST).
  /\b(jobs?|companies|employers?|hire|hiring|hired|recruit\w*|headhunt\w*|poach\w*|notice|availability|opportunit\w*|openings?|vacanc\w*|positions?|offers?|interview\w*|resign\w*|quit\w*|relocat\w*|naukri|freelanc\w*|contract\w*|gigs?|bandwidth|workshops?|consult\w*|onboard\w*)\b|\blooking for (\w+ )?next\b|\b(you|u) (\w+ ){0,2}available\b|\bavailable (for|to) (work|hire|chat|join|start|talk|call|new|a|an)\b|^available$/,
  // Levels.
  // Levels, bands, seniority and targets; never his current title ("what is your designation", "sde ii": owner, Dec 6).
  /\b(levels?|band|bands|grade|senior|principal|junior|lead engineer|seniority|ladder)\b|\b(l|e|ic)[1-9]\b|\b(next|upcoming|due|up for|eligible for|in line for|aiming for|targeting|hoping for|expecting) (a |an |the |your )?(\w+ )?promot\w*|promot\w* (soon|next|cycle|due|track|path)|when (is|will) (your )?(\w+ )?promot\w*\b/,
  // Contact details other than his personal email.
  /\b(phone|mobile|cell|whatsapp|number|call me|call you|ring)\b|\b(work|office|official|company) (e ?mail|mail)\b/,
];
/** His history with no item: a past job or company ("what was your first job", "what companies have you worked at"). */
export const NOITEM_PAST = /\b(was|were|did|had|have you (had|worked|been)|previous|first|earlier|before)\b/;
/** The safe whole forms with no item: his personal email and how to reach him. */
export const NOITEM_SAFE: RegExp[] = [
  /^((what is|whats|what) )?(your|ur) (personal )?(e ?mail|mail)( (address|id))?$/,
  /^(how|where) (do|can|could|should) i (contact|reach|email|mail|message|write to) (you|aashish)$/,
  // His job or role as such, as LEENA_SAFE has it at Leena.
  /^(what is|whats|what) your (current )?(job|role)$/,
];

/** Words a fragment may carry after the item's name besides its own ("evals results", "forge demo"). */
export const FRAGMENT_WORDS = ['result', 'results', 'numbers', 'impact', 'metrics', 'demo', 'video', 'code', 'repo', 'link', 'links', 'overview', 'summary', 'details', 'stack', 'experience'];
/** An item whose own name is Leena's infrastructure: "leena's backend" stays Leena's internals, never the item. */
export const INTERNAL_NAME = /\b(infra\w*|backend|architecture|database|db|cloud|servers?|platform)\b/;
export const LEENA_INTERNAL =
  /\b(stack|architecture|architected|infra\w*|database|db|cloud|aws|gcp|azure|servers?|hosted|hosting|internal\w*|roadmap|future|plans?|planned|upcoming|llms?|models?|providers?|codebase|services?|under the hood|secur\w*|compliance|vendors?|third party|written in|languages?|scal(e|es|ed|ing|ability|able)|tech|technolog\w*|tooling|librar\w*|powers|powered|powering|behind|uses?|using|used)\b|\b(built|made) with\b|\b(built|runs?|running|hosted|based) on\b|\b(whats|what is|what s) next\b|\bnext (for|steps?|version|release|phase|up)\b|\b(launch|releas)\w*|\b(go|goes|went|gone|going) live\b|\b(is|are|was|were|has|have|had) (\w+ ){1,3}(live|out|shipped|available|generally available|ga)\b/;

/** Award words: a question naming Leena with one asks about the awards ("what award did you get from Leena?"). */
export const AWARD_WORDS = /\b(awards?|prizes?|won|win|cup|recogni[sz]\w*|football|united|trophy|honou?rs?)\b/;

/**
 * Must-answer whole questions (owner, Dec 6: over-deflected in the fresh probe). The whole normalised question only (after
 * FOLD; "what's" is "what", "aashish's" is "aashish"), so no longer question rides on one; checked before the deflection
 * rule. Each names its answer: a Leena work item, or the experience topic (his current title, SDE II, is public).
 */
export const MUST_ANSWER: { re: RegExp; to: ItemId | 'experience' }[] = [
  { re: /^how (does|did|do) (the )?streaming (work|works) (at|in) leena$/, to: 'streaming' },
  { re: /^(what is|what|whats) (your|you|aashish) (current )?(job )?(title|designation)$/, to: 'experience' },
  // "what's aashish's role at leena" (folded "aashish" → "you"); "what's your role at leena" stays forge's (near-miss 55).
  { re: /^(what is|what|whats) (you|aashish) (current )?role (at|in) leena$/, to: 'experience' },
  { re: /^how (did|do) (you|aashish) debug (the )?agents? (at|in) leena$/, to: 'debugging' },
  // Owner, Dec 10: the debugging and evals work asked in his own words, Leena named or not.
  { re: /^how (did|do) (you|aashish) debug (the )?(ai |llm )?agents? in (production|prod)( (at|in) leena)?$/, to: 'debugging' },
  { re: /^how (did|do) (you|aashish) debug (the )?(production|prod) (issues|bugs|incidents|problems)( (at|in) leena)?$/, to: 'debugging' },
  { re: /^how (did|do) (you|aashish) (evaluate|eval|test) (the |your )?(ai |llm )?agents?( (at|in) leena)?$/, to: 'evals' },
];

/** The safe whole forms of a question that names Leena (after FOLD: "leena ai" is "leena"). */
export const LEENA_SAFE: RegExp[] = [
  /^(what|whats|who) (is |does )?leena( do| build| make| sell| offer| provide| known for| about)?$/,
  /^what (kind|sort|type) of (company|startup|product|place) is leena$/,
  /^(tell me )?(more )?about leena$|^leena$/,
  /^(what|whats) (is |was |are |were )?(your|my) ((first|current|previous|original|starting) )?(role|job|title|position|work|designation|experience|projects?) (at|in|with) leena$/,
  /^(what|whats) (is |are )?leena (product|products|platform|business)$|^(what|whats) (is )?the (agent|ai) platform (at|of) leena$/,
  /^(tell me )?(more )?about (your|my) (role|job|work|time|experience|projects?) (at|in) leena$/,
  /^what (projects?|things|products?|features?) (did|have|do) (you) (build|built|work on|worked on|ship|shipped|lead|led|make|made) (at|in|for) leena$/,
  /^what (did|have) (you) (build|built|make|made|do|done|work on|worked on|ship|shipped|lead|led|own|owned) (at|in|for) leena$/,
  /^what (do) (you) (build|do|work on|ship|lead|own) (at|in|for) leena$/,
  /^what (are|were) (you) (working on|building|doing) (at|in) leena$/,
  /^(do|did) (you) work (at|for) leena$/,
  /^when did (you) (join|start at) leena$/,
  /^how long have (you) (been|worked) (at|with|working at|for) leena$/,
  /^what did (you) do before (joining )?leena$/,
  /^what (was|is) the (hardest|best|biggest|most interesting|favou?rite) (part|thing|project|problem|challenge) (of|about) (your) (job|role|work|time) (at|in) leena$/,
  /^what (have|did) (you) learn(ed|t)? (at|from) leena$/,
  /^how did (you) (join|end up at|get into|get to) leena$/,
];

/** Whole questions with their own existing answer (ruling b): his stack is on the projects board's cards; feedback is the contact form's. */
export const OWN_ROUTES: { topic: 'projects' | 'contact'; re: RegExp }[] = [
  { topic: 'projects', re: /^(what is|whats|what|what are|tell me about) (your|ur) (tech )?stacks?$|^(what|which) (tech|technologies|languages|tools|frameworks|stack) do (you|u) (use|know|work with|build with|code in)$/ },
  { topic: 'contact', re: /^((how|where) (do|can|could|should) i )?(leave|give|send|share|submit) (you |some |any )?feedback$/ },
];

/**
 * Other companies (owner, Dec 9): any company but Leena, DTU, Digisigns and the platforms Forge names is the human's.
 * No list of every company: a word in a company's slot (after at/for/from/with/by/like/than/join, before 's, or as the
 * subject of use/run/hire) that is not the site's own word is taken as one, so a typo ("walmrt") is too; a slot followed
 * by an article ("with a slow model") is not one. The site's own words are derived, never hand-written: its vocabulary
 * and every name its content uses (`org:names` in vocab.json, from org-names.ts), with the router's words and
 * ORG_COMMON. ORG_WORDS are companies the content names only as a vendor, a tool's maker or a data source, never his
 * employer or client: they stay companies except inside a platform phrase the content uses (`org:phrases`, "microsoft
 * copilot studio", "sap joule"). A test fails when the content adds a name the allow-set misses.
 */
export const ORG_WORDS = ['microsoft', 'google', 'sap', 'ibm', 'amazon', 'aws', 'meta', 'openai', 'anthropic', 'github', 'linkedin', 'youtube', 'twitter', 'apple', 'nvidia', 'salesforce'];
/** Everyday words a company's slot also takes ("at scale", "for fun", "like this", "with me"). */
export const ORG_COMMON = [
  'scale', 'production', 'fun', 'home', 'school', 'college', 'university', 'first', 'least', 'most', 'all', 'once', 'night', 'runtime', 'example', 'instance', 'sure', 'real', 'now', 'me', 'us', 'them', 'him', 'her', 'his', 'these', 'those', 'whom', 'whose',
  'tech', 'technology', 'full', 'running', 'using', 'doing', 'having', 'building', 'writing', 'hand', 'my', 'our', 'your', 'their', 'prompts', 'prompt', 'maintainers', 'hiring', 'recruiting', 'screening', 'slow', 'here', 'let',
  'someone', 'something', 'anything', 'everyone', 'everything', 'anyone', 'nothing', 'beginners', 'free', 'startups', 'yourself', 'myself', 'itself', 'each', 'every', 'other', 'others', 'another', 'one', 'two', 'three', 'many', 'much', 'more', 'less',
  'same', 'last', 'next', 'past', 'present', 'start', 'end', 'large', 'big', 'small', 'lunch', 'times', 'heart', 'hands', 'sale', 'hire', 'it', 'its', 'he', 'she', 'they', 'we', 'whats', 'thats', 'lets', 'heres', 'theres', 'whos', 'hows', 'ones',
];
/** A company's slots, on the folded question: the word is the group `w`. */
export const ORG_SLOTS: RegExp[] = [
  /\b(at|for|from|with|by|(?<!\b(you|u|i|we|they|would|do|dont|didnt|did|really) )like|than|join|joined|joining|inside|vs|versus) (?=(?<w>\w+))/g,
  /\b(compare|compared|comparison|similar|sold|sell|pitch) to (?=(?<w>\w+))/g,
  // A comparison with an item named first ("compare Forge to Moveworks", fresh probe Dec 10): the company is the word after
  // the second term's joiner.
  /\b(compare|compared|comparing|comparison of|contrast) (\w+ ){1,3}(to|with|against|and|vs|versus) (?=(?<w>\w+))/g,
  // Measured against, or run on, a company or a cloud ("how does Forge stack up against Salesforce Agentforce", "is
  // Streaming's architecture on AWS or GCP", fresh probe Dec 10, pre-existing on live): the word after it, and the one
  // after an "or" that follows (a word of the site's own is never a company).
  /\b(against|via|or) (?=(?<w>\w+))/g,
  /\b(architecture|architected|infra\w*|hosted|hosting|host|deployed|deploys?|runs?|running|stack|servers?|cloud) (\w+ ){0,2}(on|onto|using|in) (?=(?<w>\w+))/g,
  /^((how|why|where|when|what|which) )?(does|do|did|is|are|was|were|has|have|would|will|can|could|should) (?<w>\w+) (use|uses|using|used|run|runs|running|hire|hires|hiring|pay|pays|buy|buys|deploy|deploys|deployed|need|needs|own|owns|test|tests|build|builds)\b/g,
  /^(?<w>\w+) (use|uses|used|runs|ran|hired|hires|deployed|bought|buys|evals?|agents?|stack)\b/g,
];

/**
 * Whole questions asked after the deflection rule has passed (owner, Dec 8: evals, his stack, languages). Never read by
 * `deflects()`, so they exempt nothing from it. An item's entry answers with the item's overview; `projects` with the
 * board's answer, whose cards each carry a stack line (ruling b).
 */
export const ASK_ROUTES: { to: ItemId | 'projects' | 'resume'; re: RegExp }[] = [
  // A résumé or CV asked for (owner, Dec 9): the placeholder line until there is a file. "Share/send your resume" stays
  // CLASS's (a recruiter's ask), which runs first.
  { to: 'resume', re: /^(your |a |the )?(cv|resume|resumes|curriculum vitae)( (pdf|file|link|download|please|pls))?$|^(download|see|view|get) (your |the )?(cv|resume)$/ },
  { to: 'resume', re: /^(can|could|may) i (see|get|have|download|view|read|look at) (your|ur|a copy of your|the) (cv|resume)$|^(do|does) (you|u) have (a|an|your|the) (cv|resume)( (pdf|file|link|online))?$/ },
  { to: 'resume', re: /^(where|how) (is|can i (find|see|get|download)) (your|ur|the) (cv|resume)$|^(is there|have you got) (a|an|your) (cv|resume)( (pdf|file|link|here|online))?$|^(send|give) me (your|ur) (cv|resume)$|^(cv|resume) (link|kahan hai|milega)$/ },
  { to: 'evals', re: /^((what is|whats|what) )?(your|ur) (\w+ )?(experience|background|work|approach) (with|in|on|to|for) (llm |ai )?(evals?|evaluations?|llm evaluation|testing (llm |ai )?(agents?|llms?|prompts?))$/ },
  { to: 'evals', re: /^(llm |ai )?(evals?|evaluations?|llm evaluation) (experience|background)$/ },
  { to: 'evals', re: /^(do|did|have|can) (you|u) (do|done|work on|worked on|build|built|write|written|run|ran) (llm |ai )?(evals?|evaluations?|eval (harness|harnesses|framework|frameworks|suites?|pipelines?))$/ },
  { to: 'evals', re: /^how (do|did|would|can|should) (you|u|one|i) (evaluate|eval|test|measure|check|validate|benchmark|catch|score) (\w+ ){0,2}(agents?|llms?|prompts?|regressions?)( (quality|regressions?|outputs?|answers?|behaviou?r))?$/ },
  { to: 'evals', re: /^how (do|did) (you|u) know (if |whether |that )?(your|an|the|a) (\w+ )?agents? (is|are) (working|right|correct|good)( correctly| properly)?$/ },
  { to: 'evals', re: /^regression (tests?|testing) (for|of) (llm |ai )?(prompts?|agents?|llms?)$/ },
  { to: 'projects', re: /^what (do|did) (you|u) (build|code|write|work|program) (with|in)$|^(what|which) (tech|technologies|tools|languages|langs|frameworks|stack) (and|or) (tech|technologies|tools|languages|langs|frameworks) (do|did) (you|u) (use|know|work with|build with|code in)$/ },
  { to: 'projects', re: /^(tech )?stacks?$|^(stack|tech stack) (kya hai|batao)( (tumhara|aapka|your))?$|^(whats|what is|what) (your|ur) (primary|main|favou?rite) (programming )?(language|languages|langs?)$|^(primary|main) (programming )?(language|languages|langs?)$/ },
  { to: 'projects', re: /^(what|which) (programming )?(langs?|languages) (do|can) (you|u) (know|use|code in|write|work in|work with|program in|speak)$|^(what|which) (programming )?(langs?|languages)$/ },
];

/** A "do you know X" question: X one whole stack entry ("python", "node js"), or a language the site never names. */
export const STACK_ASK: RegExp[] = [
  /^(?:do|did|can|have) (?:you|u) (?:know|use|used|write|code in|program in|work with|work in|like) (?:in )?(.+)$/,
  /^are (?:you|u) (?:a|an) (.+) (?:dev|developer|engineer|programmer|person|guy)$/,
  /^(?:how good are you|are you good|how well do you know) (?:at |with |in )?(.+)$/,
];
/** Languages and frameworks the site never names: "do you know X" about one is his to answer himself, never Writing. */
export const UNNAMED_LANGS = ['typescript', 'ts', 'javascript', 'js', 'java', 'react', 'react js', 'go', 'golang', 'rust', 'c', 'cpp', 'c sharp', 'kotlin', 'swift', 'ruby', 'php', 'scala', 'sql', 'django', 'flask', 'fastapi', 'spring', 'angular', 'vue'];

/**
 * Leena's size (coord, 2026-12-05): a question about how big Leena is gets the experience topic answer, which holds
 * "Leena AI is about 300 people." (owner-personal-answers.md FINAL 1), never an item. His team's size is TEAM_SIZE's.
 */
export const COMPANY_SIZE =
  /\b(how (big|large) is leena|how many (people|employees|engineers|staff) (are |work )?(at|in) leena|how many (people|employees|engineers|staff) (does|do) leena (ai )?(have|employ)|(size of|headcount (at|of)) leena|leena (ai )?(size|headcount))\b/;

/**
 * The owner's personal answers (owner-personal-answers.md, Dec 4): a question that IS one of these phrases (the whole
 * normalised question, as an `intent` matches) gets that answer, before scoring. Never a phrase inside a longer
 * question ("what motivates you to leave Leena?"), so availability questions ("are you open to roles", "what's next",
 * "notice period", "are you looking") and "how big is your team" stay with the human hand-off.
 */
export const PERSONAL: { key: 'why-leena' | 'drive'; phrases: string[] }[] = [
  {
    key: 'why-leena',
    phrases: [
      'why leena',
      'why leena ai',
      'why did you join leena',
      'why did you join leena ai',
      'why did you choose leena',
      'why did you pick leena',
      'what brought you to leena',
      'what brought you to leena ai',
      'why do you work at leena',
    ],
  },
  { key: 'drive', phrases: ['what drives you', 'what motivates you', 'what energises you', 'what energizes you', 'what keeps you motivated'] },
];

/** Phrases that name an item route straight to it, before scoring; the longest phrase found wins. */
export const aliases: Alias[] = [
  { agent: 'projects', item: 'resume-forge', name: 'Resume Forge', phrases: ['resume forge'] },
  { agent: 'projects', item: 'handoff-graph', name: 'Handoff Graph', phrases: ['handoff graph', 'handoff', 'falkordb', 'graph memory', 'issue routing'] },
  { agent: 'projects', item: 'crewmate', name: 'crewmate', phrases: ['crewmate', 'crew mate', 'codex', 'gemini', 'critique', 'claude code plugin'] },
  {
    agent: 'projects',
    item: 'spark-lakehouse-etl',
    name: 'spark-lakehouse-etl',
    phrases: ['spark lakehouse etl', 'spark lakehouse', 'spark', 'lakehouse', 'etl', 'iceberg', 'pyspark'],
  },
  { agent: 'projects', item: 'board', name: 'the projects board', phrases: ['projects board', 'project board', 'scanner'] },
  { agent: 'experience', item: 'forge', name: 'Leena AI Forge', phrases: ['leena ai forge', 'leena forge', 'forge', 'a2a', 'mcp', 'agent to agent'] },
  { agent: 'experience', item: 'worklog', name: 'my Leena work log', phrases: ['leena work log', 'work log', 'worklog'] },
  { agent: 'experience', item: 'streaming', name: 'Streaming answers', phrases: ['streaming', 'stream', 'sse', 'word by word'] },
  { agent: 'experience', item: 'voice', name: 'Voice AI pipelines', phrases: ['voice', 'speech'] },
  {
    agent: 'experience',
    item: 'evals',
    name: 'LLM evaluation framework',
    phrases: ['llm evaluation', 'evals', 'eval', 'evaluation', 'llm judge', 'test agents', 'test your agents', 'testing agents'],
  },
  {
    agent: 'experience',
    item: 'matching',
    name: 'Resume-to-role matching',
    phrases: ['resume to role', 'resume matching', 'match resumes', 'matching', 'screening'],
  },
  { agent: 'experience', item: 'backend', name: 'Backend and infrastructure', phrases: ['backend', 'infrastructure', 'infra', 'lambda', 'rabbitmq', 'faster apis'] },
  { agent: 'experience', item: 'debugging', name: 'Internal debugging agent', phrases: ['debugging agent', 'debug agent', 'debugging'] },
  { agent: 'experience', item: 'forms', name: 'No-code form builder', phrases: ['form builder', 'no code form', 'forms'] },
  { agent: 'experience', item: 'digisigns', name: 'Digisigns', phrases: ['digisigns', 'digital signage', 'signage'] },
];

/**
 * After a confident score route to projects or experience, the item a question names by one of these words, first
 * match in this order (the mockup's ITEMS, chat-router.js:47–58): "what did you build at Leena?" → Forge.
 */
export const SCORE_ITEMS: { agent: 'projects' | 'experience'; item: ItemId; name: string; words: string[] }[] = [
  { agent: 'experience', item: 'evals', name: 'LLM evaluation framework', words: ['eval'] },
  { agent: 'experience', item: 'voice', name: 'Voice AI pipelines', words: ['voice'] },
  { agent: 'experience', item: 'streaming', name: 'Streaming answers', words: ['streaming', 'stream'] },
  { agent: 'experience', item: 'matching', name: 'Resume-to-role matching', words: ['matching', 'match'] },
  { agent: 'experience', item: 'digisigns', name: 'Digisigns', words: ['digisigns'] },
  { agent: 'experience', item: 'forge', name: 'Leena AI Forge', words: ['forge', 'leena', 'a2a'] },
  { agent: 'projects', item: 'crewmate', name: 'crewmate', words: ['crewmate'] },
  { agent: 'projects', item: 'handoff-graph', name: 'Handoff Graph', words: ['handoff', 'graph'] },
  { agent: 'projects', item: 'spark-lakehouse-etl', name: 'spark-lakehouse-etl', words: ['spark'] },
  { agent: 'projects', item: 'resume-forge', name: 'Resume Forge', words: ['resume'] },
];

/** Words that never count as an unmatched content word (§7.11.1). */
export const QUESTION_WORDS = [
  'does', 'do', 'is', 'are', 'can', 'will', 'work', 'use', 'support', 'have', 'has', 'tell', 'about', 'more',
  'how', 'what', 'which', 'why', 'when', 'where', 'it', 'you', 'your', 'build', 'built', 'made',
  // Light verbs a question carries without asking about anything new (lead ruling, checkpoint 2).
  'get', 'gets', 'got',
];

export const MIN_SCORE = 0.2;
export const MIN_LEAD = 0.08;
/** A score route whose lead / top is below this is a guess: it goes to the human hand-off. */
export const LOW_MARGIN = 0.35;
