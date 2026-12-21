// ============================================
// OptionChainPage (S11-003: Upstox Analytics Option Chain)
// UX-08: ATM highlight + per-contract drawer
// ============================================

import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Crosshair, Layers, RefreshCw, X } from 'lucide-react';
import type { OptionChainRow } from '@groww-trading/shared';
import { getISTDateString } from '@groww-trading/shared';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { Input } from '../components/ui/input';
import { Select } from '../components/ui/select';
import { SkeletonMetricCard, SkeletonTable } from '../components/ui/skeleton';
import { QueryErrorState } from '../components/ui/query-feedback';
import { FlashNumber } from '../components/ui/flash-number';
import { PageGuide } from '../components/ui/PageGuide';
import { useThreeEffects } from '../context/EffectsPreferenceContext';
import { fetchJson } from '../lib/api';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { formatINR2, toNumber } from '../lib/format';

interface OptionChainResponse {
  instrumentKey?: string;
  expiryDate?: string;
  rows?: OptionChainRow[];
  error?: string;
}

interface QuoteResponse {
  instrumentKey?: string;
  quote?: { ltp?: number } | null;
  error?: string;
}

interface ChainLeg {
  instrumentKey: string;
  ltp: number;
  oi: number;
  volume: number;
  iv?: number;
  delta?: number;
}

type SelectedLeg = { type: 'CE' | 'PE'; strike: number; leg: ChainLeg };

const UNDERLYINGS = [
  { label: 'NIFTY 50', key: 'NSE_INDEX|Nifty 50' },
  { label: 'NIFTY BANK', key: 'NSE_INDEX|Nifty Bank' },
];

function getNextTuesdayIST(): string {
  const istNow = new Date(Date.now() + 330 * 60_000);
  const day = istNow.getUTCDay();
  const diff = (2 - day + 7) % 7 || 7;
  const target = new Date(Date.now() + diff * 86_400_000);
  return getISTDateString(target);
}

export function OptionChainPage() {
  const { compactDensity } = useThreeEffects();
  const [instrumentKey, setInstrumentKey] = useState(UNDERLYINGS[0].key);
  const [expiryDate, setExpiryDate] = useState(getNextTuesdayIST);
  const [selected, setSelected] = useState<SelectedLeg | null>(null);
  const atmRowRef = useRef<HTMLTableRowElement>(null);

  const { data, isLoading, isFetching, error, refetch } = useQuery<OptionChainResponse>({
    queryKey: ['upstox-option-chain', instrumentKey, expiryDate],
    queryFn: async () => {
      const qs = new URLSearchParams({ instrumentKey, expiryDate });
      return fetchJson<OptionChainResponse>(`/api/upstox/option-chain?${qs.toString()}`, {
        credentials: 'include',
      });
    },
    retry: false,
  });

  // Spot LTP for the ATM computation; degrades silently if the quote is unavailable.
  const { data: quote } = useQuery<QuoteResponse>({
    queryKey: ['underlying-quote', instrumentKey],
    queryFn: () =>
      fetchJson<QuoteResponse>(`/api/market/quote?instrumentKey=${encodeURIComponent(instrumentKey)}`, {
        credentials: 'include',
      }),
    retry: false,
    refetchInterval: 30_000,
  });
  const spot = quote?.quote?.ltp ?? null;

  const rows = data?.rows ?? [];
  const totalCallOi = rows.reduce((s, r) => s + (r.call?.oi ?? 0), 0);
  const totalPutOi = rows.reduce((s, r) => s + (r.put?.oi ?? 0), 0);
  const pcr = totalCallOi > 0 ? totalPutOi / totalCallOi : 0;

  // ATM = strike closest to spot; falls back to nearest to the row median when no quote.
  const atmStrike = useMemo(() => {
    if (rows.length === 0) return null;
    const reference = spot ?? rows[Math.floor(rows.length / 2)]?.strikePrice;
    if (reference == null) return null;
    return rows.reduce(
      (best, row) =>
        Math.abs(row.strikePrice - reference) < Math.abs(best - reference) ? row.strikePrice : best,
      rows[0]!.strikePrice,
    );
  }, [rows, spot]);

  useEffect(() => {
    if (atmRowRef.current) {
      atmRowRef.current.scrollIntoView({ block: 'center' });
    }
  }, [atmStrike, expiryDate, instrumentKey]);

  return (
    <div className={compactDensity ? 'density-compact space-y-4' : 'space-y-5'}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-white flex items-center gap-2">
            <Layers className="h-5 w-5 text-sky-400" />
            Option Chain
          </h2>
          <p className="text-xs text-slate-400">
            Live OI, IV, Delta &amp; PCR powered by Upstox Analytics Token
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5 w-full sm:w-auto rounded-xl border border-slate-800/85 bg-slate-900/60 p-2.5">
          <div className="w-full sm:w-auto">
            <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-400">
              Underlying
            </label>
            <Select
              aria-label="Underlying index"
              value={instrumentKey}
              onChange={(e) => setInstrumentKey(e.target.value)}
              className="h-8 w-full sm:w-36 text-xs"
            >
              {UNDERLYINGS.map((u) => (
                <option key={u.key} value={u.key}>
                  {u.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="w-full sm:w-auto">
            <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-400">
              Expiry
            </label>
            <Input
              type="date"
              aria-label="Expiry date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="h-8 w-full sm:w-36 text-xs"
            />
          </div>

          <Button variant="outline" size="sm" className="h-8" onClick={() => void refetch()} disabled={isFetching}>
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      <PageGuide
        pageId="option-chain"
        summary="Live Call (CE) & Put (PE) strikes around spot price to spot support/resistance via Open Interest."
        steps={[
          'Pick NIFTY or BANKNIFTY and expiry date at the top right.',
          'Watch the highlighted ATM row and PCR (>1 bullish support, <0.8 bearish pressure).',
          'Click any strike row to inspect full Greeks (Delta, Theta, Vega, IV).',
        ]}
        glossary={[
          { term: 'PCR', meaning: 'Put/Call OI ratio — measures crowd positioning.' },
          { term: 'Max Pain', meaning: 'Strike where option buyers lose the most at expiry.' },
        ]}
      />

      {isLoading && !data ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <SkeletonMetricCard />
          <SkeletonMetricCard />
          <SkeletonMetricCard />
        </div>
      ) : error && !data ? null : (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Call OI</CardDescription>
              <CardTitle className="font-mono text-rose-400">{totalCallOi.toLocaleString('en-IN')}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Total Put OI</CardDescription>
              <CardTitle className="font-mono text-emerald-400">{totalPutOi.toLocaleString('en-IN')}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
              <div>
                <CardDescription>Put-Call Ratio (PCR)</CardDescription>
                <CardTitle className="font-mono text-white">{pcr.toFixed(2)}</CardTitle>
              </div>
              <Badge variant={pcr >= 1 ? 'success' : 'warning'}>
                {pcr >= 1 ? 'Bullish Bias' : 'Bearish / Neutral'}
              </Badge>
            </CardHeader>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle>Strikes Ladder</CardTitle>
            <CardDescription>
              {data?.error ? data.error : `${rows.length} strikes loaded for ${expiryDate}`}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <Crosshair className="h-3.5 w-3.5 text-amber-300" />
            ATM
            <Badge variant="warning" className="font-mono">
              {atmStrike ?? '—'}
            </Badge>
            {spot != null && (
              <span className="font-mono text-slate-500">Spot {formatINR2(spot)}</span>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {error && (
            <QueryErrorState
              error={error}
              onRetry={() => void refetch()}
              title={rows.length ? 'Showing previously loaded option data' : 'Option chain is unavailable'}
            />
          )}
          {isLoading && !data ? (
            <SkeletonTable rows={10} cols={9} className="py-2" />
          ) : error && rows.length === 0 ? null : rows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 p-6 text-center text-xs text-slate-400">
              {data?.error
                ? 'Set UPSTOX_ANALYTICS_TOKEN in .env to stream live Option Chain data.'
                : 'No option chain rows returned for the selected expiry.'}
            </div>
          ) : (
            <div className="max-h-[65vh] overflow-y-auto thin-scrollbar rounded-lg border border-slate-800/80">
              <Table>
                <TableHeader className="sticky top-0 z-10 bg-slate-950/95 backdrop-blur-md">
                  <TableRow>
                    <TableHead className="text-right">CE OI</TableHead>
                    <TableHead className="text-right">CE IV</TableHead>
                    <TableHead className="text-right">CE Δ</TableHead>
                    <TableHead className="text-right text-rose-300">CE LTP</TableHead>
                    <TableHead className="text-center font-bold text-white">STRIKE</TableHead>
                    <TableHead className="text-right text-emerald-300">PE LTP</TableHead>
                    <TableHead className="text-right">PE Δ</TableHead>
                    <TableHead className="text-right">PE IV</TableHead>
                    <TableHead className="text-right">PE OI</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    const isAtm = row.strikePrice === atmStrike;
                    return (
                      <TableRow
                        key={row.strikePrice}
                        ref={isAtm ? atmRowRef : undefined}
                        aria-current={isAtm ? 'true' : undefined}
                        className={isAtm ? 'bg-amber-500/[0.07] border-y border-amber-500/30 hover:bg-amber-500/10' : undefined}
                      >
                        <TableCell className="text-right font-mono tabular-nums text-xs">
                          <button
                            type="button"
                            className="hover:text-rose-300 hover:underline"
                            disabled={!row.call}
                            onClick={() => row.call && setSelected({ type: 'CE', strike: row.strikePrice, leg: row.call })}
                          >
                            {row.call?.oi?.toLocaleString('en-IN') ?? '—'}
                          </button>
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-xs">{row.call?.iv?.toFixed(1) ?? '—'}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-xs">{row.call?.delta?.toFixed(2) ?? '—'}</TableCell>
                        <TableCell className="text-right font-semibold text-rose-400">
                          <FlashNumber
                            value={row.call?.ltp}
                            formatted={row.call?.ltp != null ? `₹${row.call.ltp.toFixed(2)}` : '—'}
                          />
                        </TableCell>
                        <TableCell className="text-center font-mono tabular-nums font-bold text-white bg-slate-900/70">
                          <span className="inline-flex items-center gap-1.5">
                            {isAtm && <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-semibold text-amber-300">ATM</span>}
                            {row.strikePrice}
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-semibold text-emerald-400">
                          <FlashNumber
                            value={row.put?.ltp}
                            formatted={row.put?.ltp != null ? `₹${row.put.ltp.toFixed(2)}` : '—'}
                          />
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-xs">{row.put?.delta?.toFixed(2) ?? '—'}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-xs">{row.put?.iv?.toFixed(1) ?? '—'}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-xs">
                          <button
                            type="button"
                            className="hover:text-emerald-300 hover:underline"
                            disabled={!row.put}
                            onClick={() => row.put && setSelected({ type: 'PE', strike: row.strikePrice, leg: row.put })}
                          >
                            {row.put?.oi?.toLocaleString('en-IN') ?? '—'}
                          </button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Contract drawer */}
      <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        <DialogContent onClose={() => setSelected(null)}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Badge variant={selected?.type === 'CE' ? 'danger' : 'success'}>{selected?.type}</Badge>
              <span className="font-mono">
                {UNDERLYINGS.find((u) => u.key === instrumentKey)?.label} {selected?.strike}
              </span>
            </DialogTitle>
            <DialogDescription>
              Expiry {expiryDate} · {selected?.leg.instrumentKey}
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              {(
                [
                  ['LTP', formatINR2(selected.leg.ltp)],
                  ['Open Interest', selected.leg.oi.toLocaleString('en-IN')],
                  ['Volume', selected.leg.volume.toLocaleString('en-IN')],
                  ['IV', selected.leg.iv != null ? `${selected.leg.iv.toFixed(1)}%` : '—'],
                  ['Delta', selected.leg.delta != null ? selected.leg.delta.toFixed(3) : '—'],
                  ['Distance from spot', spot != null ? formatINR2(selected.strike - spot) : '—'],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <div className="text-slate-400">{label}</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-white">{value}</div>
                </div>
              ))}
              {spot != null && (
                <div className="col-span-2 sm:col-span-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Moneyness</span>
                    <Badge
                      variant={
                        selected.type === 'CE'
                          ? selected.strike < spot ? 'success' : selected.strike > spot ? 'danger' : 'warning'
                          : selected.strike > spot ? 'success' : selected.strike < spot ? 'danger' : 'warning'
                      }
                    >
                      {(() => {
                        const diff = toNumber(selected.strike) - toNumber(spot);
                        if (Math.abs(diff) < 0.5) return 'ATM';
                        if (selected.type === 'CE') return diff < 0 ? 'ITM' : 'OTM';
                        return diff > 0 ? 'ITM' : 'OTM';
                      })()}
                    </Badge>
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-white">
                    Intrinsic ≈ {formatINR2(Math.max(0, selected.type === 'CE' ? spot - selected.strike : selected.strike - spot))}
                    <span className="ml-2 text-slate-400">
                      Time value ≈ {formatINR2(Math.max(0, selected.leg.ltp - Math.max(0, selected.type === 'CE' ? spot - selected.strike : selected.strike - spot)))}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="mt-4 flex justify-end">
            <Button variant="outline" size="sm" onClick={() => setSelected(null)}>
              <X className="h-3.5 w-3.5" />
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
