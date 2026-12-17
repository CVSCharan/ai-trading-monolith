import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { PortfolioBar } from '../components/PortfolioBar';
import { SignalFeed, type SignalFeedItem } from '../components/SignalFeed';
import { WatchlistPanel } from '../components/WatchlistPanel';
import { MarketSessionsDashboardCard } from '../components/MarketSessionClocks';
import { MarketRegimeCard } from '../components/MarketRegimeCard';
import { Badge } from '../components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Skeleton, SkeletonMarketGrid, SkeletonMetricCard, SkeletonTable } from '../components/ui/skeleton';
import { QueryErrorState } from '../components/ui/query-feedback';
import { AsOf } from '../components/ui/as-of';
import { useWebSocket } from '../hooks/useWebSocket';
import { fetchJson } from '../lib/api';

interface PaperDashboardResponse {
  portfolio: {
    cashBalance?: string | number;
    totalValue?: string | number;
    dailyPnl?: string | number;
  } | null;
  positions: Array<{
    id: string;
    optionSymbol: string;
    quantity: number;
    entryPrice: string | number;
    currentPrice?: string | number;
    unrealizedPnl?: string | number;
  }>;
  trades: Array<{
    id: string;
    optionSymbol?: string;
    netPnl?: string | number;
    exitTime?: string;
    closedReason?: string;
  }>;
}

export function DashboardPage() {
  const [mode, setMode] = useState<'paper' | 'live'>('paper');

  const { data: paper, dataUpdatedAt: paperUpdatedAt, isLoading, error, refetch, isFetching } = useQuery<PaperDashboardResponse>({
    queryKey: ['paper-portfolio-overview'],
    queryFn: async () => {
      const credentials = { credentials: 'include' as const };
      const [portfolioResponse, positionsResponse, historyResponse] = await Promise.all([
        fetchJson<{ portfolio: PaperDashboardResponse['portfolio'] }>('/api/paper/portfolio', credentials),
        fetchJson<{ positions: PaperDashboardResponse['positions'] }>('/api/paper/positions', credentials),
        fetchJson<{ trades: PaperDashboardResponse['trades'] }>('/api/paper/history?limit=50', credentials),
      ]);
      return {
        portfolio: portfolioResponse.portfolio,
        positions: positionsResponse.positions,
        trades: historyResponse.trades,
      } satisfies PaperDashboardResponse;
    },
    refetchInterval: 10_000,
  });

  const { data: livePositionsData, dataUpdatedAt: livePositionsUpdatedAt } = useQuery<{ positions: PaperDashboardResponse['positions'] }>({
    queryKey: ['live-positions-overview'],
    queryFn: () => fetchJson('/api/live/positions', { credentials: 'include' }),
    enabled: mode === 'live',
    refetchInterval: 10_000,
  });

  const { data: briefData } = useQuery<{
    brief: { headline: string; marketRegime: string; briefType: string; istDate: string } | null;
  }>({
    queryKey: ['market-brief'],
    queryFn: () => fetchJson('/api/news/brief', { credentials: 'include' }),
  });

  const { data: analytics, dataUpdatedAt: analyticsUpdatedAt } = useQuery<{
    totalTrades: number;
    winRatePct: number;
    totalNetPnl: number;
    avgWin: number;
    avgLoss: number;
    profitFactor: number;
    expectancy: number;
    payoffRatio?: number | null;
    avgRMultiple?: number;
    disciplineScorePct?: number | null;
    maxDrawdown: number;
    maxDrawdownPct: number;
  }>({
    queryKey: ['trade-analytics', mode],
    queryFn: () => fetchJson(`/api/trades/analytics?mode=${mode}`, { credentials: 'include' }),
    refetchInterval: 30_000,
  });

  const { events: wsSignalEvents } = useWebSocket(['signals']);

  const capital = Number(paper?.portfolio?.totalValue ?? 0);
  const trades = paper?.trades ?? [];
  const positions = mode === 'live' ? (livePositionsData?.positions ?? []) : (paper?.positions ?? []);
  const dayPnl = mode === 'live' ? (analytics?.totalNetPnl ?? 0) : Number(paper?.portfolio?.dailyPnl ?? 0);
  const tradeCount = mode === 'live' ? (analytics?.totalTrades ?? 0) : trades.length;

  const wins = trades.filter((t) => Number(t.netPnl ?? 0) > 0);
  const losses = trades.filter((t) => Number(t.netPnl ?? 0) < 0);
  const winRatePct = analytics ? analytics.winRatePct : trades.length > 0 ? (wins.length / trades.length) * 100 : null;
  const grossWin = wins.reduce((s, t) => s + Number(t.netPnl ?? 0), 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + Number(t.netPnl ?? 0), 0));
  const profitFactor = analytics ? analytics.profitFactor : grossLoss > 0 ? grossWin / grossLoss : null;

  const recentSignals: SignalFeedItem[] = wsSignalEvents
    .filter((e) => e.channel === 'signals' && e.data && typeof e.data === 'object')
    .slice(0, 6)
    .map((e, idx) => {
      const d = e.data as Record<string, any>;
      return {
        id: String(d['id'] ?? `${e.timestamp}-${idx}`),
        symbol: String(d['optionSymbol'] ?? d['symbol'] ?? 'NIFTY'),
        signalType: String(d['signalType'] ?? d['side'] ?? 'SIGNAL'),
        price: typeof d['price'] === 'number' ? d['price'] : undefined,
        time: new Date(e.timestamp).toLocaleTimeString('en-IN'),
      };
    });

  if (isLoading && !paper) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading dashboard data">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-7 w-60" />
            <Skeleton className="h-3.5 w-72" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-28 rounded-lg" />
            <Skeleton className="h-8 w-28 rounded-lg" />
            <Skeleton className="h-8 w-24 rounded-lg" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SkeletonMetricCard />
          <SkeletonMetricCard />
          <SkeletonMetricCard />
          <SkeletonMetricCard />
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 space-y-3">
          <Skeleton className="h-4 w-44" />
          <SkeletonMarketGrid />
        </div>
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="xl:col-span-7 rounded-xl border border-slate-800 bg-slate-900/40 p-5 space-y-3">
            <Skeleton className="h-5 w-40" />
            <SkeletonTable rows={4} cols={5} />
          </div>
          <div className="xl:col-span-5 rounded-xl border border-slate-800 bg-slate-900/40 p-5 space-y-3">
            <Skeleton className="h-5 w-36" />
            <div className="grid grid-cols-2 gap-3">
              <Skeleton className="h-16 rounded-lg" />
              <Skeleton className="h-16 rounded-lg" />
              <Skeleton className="h-16 rounded-lg" />
              <Skeleton className="h-16 rounded-lg" />
            </div>
          </div>
        </div>
        <div className="grid gap-5 xl:grid-cols-12">
          <div className="xl:col-span-5 rounded-xl border border-slate-800 bg-slate-900/40 p-5 space-y-3">
            <Skeleton className="h-5 w-32" />
            <SkeletonTable rows={4} cols={2} />
          </div>
          <div className="xl:col-span-7 rounded-xl border border-slate-800 bg-slate-900/40 p-5 space-y-3">
            <Skeleton className="h-5 w-36" />
            <SkeletonTable rows={4} cols={4} />
          </div>
        </div>
      </div>
    );
  }

  if (error && !paper) {
    return <QueryErrorState error={error} onRetry={() => void refetch()} title="Dashboard data is unavailable" />;
  }

  return (
    <div className="space-y-5" aria-busy={isFetching}>
      {error && <QueryErrorState error={error} onRetry={() => void refetch()} title="Showing the last loaded dashboard data" />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-white">AI Trader Command Center</h2>
          <p className="text-xs text-slate-400">
            Multi-Broker Options &amp; Algo Portfolio · Intraday IST (09:30–15:00)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Trading mode"
            className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-900/90 p-0.5 text-xs font-medium"
          >
            <button
              type="button"
              onClick={() => setMode('paper')}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                mode === 'paper'
                  ? 'bg-amber-500/20 text-amber-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              PAPER
            </button>
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                mode === 'live'
                  ? 'bg-rose-500/20 text-rose-300 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              LIVE
            </button>
          </div>
          <Link
            to="/strategy/builder"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            Strategy Builder <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            to={mode === 'live' ? '/live-trading' : '/paper-trading'}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              mode === 'live'
                ? 'bg-rose-500 text-white hover:bg-rose-400'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
            }`}
          >
            {mode === 'live' ? 'Live Desk' : 'Paper Desk'} <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      <PortfolioBar
        capital={capital}
        dayPnl={dayPnl}
        winRatePct={winRatePct}
        profitFactor={profitFactor}
        paperTradeCount={tradeCount}
        mode={mode === 'live' ? 'LIVE' : 'PAPER'}
      />

      {briefData?.brief && (
        <Card className="border-sky-500/20 bg-slate-900/70">
          <CardHeader className="flex-row items-center justify-between space-y-0 py-3 px-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge variant="info">{briefData.brief.briefType.replace('_', ' ')}</Badge>
              <Badge variant={briefData.brief.marketRegime === 'HIGH_VOLATILITY' ? 'warning' : 'success'}>
                {briefData.brief.marketRegime}
              </Badge>
              <CardTitle className="text-sm font-medium text-white">{briefData.brief.headline}</CardTitle>
            </div>
            <Link to="/pulse" className="text-xs font-medium text-sky-400 hover:text-sky-300 shrink-0">
              Open Market Pulse →
            </Link>
          </CardHeader>
        </Card>
      )}

      <MarketRegimeCard />

      <MarketSessionsDashboardCard />

      <div className="grid gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 pb-3">
            <div>
              <CardTitle>Open Positions ({mode.toUpperCase()})</CardTitle>
              <CardDescription className="flex items-center gap-2">
                Active NIFTY/BANKNIFTY options contracts
                <AsOf timestamp={mode === 'live' ? livePositionsUpdatedAt : paperUpdatedAt} />
              </CardDescription>
            </div>
            <div className="flex items-center gap-2.5">
              {positions.length > 0 && (
                <Badge variant="outline" className="font-mono tabular-nums text-[11px]">
                  Exposure: {capital > 0
                    ? `${((positions.reduce((s, p) => s + Number(p.entryPrice ?? 0) * Number(p.quantity ?? 0), 0) / capital) * 100).toFixed(1)}%`
                    : '—'}
                </Badge>
              )}
              <Link to="/trade-auditor" className="text-xs font-medium text-sky-400 hover:text-sky-300">
                Open Trade Auditor →
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {positions.length === 0 ? (
              <p className="py-4 text-xs text-slate-400">
                No open {mode} positions right now.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Contract</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Entry</TableHead>
                    <TableHead className="text-right">LTP</TableHead>
                    <TableHead className="text-right">Unrealized P&amp;L</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {positions.map((pos) => {
                    const uPnl = Number(pos.unrealizedPnl ?? 0);
                    return (
                      <TableRow key={pos.id}>
                        <TableCell className="font-mono font-medium text-slate-200">{pos.optionSymbol}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{pos.quantity}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          ₹{Number(pos.entryPrice).toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          ₹{Number(pos.currentPrice ?? pos.entryPrice).toFixed(2)}
                        </TableCell>
                        <TableCell
                          className={`text-right font-mono tabular-nums font-medium ${
                            uPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {uPnl >= 0 ? '+' : ''}₹{uPnl.toFixed(2)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-5">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Portfolio Analytics</CardTitle>
              <CardDescription className="flex items-center gap-2">
                {analytics ? `${analytics.totalTrades} closed ${mode} trades` : `Realized ${mode} metrics`}
                <AsOf timestamp={analyticsUpdatedAt} />
              </CardDescription>
            </div>
            {analytics && analytics.totalTrades > 0 && (
              <div className="flex items-center gap-1.5">
                {analytics.disciplineScorePct !== undefined && analytics.disciplineScorePct !== null && (
                  <Badge variant={analytics.disciplineScorePct >= 80 ? 'success' : 'warning'}>
                    Discipline {analytics.disciplineScorePct}%
                  </Badge>
                )}
                <Badge variant={analytics.totalNetPnl >= 0 ? 'success' : 'danger'}>
                  Net {analytics.totalNetPnl >= 0 ? '+' : ''}₹{analytics.totalNetPnl.toLocaleString('en-IN')}
                </Badge>
              </div>
            )}
          </CardHeader>
          <CardContent>
            {analytics && analytics.totalTrades > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <div className="font-sans text-slate-400">Expectancy / Trade</div>
                  <div className={`mt-1 text-base font-semibold ${analytics.expectancy >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {analytics.expectancy >= 0 ? '+' : ''}₹{analytics.expectancy.toFixed(2)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <div className="font-sans text-slate-400">Max Drawdown</div>
                  <div className="mt-1 text-base font-semibold text-rose-400">
                    -₹{analytics.maxDrawdown.toLocaleString('en-IN')} ({analytics.maxDrawdownPct.toFixed(2)}%)
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <div className="font-sans text-slate-400">Avg Win</div>
                  <div className="mt-1 text-base font-semibold text-emerald-400">
                    +₹{analytics.avgWin.toFixed(2)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <div className="font-sans text-slate-400">Avg Loss</div>
                  <div className="mt-1 text-base font-semibold text-rose-400">
                    -₹{analytics.avgLoss.toFixed(2)}
                  </div>
                </div>
                {analytics.payoffRatio !== undefined && analytics.payoffRatio !== null && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                    <div className="font-sans text-slate-400">Payoff Ratio</div>
                    <div className="mt-1 text-base font-semibold text-sky-300">
                      {analytics.payoffRatio.toFixed(2)}x
                    </div>
                  </div>
                )}
                {analytics.avgRMultiple !== undefined && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                    <div className="font-sans text-slate-400">Avg R / Trade</div>
                    <div className={`mt-1 text-base font-semibold ${analytics.avgRMultiple >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {analytics.avgRMultiple >= 0 ? '+' : ''}{analytics.avgRMultiple.toFixed(2)}R
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="py-4 text-xs text-slate-400">
                No closed {mode} trades recorded yet. Expectancy, drawdown, and average win/loss will appear after your first closed trade.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <SignalFeed signals={recentSignals} />
        </div>
        <div className="xl:col-span-7">
          <WatchlistPanel />
        </div>
      </div>
    </div>
  );
}
