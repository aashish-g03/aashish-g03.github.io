/**
 * The one way the site opens a mail handler: a detached <a href="mailto:…">, appended, clicked, removed. Never
 * `location` assignment, so the T1 guard sees every activation.
 */
export function openMailto(address: string): void {
  const a = document.createElement('a');
  a.href = address.startsWith('mailto:') ? address : `mailto:${address}`;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
}
