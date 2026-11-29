import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { NAV_GROUPS } from './layout/Sidebar';
import { useAuth } from '../context/AuthContext';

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

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const items = NAV_GROUPS.flatMap((g) =>
    g.items.flatMap((item) => {
      if (isDemo && !item.demoAllowed) return [];
      const matchesParent = !q || item.label.toLowerCase().includes(q) || g.title.toLowerCase().includes(q);
      const base = matchesParent ? [{ ...item, group: g.title }] : [];
      const childItems = (item.children ?? [])
        .filter((sub) => !q || sub.label.toLowerCase().includes(q) || item.label.toLowerCase().includes(q))
        .map((sub) => ({
          to: sub.to,
          label: `${item.label} / ${sub.label}`,
          icon: item.icon,
          demoAllowed: item.demoAllowed,
          group: g.title,
        }));
      return [...base, ...childItems];
    }),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/75 backdrop-blur-sm pt-20 px-4"
      onClick={onClose}
    >
      <div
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
              if (e.key === 'Enter' && items[0]) {
                navigate(items[0].to);
                onClose();
              }
            }}
            placeholder="Jump to page (Dashboard, Scanner, Option Chain, Live...)"
            className="w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
          />
          <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-72 overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No matching terminal views.</p>
          ) : (
            items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => {
                    navigate(item.to);
                    onClose();
                  }}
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
