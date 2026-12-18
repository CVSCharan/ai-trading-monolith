// ModeToggle — shared PAPER/LIVE segmented control for the trading mode context.

import { useTradingMode, type TradingMode } from '../../context/TradingModeContext';

const MODE_STYLES: Record<TradingMode, string> = {
  paper: 'bg-amber-500/20 text-amber-300 shadow-sm',
  live: 'bg-rose-500/20 text-rose-300 shadow-sm',
};

export function ModeToggle() {
  const { mode, setMode } = useTradingMode();

  return (
    <div
      role="group"
      aria-label="Trading mode"
      className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 text-xs font-medium"
    >
      {(['paper', 'live'] as const).map((m) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => setMode(m)}
          className={`rounded-md px-2.5 py-1 transition-colors ${
            mode === m ? MODE_STYLES[m] : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {m.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
