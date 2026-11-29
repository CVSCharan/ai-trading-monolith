// ============================================
// WatchlistPanel (S8-001: DB-backed Custom Watchlist)
// ============================================

import { useState, useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Bell, Bookmark, Plus, Search, Trash2, TrendingUp, X } from 'lucide-react';
import { Select } from './ui/select';
import { useAuth } from '../context/AuthContext';
import { useWebSocket } from '../hooks/useWebSocket';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Skeleton } from './ui/skeleton';
import { QueryErrorState } from './ui/query-feedback';
import { fetchJson } from '../lib/api';

interface WatchlistItem {
  id: string;
  symbol: string;
  exchange: string;
  segment: string;
  instrumentKey?: string | null;
  notes?: string | null;
}

function resolveWatchlistQuoteKey(item: WatchlistItem): string | null {
  if (item.instrumentKey) return item.instrumentKey;
  if (item.symbol === 'NIFTY') return 'NSE_INDEX|Nifty 50';
  if (item.symbol === 'BANKNIFTY') return 'NSE_INDEX|Nifty Bank';
  return null;
}

interface SearchResult {
  symbol: string;
  name?: string | null;
  exchange: string;
  segment: string;
  instrumentType: string;
}

export function WatchlistPanel() {
  const { isDemo } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [alertSymbol, setAlertSymbol] = useState('NIFTY');
  const [alertCond, setAlertCond] = useState<'ABOVE' | 'BELOW'>('ABOVE');
  const [alertPrice, setAlertPrice] = useState('');
  const [showAlertForm, setShowAlertForm] = useState(false);
  const [triggeredAlert, setTriggeredAlert] = useState<{
    symbol: string;
    currentPrice: number;
    targetPrice: number;
    condition: string;
  } | null>(null);

  const { events: wsEvents } = useWebSocket(['price_alerts']);

  const { data: alertsData, refetch: refetchAlerts } = useQuery<{
    items: Array<{ id: string; symbol: string; condition: string; targetPrice: string }>;
  }>({
    queryKey: ['price-alerts'],
    queryFn: () => fetchJson('/api/alerts', { credentials: 'include' }),
  });

  useEffect(() => {
    const alertEvent = wsEvents.find((e) => e.channel === 'price_alerts');
    if (alertEvent && alertEvent.data) {
      const data = alertEvent.data as {
        symbol: string;
        currentPrice: number;
        targetPrice: number;
        condition: string;
      };
      setTriggeredAlert(data);
      void refetchAlerts();
      const timer = setTimeout(() => setTriggeredAlert(null), 10_000);
      return () => clearTimeout(timer);
    }
  }, [wsEvents, refetchAlerts]);

  const createAlertMutation = useMutation({
    mutationFn: () =>
      fetchJson('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          symbol: alertSymbol,
          condition: alertCond,
          targetPrice: Number(alertPrice),
        }),
      }),
    onSuccess: () => {
      setAlertPrice('');
      setShowAlertForm(false);
      void refetchAlerts();
    },
  });

  const deleteAlertMutation = useMutation({
    mutationFn: (id: string) =>
      fetchJson(`/api/alerts/${id}`, { method: 'DELETE', credentials: 'include' }),
    onSuccess: () => void refetchAlerts(),
  });

  const { data: watchlistData, isLoading, error, refetch } = useQuery<{ items: WatchlistItem[] }>({
    queryKey: ['watchlist'],
    queryFn: () => fetchJson<{ items: WatchlistItem[] }>('/api/watchlist', { credentials: 'include' }),
  });

  const { data: searchData, error: searchError, refetch: refetchSearch } = useQuery<{ results: SearchResult[] }>({
    queryKey: ['watchlist-search', searchQuery],
    enabled: showSearch,
    queryFn: () => fetchJson<{ results: SearchResult[] }>(`/api/instruments/search?q=${encodeURIComponent(searchQuery)}`, {
        credentials: 'include',
      }),
  });

  const addMutation = useMutation({
    mutationFn: (item: { symbol: string; exchange: string; segment: string }) =>
      fetchJson('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(item),
      }),
    onSuccess: () => {
      void refetch();
      setShowSearch(false);
      setSearchQuery('');
    },
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) =>
      fetchJson(`/api/watchlist/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      }),
    onSuccess: () => void refetch(),
  });

  const items = watchlistData?.items ?? [];
  const results = searchData?.results ?? [];

  const { data: liveQuotes } = useQuery<Record<string, { ltp: number }>>({
    queryKey: ['watchlist-quotes', items.map((i) => i.symbol).join(',')],
    enabled: items.length > 0,
    refetchInterval: 15_000,
    queryFn: async () => {
      const out: Record<string, { ltp: number }> = {};
      await Promise.all(
        items.slice(0, 6).map(async (item) => {
          const key = resolveWatchlistQuoteKey(item);
          if (!key) return;
          try {
            const res = await fetchJson<{ quote?: { ltp?: number } | null }>(
              `/api/market/quote?instrumentKey=${encodeURIComponent(key)}`,
              { credentials: 'include' }
            );
            if (res.quote?.ltp && res.quote.ltp > 0) {
              out[item.symbol] = { ltp: res.quote.ltp };
            }
          } catch {
            // Skip unavailable quote without breaking watchlist
          }
        })
      );
      return out;
    },
  });

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-sky-400" />
            Custom Watchlist
          </CardTitle>
          <CardDescription>Pinned NIFTY / BANKNIFTY &amp; F&amp;O contracts</CardDescription>
        </div>
        {!isDemo && (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowAlertForm((v) => !v)}>
              <Bell className="h-3.5 w-3.5" />
              Alert
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShowSearch((v) => !v)}>
              <Plus className="h-3.5 w-3.5" />
              Pin Symbol
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <QueryErrorState error={error} onRetry={() => void refetch()} title={items.length ? 'Showing the last loaded watchlist' : 'Watchlist is unavailable'} />}
        {showAlertForm && !isDemo && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <Select aria-label="Alert symbol" value={alertSymbol} onChange={(e) => setAlertSymbol(e.target.value)} className="w-32 h-8 text-xs">
              {Array.from(new Set(['NIFTY', 'BANKNIFTY', ...items.map((i) => i.symbol)])).map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
            <Select aria-label="Alert condition" value={alertCond} onChange={(e) => setAlertCond(e.target.value as 'ABOVE' | 'BELOW')} className="w-36 h-8 text-xs">
              <option value="ABOVE">Crosses Above</option>
              <option value="BELOW">Crosses Below</option>
            </Select>
            <Input
              type="number"
              step="0.05"
              value={alertPrice}
              onChange={(e) => setAlertPrice(e.target.value)}
              placeholder="Target ₹"
              className="w-28 h-8 text-xs"
            />
            <Button
              variant="primary"
              size="sm"
              disabled={!alertPrice || Number(alertPrice) <= 0 || createAlertMutation.isPending}
              onClick={() => createAlertMutation.mutate()}
            >
              Save Alert
            </Button>
          </div>
        )}
        {triggeredAlert && (
          <div className="flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-950/70 px-3 py-2 text-xs text-emerald-200 animate-in fade-in slide-in-from-top-1">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-emerald-400 shrink-0 animate-bounce" />
              <span>
                <strong className="font-semibold text-emerald-300">Price Target Hit:</strong> {triggeredAlert.symbol} reached ₹{triggeredAlert.currentPrice.toFixed(2)} ({triggeredAlert.condition} ₹{triggeredAlert.targetPrice.toFixed(2)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTriggeredAlert(null)}
              className="text-emerald-400/80 hover:text-emerald-200 transition-colors ml-2"
              aria-label="Dismiss alert"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {(alertsData?.items ?? []).length > 0 && (
          <div className="flex flex-wrap gap-2">
            {alertsData!.items.map((a) => (
              <span
                key={a.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-300"
              >
                <Bell className="h-3 w-3" />
                {a.symbol} {a.condition === 'ABOVE' ? '≥' : '≤'} ₹{a.targetPrice}
                {!isDemo && (
                  <button
                    type="button"
                    onClick={() => deleteAlertMutation.mutate(a.id)}
                    className="ml-1 text-amber-400/70 hover:text-rose-400"
                    aria-label="Delete alert"
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        {showSearch && !isDemo && (
          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500 z-10" />
              <Input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search instruments (e.g. NIFTY, BANKNIFTY)…"
                className="pl-8 text-xs h-8 bg-slate-900 border-slate-700"
              />
            </div>
            <div className="max-h-36 space-y-1 overflow-y-auto">
              {results.map((r, i) => (
                <button
                  key={`${r.symbol}-${i}`}
                  type="button"
                  onClick={() =>
                    addMutation.mutate({
                      symbol: r.symbol,
                      exchange: r.exchange,
                      segment: r.segment,
                    })
                  }
                  className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-slate-800/80"
                >
                  <div>
                    <span className="font-mono font-medium text-white">{r.symbol}</span>
                    {r.name && <span className="ml-2 text-slate-400">{r.name}</span>}
                  </div>
                  <Badge variant="info">{r.instrumentType}</Badge>
                </button>
              ))}
              {searchError ? (
                <div className="flex items-center justify-between gap-2 py-1 text-[11px] text-rose-300" role="alert">
                  <span>Instrument search is unavailable.</span>
                  <button type="button" onClick={() => void refetchSearch()} className="underline">Retry</button>
                </div>
              ) : results.length === 0 && searchQuery.trim() ? (
                <p className="text-[11px] text-slate-500 py-1">No matching instruments found.</p>
              ) : null}
            </div>
          </div>
        )}

        {isLoading && items.length === 0 ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2.5">
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-3 w-14" />
                </div>
                <Skeleton className="h-5 w-16" />
              </div>
            ))}
          </div>
        ) : error && items.length === 0 ? null : items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-400">
            No pinned symbols yet. Pin NIFTY or BANKNIFTY to monitor quick jumps.
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-white">{item.symbol}</span>
                    <Badge variant="info">{item.exchange}</Badge>
                    {liveQuotes?.[item.symbol]?.ltp && (
                      <span className="font-mono text-xs text-emerald-400">
                        ₹{liveQuotes[item.symbol]!.ltp.toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">{item.segment}</div>
                </div>
                <div className="flex items-center gap-1">
                  <Link
                    to="/backtest"
                    title="Run Backtest"
                    className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-sky-400"
                  >
                    <TrendingUp className="h-3.5 w-3.5" />
                  </Link>
                  {!isDemo && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeMutation.mutate(item.id)}
                      title="Remove from watchlist"
                      className="h-7 w-7 p-0 text-slate-500 hover:text-rose-400 hover:bg-slate-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
