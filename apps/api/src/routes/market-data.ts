import { Elysia, t } from 'elysia';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import { UpstoxClient, getMarketStatuses } from '@groww-trading/shared';
import { DEFAULT_RULE_SPEC, evaluateRuleSetup, type CandleResampled } from '@groww-trading/strategy-core';
import { config } from '../config';
import { db } from '../db';
import { candles1m, candlesResampled, instruments } from '../db/schema';
import { authPlugin, requireAuth } from '../middleware/auth-middleware';

interface RawUpstoxEquity {
  segment?: string;
  instrument_type?: string;
  trading_symbol?: string;
  name?: string;
  instrument_key?: string;
  last_price?: number;
  lot_size?: number;
  tick_size?: number;
  security_type?: string;
}

const scannerCache = new Map<string, { fetchedAt: number; rows: RawUpstoxEquity[] }>();
const SCANNER_TTL_MS = 15 * 60_000;

async function getExchangeEquities(exchange: 'NSE' | 'BSE'): Promise<RawUpstoxEquity[]> {
  const cached = scannerCache.get(exchange);
  if (cached && Date.now() - cached.fetchedAt < SCANNER_TTL_MS) {
    return cached.rows;
  }

  const url = `https://assets.upstox.com/market-quote/instruments/exchange/${exchange}.json.gz`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Upstox ${exchange} master fetch failed: HTTP ${res.status}`);
  }
  const buf = await res.arrayBuffer();
  const decompressed = Bun.gunzipSync(new Uint8Array(buf));
  const all = JSON.parse(new TextDecoder().decode(decompressed)) as RawUpstoxEquity[];
  const seg = exchange === 'NSE' ? 'NSE_EQ' : 'BSE_EQ';
  const eq = all.filter(
    (r) =>
      r.segment === seg &&
      (r.instrument_type === 'EQ' || r.instrument_type === 'SM' || r.instrument_type === 'BE') &&
      r.trading_symbol &&
      r.instrument_key,
  );
  scannerCache.set(exchange, { fetchedAt: Date.now(), rows: eq });
  return eq;
}

export const marketDataRoutes = new Elysia({ prefix: '/api/market' })
  .use(authPlugin)
  .get('/sessions', async ({ userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const now = new Date();
    const sessions = getMarketStatuses(now);
    return {
      sessions,
      timestamp: now.toISOString(),
      serverTimeIST: now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }),
    };
  })
  .get('/instruments', async ({ query, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const symbol = query['symbol'];
    const rows = await db
      .select()
      .from(instruments)
      .where(
        symbol
          ? and(eq(instruments.symbol, symbol), eq(instruments.isActive, true))
          : eq(instruments.isActive, true)
      )
      .orderBy(asc(instruments.symbol));

    return { instruments: rows };
  })
  .get('/candles/:symbol', async ({ params, query, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const timeframe = (query['timeframe'] ?? '1m') as '1m' | '5m' | '15m' | '30m';
    const limit = Math.min(1000, Math.max(1, Number(query['limit'] ?? '200')));

    const [inst] = await db
      .select({ id: instruments.id })
      .from(instruments)
      .where(and(eq(instruments.symbol, params.symbol), eq(instruments.isActive, true)))
      .limit(1);

    if (!inst) {
      set.status = 404;
      return { error: `Instrument not found: ${params.symbol}` };
    }

    const fromDate = query['from'] ? new Date(query['from']) : undefined;
    const toDate = query['to'] ? new Date(query['to']) : undefined;

    if (timeframe === '1m') {
      const conditions = [eq(candles1m.instrumentId, inst.id)];
      if (fromDate) conditions.push(gte(candles1m.barTime, fromDate));
      if (toDate) conditions.push(lte(candles1m.barTime, toDate));

      const rows = await db
        .select()
        .from(candles1m)
        .where(and(...conditions))
        .orderBy(asc(candles1m.barTime))
        .limit(limit);

      return { symbol: params.symbol, timeframe, candles: rows };
    }

    const conditions = [
      eq(candlesResampled.instrumentId, inst.id),
      eq(candlesResampled.timeframe, timeframe),
    ];
    if (fromDate) conditions.push(gte(candlesResampled.barTime, fromDate));
    if (toDate) conditions.push(lte(candlesResampled.barTime, toDate));

    const rows = await db
      .select()
      .from(candlesResampled)
      .where(and(...conditions))
      .orderBy(asc(candlesResampled.barTime))
      .limit(limit);

    return { symbol: params.symbol, timeframe, candles: rows };
  })
  .get('/quote/:symbol', async ({ params, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const [inst] = await db
      .select({ id: instruments.id, symbol: instruments.symbol })
      .from(instruments)
      .where(and(eq(instruments.symbol, params.symbol), eq(instruments.isActive, true)))
      .limit(1);

    if (!inst) {
      set.status = 404;
      return { error: `Instrument not found: ${params.symbol}` };
    }

    const [latest] = await db
      .select()
      .from(candles1m)
      .where(eq(candles1m.instrumentId, inst.id))
      .orderBy(desc(candles1m.barTime))
      .limit(1);

    return { symbol: params.symbol, quote: latest ?? null };
  })
  .get(
    '/quote',
    async ({ query, userId, set }) => {
      if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

      const marketOpen = Boolean(getMarketStatuses().find((m) => m.id === 'NSE_FNO')?.isOpen);
      try {
        const client = new UpstoxClient({
          analyticsToken: config.upstox.analyticsToken,
          accessToken: config.upstox.accessToken,
        });
        const quotes = await client.getQuote([query.instrumentKey]);
        const quote = quotes[query.instrumentKey] ?? Object.values(quotes)[0] ?? null;
        return { instrumentKey: query.instrumentKey, marketOpen, quote };
      } catch (err) {
        return {
          instrumentKey: query.instrumentKey,
          marketOpen,
          quote: null,
          error: err instanceof Error ? err.message : 'Quote unavailable',
        };
      }
    },
    { query: t.Object({ instrumentKey: t.String({ minLength: 1 }) }) },
  )
  .get(
    '/scanner',
    async ({ query, userId, set }) => {
      if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

      const exchange = query.exchange === 'BSE' ? 'BSE' : 'NSE';
      const category = query.category ?? 'penny';
      const q = (query.q ?? '').trim().toUpperCase();
      const limit = Math.min(100, Math.max(1, Number(query.limit ?? 40)));

      try {
        const equities = await getExchangeEquities(exchange);
        const filtered = equities.filter((r) => {
          const sym = (r.trading_symbol ?? '').toUpperCase();
          const name = (r.name ?? '').toUpperCase();
          if (q && !sym.includes(q) && !name.includes(q)) return false;

          const ltp = Number(r.last_price ?? 0);
          const lot = Number(r.lot_size ?? 1);
          const isSmeOrBe = r.instrument_type === 'SM' || r.instrument_type === 'BE' || lot > 1;

          if (category === 'penny') return ltp > 0 && ltp <= 150;
          if (category === 'smallcap') return ltp > 150 && ltp <= 500;
          if (category === 'midcap') return ltp > 500 && ltp <= 2000;
          if (category === 'ipo') return isSmeOrBe || r.security_type === 'SM';
          return true;
        });

        const items = filtered.slice(0, limit).map((r) => ({
          symbol: r.trading_symbol!,
          name: r.name ?? r.trading_symbol!,
          instrumentKey: r.instrument_key!,
          exchange,
          segment: r.segment!,
          instrumentType: r.instrument_type ?? 'EQ',
          lastPrice: Number(r.last_price ?? 0),
          lotSize: Number(r.lot_size ?? 1),
          tickSize: Number(r.tick_size ?? 0.05),
          isSme: r.instrument_type === 'SM' || Number(r.lot_size ?? 1) > 1,
        }));

        return { exchange, category, total: filtered.length, items };
      } catch (err) {
        return {
          exchange,
          category,
          total: 0,
          items: [],
          error: err instanceof Error ? err.message : 'Scanner unavailable',
        };
      }
    },
    {
      query: t.Object({
        exchange: t.Optional(t.String()),
        category: t.Optional(t.String()),
        q: t.Optional(t.String()),
        limit: t.Optional(t.String()),
      }),
    },
  )
  .get('/regime', async ({ userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const targets = ['NIFTY', 'BANKNIFTY'];
    const regimes = await Promise.all(
      targets.map(async (symbol) => {
        const [inst] = await db
          .select()
          .from(instruments)
          .where(eq(instruments.symbol, symbol))
          .limit(1);

        if (!inst) {
          return {
            symbol,
            timeframe: '15m',
            available: false,
            regime: 'CHOP_NO_TRADE' as const,
            bias: 'NEUTRAL' as const,
            adx: null,
            vwap: null,
            rsi: null,
            superTrendDir: null,
            confluenceScore: 0,
            maxScore: 0,
            reasons: ['Instrument not synced yet'],
          };
        }

        const rows = await db
          .select()
          .from(candlesResampled)
          .where(and(eq(candlesResampled.instrumentId, inst.id), eq(candlesResampled.timeframe, '15m')))
          .orderBy(desc(candlesResampled.barTime))
          .limit(60);

        if (rows.length < 30) {
          return {
            symbol,
            timeframe: '15m',
            available: false,
            regime: 'CHOP_NO_TRADE' as const,
            bias: 'NEUTRAL' as const,
            adx: null,
            vwap: null,
            rsi: null,
            superTrendDir: null,
            confluenceScore: 0,
            maxScore: 0,
            reasons: [`Need >= 30 15m candles (currently ${rows.length})`],
          };
        }

        const chronological: CandleResampled[] = [...rows].reverse().map((r) => ({
          instrumentId: r.instrumentId,
          timeframe: r.timeframe,
          barTime: r.barTime,
          open: Number(r.open),
          high: Number(r.high),
          low: Number(r.low),
          close: Number(r.close),
          volume: Number(r.volume ?? 0),
        }));

        const evalRes = evaluateRuleSetup(chronological, DEFAULT_RULE_SPEC);
        return {
          symbol,
          timeframe: '15m',
          available: true,
          ...evalRes,
        };
      })
    );

    return { regimes };
  });
