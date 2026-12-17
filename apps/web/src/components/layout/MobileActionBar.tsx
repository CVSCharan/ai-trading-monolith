// MobileActionBar (UX-12) — thumb-reach navigation on small screens.
// Mirrors the primary desk destinations plus a Menu button that opens the
// full Sidebar drawer, so phones never need the top hamburger or the rail.

import { Link, useLocation } from 'react-router-dom';
import { Activity, Bot, LayoutDashboard, Menu, Newspaper } from 'lucide-react';
import { cn } from '../../lib/utils';

interface QuickLink {
  to: string;
  label: string;
  icon: typeof Activity;
  /** Match the path exactly instead of by prefix (needed for the `/` root). */
  exact?: boolean;
}

const QUICK_LINKS: QuickLink[] = [
  { to: '/', label: 'Home', icon: Activity, exact: true },
  { to: '/desk', label: 'Desk', icon: LayoutDashboard },
  { to: '/pulse', label: 'Pulse', icon: Newspaper },
  { to: '/bot', label: 'Bot', icon: Bot },
];

export function MobileActionBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { pathname } = useLocation();

  return (
    <nav
      aria-label="Mobile quick actions"
      className="lg:hidden sticky bottom-0 z-30 -mx-4 mt-4 border-t border-slate-800/90 bg-slate-950/95 px-2 backdrop-blur-md"
      style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
    >
      <ul className="flex items-stretch justify-around">
        {QUICK_LINKS.map(({ to, label, icon: Icon, exact }) => {
          const active = exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);
          return (
            <li key={to} className="flex-1">
              <Link
                to={to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-col items-center gap-0.5 rounded-lg px-2 py-2 text-[10px] font-medium transition-colors',
                  active ? 'text-emerald-300' : 'text-slate-400 hover:text-slate-200',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </Link>
            </li>
          );
        })}
        <li className="flex-1">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open full navigation menu"
            className="flex w-full flex-col items-center gap-0.5 rounded-lg px-2 py-2 text-[10px] font-medium text-slate-400 transition-colors hover:text-slate-200"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
            Menu
          </button>
        </li>
      </ul>
    </nav>
  );
}
