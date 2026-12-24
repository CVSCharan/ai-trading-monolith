import { and, desc, eq, gte, inArray, isNull, or } from 'drizzle-orm';
import { getISTDateString, getISTTimeString } from '@groww-trading/shared';
import { db } from '../db';
import {
  aiMarketBriefs,
  marketNews,
  paperPortfolios,
  tradeJournalEntries,
  watchlists,
} from '../db/schema';
import { logger } from '../logger';

export type NewsSentiment = 'BULLISH' | 'BEARISH' | 'NEUTRAL';
export type ImpactLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type EventType = 'EARNINGS' | 'CORPORATE' | 'MACRO' | 'TECHNICAL' | 'GENERAL';

export interface AnalyzedNewsItem {
  symbol: string | null;
  title: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: Date;
  sentiment: NewsSentiment;
  impactLevel: ImpactLevel;
  eventType: EventType;
  aiRationale: string;
  suggestedRegime: string;
}

const RSS_FEEDS: Array<{ source: string; url: string }> = [
  {
    source: 'Economic Times Markets',
    url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms',
  },
  {
    source: 'Livemint Markets',
    url: 'https://www.livemint.com/rss/markets',
  },
  {
    source: 'Moneycontrol Market Reports',
    url: 'https://www.moneycontrol.com/rss/marketreports.xml',
  },
];

const BULLISH_TERMS = [
  'surge', 'rally', 'beats', 'profit jumps', 'order win', 'upgrade', 'buyback',
  'breakout', 'bullish', 'record high', 'fii buying', 'rate cut', 'growth', 'outperform',
];
const BEARISH_TERMS = [
  'plunge', 'slump', 'falls', 'misses', 'downgrade', 'loss widens', 'penalty',
  'probe', 'sebi notice', 'fii selling', 'bearish', 'breakdown', 'default', 'warning',
];
const EARNINGS_TERMS = ['q1', 'q2', 'q3', 'q4', 'results', 'earnings', 'ebitda', 'margin', 'revenue'];
const MACRO_TERMS = ['rbi', 'inflation', 'cpi', 'gdp', 'fed', 'us yield', 'crude', 'fii', 'dii', 'nifty', 'sensex'];
const CORPORATE_TERMS = ['order', 'acquisition', 'merger', 'dividend', 'buyback', 'board', 'stake', 'ipo'];

function decodeHtml(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match?.[1] ? decodeHtml(match[1]) : '';
}

export function parseRssItems(
  xml: string,
  source: string
): Array<{ title: string; summary: string; url: string; publishedAt: Date }> {
  const items: Array<{ title: string; summary: string; url: string; publishedAt: Date }> = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];

  for (const rawItem of itemMatches.slice(0, 20)) {
    const title = extractTag(rawItem, 'title');
    const url = extractTag(rawItem, 'link');
    const summary = extractTag(rawItem, 'description').slice(0, 400);
    const pubRaw = extractTag(rawItem, 'pubDate');
    const publishedAt = pubRaw && !Number.isNaN(Date.parse(pubRaw)) ? new Date(pubRaw) : new Date();

    if (title && url) {
      items.push({ title, summary, url, publishedAt });
    }
  }
  return items;
}

export function matchWatchlistSymbol(text: string, symbols: string[]): string | null {
  const upper = text.toUpperCase();
  for (const sym of symbols) {
    const clean = sym.trim().toUpperCase();
    if (!clean) continue;
    if (upper.includes(clean)) return clean;
  }
  if (upper.includes('BANK NIFTY') || upper.includes('BANKNIFTY')) return 'BANKNIFTY';
  if (upper.includes('NIFTY')) return 'NIFTY';
  return null;
}

export function classifyHeadlineDeterministic(
  title: string,
  summary: string,
  symbol: string | null
): Omit<AnalyzedNewsItem, 'symbol' | 'title' | 'summary' | 'source' | 'url' | 'publishedAt'> {
  const text = `${title} ${summary}`.toLowerCase();

  let bullScore = 0;
  let bearScore = 0;
  for (const w of BULLISH_TERMS) if (text.includes(w)) bullScore++;
  for (const w of BEARISH_TERMS) if (text.includes(w)) bearScore++;

  const sentiment: NewsSentiment =
    bullScore > bearScore ? 'BULLISH' : bearScore > bullScore ? 'BEARISH' : 'NEUTRAL';

  let eventType: EventType = 'GENERAL';
  if (EARNINGS_TERMS.some((t) => text.includes(t))) eventType = 'EARNINGS';
  else if (CORPORATE_TERMS.some((t) => text.includes(t))) eventType = 'CORPORATE';
  else if (MACRO_TERMS.some((t) => text.includes(t))) eventType = 'MACRO';

  const impactLevel: ImpactLevel =
    Math.abs(bullScore - bearScore) >= 2 || eventType === 'EARNINGS' || eventType === 'MACRO'
      ? 'HIGH'
      : bullScore + bearScore > 0
        ? 'MEDIUM'
        : 'LOW';

  const suggestedRegime =
    eventType === 'EARNINGS'
      ? 'WAIT_FOR_IV_CRUSH_OR_ORB'
      : sentiment === 'BULLISH'
        ? 'TREND_LONG_9_21_EMA'
        : sentiment === 'BEARISH'
          ? 'TREND_SHORT_OR_HEDGE'
          : 'RANGEBOUND_VWAP';

  const target = symbol ?? 'Broad Market';
  const aiRationale =
    sentiment === 'BULLISH'
      ? `Positive momentum catalyst detected for ${target} (${eventType.toLowerCase()}). Favor pullback entries above VWAP or bullish 9/21 EMA confirmation.`
      : sentiment === 'BEARISH'
        ? `Risk-off / negative catalyst detected for ${target} (${eventType.toLowerCase()}). Tighten stop-losses and avoid catching falling knives without reversal confirmation.`
        : `Informational ${eventType.toLowerCase()} update for ${target}. Wait for price-action breakout before committing directional risk.`;

  return { sentiment, impactLevel, eventType, aiRationale, suggestedRegime };
}

export function resolveLlmConfig(env: Record<string, string | undefined> = process.env): {
  apiKey: string | null;
  endpointUrl: string;
  model: string;
} {
  const rawKey = env['OPENAI_API_KEY']?.trim();
  const apiKey = rawKey && !rawKey.startsWith('your-') ? rawKey : null;
  const rawBase = (env['OPENAI_BASE_URL']?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const endpointUrl = rawBase.endsWith('/chat/completions') ? rawBase : `${rawBase}/chat/completions`;
  const model = env['OPENAI_MODEL']?.trim() || 'gpt-4o-mini';
  return { apiKey, endpointUrl, model };
}

async function classifyHeadlineWithOptionalLLM(
  title: string,
  summary: string,
  symbol: string | null
): Promise<Omit<AnalyzedNewsItem, 'symbol' | 'title' | 'summary' | 'source' | 'url' | 'publishedAt'>> {
  const llm = resolveLlmConfig();
  if (llm.apiKey) {
    try {
      const res = await fetch(llm.endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${llm.apiKey}`,
        },
        signal: AbortSignal.timeout(6_000),
        body: JSON.stringify({
          model: llm.model,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'You are an Indian equity & F&O quant analyst. Return JSON with keys: sentiment (BULLISH|BEARISH|NEUTRAL), impactLevel (HIGH|MEDIUM|LOW), eventType (EARNINGS|CORPORATE|MACRO|TECHNICAL|GENERAL), aiRationale (max 2 sentences), suggestedRegime (short snake_case label).',
            },
            {
              role: 'user',
              content: `Symbol: ${symbol ?? 'MARKET'}\nTitle: ${title}\nSummary: ${summary}`,
            },
          ],
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = data.choices?.[0]?.message?.content?.trim();
        if (raw) {
          const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
          const parsed = JSON.parse(cleaned) as Partial<AnalyzedNewsItem>;
          if (parsed.sentiment && parsed.impactLevel && parsed.eventType && parsed.aiRationale) {
            return {
              sentiment: parsed.sentiment,
              impactLevel: parsed.impactLevel,
              eventType: parsed.eventType,
              aiRationale: parsed.aiRationale,
              suggestedRegime: parsed.suggestedRegime ?? 'TREND_FOLLOWING',
            };
          }
        }
      }
    } catch (err) {
      logger.warn({ err }, 'LLM news classification failed; falling back to deterministic classifier');
    }
  }

  return classifyHeadlineDeterministic(title, summary, symbol);
}

export async function refreshWatchlistNews(userId: string): Promise<{ inserted: number; briefId: string | null }> {
  const userWatchlist = await db
    .select({ symbol: watchlists.symbol })
    .from(watchlists)
    .where(eq(watchlists.userId, userId));

  const pinnedSymbols = Array.from(
    new Set(['NIFTY', 'BANKNIFTY', ...userWatchlist.map((w) => w.symbol.toUpperCase())])
  );

  // Fetch all RSS feeds in parallel so slow feeds never block the request past proxy timeouts
  const feedResults = await Promise.allSettled(
    RSS_FEEDS.map(async (feed) => {
      const res = await fetch(feed.url, {
        headers: { 'User-Agent': 'AI-Trader-Monolith/1.0' },
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) return [];
      const xml = await res.text();
      return parseRssItems(xml, feed.source).map((item) => ({ ...item, source: feed.source }));
    })
  );

  const rawItems: Array<{ title: string; summary: string; url: string; publishedAt: Date; source: string }> = [];
  const seenUrls = new Set<string>();
  for (let i = 0; i < feedResults.length; i++) {
    const result = feedResults[i]!;
    if (result.status === 'fulfilled') {
      for (const item of result.value) {
        if (!seenUrls.has(item.url)) {
          seenUrls.add(item.url);
          rawItems.push(item);
        }
      }
    } else {
      logger.warn({ err: result.reason, source: RSS_FEEDS[i]?.source }, 'Failed fetching RSS feed');
    }
  }

  let inserted = 0;
  if (rawItems.length > 0) {
    // Classify with a bounded worker pool: deterministic is instant, but the LLM
    // path must not fan out one request per headline (provider rate limits).
    const CLASSIFY_CONCURRENCY = 6;
    const results: Array<{
      symbol: string | null;
      title: string;
      summary: string;
      source: string;
      url: string;
      publishedAt: Date;
      sentiment: AnalyzedNewsItem['sentiment'];
      impactLevel: AnalyzedNewsItem['impactLevel'];
      eventType: AnalyzedNewsItem['eventType'];
      aiRationale: string;
      suggestedRegime: string;
    }> = [];
    let cursor = 0;
    const worker = async () => {
      while (cursor < rawItems.length) {
        const item = rawItems[cursor]!;
        cursor += 1;
        const matchedSymbol = matchWatchlistSymbol(`${item.title} ${item.summary}`, pinnedSymbols);
        const analysis = await classifyHeadlineWithOptionalLLM(item.title, item.summary, matchedSymbol);
        results.push({
          symbol: matchedSymbol,
          title: item.title,
          summary: item.summary,
          source: item.source,
          url: item.url,
          publishedAt: item.publishedAt,
          sentiment: analysis.sentiment,
          impactLevel: analysis.impactLevel,
          eventType: analysis.eventType,
          aiRationale: analysis.aiRationale,
          suggestedRegime: analysis.suggestedRegime,
        });
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(CLASSIFY_CONCURRENCY, rawItems.length) }, () => worker())
    );
    const valuesToInsert = results;

    const rows = await db
      .insert(marketNews)
      .values(valuesToInsert)
      .onConflictDoNothing({ target: marketNews.url })
      .returning({ id: marketNews.id });

    inserted = rows.length;
  }

  const brief = await generateAndStoreMarketBrief(userId, pinnedSymbols);
  return { inserted, briefId: brief?.id ?? null };
}

export interface NseMarketPulse {
  indiaVix: number | null;
  fiiNetCr: number | null;
  diiNetCr: number | null;
}

export async function fetchNseMarketPulse(): Promise<NseMarketPulse> {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    Accept: 'application/json',
  };
  let indiaVix: number | null = null;
  let fiiNetCr: number | null = null;
  let diiNetCr: number | null = null;

  try {
    const res = await fetch('https://www.nseindia.com/api/allIndices', {
      headers,
      signal: AbortSignal.timeout(4_000),
    });
    if (res.ok) {
      const json = (await res.json()) as { data?: Array<{ index?: string; last?: number }> };
      const vixRow = json.data?.find((d) => d.index?.toUpperCase() === 'INDIA VIX');
      if (vixRow?.last && Number.isFinite(vixRow.last)) {
        indiaVix = Number(vixRow.last);
      }
    }
  } catch {
    // NSE may throttle headless requests; fallback gracefully
  }

  try {
    const res = await fetch('https://www.nseindia.com/api/fiidiiTradeReact', {
      headers,
      signal: AbortSignal.timeout(4_000),
    });
    if (res.ok) {
      const rows = (await res.json()) as Array<{ category?: string; netValue?: string | number }>;
      for (const r of rows) {
        const cat = r.category?.toUpperCase() ?? '';
        const val = Number(r.netValue);
        if (!Number.isFinite(val)) continue;
        if (cat.includes('FII') || cat.includes('FPI')) fiiNetCr = val;
        if (cat.includes('DII')) diiNetCr = val;
      }
    }
  } catch {
    // Fallback gracefully
  }

  return { indiaVix, fiiNetCr, diiNetCr };
}

export async function generateAndStoreMarketBrief(userId: string, pinnedSymbols: string[]) {
  const [recent, pulse, portfolioRows, journalRows] = await Promise.all([
    db
      .select()
      .from(marketNews)
      .where(or(isNull(marketNews.symbol), inArray(marketNews.symbol, pinnedSymbols)))
      .orderBy(desc(marketNews.publishedAt))
      .limit(20),
    fetchNseMarketPulse(),
    db
      .select({ dailyPnl: paperPortfolios.dailyPnl })
      .from(paperPortfolios)
      .where(and(eq(paperPortfolios.userId, userId), eq(paperPortfolios.isActive, true)))
      .limit(1),
    db
      .select({ followedRules: tradeJournalEntries.followedRules })
      .from(tradeJournalEntries)
      .where(
        and(
          eq(tradeJournalEntries.userId, userId),
          gte(tradeJournalEntries.updatedAt, new Date(Date.now() - 24 * 3600_000))
        )
      ),
  ]);

  const bullishCount = recent.filter((n) => n.sentiment === 'BULLISH').length;
  const bearishCount = recent.filter((n) => n.sentiment === 'BEARISH').length;
  const highImpactCount = recent.filter((n) => n.impactLevel === 'HIGH').length;

  const marketRegime =
    (pulse.indiaVix !== null && pulse.indiaVix >= 20) || highImpactCount >= 4
      ? 'HIGH_VOLATILITY'
      : Math.abs(bullishCount - bearishCount) >= 3
        ? 'TRENDING'
        : 'RANGEBOUND';

  const now = new Date();
  const istTime = getISTTimeString(now);
  const briefType = istTime < '09:15' ? 'PRE_MARKET' : istTime >= '15:30' ? 'POST_MARKET' : 'INTRADAY';
  const istDate = getISTDateString(now);

  const vixTag = pulse.indiaVix !== null ? ` · India VIX ${pulse.indiaVix.toFixed(2)}` : '';
  const fiiTag = pulse.fiiNetCr !== null ? ` · FII Net ₹${pulse.fiiNetCr.toFixed(0)} Cr` : '';

  const headline =
    recent.length === 0
      ? `Market Pulse (${istDate}):${vixTag}${fiiTag} — Stick to 9/21 EMA & VWAP price action.`
      : `${briefType.replace('_', ' ')} Bias: ${bullishCount} Bullish vs ${bearishCount} Bearish (${marketRegime})${vixTag}`;

  const highlights = pinnedSymbols.slice(0, 6).map((sym) => {
    const symNews = recent.filter((n) => n.symbol === sym);
    const top = symNews[0];
    return {
      symbol: sym,
      count: symNews.length,
      sentiment: top?.sentiment ?? 'NEUTRAL',
      topHeadline: top?.title ?? 'No symbol-specific news in latest feed',
    };
  });

  const journalTotal = journalRows.length;
  const adherencePct =
    journalTotal > 0
      ? `${((journalRows.filter((j) => j.followedRules).length / journalTotal) * 100).toFixed(0)}%`
      : 'N/A';
  const paperDailyPnl = Number(portfolioRows[0]?.dailyPnl ?? 0);

  const summaryLines = [
    `**Regime:** \`${marketRegime}\` | **Signals scanned:** ${recent.length} (${highImpactCount} high-impact)${vixTag}${fiiTag}`,
    `**Watchlist coverage:** ${pinnedSymbols.join(', ')}`,
    `**Trader Scorecard:** Paper Daily P&L ₹${paperDailyPnl.toFixed(2)} | Journal Rule Adherence: ${adherencePct} (${journalTotal} entries)`,
    ...recent.slice(0, 4).map((n) => `- [${n.sentiment}] **${n.symbol ?? 'MARKET'}**: ${n.title}`),
  ];

  const [created] = await db
    .insert(aiMarketBriefs)
    .values({
      userId,
      briefType,
      istDate,
      headline,
      summaryMarkdown: summaryLines.join('\n'),
      marketRegime,
      watchlistHighlights: highlights,
    })
    .returning();

  return created;
}
