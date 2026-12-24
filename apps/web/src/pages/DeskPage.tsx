// ============================================
// DeskPage (UX-01) — unified trading blotter
// Positions · Orders · Trade History · Holdings in one surface,
// with inline position close (paper) and broker holdings.
// ============================================

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { QueryErrorState } from '../components/ui/query-feedback';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '../components/ui/tabs';
import { AsOf } from '../components/ui/as-of';
import { InfoTip, PageGuide } from '../components/ui/PageGuide';
import { FlashNumber } from '../components/ui/flash-number';
import { SkeletonTable } from '../components/ui/skeleton';
import { useTableSort, SortableHeaderCell } from '../components/ui/sortable-table';
import { toast } from '../components/ui/use-toast';
import { useAuth } from '../context/AuthContext';
import { useTradingMode } from '../context/TradingModeContext';
import { useThreeEffects } from '../context/EffectsPreferenceContext';
import { ModeToggle } from '../components/ui/mode-toggle';
import { fetchJson } from '../lib/api';
import { formatINR2, formatSignedINR, pnlTone, toNumber } from '../lib/format';
import { PAPER_CLOSE_COST_INR } from '@groww-trading/shared';

type DeskTab = 'positions' | 'orders' | 'history' | 'holdings';

interface PositionRow {
  id: string;
  optionSymbol: string;
  side?: string;
  quantity: number;
  avgEntryPrice?: string | number;
  entryPrice?: string | number;
  currentPrice?: string | number;
  unrealizedPnl?: string | number;
  openedAt?: string;
}

interface OrderRow {
  id: string;
  optionSymbol: string;
  side: string;
  orderType: string;
  quantity: number;
  limitPrice?: string | number | null;
  status: string;
  filledQuantity?: number | null;
  avgFillPrice?: string | number | null;
  placedAt: string;
  completedAt?: string | null;
}

interface TradeRow {
  id: string;
  optionSymbol: string;
  side: string;
  entryTime: string;
  entryPrice: string | number;
  exitTime?: string | null;
  exitPrice?: string | number | null;
  quantity: number;
  netPnl?: string | number | null;
  exitReason?: string | null;
}

interface HoldingRow {
  symbol: string;
  isin: string;
  quantity: number;
  avgPrice: number;
  ltp: number;
  pnl: number;
  dayChangePct: number;
}

interface PortfolioResponse {
  portfolio: { cashBalance?: string | number; totalValue?: string | number; dailyPnl?: string | number } | null;
}

const TAB_LABELS: Array<{ key: DeskTab; label: string }> = [
  { key: 'positions', label: 'Positions' },
  { key: 'orders', label: 'Orders' },
  { key: 'history', label: 'Trade History' },
  { key: 'holdings', label: 'Holdings' },
];

function statusVariant(status: string): 'success' | 'danger' | 'warning' | 'info' | 'default' {
  const s = status.toUpperCase();
  if (['FILLED', 'COMPLETE', 'COMPLETED', 'TRADED'].includes(s)) return 'success';
  if (['REJECTED', 'CANCELLED', 'CANCELED', 'FAILED'].includes(s)) return 'danger';
  if (['PENDING', 'OPEN', 'PLACED', 'PARTIALLY_FILLED'].includes(s)) return 'warning';
  if (['TRIGGER_PENDING', 'MODIFIED'].includes(s)) return 'info';
  return 'default';
}

function pnlClass(value: unknown): string {
  const tone = pnlTone(value);
  return tone === 'up' ? 'text-emerald-400' : tone === 'down' ? 'text-rose-400' : 'text-slate-300';
}

/** Plain-English meaning of a broker order status, shown under the raw badge. */
function orderStatusPlainEnglish(status: string): string {
  const s = status.toUpperCase();
  if (s === 'FILLED' || s === 'COMPLETE' || s === 'COMPLETED' || s === 'TRADED') return 'Done: your order was fully executed.';
  if (s === 'REJECTED') return 'Rejected: broker did not accept this order.';
  if (s === 'CANCELLED' || s === 'CANCELED') return 'Cancelled: this order was withdrawn before execution.';
  if (s === 'FAILED') return 'Failed: the order could not be sent to the broker.';
  if (s === 'PARTIALLY_FILLED') return 'Partly filled: some quantity executed, the rest is pending.';
  if (s === 'PENDING' || s === 'OPEN' || s === 'PLACED') return 'Waiting: sent to the broker, not executed yet.';
  if (s === 'TRIGGER_PENDING') return 'Waiting for trigger price to be hit.';
  if (s === 'MODIFIED') return 'Changed: price or quantity was updated.';
  return 'Status reported by the broker.';
}

/** Plain-English one-line summary of the open positions book. */
function positionsPlainEnglish(
  mode: 'paper' | 'live',
  positions: PositionRow[],
  unrealizedPnl: number,
): string {
  if (positions.length === 0) {
    return mode === 'paper'
      ? 'Nothing is open in your paper book. You have no simulated risk right now.'
      : 'Nothing is open in your live book. No real capital is at risk right now.';
  }
  const direction = unrealizedPnl >= 0 ? 'up' : 'down';
  return `${positions.length} open ${mode} position${positions.length === 1 ? '' : 's'} worth ${formatSignedINR(unrealizedPnl)} ${direction}. ${
    mode === 'paper'
      ? 'Use Close on any row to square it off at a price you choose.'
      : 'Manage or exit them from the Live Trading Desk.'
  }`;
}

export function DeskPage() {
  const { isSuperAdmin } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<DeskTab>('positions');
  const { mode } = useTradingMode();
  const { compactDensity } = useThreeEffects();
  const [closing, setClosing] = useState<PositionRow | null>(null);
  const [exitPrice, setExitPrice] = useState('');

  const credentials = { credentials: 'include' as const };

  const { data: portfolioData } = useQuery<PortfolioResponse>({
    queryKey: ['desk-portfolio'],
    queryFn: () => fetchJson('/api/paper/portfolio', credentials),
    refetchInterval: 10_000,
  });

  const paperPositions = useQuery<{ positions: PositionRow[] }>({
    queryKey: ['desk-paper-positions'],
    queryFn: () => fetchJson('/api/paper/positions', credentials),
    enabled: mode === 'paper',
    refetchInterval: 10_000,
  });

  const livePositions = useQuery<{ positions: PositionRow[] }>({
    queryKey: ['desk-live-positions'],
    queryFn: () => fetchJson('/api/live/positions', credentials),
    enabled: mode === 'live',
    refetchInterval: 10_000,
  });

  const orders = useQuery<{ orders: OrderRow[] }>({
    queryKey: ['desk-orders'],
    queryFn: () => fetchJson('/api/live/orders', credentials),
    enabled: tab === 'orders',
    refetchInterval: 15_000,
  });

  const history = useQuery<{ trades: TradeRow[] }>({
    queryKey: ['desk-history'],
    queryFn: () => fetchJson('/api/paper/history?limit=100', credentials),
    enabled: tab === 'history',
    refetchInterval: 30_000,
  });

  const holdings = useQuery<{ holdings: HoldingRow[] }>({
    queryKey: ['desk-holdings'],
    queryFn: () => fetchJson('/api/upstox/holdings', credentials),
    enabled: tab === 'holdings',
    retry: false,
    staleTime: 60_000,
  });

  const closeMutation = useMutation({
    mutationFn: ({ id, price }: { id: string; price: number }) =>
      fetchJson<{ netPnl?: number }>(`/api/paper/close/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ exitPrice: price }),
      }),
    onSuccess: (data) => {
      const net = toNumber(data.netPnl);
      toast({
        title: 'Position closed',
        description: `Net P&L ${formatSignedINR(net)}`,
        variant: net >= 0 ? 'success' : 'warning',
      });
      setClosing(null);
      setExitPrice('');
      void qc.invalidateQueries({ queryKey: ['desk-paper-positions'] });
      void qc.invalidateQueries({ queryKey: ['desk-portfolio'] });
      void qc.invalidateQueries({ queryKey: ['desk-history'] });
    },
    onError: (e: Error) => toast({ title: 'Close failed', description: e.message, variant: 'error' }),
  });

  const positions = mode === 'live' ? livePositions : paperPositions;
  const positionRows = positions.data?.positions ?? [];
  const portfolio = portfolioData?.portfolio;
  const dayPnl = toNumber(portfolio?.dailyPnl);
  const openUnrealized = positionRows.reduce((sum, p) => sum + toNumber(p.unrealizedPnl), 0);

  const openCloseDialog = (row: PositionRow) => {
    setClosing(row);
    setExitPrice(String(toNumber(row.currentPrice ?? row.avgEntryPrice ?? row.entryPrice)));
  };

  type TradeSortKey = 'symbol' | 'side' | 'quantity' | 'entry' | 'exit' | 'pnl' | 'closedAt';
  const tradeSort = useTableSort<TradeSortKey, TradeRow>(history.data?.trades ?? [], {
    get: (row, key) => {
      switch (key) {
        case 'symbol':
          return row.optionSymbol;
        case 'side':
          return row.side;
        case 'quantity':
          return row.quantity;
        case 'entry':
          return toNumber(row.entryPrice);
        case 'exit':
          return row.exitPrice != null ? toNumber(row.exitPrice) : null;
        case 'pnl':
          return row.netPnl != null ? toNumber(row.netPnl) : null;
        case 'closedAt':
          return row.exitTime ?? row.entryTime;
      }
    },
    columns: [
      { key: 'symbol', label: 'Contract', numeric: true },
      { key: 'side', label: 'Side', numeric: true },
      { key: 'quantity', label: 'Qty', numeric: true },
      { key: 'entry', label: 'Entry', numeric: true },
      { key: 'exit', label: 'Exit', numeric: true },
      { key: 'pnl', label: 'Net P&L', numeric: true },
      { key: 'closedAt', label: 'Closed', numeric: true },
    ],
  });
  const trades = tradeSort.sorted;
  const positionsError = positions.error;

  return (
    <div className={compactDensity ? 'density-compact space-y-4' : 'space-y-5'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-white">Trading Desk</h2>
          <p className="text-xs text-slate-400">
            One blotter for positions, orders, trade history and broker holdings
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ModeToggle />
          <Button
            variant="outline"
            size="sm"
            onClick={() => void positions.refetch()}
            disabled={positions.isFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${positions.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      <PageGuide
        pageId="desk"
        summary="Unified blotter to monitor open positions, pending orders, closed history, and broker holdings."
        steps={[
          'Use the Paper / Live switch to view simulated vs. real broker books.',
          'Click any column header to sort; in Paper mode you can close positions inline.',
          'Click any trade row in History to open its chart & Trade Auditor breakdown.',
        ]}
      />

      {/* Portfolio summary strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-4 text-xs">
            <div className="text-slate-400 inline-flex items-center">
              Paper Cash
              <InfoTip label="Paper Cash" text="Unallocated virtual cash left in your paper trading account." />
            </div>
            <div className="mt-1 text-base font-semibold text-white">
              <FlashNumber value={portfolio ? toNumber(portfolio.cashBalance) : null} formatted={formatINR2(portfolio?.cashBalance)} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 text-xs">
            <div className="text-slate-400 inline-flex items-center">
              Paper Total Value
              <InfoTip label="Paper Total Value" text="Paper Cash plus current mark-to-market value of all open paper positions." />
            </div>
            <div className="mt-1 text-base font-semibold text-sky-300">
              <FlashNumber value={portfolio ? toNumber(portfolio.totalValue) : null} formatted={formatINR2(portfolio?.totalValue)} />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 text-xs">
            <div className="text-slate-400 inline-flex items-center">
              Paper Day P&amp;L
              <InfoTip label="Paper Day P&L" text="Net profit or loss booked today plus unrealized MTM on open trades." />
            </div>
            <div className={`mt-1 text-base font-semibold ${pnlClass(dayPnl)}`}>
              <FlashNumber value={dayPnl} formatted={formatSignedINR(dayPnl)} />
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as DeskTab)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            {TAB_LABELS.map((t) => (
              <TabsTrigger key={t.key} value={t.key}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {tab === 'positions' && (
            <AsOf timestamp={positions.dataUpdatedAt} className="pr-1" />
          )}
        </div>

        {/* ── Positions ─────────────────────────────────────────── */}
        {tab === 'positions' && (
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <div>
                <CardTitle>Open Positions ({mode.toUpperCase()})</CardTitle>
                <CardDescription>
                  {mode === 'paper'
                    ? 'Inline close squares off a paper position at your exit price'
                    : 'Live positions are closed from the Live Trading Desk'}
                </CardDescription>
              </div>
              {mode === 'live' && (
                <Link to="/live-trading" className="text-xs font-medium text-sky-400 hover:text-sky-300">
                  Live Desk →
                </Link>
              )}
            </CardHeader>
            <CardContent>
              {!positionsError && !positions.isLoading && (
                <p
                  className={`mb-3 rounded-lg border px-3 py-2 text-xs ${
                    positionRows.length === 0
                      ? 'border-slate-800 bg-slate-950/60 text-slate-300'
                      : openUnrealized >= 0
                        ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200'
                        : 'border-rose-500/25 bg-rose-500/10 text-rose-200'
                  }`}
                >
                  {positionsPlainEnglish(mode, positionRows, openUnrealized)}
                </p>
              )}
              {positionsError ? (
                <QueryErrorState error={positionsError} onRetry={() => void positions.refetch()} title="Positions unavailable" />
              ) : positions.isLoading ? (
                <SkeletonTable rows={4} cols={5} />
              ) : positionRows.length === 0 ? (
                <p className="py-4 text-xs text-slate-400">No open {mode} positions right now.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Contract</TableHead>
                      <TableHead>Side</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Entry</TableHead>
                      <TableHead className="text-right">LTP</TableHead>
                      <TableHead className="text-right">Unrealized P&amp;L</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {positionRows.map((pos) => {
                      const entry = toNumber(pos.avgEntryPrice ?? pos.entryPrice);
                      const ltp = toNumber(pos.currentPrice ?? entry);
                      const uPnl = toNumber(pos.unrealizedPnl);
                      return (
                        <TableRow key={pos.id}>
                          <TableCell className="font-mono font-medium text-slate-200">{pos.optionSymbol}</TableCell>
                          <TableCell>
                            <Badge variant={pos.side === 'SHORT' ? 'danger' : 'success'}>
                              {pos.side ?? 'LONG'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums">{pos.quantity}</TableCell>
                          <TableCell className="text-right font-mono tabular-nums">{formatINR2(entry)}</TableCell>
                          <TableCell className="text-right">
                            <FlashNumber value={ltp} formatted={formatINR2(ltp)} />
                          </TableCell>
                          <TableCell className={`text-right font-medium ${pnlClass(uPnl)}`}>
                            <FlashNumber value={uPnl} formatted={formatSignedINR(uPnl)} />
                          </TableCell>
                          <TableCell className="text-right">
                            {mode === 'paper' ? (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openCloseDialog(pos)}
                                disabled={!isSuperAdmin}
                                title={isSuperAdmin ? 'Close this position' : 'DEMO accounts are read-only'}
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Close
                              </Button>
                            ) : (
                              <Link to="/live-trading" className="text-xs text-sky-400 hover:text-sky-300">
                                Manage →
                              </Link>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}

        {/* ── Orders ────────────────────────────────────────────── */}
        {tab === 'orders' && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Order Ledger (Live)</CardTitle>
              <CardDescription>Most recent 100 broker order records with fill state</CardDescription>
            </CardHeader>
            <CardContent>
              {orders.error ? (
                <QueryErrorState error={orders.error} onRetry={() => void orders.refetch()} title="Orders unavailable" />
              ) : orders.isLoading ? (
                <SkeletonTable rows={5} cols={6} />
              ) : (orders.data?.orders.length ?? 0) === 0 ? (
                <p className="py-4 text-xs text-slate-400">No orders recorded yet.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Contract</TableHead>
                      <TableHead>Side</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Filled</TableHead>
                      <TableHead className="text-right">Avg Price</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Placed</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(orders.data?.orders ?? []).map((o) => (
                      <TableRow key={o.id}>
                        <TableCell className="font-mono font-medium text-slate-200">{o.optionSymbol}</TableCell>
                        <TableCell>
                          <Badge variant={o.side === 'SELL' ? 'danger' : 'success'}>{o.side}</Badge>
                        </TableCell>
                        <TableCell className="text-xs text-slate-400">{o.orderType}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{o.quantity}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{o.filledQuantity ?? 0}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {o.avgFillPrice != null ? formatINR2(o.avgFillPrice) : o.limitPrice != null ? formatINR2(o.limitPrice) : '—'}
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusVariant(o.status)}>{o.status}</Badge>
                          <div className="mt-1 max-w-[220px] text-[11px] leading-snug text-slate-400">
                            {orderStatusPlainEnglish(o.status)}
                          </div>
                        </TableCell>
                        <TableCell className="text-right text-xs text-slate-400">
                          {new Date(o.placedAt).toLocaleTimeString('en-IN')}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}

        {/* ── Trade History ─────────────────────────────────────── */}
        {tab === 'history' && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Paper Trade History</CardTitle>
              <CardDescription>Last 100 paper trades with realized P&amp;L and exit reason</CardDescription>
            </CardHeader>
            <CardContent>
              {history.error ? (
                <QueryErrorState error={history.error} onRetry={() => void history.refetch()} title="History unavailable" />
              ) : history.isLoading ? (
                <SkeletonTable rows={5} cols={6} />
              ) : (history.data?.trades.length ?? 0) === 0 ? (
                <p className="py-4 text-xs text-slate-400">No paper trades yet. Place one from the Paper Trading desk.</p>
              ) : (
                <>
                  <span className="sr-only" role="status" aria-live="polite">
                    {tradeSort.announcement}
                  </span>
                  <Table>
                    <TableHeader>
                    <TableRow>
                      <SortableHeaderCell column={tradeSort.columns[0]!} sortKey={tradeSort.sortKey} sortDir={tradeSort.sortDir} onSort={tradeSort.onSort} />
                      <SortableHeaderCell column={tradeSort.columns[1]!} sortKey={tradeSort.sortKey} sortDir={tradeSort.sortDir} onSort={tradeSort.onSort} />
                      <SortableHeaderCell column={{ ...tradeSort.columns[2]!, className: 'text-right' }} sortKey={tradeSort.sortKey} sortDir={tradeSort.sortDir} onSort={tradeSort.onSort} />
                      <SortableHeaderCell column={{ ...tradeSort.columns[3]!, className: 'text-right' }} sortKey={tradeSort.sortKey} sortDir={tradeSort.sortDir} onSort={tradeSort.onSort} />
                      <SortableHeaderCell column={{ ...tradeSort.columns[4]!, className: 'text-right' }} sortKey={tradeSort.sortKey} sortDir={tradeSort.sortDir} onSort={tradeSort.onSort} />
                      <SortableHeaderCell column={{ ...tradeSort.columns[5]!, className: 'text-right' }} sortKey={tradeSort.sortKey} sortDir={tradeSort.sortDir} onSort={tradeSort.onSort} />
                      <TableHead>Reason</TableHead>
                      <SortableHeaderCell column={{ ...tradeSort.columns[6]!, className: 'text-right' }} sortKey={tradeSort.sortKey} sortDir={tradeSort.sortDir} onSort={tradeSort.onSort} />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {trades.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="font-mono font-medium text-slate-200">{t.optionSymbol}</TableCell>
                        <TableCell>
                          <Badge variant={t.side === 'SELL' ? 'danger' : 'success'}>{t.side}</Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{t.quantity}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{formatINR2(t.entryPrice)}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {t.exitPrice != null ? formatINR2(t.exitPrice) : '—'}
                        </TableCell>
                        <TableCell className={`text-right font-mono font-medium tabular-nums ${pnlClass(t.netPnl)}`}>
                          {t.netPnl != null ? formatSignedINR(t.netPnl) : '—'}
                        </TableCell>
                        <TableCell className="text-xs text-slate-400">{t.exitReason ?? 'OPEN'}</TableCell>
                        <TableCell className="text-right text-xs text-slate-400">
                          {t.exitTime ? new Date(t.exitTime).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' }) : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                </>
              )}
            </CardContent>
          </Card>
        )}

        {/* ── Holdings ──────────────────────────────────────────── */}
        {tab === 'holdings' && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Broker Holdings (Upstox)</CardTitle>
              <CardDescription>Long-term delivery holdings from your linked Upstox account</CardDescription>
            </CardHeader>
            <CardContent>
              {holdings.error ? (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-medium">Holdings could not be loaded</p>
                    <p className="mt-0.5 text-amber-200/80">
                      {holdings.error instanceof Error ? holdings.error.message : 'Upstox is not connected.'} Link
                      broker credentials in <Link to="/settings/brokers" className="underline">Settings → Brokers</Link>.
                    </p>
                  </div>
                </div>
              ) : holdings.isLoading ? (
                <SkeletonTable rows={4} cols={5} />
              ) : (holdings.data?.holdings.length ?? 0) === 0 ? (
                <p className="py-4 text-xs text-slate-400">No delivery holdings in the linked account.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Symbol</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Avg Price</TableHead>
                      <TableHead className="text-right">LTP</TableHead>
                      <TableHead className="text-right">Day %</TableHead>
                      <TableHead className="text-right">P&amp;L</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(holdings.data?.holdings ?? []).map((h) => (
                      <TableRow key={`${h.isin}-${h.symbol}`}>
                        <TableCell className="font-mono font-medium text-slate-200">{h.symbol}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{h.quantity}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">{formatINR2(h.avgPrice)}</TableCell>
                        <TableCell className="text-right">
                          <FlashNumber value={h.ltp} formatted={formatINR2(h.ltp)} />
                        </TableCell>
                        <TableCell className={`text-right ${pnlClass(h.dayChangePct)}`}>
                          <FlashNumber
                            value={h.dayChangePct}
                            formatted={`${h.dayChangePct >= 0 ? '+' : ''}${h.dayChangePct.toFixed(2)}%`}
                          />
                        </TableCell>
                        <TableCell className={`text-right font-medium ${pnlClass(h.pnl)}`}>
                          <FlashNumber value={h.pnl} formatted={formatSignedINR(h.pnl)} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}
      </Tabs>

      {/* Inline close confirmation */}
      <Dialog open={closing !== null} onOpenChange={(open) => { if (!open) { setClosing(null); setExitPrice(''); } }}>
        <DialogContent onClose={() => { setClosing(null); setExitPrice(''); }}>
          <DialogHeader>
            <DialogTitle>Close Position</DialogTitle>
            <DialogDescription>
              Square off {closing?.optionSymbol} ({closing?.quantity} qty) with a market-style paper fill at the
              exit price below.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2 text-xs">
            <label className="block text-slate-400" htmlFor="desk-exit-price">
              Exit Price (₹)
            </label>
            <Input
              id="desk-exit-price"
              type="number"
              step="0.05"
              min={0.05}
              value={exitPrice}
              onChange={(e) => setExitPrice(e.target.value)}
              className="font-mono"
            />
            <p className="text-slate-500">
              Estimated net P&amp;L:{' '}
              <span className="font-mono text-slate-300">
                {closing
                  ? (() => {
                      const entry = toNumber(closing.avgEntryPrice ?? closing.entryPrice);
                      const exit = toNumber(exitPrice, entry);
                      const gross =
                        closing.side === 'SHORT'
                          ? (entry - exit) * closing.quantity
                          : (exit - entry) * closing.quantity;
                      return formatSignedINR(gross - PAPER_CLOSE_COST_INR);
                    })()
                  : '—'}
              </span>{' '}
              (includes the ₹{PAPER_CLOSE_COST_INR} simulated cost buffer the API applies)
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => { setClosing(null); setExitPrice(''); }}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={closeMutation.isPending || !exitPrice || Number(exitPrice) <= 0}
              onClick={() => {
                if (closing) closeMutation.mutate({ id: closing.id, price: Number(exitPrice) });
              }}
            >
              {closeMutation.isPending ? 'Closing…' : 'Confirm Close'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
        <ArrowUpRight className="h-3 w-3" />
        Need full controls? Use the{' '}
        <Link to="/paper-trading" className="text-sky-400 hover:text-sky-300">Paper Desk</Link> or{' '}
        <Link to="/live-trading" className="text-sky-400 hover:text-sky-300">Live Desk</Link>.
      </p>
    </div>
  );
}
