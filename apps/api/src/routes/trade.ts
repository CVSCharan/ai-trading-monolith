import { Elysia } from 'elysia';
import { and, asc, desc, eq, gte, gt, isNotNull, lt, lte } from 'drizzle-orm';
import { db } from '../db';
import { backtestRuns, backtestTrades, candles1m, instruments, livePositions, paperPortfolios, paperTrades, tradeJournalEntries } from '../db/schema';
import { authPlugin, requireAuth } from '../middleware/auth-middleware';

export const tradeRoutes = new Elysia({ prefix: '/api/trades' })
  .use(authPlugin)
  .get('/recent', async ({ userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const recent = await db
      .select({
        id: backtestTrades.id,
        tradeNum: backtestTrades.tradeNum,
        symbol: backtestTrades.symbol,
        optionSymbol: backtestTrades.optionSymbol,
        side: backtestTrades.side,
        entryTime: backtestTrades.entryTime,
        entryPrice: backtestTrades.entryPrice,
        exitTime: backtestTrades.exitTime,
        exitPrice: backtestTrades.exitPrice,
        quantity: backtestTrades.quantity,
        netPnl: backtestTrades.netPnl,
        grossPnl: backtestTrades.grossPnl,
        costs: backtestTrades.costs,
        exitReason: backtestTrades.exitReason,
        runId: backtestRuns.id,
        runName: backtestRuns.name,
      })
      .from(backtestTrades)
      .innerJoin(backtestRuns, eq(backtestTrades.backtestRunId, backtestRuns.id))
      .where(eq(backtestRuns.userId, userId))
      .orderBy(desc(backtestTrades.entryTime))
      .limit(50);

    return { trades: recent };
  })
  .get('/analytics', async ({ query, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const mode = query['mode'] === 'live' ? 'live' : 'paper';

    const journalRows = await db
      .select({ followedRules: tradeJournalEntries.followedRules })
      .from(tradeJournalEntries)
      .where(eq(tradeJournalEntries.userId, userId))
      .limit(500);

    const disciplineScorePct =
      journalRows.length > 0
        ? Number(
            ((journalRows.filter((j) => j.followedRules).length / journalRows.length) * 100).toFixed(1)
          )
        : null;

    if (mode === 'live') {
      const closedLive = await db
        .select({
          pnl: livePositions.realizedPnl,
          exitTime: livePositions.closedAt,
          exitReason: livePositions.closedReason,
        })
        .from(livePositions)
        .where(and(eq(livePositions.userId, userId), isNotNull(livePositions.closedAt)))
        .orderBy(asc(livePositions.closedAt))
        .limit(500);

      return { ...computeTradeAnalytics(closedLive, 1_000_000), disciplineScorePct };
    }

    const [portfolio] = await db
      .select({ id: paperPortfolios.id, dayStartValue: paperPortfolios.dayStartValue })
      .from(paperPortfolios)
      .where(eq(paperPortfolios.userId, userId))
      .orderBy(desc(paperPortfolios.updatedAt))
      .limit(1);

    if (!portfolio) {
      return { ...computeTradeAnalytics([], 500_000), disciplineScorePct };
    }

    const closedPaper = await db
      .select({
        pnl: paperTrades.netPnl,
        exitTime: paperTrades.exitTime,
        exitReason: paperTrades.exitReason,
      })
      .from(paperTrades)
      .where(and(eq(paperTrades.portfolioId, portfolio.id), isNotNull(paperTrades.exitTime)))
      .orderBy(asc(paperTrades.exitTime))
      .limit(500);

    return { ...computeTradeAnalytics(closedPaper, Number(portfolio.dayStartValue ?? 500_000)), disciplineScorePct };
  })
  .get('/:id', async ({ params, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const [trade] = await db
      .select({ trade: backtestTrades, runUserId: backtestRuns.userId, run: backtestRuns })
      .from(backtestTrades)
      .innerJoin(backtestRuns, eq(backtestTrades.backtestRunId, backtestRuns.id))
      .where(and(eq(backtestTrades.id, params.id), eq(backtestRuns.userId, userId)))
      .limit(1);

    if (!trade) {
      set.status = 404;
      return { error: 'Trade not found' };
    }

    return { trade: trade.trade };
  })
  .get('/:id/chart-data', async ({ params, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const [row] = await db
      .select({ trade: backtestTrades })
      .from(backtestTrades)
      .innerJoin(backtestRuns, eq(backtestTrades.backtestRunId, backtestRuns.id))
      .where(and(eq(backtestTrades.id, params.id), eq(backtestRuns.userId, userId)))
      .limit(1);

    if (!row) {
      set.status = 404;
      return { error: 'Trade not found' };
    }

    const { trade } = row;
    const windowStart = new Date(trade.entryTime.getTime() - 30 * 60_000);
    const windowEnd = new Date((trade.exitTime ?? trade.entryTime).getTime() + 30 * 60_000);

    const [inst] = await db
      .select({ id: instruments.id })
      .from(instruments)
      .where(and(eq(instruments.symbol, trade.symbol), eq(instruments.instrumentType, 'INDEX')))
      .limit(1);

    const candles = inst
      ? await db
          .select()
          .from(candles1m)
          .where(
            and(
              eq(candles1m.instrumentId, inst.id),
              gte(candles1m.barTime, windowStart),
              lte(candles1m.barTime, windowEnd)
            )
          )
          .orderBy(asc(candles1m.barTime))
      : [];

    return { trade, candles, windowStart, windowEnd };
  })
  .get('/:id/adjacent', async ({ params, userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const [row] = await db
      .select({ trade: backtestTrades })
      .from(backtestTrades)
      .innerJoin(backtestRuns, eq(backtestTrades.backtestRunId, backtestRuns.id))
      .where(and(eq(backtestTrades.id, params.id), eq(backtestRuns.userId, userId)))
      .limit(1);

    if (!row) {
      set.status = 404;
      return { error: 'Trade not found' };
    }

    const { trade } = row;
    const [prev] = await db
      .select({ id: backtestTrades.id, tradeNum: backtestTrades.tradeNum })
      .from(backtestTrades)
      .where(
        and(
          eq(backtestTrades.backtestRunId, trade.backtestRunId),
          lt(backtestTrades.tradeNum, trade.tradeNum)
        )
      )
      .orderBy(desc(backtestTrades.tradeNum))
      .limit(1);

    const [next] = await db
      .select({ id: backtestTrades.id, tradeNum: backtestTrades.tradeNum })
      .from(backtestTrades)
      .where(
        and(
          eq(backtestTrades.backtestRunId, trade.backtestRunId),
          gt(backtestTrades.tradeNum, trade.tradeNum)
        )
      )
      .orderBy(asc(backtestTrades.tradeNum))
      .limit(1);

    return { prevId: prev?.id ?? null, nextId: next?.id ?? null };
  });

function computeTradeAnalytics(
  rows: Array<{ pnl: string | null; exitTime: Date | null; exitReason: string | null }>,
  initialCapital: number,
) {
  let equity = initialCapital;
  let peak = initialCapital;
  let maxDrawdown = 0;
  let maxDrawdownPct = 0;
  let totalNetPnl = 0;
  let winCount = 0;
  let lossCount = 0;
  let grossWin = 0;
  let grossLoss = 0;
  const byExitReason: Record<string, { count: number; netPnl: number }> = {};
  const equityCurve: Array<{ index: number; date: string; equity: number; pnl: number }> = [];

  rows.forEach((row, idx) => {
    const pnl = Number(row.pnl ?? 0);
    totalNetPnl += pnl;
    equity += pnl;
    if (equity > peak) peak = equity;
    const dd = peak - equity;
    if (dd > maxDrawdown) {
      maxDrawdown = dd;
      maxDrawdownPct = peak > 0 ? (dd / peak) * 100 : 0;
    }

    if (pnl > 0) {
      winCount += 1;
      grossWin += pnl;
    } else if (pnl < 0) {
      lossCount += 1;
      grossLoss += Math.abs(pnl);
    }

    const reason = row.exitReason ?? 'UNKNOWN';
    if (!byExitReason[reason]) byExitReason[reason] = { count: 0, netPnl: 0 };
    byExitReason[reason].count += 1;
    byExitReason[reason].netPnl = Number((byExitReason[reason].netPnl + pnl).toFixed(2));

    equityCurve.push({
      index: idx + 1,
      date: row.exitTime ? row.exitTime.toISOString().slice(0, 10) : `#${idx + 1}`,
      equity: Number(equity.toFixed(2)),
      pnl: Number(pnl.toFixed(2)),
    });
  });

  const totalTrades = rows.length;
  const winRatePct = totalTrades > 0 ? (winCount / totalTrades) * 100 : 0;
  const avgWin = winCount > 0 ? grossWin / winCount : 0;
  const avgLoss = lossCount > 0 ? grossLoss / lossCount : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : winCount > 0 ? 99 : 0;
  const expectancy =
    totalTrades > 0
      ? (winCount / totalTrades) * avgWin - (lossCount / totalTrades) * avgLoss
      : 0;
  const payoffRatio = avgLoss > 0 ? Number((avgWin / avgLoss).toFixed(2)) : null;
  const oneRUnit = Math.max(1, initialCapital * 0.01);
  const avgRMultiple = Number((expectancy / oneRUnit).toFixed(2));

  return {
    totalTrades,
    winCount,
    lossCount,
    winRatePct: Number(winRatePct.toFixed(2)),
    totalNetPnl: Number(totalNetPnl.toFixed(2)),
    grossWin: Number(grossWin.toFixed(2)),
    grossLoss: Number(grossLoss.toFixed(2)),
    avgWin: Number(avgWin.toFixed(2)),
    avgLoss: Number(avgLoss.toFixed(2)),
    profitFactor: Number(profitFactor.toFixed(2)),
    expectancy: Number(expectancy.toFixed(2)),
    payoffRatio,
    avgRMultiple,
    maxDrawdown: Number(maxDrawdown.toFixed(2)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    byExitReason,
    equityCurve: equityCurve.slice(-40),
  };
}
