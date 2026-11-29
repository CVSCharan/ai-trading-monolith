import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Newspaper, RefreshCw, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Select } from '../components/ui/select';
import { Skeleton } from '../components/ui/skeleton';
import { QueryErrorState } from '../components/ui/query-feedback';
import { MarketScannerCard } from '../components/MarketScannerCard';
import { fetchJson } from '../lib/api';

interface NewsItem {
  id: string;
  symbol: string | null;
  title: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: string;
  sentiment: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  impactLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  eventType: string;
  aiRationale: string;
  suggestedRegime: string;
}

interface BriefResponse {
  brief: {
    id: string;
    briefType: string;
    istDate: string;
    headline: string;
    summaryMarkdown: string;
    marketRegime: string;
    watchlistHighlights: Array<{
      symbol: string;
      count: number;
      sentiment: string;
      topHeadline: string;
    }>;
  } | null;
}

export function MarketPulsePage() {
  const qc = useQueryClient();
  const [symbolFilter, setSymbolFilter] = useState('ALL');
  const [sentimentFilter, setSentimentFilter] = useState('ALL');
  const [watchlistOnly, setWatchlistOnly] = useState(true);

  const {
    data: newsData,
    isLoading: isNewsLoading,
    error: newsError,
    refetch: refetchNews,
  } = useQuery<{ items: NewsItem[]; pinnedSymbols: string[] }>({
    queryKey: ['market-news', symbolFilter, sentimentFilter, watchlistOnly],
    queryFn: () => {
      const qs = new URLSearchParams({
        symbol: symbolFilter,
        sentiment: sentimentFilter,
        watchlistOnly: String(watchlistOnly),
        limit: '40',
      });
      return fetchJson<{ items: NewsItem[]; pinnedSymbols: string[] }>(`/api/news?${qs.toString()}`, {
        credentials: 'include',
      });
    },
  });

  const {
    data: briefData,
    error: briefError,
    refetch: refetchBrief,
  } = useQuery<BriefResponse>({
    queryKey: ['market-brief'],
    queryFn: () => fetchJson<BriefResponse>('/api/news/brief', { credentials: 'include' }),
  });

  const refreshMutation = useMutation({
    mutationFn: () =>
      fetchJson<{ ok: boolean; inserted: number }>('/api/news/refresh', {
        method: 'POST',
        credentials: 'include',
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['market-news'] });
      void qc.invalidateQueries({ queryKey: ['market-brief'] });
    },
  });

  const items = newsData?.items ?? [];
  const pinnedSymbols = newsData?.pinnedSymbols ?? ['NIFTY', 'BANKNIFTY'];
  const brief = briefData?.brief;

  const { data: forecastData } = useQuery<{
    available: boolean;
    reason?: string;
    symbol: string;
    timeframe: string;
    candlesAvailable: number;
    engine?: string;
    lastClose?: number;
    p10?: number;
    p50?: number;
    p90?: number;
    expectedReturnPct?: number;
    coneWidthPct?: number;
    bias?: string;
  }>({
    queryKey: ['kronos-forecast', 'NIFTY', '15m'],
    queryFn: () => fetchJson('/api/ai/forecast?symbol=NIFTY&timeframe=15m&horizon=12', { credentials: 'include' }),
    refetchInterval: 60_000,
  });

  const sentimentBadge = (s: string) => {
    if (s === 'BULLISH') return <Badge variant="success">BULLISH</Badge>;
    if (s === 'BEARISH') return <Badge variant="danger">BEARISH</Badge>;
    return <Badge variant="default">NEUTRAL</Badge>;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-white flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-sky-400" />
            Market Pulse &amp; AI News Feed
          </h2>
          <p className="text-sm text-slate-400">
            Watchlist-filtered market news, event classification, and AI strategy regime guidance
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => refreshMutation.mutate()}
          disabled={refreshMutation.isPending}
        >
          <RefreshCw className={`h-4 w-4 ${refreshMutation.isPending ? 'animate-spin' : ''}`} />
          {refreshMutation.isPending ? 'Syncing Feeds…' : 'Sync News & AI Brief'}
        </Button>
      </div>

      {briefError && (
        <QueryErrorState error={briefError} onRetry={() => void refetchBrief()} title="AI Market Brief unavailable" />
      )}
      {newsError && (
        <QueryErrorState error={newsError} onRetry={() => void refetchNews()} title="News feed unavailable" />
      )}

      {brief && (
        <Card className="border-sky-500/30 bg-gradient-to-br from-slate-900/90 to-sky-950/20">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 space-y-0">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Badge variant="info">{brief.briefType.replace('_', ' ')}</Badge>
                <Badge variant={brief.marketRegime === 'HIGH_VOLATILITY' ? 'warning' : 'success'}>
                  Regime: {brief.marketRegime}
                </Badge>
                <span className="text-xs text-slate-400 font-mono">{brief.istDate} IST</span>
              </div>
              <CardTitle className="text-lg text-white pt-1">{brief.headline}</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(brief.watchlistHighlights ?? []).slice(0, 6).map((h) => (
                <div
                  key={h.symbol}
                  className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-white">{h.symbol}</span>
                    {sentimentBadge(h.sentiment)}
                  </div>
                  <p className="text-xs text-slate-400 line-clamp-2">{h.topHeadline}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="border-slate-800/85 bg-slate-900/60">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 py-3 px-4 border-b border-slate-800/70">
          <div className="flex items-center gap-2">
            <Newspaper className="h-4 w-4 text-sky-400" />
            <CardTitle className="text-sm font-semibold text-white">Market News Feed</CardTitle>
            <Badge variant="outline" className="font-mono text-[10px]">
              {items.length}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filter by symbol"
              value={symbolFilter}
              onChange={(e) => setSymbolFilter(e.target.value)}
              className="h-8 w-36 text-xs"
            >
              <option value="ALL">All Symbols</option>
              {pinnedSymbols.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filter by sentiment"
              value={sentimentFilter}
              onChange={(e) => setSentimentFilter(e.target.value)}
              className="h-8 w-36 text-xs"
            >
              <option value="ALL">All Sentiment</option>
              <option value="BULLISH">Bullish</option>
              <option value="BEARISH">Bearish</option>
              <option value="NEUTRAL">Neutral</option>
            </Select>

            <Button
              variant={watchlistOnly ? 'primary' : 'outline'}
              size="sm"
              className="h-8 text-xs"
              onClick={() => setWatchlistOnly((v) => !v)}
            >
              {watchlistOnly ? 'Watchlist + Macro' : 'All Market News'}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-4">
          {isNewsLoading ? (
            <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="rounded-xl border border-slate-800 bg-slate-950/50 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex gap-2">
                      <Skeleton className="h-5 w-16 rounded-full" />
                      <Skeleton className="h-5 w-16 rounded-full" />
                    </div>
                    <Skeleton className="h-3.5 w-24" />
                  </div>
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="h-16 w-full rounded-lg" />
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <Newspaper className="h-8 w-8 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300">
                No news items cached yet for your watchlist. Click <strong>Sync News &amp; AI Brief</strong> to fetch live market feeds.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => (
            <Card key={item.id} className="flex flex-col justify-between">
              <CardHeader className="pb-2 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="info">{item.symbol ?? 'MACRO'}</Badge>
                    {sentimentBadge(item.sentiment)}
                    <Badge variant={item.impactLevel === 'HIGH' ? 'warning' : 'default'}>
                      {item.impactLevel}
                    </Badge>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {new Date(item.publishedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                  </span>
                </div>
                <CardTitle className="text-base leading-snug text-white">{item.title}</CardTitle>
                <CardDescription className="text-xs text-slate-400">
                  {item.source} · {item.eventType}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {item.summary && <p className="text-xs text-slate-300 line-clamp-2">{item.summary}</p>}
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between text-sky-300 font-medium">
                    <span className="flex items-center gap-1">
                      {item.sentiment === 'BULLISH' ? (
                        <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                      ) : item.sentiment === 'BEARISH' ? (
                        <TrendingDown className="h-3.5 w-3.5 text-rose-400" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                      )}
                      AI Strategy Note
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">{item.suggestedRegime}</span>
                  </div>
                  <p className="text-slate-300">{item.aiRationale}</p>
                </div>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                >
                  Read source <ExternalLink className="h-3 w-3" />
                </a>
              </CardContent>
            </Card>
          ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Kronos AI Probabilistic Forecast Cone (Fail-Open Sidecar) */}
      <Card className="border-indigo-500/20 bg-slate-900/75">
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-indigo-400" />
              Kronos AI Forecast Cone (NIFTY · 15m)
            </CardTitle>
            <CardDescription>
              Isolated Python sidecar (<code className="font-mono text-[11px] text-slate-300">KRONOS_API_URL</code>) — probabilistic P10/P50/P90 range
            </CardDescription>
          </div>
          <Badge variant={forecastData?.available ? 'success' : 'default'}>
            {forecastData?.available ? forecastData.bias ?? 'ONLINE' : 'STANDBY'}
          </Badge>
        </CardHeader>
        <CardContent>
          {forecastData?.available ? (
            <div className="grid gap-3 sm:grid-cols-4 text-xs font-mono">
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-slate-400">Last Close</div>
                <div className="mt-1 text-base font-semibold text-white">₹{forecastData.lastClose?.toFixed(2)}</div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-slate-400">Median Target (P50)</div>
                <div className="mt-1 text-base font-semibold text-sky-400">
                  ₹{forecastData.p50?.toFixed(2)} ({(forecastData.expectedReturnPct ?? 0) >= 0 ? '+' : ''}
                  {forecastData.expectedReturnPct?.toFixed(2)}%)
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-slate-400">P10 – P90 Band</div>
                <div className="mt-1 text-sm font-semibold text-slate-200">
                  ₹{forecastData.p10?.toFixed(0)} – ₹{forecastData.p90?.toFixed(0)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <div className="text-slate-400">Engine</div>
                <div className="mt-1 text-xs text-indigo-300 truncate">{forecastData.engine}</div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              {forecastData?.reason ?? 'Start services/kronos-api (port 8002) and set KRONOS_API_URL to enable live probabilistic cones.'}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Live NSE/BSE Penny Stocks, Smallcaps & New Listings Scanner */}
      <MarketScannerCard />
    </div>
  );
}
