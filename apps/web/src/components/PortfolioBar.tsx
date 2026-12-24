import { Badge } from './ui/badge';
import { Card, CardContent } from './ui/card';
import { InfoTip } from './ui/PageGuide';

export interface PortfolioBarProps {
  capital: number;
  dayPnl: number;
  winRatePct: number | null;
  profitFactor: number | null;
  paperTradeCount: number;
  mode: 'PAPER' | 'LIVE';
}

export function PortfolioBar({
  capital,
  dayPnl,
  winRatePct,
  profitFactor,
  paperTradeCount,
  mode,
}: PortfolioBarProps) {
  const isPositive = dayPnl >= 0;

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="inline-flex items-center">
              Available Capital
              <InfoTip label="Available Capital" text="Margin or virtual cash available for new positions in the selected mode." />
            </span>
            <Badge variant={mode === 'LIVE' ? 'danger' : 'warning'}>{mode}</Badge>
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-white">
            ₹{capital.toLocaleString('en-IN')}
          </div>
          <div className="mt-1 text-xs text-slate-500">{mode === 'LIVE' ? 'Real broker capital' : 'Virtual paper capital'}</div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <div className="text-xs text-slate-400 inline-flex items-center">
            Today&apos;s P&amp;L
            <InfoTip label="Today's P&L" text="Realized profits/losses plus live mark-to-market (MTM) on open positions." />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              isPositive ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {isPositive ? '+' : ''}₹{dayPnl.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Daily loss guardrail active</div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <div className="text-xs text-slate-400 inline-flex items-center">
            Win Rate &amp; PF
            <InfoTip label="Profit Factor" text="Profit Factor = gross profits ÷ gross losses. Above 1.3 indicates a healthy edge." />
          </div>
          <div className="mt-2 flex items-baseline gap-2 font-mono text-2xl font-semibold tabular-nums text-white">
            <span>{winRatePct === null ? '—' : `${winRatePct.toFixed(1)}%`}</span>
            <span className="text-sm text-sky-400">PF {profitFactor === null ? '—' : profitFactor.toFixed(2)}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">From recent closed trades</div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <div className="text-xs text-slate-400">Closed Trades</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-white">{paperTradeCount}</div>
          <div className="mt-1 text-xs text-slate-500">Latest loaded history</div>
        </CardContent>
      </Card>
    </div>
  );
}
