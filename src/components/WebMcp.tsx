'use client';
import { useEffect } from 'react';
import { registerPortfolioTool } from '@/lib/webmcp/register';

/** Registers the WebMCP tool after hydration, where the browser has the API (src/lib/webmcp). */
export function WebMcp() {
  useEffect(() => registerPortfolioTool(document), []);
  return null;
}
