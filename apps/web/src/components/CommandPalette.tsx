import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Rows3, Search, Sparkles, type LucideIcon } from 'lucide-react';
import { NAV_GROUPS } from './layout/Sidebar';
import { useAuth } from '../context/AuthContext';
import { useThreeEffects } from '../context/EffectsPreferenceContext';
import { useTradingMode } from '../context/TradingModeContext';
import { toast } from './ui/use-toast';

interface PaletteItem {
  id: string;
  label: string;
  group: string;
  icon: LucideIcon;
  /** Navigation target; omitted for instant actions. */
  to?: string;
  /** Instant, non-destructive action. */
  run?: () => void;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { isDemo } = useAuth();
  const { compactDensity, setCompactDensity, threeEnabled, setThreeEnabled } = useThreeEffects();
  const { mode, setMode } = useTradingMode();

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    if (!open) return [];
    const navItems: PaletteItem[] = NAV_GROUPS.flatMap((g) =>
      g.items.flatMap((item) => {
        if (isDemo && !item.demoAllowed) return [];
        const base: PaletteItem[] = [
          { id: `nav:${item.to}`, label: item.label, group: g.title, icon: item.icon, to: item.to },
        ];
        const childItems: PaletteItem[] = (item.children ?? []).map((sub) => ({
          id: `nav:${sub.to}`,
          label: `${item.label} / ${sub.label}`,
          group: g.title,
          icon: item.icon,
          to: sub.to,
        }));
        return [...base, ...childItems];
      }),
    );

    // Instant, non-destructive actions. Trading actions (start/stop, square off)
    // stay on their guarded desks: a blind palette trigger would bypass context
    // and confirmation, so we only jump there instead.
    const actionItems: PaletteItem[] = [
      {
        id: 'action:density',
        label: `Turn ${compactDensity ? 'off' : 'on'} compact density`,
        group: 'Actions',
        icon: Rows3,
        run: () => setCompactDensity(!compactDensity),
      },
      {
        id: 'action:mode',
        label: `Switch to ${mode === 'paper' ? 'LIVE' : 'PAPER'} mode`,
        group: 'Actions',
        icon: ArrowLeftRight,
        run: () => setMode(mode === 'paper' ? 'live' : 'paper'),
      },
      {
        id: 'action:three',
        label: `Turn ${threeEnabled ? 'off' : 'on'} 3D effects`,
        group: 'Actions',
        icon: Sparkles,
        run: () => setThreeEnabled(!threeEnabled),
      },
    ];

    return [...actionItems, ...navItems];
  }, [open, isDemo, compactDensity, setCompactDensity, mode, setMode, threeEnabled, setThreeEnabled]);

  const q = query.trim().toLowerCase();
  const filtered = q
    ? items.filter(
        (item) => item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q),
      )
    : items;

  const activate = (item: PaletteItem) => {
    if (item.to) navigate(item.to);
    if (item.run) {
      item.run();
      toast({ title: item.label, variant: 'default' });
    }
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/75 backdrop-blur-sm pt-20 px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-slate-800 px-4 py-3">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && filtered[0]) activate(filtered[0]);
            }}
            aria-label="Search commands and pages"
            placeholder="Jump or act: density, live mode, Option Chain..."
            className="w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-72 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No matching terminal views.</p>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => activate(item)}
                  className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-left text-xs text-slate-200 hover:bg-sky-500/15 hover:text-white transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-sky-400" />
                    <span className="font-medium">{item.label}</span>
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-slate-500">{item.group}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
