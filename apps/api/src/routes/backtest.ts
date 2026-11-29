import { Elysia } from 'elysia';
import { z } from 'zod';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import { runWalkForwardAnalysis, type BacktestConfig, type CandleResampled } from '@groww-trading/strategy-core';
import type { Instrument, StrategyConfig } from '@groww-trading/shared';
import { db } from '../db';
import { backtestRuns, backtestTrades, candlesResampled, instruments, strategies } from '../db/schema';
import { authPlugin, requireAuth } from '../middleware/auth-middleware';
import { logAuditEvent } from '../middleware/audit-middleware';

const RunBacktestSchema = z.object({
  strategyId: z.string().uuid(),
  name: z.string().max(255).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  initialCapital: z.number().positive().default(1_000_000),
});

export const backtestRoutes = new Elysia({ prefix: '/api/backtest' })
  .use(authPlugin)
  .post('/run', async ({ body, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const parsed = RunBacktestSchema.safeParse(body);
    if (!parsed.success) {
      set.status = 400;
      return { error: 'Validation failed', details: parsed.error.flatten() };
    }

    if (parsed.data.endDate < parsed.data.startDate) {
      set.status = 400;
      return { error: 'endDate must be on or after startDate' };
    }

    const [strategy] = await db
      .select()
      .from(strategies)
      .where(and(eq(strategies.id, parsed.data.strategyId), eq(strategies.userId, userId)))
      .limit(1);

    if (!strategy) {
      set.status = 404;
      return { error: 'Strategy not found' };
    }

    const [run] = await db
      .insert(backtestRuns)
      .values({
        strategyId: strategy.id,
        userId,
        name: parsed.data.name ?? `${strategy.name} Backtest`,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        initialCapital: parsed.data.initialCapital.toFixed(2),
        status: 'queued',
        configSnapshot: strategy,
      })
      .returning();

    await logAuditEvent({
      userId,
      action: 'BACKTEST_ENQUEUED',
      entityType: 'backtest_run',
      entityId: run?.id,
      details: { strategyId: strategy.id, startDate: parsed.data.startDate, endDate: parsed.data.endDate },
    });

    set.status = 202;
    return { runId: run?.id, status: 'queued' };
  })
  .get('/runs', async ({ query, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const limit = Math.min(50, Math.max(1, Number((query as Record<string, string>)['limit'] ?? '20')));
    const runs = await db
      .select()
      .from(backtestRuns)
      .where(eq(backtestRuns.userId, userId))
      .orderBy(desc(backtestRuns.createdAt))
      .limit(limit);

    return { runs };
  })
  .get('/runs/:id', async ({ params, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const [run] = await db
      .select()
      .from(backtestRuns)
      .where(and(eq(backtestRuns.id, params.id), eq(backtestRuns.userId, userId)))
      .limit(1);

    if (!run) {
      set.status = 404;
      return { error: 'Backtest run not found' };
    }

    return { run };
  })
  .get('/runs/:id/trades', async ({ params, query, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const [run] = await db
      .select({ id: backtestRuns.id })
      .from(backtestRuns)
      .where(and(eq(backtestRuns.id, params.id), eq(backtestRuns.userId, userId)))
      .limit(1);

    if (!run) {
      set.status = 404;
      return { error: 'Backtest run not found' };
    }

    const page = Math.max(1, Number(query['page'] ?? '1'));
    const limit = Math.min(200, Math.max(1, Number(query['limit'] ?? '50')));
    const offset = (page - 1) * limit;

    const trades = await db
      .select()
      .from(backtestTrades)
      .where(eq(backtestTrades.backtestRunId, run.id))
      .orderBy(asc(backtestTrades.tradeNum))
      .limit(limit)
      .offset(offset);

    return { page, limit, trades };
  })
  .get('/runs/:id/equity', async ({ params, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const [run] = await db
      .select()
      .from(backtestRuns)
      .where(and(eq(backtestRuns.id, params.id), eq(backtestRuns.userId, userId)))
      .limit(1);

    if (!run) {
      set.status = 404;
      return { error: 'Backtest run not found' };
    }

    const trades = await db
      .select({
        entryTime: backtestTrades.entryTime,
        exitTime: backtestTrades.exitTime,
        netPnl: backtestTrades.netPnl,
      })
      .from(backtestTrades)
      .where(eq(backtestTrades.backtestRunId, run.id))
      .orderBy(asc(backtestTrades.tradeNum));

    let equity = Number(run.initialCapital);
    let peak = equity;
    const equityCurve = [{ timestamp: run.startDate, equity, drawdown: 0 }];

    for (const t of trades) {
      equity += Number(t.netPnl ?? 0);
      if (equity > peak) peak = equity;
      const drawdown = peak > 0 ? (peak - equity) / peak : 0;
      equityCurve.push({
        timestamp: (t.exitTime ?? t.entryTime).toISOString(),
        equity,
        drawdown,
      });
    }

    return { equityCurve };
  })
  .post('/walk-forward', async ({ body, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const parsed = RunBacktestSchema.extend({
      inSampleBars: z.number().int().min(40).default(150),
      outOfSampleBars: z.number().int().min(20).default(50),
    }).safeParse(body);
    if (!parsed.success) {
      set.status = 400;
      return { error: 'Validation failed', details: parsed.error.flatten() };
    }

    const [strategy] = await db
      .select()
      .from(strategies)
      .where(and(eq(strategies.id, parsed.data.strategyId), eq(strategies.userId, userId)))
      .limit(1);

    if (!strategy) {
      set.status = 404;
      return { error: 'Strategy not found' };
    }

    const activeInstruments = await db.select().from(instruments).where(eq(instruments.isActive, true));
    const indexInst = activeInstruments.find(
      (i) => i.symbol === strategy.underlyingSymbol && i.instrumentType === 'INDEX',
    );
    if (!indexInst) {
      set.status = 400;
      return { error: `Index instrument not found for ${strategy.underlyingSymbol}` };
    }

    const startDt = new Date(`${parsed.data.startDate}T00:00:00.000+05:30`);
    const endDt = new Date(`${parsed.data.endDate}T23:59:59.999+05:30`);
    const dbCandles = await db
      .select()
      .from(candlesResampled)
      .where(
        and(
          eq(candlesResampled.instrumentId, indexInst.id),
          eq(candlesResampled.timeframe, strategy.timeframe),
          gte(candlesResampled.barTime, startDt),
          lte(candlesResampled.barTime, endDt),
        ),
      )
      .orderBy(asc(candlesResampled.barTime));

    const spotCandles: CandleResampled[] = dbCandles.map((c) => ({
      instrumentId: c.instrumentId,
      timeframe: c.timeframe,
      barTime: c.barTime,
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
      volume: c.volume,
      oi: c.oi ?? undefined,
    }));

    const mappedInstruments: Instrument[] = activeInstruments.map((i) => ({
      id: i.id,
      symbol: i.symbol,
      instrumentType: i.instrumentType,
      lotSize: i.lotSize,
      tickSize: Number(i.tickSize ?? 0.05),
      strikeStep: i.strikeStep ?? 50,
      underlyingSymbol: i.underlyingSymbol ?? undefined,
      strikePrice: i.strikePrice ? Number(i.strikePrice) : undefined,
      optionType: i.optionType ?? undefined,
      expiryDate: i.expiryDate ? new Date(i.expiryDate) : undefined,
      expiryType: (i.expiryType ?? undefined) as Instrument['expiryType'],
      validFrom: new Date(i.validFrom),
      validTo: i.validTo ? new Date(i.validTo) : null,
      growwToken: i.growwToken ?? '',
      isActive: Boolean(i.isActive),
    }));

    const riskJson = (strategy.riskParams ?? {}) as Record<string, unknown>;
    const strategyConfig: StrategyConfig = {
      id: strategy.id,
      name: strategy.name,
      underlyingSymbol: strategy.underlyingSymbol as StrategyConfig['underlyingSymbol'],
      timeframe: strategy.timeframe as StrategyConfig['timeframe'],
      entryWindow: {
        start: String(strategy.entryStartTime).slice(0, 5),
        end: String(strategy.entryEndTime).slice(0, 5),
      },
      exitTime: String(strategy.exitTime).slice(0, 5),
      executionMode: strategy.executionMode as StrategyConfig['executionMode'],
      strikeOffset: strategy.strikeOffset ?? 5,
      lots: strategy.lots ?? 1,
      expiryPreference: (strategy.expiryPreference ?? 'WEEKLY') as 'WEEKLY' | 'MONTHLY',
      avoidExpiryDays: strategy.avoidExpiryDays ?? 2,
      risk: {
        maxDailyLossPct: Number(riskJson['maxDailyLossPct'] ?? 2),
        maxPositions: Number(riskJson['maxPositions'] ?? 3),
        maxPositionsPerStrategy: Number(riskJson['maxPositionsPerStrategy'] ?? 1),
        perTradeRiskPct: Number(riskJson['perTradeRiskPct'] ?? 1),
        shortOptionStopLossPct: Number(riskJson['shortOptionStopLossPct'] ?? 100),
        blockedPeriods: Array.isArray(riskJson['blockedPeriods']) ? (riskJson['blockedPeriods'] as string[]) : [],
      },
    };

    const btConfig: BacktestConfig = {
      strategyId: strategy.id,
      startDate: startDt,
      endDate: endDt,
      initialCapital: parsed.data.initialCapital,
      configSnapshot: strategyConfig,
    };

    const report = runWalkForwardAnalysis(btConfig, spotCandles, mappedInstruments, {
      inSampleBars: parsed.data.inSampleBars,
      outOfSampleBars: parsed.data.outOfSampleBars,
    });

    return { report, totalCandles: spotCandles.length };
  });
