import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookmarkPlus, Check, Compass, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Select } from './ui/select';
import { SkeletonTable } from './ui/skeleton';
import { fetchJson } from '../lib/api';

interface ScannerItem {
  symbol: string;
  name: string;
  instrumentKey: string;
  exchange: 'NSE' | 'BSE';
  segment: string;
  instrumentType: string;
  lastPrice: number;
  lotSize: number;
  isSme: boolean;
}

export function MarketScannerCard() {
  const { isDemo } = useAuth();
  const qc = useQueryClient();
  const [exchange, setExchange] = useState<'NSE' | 'BSE'>('NSE');
  const [category, setCategory] = useState<'penny' | 'smallcap' | 'midcap' | 'ipo' | 'all'>('penny');
  const [q, setQ] = useState('');
  const [pinnedSet, setPinnedSet] = useState<Set<string>>(new Set());

  const { data, isLoading, error } = useQuery<{
    exchange: string;
    category: string;
    total: number;
    items: ScannerItem[];
    error?: string;
  }>({
    queryKey: ['market-scanner', exchange, category, q],
    queryFn: () => {
      const qs = new URLSearchParams({ exchange, category, q, limit: '30' });
      return fetchJson(`/api/market/scanner?${qs.toString()}`, { credentials: 'include' });
    },
  });

  const pinMutation = useMutation({
    mutationFn: (item: ScannerItem) =>
      fetchJson('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          symbol: item.symbol,
          exchange: item.exchange,
          segment: 'EQ',
          instrumentKey: item.instrumentKey,
          notes: `${category.toUpperCase()} scanner`,
        }),
      }),
    onSuccess: (_res, item) => {
      setPinnedSet((prev) => new Set(prev).add(item.instrumentKey));
      void qc.invalidateQueries({ queryKey: ['watchlist'] });
    },
  });

  const items = data?.items ?? [];

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-sky-400" />
            NSE / BSE Equity, Penny &amp; New Listings Scanner
          </CardTitle>
          <CardDescription>
            Live Upstox public instrument master ({data?.total ?? 0} matching equities) — trade penny/IPO movers via CNC Delivery
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={exchange}
            onChange={(e) => setExchange(e.target.value as 'NSE' | 'BSE')}
            className="h-8 w-24 text-xs"
          >
            <option value="NSE">NSE</option>
            <option value="BSE">BSE</option>
          </Select>
          <Select
            value={category}
            onChange={(e) => setCategory(e.target.value as typeof category)}
            className="h-8 w-44 text-xs"
          >
            <option value="penny">Penny Stocks (₹1 – ₹150)</option>
            <option value="smallcap">Smallcaps (₹150 – ₹500)</option>
            <option value="midcap">Midcaps (₹500 – ₹2,000)</option>
            <option value="ipo">SME / T2T / New Listings</option>
            <option value="all">All Equities</option>
          </Select>
          <div className="relative w-44">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filter symbol/name..."
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <SkeletonTable rows={5} cols={4} />
        ) : error || data?.error ? (
          <p className="text-xs text-rose-400">{data?.error ?? (error as Error)?.message}</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-slate-400">No matching stocks found in this filter.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-80 overflow-y-auto pr-1">
            {items.map((item) => {
              const pinned = pinnedSet.has(item.instrumentKey);
              return (
                <div
                  key={item.instrumentKey}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold text-white truncate">{item.symbol}</span>
                      {item.isSme && <Badge variant="warning">SME/T2T</Badge>}
                    </div>
                    <div className="truncate text-[11px] text-slate-400">{item.name}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-emerald-400">
                      {item.lastPrice > 0 ? `₹${item.lastPrice.toFixed(2)}` : 'New / Unpriced'} · Lot {item.lotSize}
                    </div>
                  </div>
                  {!isDemo && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={pinned || pinMutation.isPending}
                      onClick={() => pinMutation.mutate(item)}
                      className="shrink-0 h-7 px-2 text-xs"
                    >
                      {pinned ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
