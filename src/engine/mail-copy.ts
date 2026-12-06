// Inline mailto links (owner, 2026-11-29): a visitor with no mail app saw nothing happen. A click (Enter included) on a
// mailto link outside the composer copies the address and marks the link `data-copied` for 1.5 s; CSS draws the
// "Copied ✓" tag beside it from that attribute (no node is added to React's tree, no React text written), and the page's
// polite region says "› address copied: <address>" (not the trace: FORM hides it, CP10 I5). The mailto is still followed.
// Module 'mail', every route; not a writer. No JS: a plain link.
import { contactUnit as cu } from '@/content/contact-unit';
import { announce } from './composer';
import { removeEngAttr, setEngAttr } from './dom';
import type { Mount } from './module';

const SHOW_MS = 1500;

export const mount: Mount = (doc) => {
  const timers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  const onClick = (e: MouseEvent) => {
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="mailto:"]');
    if (!a || a.closest('[data-testid=composer]') || doc.documentElement.getAttribute('data-hydrated') !== '1') return;
    const addr = decodeURIComponent((a.getAttribute('href') ?? '').slice(7).split('?')[0]);
    if (!addr || !navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(addr).then(
      () => {
        if (!a.isConnected) return;
        clearTimeout(timers.get(a));
        setEngAttr(a, 'data-copied', cu.mail.copied);
        timers.set(
          a,
          setTimeout(() => {
            timers.delete(a);
            removeEngAttr(a, 'data-copied');
          }, SHOW_MS),
        );
        // The page's polite region, heard in every composer state (the trace is hidden in FORM, where Contact's links are;
        // the section announcer's own node would be overwritten by the next section).
        announce(cu.trace.copied(addr));
      },
      () => {
        /* the clipboard refused: the mailto still opens, as before */
      },
    );
  };
  doc.addEventListener('click', onClick);
  return () => {
    doc.removeEventListener('click', onClick);
    for (const [a, t] of timers) {
      clearTimeout(t);
      removeEngAttr(a, 'data-copied');
    }
    timers.clear();
  };
};
