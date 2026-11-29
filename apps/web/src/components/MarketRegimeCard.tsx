import { useQuery } from '@tanstack/react-query';
import { Activity, ShieldAlert, TrendingDown, TrendingUp } from 'lucide-react';
import { Badge } from './ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { fetchJson } from '../lib/api';

interface RegimeEntry {
  symbol: string;
  timeframe: string;
  available: boolean;
  regime: 'TRENDING_BULLISH' | 'TRENDING_BEARISH' | 'CHOP_NO_TRADE';
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  adx: number | null;
  vwap: number | null;
  rsi: number | null;
  superTrendDir: 'BULLISH' | 'BEARISH' | null;
  confluenceScore: number;
  maxScore: number;
  reasons: string[];
}

export function MarketRegimeCard() {
  const { data } = useQuery<{ regimes: RegimeEntry[] }>({
    queryKey: ['market-regime'],
    queryFn: () => fetchJson('/api/market/regime', { credentials: 'include' }),
    refetchInterval: 60_000,
    retry: false,
  });

  const regimes = data?.regimes ?? [];
  if (regimes.length === 0) return null;

  return (
    <Card className="border-slate-800/85 bg-slate-900/65">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 py-3 px-4">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-sky-400" />
          <CardTitle className="text-sm font-semibold text-white">Live Regime &amp; Bias Gate (15m)</CardTitle>
        </div>
        <CardDescription className="text-xs">
          ADX chop filter + Session VWAP + SuperTrend confluence
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2 px-4 pb-4 pt-1">
        {regimes.map((r) => {
          const isBull = r.regime === 'TRENDING_BULLISH';
          const isBear = r.regime === 'TRENDING_BEARISH';
          return (
            <div
              key={r.symbol}
              className="rounded-xl border border-slate-800 bg-slate-950/65 p-3 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-white">{r.symbol}</span>
                  <Badge variant={isBull ? 'success' : isBear ? 'danger' : 'warning'} className="gap-1">
                    {isBull ? (
                      <TrendingUp className="h-3 w-3" />
                    ) : isBear ? (
                      <TrendingDown className="h-3 w-3" />
                    ) : (
                      <ShieldAlert className="h-3 w-3" />
                    )}
                    {r.regime.replace(/_/g, ' ')}
                  </Badge>
                </div>
                <p className="text-[11px] text-slate-400">
                  {r.reasons[0] ?? 'Awaiting 15m candle feed'}
                </p>
              </div>
              {r.available && (
                <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] text-slate-300">
                  <span>ADX {r.adx !== null ? r.adx.toFixed(1) : '—'}</span>
                  <span>RSI {r.rsi !== null ? r.rsi.toFixed(0) : '—'}</span>
                  <span className="text-sky-300">
                    {r.confluenceScore}/{r.maxScore}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
