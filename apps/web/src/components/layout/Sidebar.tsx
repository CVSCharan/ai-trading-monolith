import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  LayoutDashboard,
  LineChart,
  Lock,
  Newspaper,
  ScrollText,
  Settings,
  ShieldAlert,
  TrendingUp,
  UserCircle2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/utils';

export interface SubNavItem {
  to: string;
  label: string;
}

export interface NavItem {
  to: string;
  label: string;
  icon: typeof Activity;
  demoAllowed: boolean;
  children?: SubNavItem[];
}

export const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Desk',
    items: [
      { to: '/', label: 'Dashboard', icon: Activity, demoAllowed: true },
      { to: '/desk', label: 'Trading Desk', icon: LayoutDashboard, demoAllowed: true },
      { to: '/pulse', label: 'Market Pulse & AI', icon: Newspaper, demoAllowed: true },
      { to: '/bot', label: 'Bot Control', icon: Bot, demoAllowed: true },
      { to: '/option-chain', label: 'Option Chain', icon: Layers, demoAllowed: true },
    ],
  },
  {
    title: 'Strategy & Lab',
    items: [
      { to: '/strategy/builder', label: 'Strategy Builder', icon: LineChart, demoAllowed: true },
      { to: '/backtest', label: 'Backtests', icon: BarChart3, demoAllowed: true },
      { to: '/trade-auditor', label: 'Trade Auditor', icon: TrendingUp, demoAllowed: true },
      {
        to: '/academy',
        label: 'Strategy Handbook',
        icon: BookOpen,
        demoAllowed: true,
        children: [
          { to: '/academy/curriculum', label: 'Zero-to-Trader Path' },
          { to: '/academy/strategy', label: 'Strategy Mechanics' },
          { to: '/academy/verification', label: 'Cross-Verify Protocol' },
          { to: '/academy/greeks', label: 'Options Greeks' },
          { to: '/academy/calculator', label: 'Interactive Verifier' },
          { to: '/academy/regulatory', label: 'Regulatory Invariants' },
          { to: '/academy/glossary', label: 'Nomenclature & IDs' },
        ],
      },
    ],
  },
  {
    title: 'Execution & Risk',
    items: [
      { to: '/paper-trading', label: 'Paper Trading', icon: Activity, demoAllowed: true },
      { to: '/live-trading', label: 'Live Trading', icon: ShieldAlert, demoAllowed: false },
      { to: '/audit-logs', label: 'Audit Trail', icon: ScrollText, demoAllowed: true },
      { to: '/profile', label: 'Profile & Devices', icon: UserCircle2, demoAllowed: true },
      {
        to: '/settings',
        label: 'Settings',
        icon: Settings,
        demoAllowed: false,
        children: [
          { to: '/settings/brokers', label: 'Brokers (Groww & Upstox)' },
          { to: '/settings/risk', label: 'Risk Guardrails' },
          { to: '/settings/security', label: 'Security & 2FA' },
          { to: '/settings/appearance', label: 'Appearance & Effects' },
        ],
      },
    ],
  },
];

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const location = useLocation();
  const { isDemo } = useAuth();
  const [expandedMenus, setExpandedMenus] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        if (item.children && location.pathname.startsWith(item.to)) {
          initial[item.to] = true;
        }
      }
    }
    return initial;
  });

  useEffect(() => {
    for (const group of NAV_GROUPS) {
      for (const item of group.items) {
        if (item.children && location.pathname.startsWith(item.to)) {
          setExpandedMenus((prev) => (prev[item.to] ? prev : { ...prev, [item.to]: true }));
        }
      }
    }
  }, [location.pathname]);

  const toggleMenu = (to: string) => {
    setExpandedMenus((prev) => ({ ...prev, [to]: !prev[to] }));
  };

  const content = (
    <aside
      className={cn(
        'h-full flex flex-col shrink-0 rounded-2xl border border-slate-800/80 bg-slate-900/75 backdrop-blur-xl shadow-2xl transition-all duration-200',
        collapsed ? 'w-16 p-2.5' : 'w-60 p-3.5',
      )}
    >
      <div
        className={cn(
          'flex gap-2 pb-3.5 border-b border-slate-800/70',
          collapsed ? 'flex-col items-center' : 'items-center justify-between',
        )}
      >
        <Link to="/" onClick={onCloseMobile} className="flex items-center gap-2.5 min-w-0 overflow-hidden">
          <img src="/logo.svg" alt="AI Trader" className="h-8 w-8 shrink-0 rounded-lg" />
          {!collapsed && (
            <div className="min-w-0 truncate">
              <div className="text-sm font-bold tracking-tight text-white truncate">AI Trader</div>
              <div className="text-[11px] text-slate-400 truncate">Quant Options Desk</div>
            </div>
          )}
        </Link>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800/80 hover:text-white transition-colors"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-800/80 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <TooltipPrimitive.Provider delayDuration={150}>
        <nav className="mt-3 space-y-4 flex-1 overflow-y-auto thin-scrollbar pr-0.5">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              {!collapsed && (
                <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.title}
                </div>
              )}
              {group.items.map(({ to, label, icon: Icon, demoAllowed, children }) => {
                const active = to === '/' ? location.pathname === '/' : location.pathname.startsWith(to);
                const locked = isDemo && !demoAllowed;
                const hasChildren = Boolean(children && children.length > 0);
                const isExpanded = hasChildren && !locked && Boolean(expandedMenus[to]);

                const linkEl = (
                  <div key={to} className="space-y-1">
                    <div className="flex items-center gap-1">
                      <Link
                        to={locked ? '#' : hasChildren && children?.[0] ? children[0].to : to}
                        onClick={(e) => {
                          if (locked) {
                            e.preventDefault();
                            return;
                          }
                          if (hasChildren && !collapsed) {
                            setExpandedMenus((prev) => ({ ...prev, [to]: true }));
                          }
                          onCloseMobile();
                        }}
                        aria-label={collapsed ? label : undefined}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex flex-1 min-w-0 items-center rounded-xl py-2 text-sm transition-colors border',
                          collapsed ? 'justify-center px-2' : 'gap-3 px-3',
                          locked
                            ? 'text-slate-400 opacity-75 cursor-not-allowed border-transparent'
                            : active
                            ? 'bg-emerald-500/15 text-emerald-300 font-medium border-emerald-500/30 shadow-sm'
                            : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border-transparent',
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {!collapsed && <span className="flex-1 truncate">{label}</span>}
                        {!collapsed && locked && <Lock className="h-3 w-3 text-slate-400" />}
                      </Link>
                      {!collapsed && hasChildren && !locked && (
                        <button
                          type="button"
                          onClick={() => toggleMenu(to)}
                          aria-label={isExpanded ? `Collapse ${label}` : `Expand ${label}`}
                          className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800/70 hover:text-white transition-colors"
                        >
                          {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        </button>
                      )}
                    </div>

                    {!collapsed && isExpanded && children && (
                      <div className="ml-4 pl-3 border-l border-slate-800/90 space-y-0.5 py-0.5">
                        {children.map((sub, idx) => {
                          const subActive =
                            location.pathname === sub.to ||
                            (idx === 0 && location.pathname === to);
                          return (
                            <Link
                              key={sub.to}
                              to={sub.to}
                              onClick={onCloseMobile}
                              aria-current={subActive ? 'page' : undefined}
                              className={cn(
                                'block rounded-lg px-2.5 py-1.5 text-xs transition-colors truncate',
                                subActive
                                  ? 'bg-emerald-500/10 text-emerald-300 font-medium'
                                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200',
                              )}
                            >
                              {sub.label}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );

                if (!collapsed) return linkEl;

                return (
                  <TooltipPrimitive.Root key={to}>
                    <TooltipPrimitive.Trigger asChild>{linkEl}</TooltipPrimitive.Trigger>
                    <TooltipPrimitive.Portal>
                      <TooltipPrimitive.Content
                        side="right"
                        sideOffset={10}
                        className="z-50 flex items-center gap-1.5 rounded-lg border border-slate-700/85 bg-slate-900/95 px-2.5 py-1.5 text-xs font-medium text-slate-100 shadow-xl backdrop-blur-md animate-in fade-in-0 zoom-in-95"
                      >
                        <span>{label}</span>
                        {locked && <Lock className="h-3 w-3 text-amber-400" />}
                        <TooltipPrimitive.Arrow className="fill-slate-800" />
                      </TooltipPrimitive.Content>
                    </TooltipPrimitive.Portal>
                  </TooltipPrimitive.Root>
                );
              })}
            </div>
          ))}
        </nav>
      </TooltipPrimitive.Provider>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full shrink-0">{content}</div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden p-3 bg-slate-950/70 backdrop-blur-sm">
          <div className="h-full">{content}</div>
          <div className="flex-1" onClick={onCloseMobile} />
        </div>
      )}
    </>
  );
}
