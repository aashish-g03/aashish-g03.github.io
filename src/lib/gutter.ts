// The page's scroll locks (the takeover's data-lock, the board's data-detail) hide the root scrollbar. Where one was
// showing (a classic scrollbar: Windows, Linux), its gutter stays, so nothing behind reflows; where none was (an overlay
// scrollbar, a page that fits, a headless browser that hides them), no gutter appears, which would shift the page.

/** Read just before a lock goes on; a lock already on keeps the reading taken before it (under it there is no bar). */
export function markGutter(): void {
  const html = document.documentElement;
  if (html.hasAttribute('data-lock') || html.hasAttribute('data-detail')) return;
  html.toggleAttribute('data-gutter', innerWidth > html.clientWidth);
}
