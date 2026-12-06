'use client';

import { useEffect } from 'react';

/** Sets `data-hydrated="1"` on `<html>` once React has hydrated (§9.6). `restoreReadableState()` never touches it. */
export function Hydrated() {
  useEffect(() => {
    document.documentElement.setAttribute('data-hydrated', '1');
  }, []);
  return null;
}
