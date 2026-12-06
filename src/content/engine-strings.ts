// Every string the engine writes itself (§9.2), filled with sample values, for the denylist and metric checks.
import { ABOUT_THIS } from './about-this';
import { answers, directRules, TEMPLATES } from './answers';
import { ARTS, EXP_IDS, SLUGS } from './ids';
import { panels } from './conversation';
import { panelActs } from './panel-acts';
import { aliases } from './router-index';
import { site } from './site';

const AGENTS = ['projects', 'experience', 'writing', 'aashish'];

export function engineStrings(): string[] {
  const out: string[] = [];
  for (const r of directRules) {
    out.push(r.neutral);
    if (r.polar) out.push(r.polar);
  }
  const items = [...SLUGS, ...EXP_IDS, 'board', 'worklog'];
  const names = aliases.map((a) => a.name);
  for (const a of AGENTS) {
    out.push(TEMPLATES.agent(a));
    for (const i of items) out.push(TEMPLATES.agentItem(a, i), TEMPLATES.names(i, a));
    out.push(TEMPLATES.leads(a, '0.42'));
  }
  out.push(TEMPLATES.noOwner, TEMPLATES.removed);
  for (const art of ARTS) out.push(TEMPLATES.askThis(art));
  // "ask about this" (Task 46): its disclosure line and its trace, per panel.
  for (const t of Object.values(ABOUT_THIS))
    out.push(TEMPLATES.askThis(`${t.agent} · ${t.item}`), site.contactUnit.trace.routed(t.agent, t.name));
  for (const n of names) out.push(TEMPLATES.related(n));
  for (const a of Object.values(answers)) {
    if (a.short) out.push(a.short);
    if (a.shortPhone) out.push(a.shortPhone);
  }
  const t = site.contactUnit.trace;
  out.push(
    t.firstIdle,
    t.nextIdle,
    t.filled,
    // "starter k of n" for every count of starters a row can show (batch F items 3 and 8).
    ...site.contactUnit.starters.flatMap((_, n) => site.contactUnit.starters.slice(0, n + 1).map((_, k) => t.starter(k + 1, n + 1))),
    t.copied(site.email),
    t.address(site.email),
    t.typeFirst,
    ...site.contactUnit.topics.map(t.topic),
    // The labels and placeholder the composer writes as attributes (Task 29).
    site.contactUnit.aria.send,
    site.contactUnit.aria.askPlate,
    ...site.contactUnit.topics.map(site.contactUnit.aria.topic),
    site.contactUnit.placeholder.next,
    t.formIdle,
    t.formValid,
    t.sending,
    t.sent('you@example.com'),
    t.failed(site.email),
    t.throttled,
    t.timedOut(site.email),
    ...Object.values(site.contactUnit.invalid).map(t.invalid),
    // The inline reason in the FORM header's alert (Task 30).
    ...Object.values(site.contactUnit.invalid),
    t.formClosed,
    t.noOwner,
    ...AGENTS.flatMap((a) => names.map((n) => t.routed(a, n))),
    ...AGENTS.map((a) => t.routed(a, 'leads by 0.42')),
    // The bar label (Task 37, §7.7): each section label and name, and the counter for each panel.
    ...site.nav.flatMap((n) => [n.bar, n.label]),
    ...ARTS.map((art, i) => `${i + 1} / ${ARTS.length} · ${panels[art].name}`),
    // The panel action row (Task 38, §7.8): the field value "ask about this" writes, and a failed copy's trace.
    ...ARTS.map((art) => panelActs.tellMore(panels[art].name)),
    ...ARTS.map((art) => panelActs.failed(`https://aashishgupta.tech/#a-${art}`)),
    panelActs.copiedTrace,
    // An inline mailto link's copy (owner): the tag (an attribute CSS draws).
    site.contactUnit.mail.copied,
  );
  return out;
}
