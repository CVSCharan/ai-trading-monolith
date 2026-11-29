// ============================================
// Kronos AI Forecast Routes (Fail-Open Sidecar)
// ============================================

import { Elysia, t } from 'elysia';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db';
import { candlesResampled, instruments } from '../db/schema';
import { authPlugin, requireAuth } from '../middleware/auth-middleware';

export const aiRoutes = new Elysia({ prefix: '/api/ai' })
  .use(authPlugin)
  .get(
    '/forecast',
    async ({ query, userId, set }) => {
      if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

      const symbol = (query.symbol ?? 'NIFTY').trim().toUpperCase();
      const timeframe = (query.timeframe ?? '15m') as '5m' | '15m' | '30m';
      const horizon = Math.min(32, Math.max(4, Number(query.horizon ?? 12)));

      const [inst] = await db
        .select({ id: instruments.id })
        .from(instruments)
        .where(and(eq(instruments.symbol, symbol), eq(instruments.isActive, true)))
        .limit(1);

      const recentDesc = inst
        ? await db
            .select({
              barTime: candlesResampled.barTime,
              open: candlesResampled.open,
              high: candlesResampled.high,
              low: candlesResampled.low,
              close: candlesResampled.close,
              volume: candlesResampled.volume,
            })
            .from(candlesResampled)
            .where(
              and(
                eq(candlesResampled.instrumentId, inst.id),
                eq(candlesResampled.timeframe, timeframe),
              ),
            )
            .orderBy(desc(candlesResampled.barTime))
            .limit(256)
        : [];

      const candles = recentDesc.reverse().map((c) => ({
        timestamp: c.barTime.toISOString(),
        open: Number(c.open),
        high: Number(c.high),
        low: Number(c.low),
        close: Number(c.close),
        volume: Number(c.volume ?? 0),
      }));

      const kronosUrl = process.env['KRONOS_API_URL'];
      if (!kronosUrl) {
        return {
          available: false,
          reason: 'KRONOS_API_URL is not configured — running in deterministic strategy mode.',
          symbol,
          timeframe,
          horizon,
          candlesAvailable: candles.length,
        };
      }

      if (candles.length < 32) {
        return {
          available: false,
          reason: `Need at least 32 ${timeframe} candles for ${symbol} (currently ${candles.length}).`,
          symbol,
          timeframe,
          horizon,
          candlesAvailable: candles.length,
        };
      }

      try {
        const res = await fetch(`${kronosUrl.replace(/\/$/, '')}/predict`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ symbol, timeframe, horizon, candles }),
          signal: AbortSignal.timeout(4000),
        });

        if (!res.ok) {
          return {
            available: false,
            reason: `Kronos sidecar returned HTTP ${res.status}`,
            symbol,
            timeframe,
            horizon,
            candlesAvailable: candles.length,
          };
        }

        const prediction = (await res.json()) as Record<string, unknown>;
        return {
          available: true,
          symbol,
          timeframe,
          horizon,
          candlesAvailable: candles.length,
          ...prediction,
        };
      } catch (err) {
        return {
          available: false,
          reason: err instanceof Error ? err.message : 'Kronos sidecar unreachable',
          symbol,
          timeframe,
          horizon,
          candlesAvailable: candles.length,
        };
      }
    },
    {
      query: t.Object({
        symbol: t.Optional(t.String()),
        timeframe: t.Optional(t.String()),
        horizon: t.Optional(t.String()),
      }),
    },
  );
