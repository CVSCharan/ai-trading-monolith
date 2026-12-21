import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ExternalLink,
  Flame,
  Newspaper,
  Radar,
  RefreshCw,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { InfoTip, PageGuide } from '../components/ui/PageGuide';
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

type PulseTab = 'high_impact' | 'watchlist' | 'macro' | 'all' | 'tools';

const IMPACT_RANK: Record<NewsItem['impactLevel'], number> = {
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

function explainRegime(regime: string): string {
  switch (regime) {
    case 'HIGH_VOLATILITY':
      return 'Wide intraday swings expected. Keep position sizes smaller and stops wider.';
    case 'TRENDING_BULLISH':
      return 'Broad positive momentum. Breakout setups tend to follow through.';
    case 'TRENDING_BEARISH':
      return 'Broad selling pressure. Avoid catching falling knives; favor short/put hedges.';
    default:
      return 'Sideways or mixed market. Mean-reversion and range trades work better than breakouts.';
  }
}

export function MarketPulsePage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<PulseTab>('high_impact');
  const [symbolFilter, setSymbolFilter] = useState('ALL');
  const [sentimentFilter, setSentimentFilter] = useState('ALL');

  const fetchAllMode = activeTab === 'all' || activeTab === 'macro';

  const {
    data: newsData,
    isLoading: isNewsLoading,
    error: newsError,
    refetch: refetchNews,
  } = useQuery<{ items: NewsItem[]; pinnedSymbols: string[] }>({
    queryKey: ['market-news', symbolFilter, sentimentFilter, fetchAllMode],
    queryFn: () => {
      const qs = new URLSearchParams({
        symbol: symbolFilter,
        sentiment: sentimentFilter,
        watchlistOnly: String(!fetchAllMode),
        limit: '50',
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

  const items = useMemo(() => newsData?.items ?? [], [newsData?.items]);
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

  // Top 3 Must-Read stories ranked by impact + recency
  const mustReadTop3 = useMemo(() => {
    return [...items]
      .sort((a, b) => {
        const rankDiff = (IMPACT_RANK[b.impactLevel] ?? 0) - (IMPACT_RANK[a.impactLevel] ?? 0);
        if (rankDiff !== 0) return rankDiff;
        return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
      })
      .slice(0, 3);
  }, [items]);

  const filteredItems = useMemo(() => {
    if (activeTab === 'high_impact') {
      const high = items.filter((i) => i.impactLevel === 'HIGH');
      return high.length > 0 ? high : items.filter((i) => i.impactLevel !== 'LOW');
    }
    if (activeTab === 'macro') {
      return items.filter(
        (i) => !i.symbol || i.symbol === 'NIFTY' || i.symbol === 'BANKNIFTY' || i.eventType === 'MACRO'
      );
    }
    return items;
  }, [items, activeTab]);

  const sentimentBadge = (s: string) => {
    if (s === 'BULLISH') return <Badge variant="success">Bullish</Badge>;
    if (s === 'BEARISH') return <Badge variant="danger">Bearish</Badge>;
    return <Badge variant="default">Neutral</Badge>;
  };

  const tabs: Array<{ id: PulseTab; label: string }> = [
    { id: 'high_impact', label: 'Must Read (High Impact)' },
    { id: 'watchlist', label: 'My Watchlist' },
    { id: 'macro', label: 'NIFTY & Macro' },
    { id: 'all', label: 'All Feed' },
    { id: 'tools', label: 'Scanner & AI Cone' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-white flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-sky-400" />
            Market Pulse &amp; News Triage
          </h2>
          <p className="text-sm text-slate-400">
            Signal-first digest — see what moves your watchlist today without reading every headline.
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

      <PageGuide
        pageId="market-pulse"
        summary="Skim the Top 3 stories and Market Regime first, then use tabs to filter out low-impact noise."
        steps={[
          'Check Today’s AI Brief & Top 3 Must-Read cards for major catalysts.',
          'Stay on "Must Read" or "My Watchlist" to avoid general market noise.',
          'Click Sync News anytime you want a fresh pull outside the 08:30 / 15:35 IST schedule.',
        ]}
        glossary={[
          { term: 'HIGH Impact', meaning: 'Likely to move index or stock price today — worth reading.' },
          { term: 'LOW / Noise', meaning: 'General commentary — safe to skip during trading hours.' },
        ]}
      />

      {briefError && (
        <QueryErrorState error={briefError} onRetry={() => void refetchBrief()} title="AI Market Brief unavailable" />
      )}
      {newsError && (
        <QueryErrorState error={newsError} onRetry={() => void refetchNews()} title="News feed unavailable" />
      )}

      {/* Section 1: Today's AI Brief + Top 3 Must-Read Digest */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="border-sky-500/30 bg-gradient-to-br from-slate-900/90 to-sky-950/20 lg:col-span-1">
          <CardHeader className="space-y-2 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info">{brief?.briefType?.replace('_', ' ') ?? 'DAILY BRIEF'}</Badge>
              {brief && (
                <Badge variant={brief.marketRegime === 'HIGH_VOLATILITY' ? 'warning' : 'success'}>
                  {brief.marketRegime.replaceAll('_', ' ')}
                </Badge>
              )}
              <InfoTip
                label="Market Regime"
                text={explainRegime(brief?.marketRegime ?? 'SIDEWAYS')}
              />
            </div>
            <CardTitle className="text-base text-white leading-snug">
              {brief?.headline ?? 'No daily brief generated yet'}
            </CardTitle>
            <CardDescription className="text-xs text-slate-300">
              {brief ? explainRegime(brief.marketRegime) : 'Click Sync News & AI Brief to build today’s summary.'}
            </CardDescription>
          </CardHeader>
          {brief?.watchlistHighlights && brief.watchlistHighlights.length > 0 && (
            <CardContent className="pt-0 space-y-2">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Watchlist Sentiment
              </div>
              <div className="flex flex-wrap gap-1.5">
                {brief.watchlistHighlights.slice(0, 6).map((h) => (
                  <div
                    key={h.symbol}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-950/70 px-2 py-1 text-xs"
                    title={h.topHeadline}
                  >
                    <span className="font-mono font-semibold text-white">{h.symbol}</span>
                    {sentimentBadge(h.sentiment)}
                  </div>
                ))}
              </div>
            </CardContent>
          )}
        </Card>

        <Card className="border-slate-800/85 bg-slate-900/60 lg:col-span-2">
          <CardHeader className="py-3 px-4 border-b border-slate-800/70 flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-400" />
              <CardTitle className="text-sm font-semibold text-white">Top 3 Must-Read Today</CardTitle>
            </div>
            <span className="text-[11px] text-slate-400">Ranked by price-moving impact</span>
          </CardHeader>
          <CardContent className="p-4">
            {isNewsLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-14 w-full rounded-lg" />
              </div>
            ) : mustReadTop3.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                No stories synced yet — click <strong>Sync News &amp; AI Brief</strong> above.
              </p>
            ) : (
              <div className="space-y-2.5">
                {mustReadTop3.map((item, idx) => (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-lg border border-slate-800/90 bg-slate-950/60 p-3 hover:border-sky-500/40 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] text-amber-400 font-semibold">
                            #{idx + 1}
                          </span>
                          <Badge variant="info">{item.symbol ?? 'MACRO'}</Badge>
                          {sentimentBadge(item.sentiment)}
                          {item.impactLevel === 'HIGH' && <Badge variant="warning">High Impact</Badge>}
                        </div>
                        <p className="text-sm font-medium text-white leading-snug">{item.title}</p>
                        <p className="text-xs text-slate-400 line-clamp-1">
                          <strong className="text-sky-300 font-medium">Why it matters:</strong>{' '}
                          {item.aiRationale}
                        </p>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-500 mt-1" />
                    </div>
                  </a>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Section 2: Triage Pill Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Market Pulse views">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'bg-slate-900/60 text-slate-400 border border-slate-800 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab !== 'tools' && (
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filter by symbol"
              value={symbolFilter}
              onChange={(e) => setSymbolFilter(e.target.value)}
              className="h-8 w-32 text-xs"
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
              className="h-8 w-32 text-xs"
            >
              <option value="ALL">All Sentiment</option>
              <option value="BULLISH">Bullish</option>
              <option value="BEARISH">Bearish</option>
              <option value="NEUTRAL">Neutral</option>
            </Select>
          </div>
        )}
      </div>

      {activeTab === 'tools' ? (
        <div className="space-y-5">
          <Card className="border-indigo-500/20 bg-slate-900/75">
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Radar className="h-4 w-4 text-indigo-400" />
                  Kronos AI Forecast Cone (NIFTY · 15m)
                  <InfoTip
                    label="Kronos Forecast Cone"
                    text="Optional Python AI sidecar showing P10/P50/P90 probabilistic price range for the next 12 bars."
                  />
                </CardTitle>
                <CardDescription>
                  Probabilistic P10 / P50 / P90 range when the optional Kronos sidecar is running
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
                    <div className="mt-1 text-base font-semibold text-white">
                      ₹{forecastData.lastClose?.toFixed(2)}
                    </div>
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
                  {forecastData?.reason ??
                    'Optional sidecar is offline — core news, signals, and execution do not depend on it.'}
                </p>
              )}
            </CardContent>
          </Card>

          <MarketScannerCard />
        </div>
      ) : (
        <Card className="border-slate-800/85 bg-slate-900/60">
          <CardHeader className="flex-row items-center justify-between py-3 px-4 border-b border-slate-800/70 space-y-0">
            <div className="flex items-center gap-2">
              <Newspaper className="h-4 w-4 text-sky-400" />
              <CardTitle className="text-sm font-semibold text-white">
                {tabs.find((t) => t.id === activeTab)?.label}
              </CardTitle>
              <Badge variant="outline" className="font-mono text-[10px]">
                {filteredItems.length}
              </Badge>
            </div>
            <span className="text-[11px] text-slate-400">
              {activeTab === 'high_impact'
                ? 'Filtered to price-moving catalysts'
                : 'Click any headline to read full source'}
            </span>
          </CardHeader>

          <CardContent className="p-4">
            {isNewsLoading ? (
              <div className="space-y-3" aria-busy="true">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-24 w-full rounded-xl" />
                ))}
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Newspaper className="h-8 w-8 text-slate-500 mx-auto" />
                <p className="text-sm text-slate-300">
                  No articles match this filter. Try switching to <strong>All Feed</strong> or click{' '}
                  <strong>Sync News &amp; AI Brief</strong>.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {filteredItems.map((item) => (
                  <div key={item.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="info">{item.symbol ?? 'MACRO'}</Badge>
                        {sentimentBadge(item.sentiment)}
                        {item.impactLevel === 'HIGH' && <Badge variant="warning">Must Read</Badge>}
                        <span className="text-[11px] text-slate-500">
                          {item.source} · {item.eventType}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {new Date(item.publishedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sm font-medium text-white hover:text-sky-300 inline-flex items-center gap-1.5"
                        >
                          <span>{item.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0 text-slate-500" />
                        </a>
                        <p className="text-xs text-slate-300 flex items-start gap-1.5">
                          {item.sentiment === 'BULLISH' ? (
                            <TrendingUp className="h-3.5 w-3.5 shrink-0 text-emerald-400 mt-0.5" />
                          ) : item.sentiment === 'BEARISH' ? (
                            <TrendingDown className="h-3.5 w-3.5 shrink-0 text-rose-400 mt-0.5" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-400 mt-0.5" />
                          )}
                          <span>{item.aiRationale}</span>
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
