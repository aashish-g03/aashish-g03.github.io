// The panel action row (§7.8; the mockup's actOn, chat-mockup.html:1631–1634): "copy link" and "ask about this". Module
// 'acts', not a writer: it hides nothing, so it is mounted in no-beats mode too and survives the soft-failure path (prep
// 38 ruling 23). It is eager: a copy needs the press's own user activation, which a first press waiting on a dynamic
// import would lose on WebKit. The labels are React's spans; the engine only sets `data-copied` (§9.2).
import { panelActs } from '@/content/panel-acts';
import type { ArtId } from '@/content/types';
import { confirmTrace, setTrace } from './composer';
import { removeEngAttr, setEngAttr } from './dom';
import type { Mount } from './module';
import { askAboutHandlers } from './panels';

/** How long the label reads "link copied" (§7.8). */
const COPIED_MS = 1600;

/**
 * The no-API copy (an http LAN URL is not a secure context): a textarea off screen, selected, copied, removed. Selecting
 * focuses it, so the visitor's focus is put back where it was (review r38 M6); `setSelectionRange` for iOS, which ignores
 * `select()` on a read-only field.
 */
function execCopy(text: string): boolean {
  const prev = document.activeElement as HTMLElement | null;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
  document.body.append(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  prev?.focus({ preventScroll: true });
  return ok;
}

export const mount: Mount = (doc) => {
  const timers = new Map<Element, ReturnType<typeof setTimeout>>();

  const copied = (btn: HTMLElement) => {
    clearTimeout(timers.get(btn));
    setEngAttr(btn, 'data-copied', '');
    // A label change on the focused button is not reliably spoken: the polite trace says it (review r38 M7).
    confirmTrace(panelActs.copiedTrace);
    timers.set(
      btn,
      setTimeout(() => {
        timers.delete(btn);
        removeEngAttr(btn, 'data-copied');
      }, COPIED_MS),
    );
  };

  const copy = (btn: HTMLElement, art: ArtId) => {
    const url = `${location.origin}/#a-${art}`;
    const fallback = () => (execCopy(url) ? copied(btn) : setTrace(panelActs.failed(url)));
    if (!navigator.clipboard?.writeText) return fallback();
    navigator.clipboard.writeText(url).then(() => copied(btn), fallback);
  };

  const ask = (sec: HTMLElement, art: ArtId) => {
    const fns = [...askAboutHandlers()];
    if (fns.length) {
      for (const fn of fns) fn(art);
      return;
    }
    // The default until Task 46 registers its handler: the field pre-filled; its input event tells the machine (composer.ts).
    const field = doc.querySelector<HTMLInputElement>('[data-testid=ask-field]');
    if (!field) return;
    field.value = panelActs.tellMore(sec.getAttribute('aria-label') ?? '');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
  };

  const onClick = (e: MouseEvent) => {
    const btn = (e.target as Element | null)?.closest?.<HTMLElement>('.acts [data-act]');
    const sec = btn?.closest<HTMLElement>('[data-u=panel][data-art]');
    if (!btn || !sec) return;
    const art = sec.dataset.art as ArtId;
    if (btn.dataset.act === 'copy') copy(btn, art);
    else if (btn.dataset.act === 'ask') ask(sec, art);
  };
  doc.addEventListener('click', onClick);
  return () => {
    doc.removeEventListener('click', onClick);
    for (const t of timers.values()) clearTimeout(t);
    timers.clear();
  };
};
