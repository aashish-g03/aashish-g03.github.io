/** "Skip to content" (§3.3): the first focusable element, landing on each page's <main id="content">. */
export function SkipLink() {
  return (
    <a href="#content" className="skip-link" data-testid="skip-link">
      Skip to content
    </a>
  );
}
