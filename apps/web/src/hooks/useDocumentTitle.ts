// useDocumentTitle (UX-14) — keeps the browser tab title in sync with the active route.

import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { NAV_GROUPS } from '../components/layout/Sidebar';

const APP_NAME = 'AI Trader';

/** Resolve a human page name from the nav config (single source of truth with the Sidebar). */
export function getPageTitle(pathname: string): string {
  // Longest matching prefix wins so /settings/appearance beats the /settings parent.
  let best = '';
  let bestLen = -1;
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      const paths = [item.to, ...(item.children?.map((c) => c.to) ?? [])];
      for (const p of paths) {
        const matches = p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(`${p}/`);
        if (matches && p.length > bestLen) {
          best = p === item.to ? item.label : (item.children?.find((c) => c.to === p)?.label ?? item.label);
          bestLen = p.length;
        }
      }
    }
  }
  return best || 'Not Found';
}

export function useDocumentTitle(): void {
  const { pathname } = useLocation();

  useEffect(() => {
    const page = getPageTitle(pathname);
    document.title = page === 'Not Found' ? APP_NAME : `${page} · ${APP_NAME}`;
  }, [pathname]);
}
