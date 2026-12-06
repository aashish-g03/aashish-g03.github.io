/**
 * Home's paths: `/`, and `/index.html` when a static host serves the file directly. The one list the head script, the
 * legacy-hash script (both inline, so they embed it as JSON) and the engine's `atHome()` test against.
 */
export const HOME_PATHS: readonly string[] = ['/', '/index.html'];
