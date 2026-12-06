'use client';
import { useEffect, useRef } from 'react';
import { site } from '@/content/site';
import { isProductionHost } from './analytics-host';
import { installErrorReporting } from './track';
import { drain } from './v3-events';

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

function loadGa(id: string) {
  if (window.gtag) return;
  const w = window as unknown as { dataLayer: unknown[] };
  w.dataLayer = w.dataLayer || [];
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', id, { send_page_view: false });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.appendChild(s);
}

/**
 * One page_view on mount for `location.pathname`, then one per `v3:route` whose path differs from the last one sent
 * (§9.4). A Home detail open arrives as `/projects/<slug>/` while the URL stays `/`, so `page_location` (what GA4 reads)
 * is built from the path. Routes posted before this mounts are replayed by `drain`.
 */
export function Analytics() {
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (isProductionHost(location.hostname)) loadGa(site.gaId);
    // js_error only where gtag exists: the production host (above), or a test that installs its own capturing gtag.
    const offErrors = window.gtag ? installErrorReporting(window) : () => {};
    const send = (path: string) => {
      if (last.current === path) return;
      last.current = path;
      const page_location = path === location.pathname ? location.href : new URL(path, location.origin).href;
      window.gtag?.('event', 'page_view', { page_path: path, page_location, page_title: document.title });
    };
    send(location.pathname);
    const offRoute = drain('v3:route', ({ path }) => send(path));
    return () => {
      offErrors();
      offRoute();
    };
  }, []);
  return null;
}
