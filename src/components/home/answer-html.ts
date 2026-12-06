// The answer templates' inner markup as strings (§9.2). React cannot hydrate children of a <template> (they live in
// template.content), so the markup is built here and set with dangerouslySetInnerHTML; every text is escaped.
// It mirrors <Words> (one span[data-w] per word) and <Rich>'s marks.
import { site } from '@/content/site';
import type { Answer, Inline, RichText } from '@/content/types';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const words = (s: string) =>
  s
    .split(/(\s+)/)
    .filter(Boolean)
    .map((p) => (/^\s+$/.test(p) ? ' ' : `<span data-w="">${esc(p)}</span>`))
    .join('');
const ext = (on?: boolean) => (on ? ' target="_blank" rel="noopener"' : '');

function mark(i: Inline): string {
  if (typeof i === 'string') return words(i);
  if ('em' in i) return `<em>${words(i.em)}</em>`;
  if ('code' in i) return `<code>${words(i.code)}</code>`;
  if ('link' in i) return `<a href="${esc(i.link.href)}"${ext(i.link.ext)}>${words(i.link.text)}</a>`;
  const c = i.cite;
  const host = c.href.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
  return `<span data-w="">${c.text ? `<b class="num">${esc(c.text)}</b>` : ''}<a class="cite" href="${esc(c.href)}" target="_blank" rel="noopener" aria-label="${esc(`${c.marker}, source: ${c.source}`)}"><span class="cm">${esc(c.marker)} ↗</span><span class="pop" aria-hidden="true"><b>${esc(c.source)}</b><span>${esc(host)}</span></span></a></span>`;
}
const rich = (rt: RichText) => rt.map(mark).join('');

// The visitor's bubble (§7.3): "you asked" and the × sit left of it (the mockup's .ya, chat-mockup.html:563); the engine
// writes only [data-q-text], so the label and the × survive.
const bubble = `<div class="msg you asked" data-q=""><span class="ya"><span class="q-label" data-q-label="">you asked</span><button type="button" class="q-x" data-act="remove" aria-label="${esc(site.contactUnit.aria.removeQ)}">×</button></span><p data-q-text=""></p></div>`;
const agent = `<details class="agent" data-testid="agent-line"><summary><span class="car" aria-hidden="true">▸</span><span data-glyph=""></span><span class="al" data-agent-text=""></span></summary><div class="rm" data-why=""></div></details>`;

export function turnHtml(a: Answer): string {
  const links = a.links.length
    ? `<div class="links-row turn-links">${a.links.map((l) => `<a href="${esc(l.href)}"${ext(l.ext)}>${esc(l.text)}${l.ext ? ' ↗' : ''}</a>`).join('')}</div>`
    : '';
  // An in-site page is marked "›", as everywhere on the site; "↗" is only for an external link in a new tab (uiux U89).
  const open = a.open ? `<p class="turn-open"><a href="${esc(a.open.href)}">${esc(a.open.label)} ›</a></p>` : '';
  return `<div class="turn" data-turn="">${bubble}${agent}<div class="msg tw"><p data-first=""></p><p>${rich(a.text)}</p></div>${links}${open}</div>`;
}

export const leadHtml = `<div class="turn" data-turn="">${bubble}${agent}<p class="msg tw" data-short=""></p></div>`;
