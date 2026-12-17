import {
  BacktestConfig,
  BacktestResult,
  BacktestTrade,
  CandleResampled,
  CostConfig,
  ExitReason,
  Instrument,
  Signal,
} from '../types';
import { StreamingSignalGenerator } from '../signals/generator';
import { evaluateRuleSetup, type RuleSpec } from '../signals/rule-engine';
import { buildInstrumentIndex, getLotSize } from '../execution/instrument-resolver';
import {
  calculateTradePnL,
  getCostConfigForDate,
  HISTORICAL_COST_CONFIGS,
} from '../execution/cost-calculator';
import { calculateBacktestMetrics } from './metrics';
import { buildDailyReturns, buildEquityCurve } from './reporter';

export type OptionPriceLookup = (
  optionSymbol: string,
  barTime: Date,
  spotPrice: number
) => number;

interface OpenPositionState {
  optionSymbol: string;
  side: 'LONG' | 'SHORT';
  entryTime: Date;
  entryPrice: number;
  quantity: number;
  strike: number;
  optionType: 'CE' | 'PE';
}

/**
 * Default deterministic option premium estimator when option tick/bar series is omitted in tests.
 */
function defaultOptionPriceLookup(
  _symbol: string,
  _barTime: Date,
  spotPrice: number,
  strike: number = 0,
  optionType: 'CE' | 'PE' = 'CE'
): number {
  const intrinsic =
    optionType === 'CE'
      ? Math.max(0, spotPrice - strike)
      : Math.max(0, strike - spotPrice);
  return Math.max(5, intrinsic + 100);
}

/**
 * Run deterministic backtest over resampled spot candles.
 * Preserves EMA continuity across day boundaries (no daily reset).
 */
export function runBacktest(
  config: BacktestConfig,
  spotCandles: CandleResampled[],
  instruments: Instrument[],
  optionPriceLookup?: OptionPriceLookup,
  costConfigs: CostConfig[] = HISTORICAL_COST_CONFIGS,
  ruleSpec?: RuleSpec
): BacktestResult {
  // Pre-build O(1) instrument index (S2-007)
  buildInstrumentIndex(instruments);

  const strategyConfig = config.configSnapshot;
  const generator = new StreamingSignalGenerator(
    strategyConfig,
    instruments,
    'backtest'
  );

  const trades: BacktestTrade[] = [];
  let openPos: OpenPositionState | null = null;
  let tradeCounter = 0;

  const sortedCandles = [...spotCandles].sort(
    (a, b) => a.barTime.getTime() - b.barTime.getTime()
  );

  const candleWindow: CandleResampled[] = [];

  const resolveOptionPrice = (
    pos: OpenPositionState,
    barTime: Date,
    spotPrice: number
  ): number =>
    optionPriceLookup
      ? optionPriceLookup(pos.optionSymbol, barTime, spotPrice)
      : defaultOptionPriceLookup(
          pos.optionSymbol,
          barTime,
          spotPrice,
          pos.strike,
          pos.optionType
        );

  const recordExit = (
    pos: OpenPositionState,
    exitPrice: number,
    exitTime: Date,
    exitReason: ExitReason,
    ema9?: number,
    ema21?: number
  ): void => {
    const datedCost = getCostConfigForDate(exitTime, costConfigs);
    const pnl = calculateTradePnL(
      datedCost,
      pos.entryPrice,
      exitPrice,
      pos.quantity,
      pos.side
    );

    tradeCounter++;
    trades.push({
      tradeNum: tradeCounter,
      optionSymbol: pos.optionSymbol,
      side: pos.side,
      entryTime: pos.entryTime,
      entryPrice: pos.entryPrice,
      exitTime,
      exitPrice,
      quantity: pos.quantity,
      grossPnl: pnl.grossPnl,
      costs: pnl.totalCosts,
      netPnl: pnl.netPnl,
      exitReason,
      fillMetadata: {
        bid: exitPrice,
        ask: exitPrice,
        spread: 0,
        slippage: pnl.entryCosts.slippage + pnl.exitCosts.slippage,
      },
      metadata: { ema9, ema21 },
    });
    openPos = null;
  };

  /**
   * Per-trade option premium stop-loss, mirroring the live engine's
   * `onOptionTick` semantics at bar granularity:
   * - LONG: exit when premium drops >= longOptionStopLossPct% from entry
   * - SHORT: exit when premium rises >= shortOptionStopLossPct% from entry
   */
  const checkPremiumStopLoss = (bar: CandleResampled, pos: OpenPositionState): boolean => {
    if (pos.entryPrice <= 0) return false;
    const currentPremium = resolveOptionPrice(pos, bar.barTime, bar.close);

    if (pos.side === 'LONG') {
      const stopPct = strategyConfig.risk.longOptionStopLossPct;
      if (stopPct === undefined || stopPct === null || stopPct <= 0) return false;
      const lossPct = ((pos.entryPrice - currentPremium) / pos.entryPrice) * 100;
      if (lossPct >= stopPct) {
        recordExit(pos, currentPremium, bar.barTime, 'STOP_LOSS_LONG');
        return true;
      }
    } else {
      const stopPct = strategyConfig.risk.shortOptionStopLossPct;
      const lossPct = ((currentPremium - pos.entryPrice) / pos.entryPrice) * 100;
      if (lossPct >= stopPct) {
        recordExit(pos, currentPremium, bar.barTime, 'STOP_LOSS_SHORT');
        return true;
      }
    }
    return false;
  };

  for (const bar of sortedCandles) {
    if (ruleSpec) {
      candleWindow.push(bar);
      if (candleWindow.length > 60) candleWindow.shift();
    }

    // Premium stop-loss is checked on every bar before new signals (exits first).
    if (openPos) {
      checkPremiumStopLoss(bar, openPos);
    }

    const barSignals: Signal[] = generator.processBar(bar, null);

    for (const sig of barSignals) {
      const isExit = Boolean(sig.metadata['isExit']);

      if (isExit && openPos) {
        const exitPrice = resolveOptionPrice(openPos, sig.barTime, sig.spotPrice);
        const exitReason =
          (sig.metadata['exitReason'] as ExitReason | undefined) ??
          'OPPOSITE_CROSSOVER';
        recordExit(openPos, exitPrice, sig.barTime, exitReason, sig.ema9, sig.ema21);
      } else if (!isExit && !openPos) {
        if (ruleSpec) {
          const evalRes = evaluateRuleSetup(candleWindow, ruleSpec);
          const aligned =
            (sig.signalType === 'BUY' && evalRes.bias === 'BULLISH') ||
            (sig.signalType === 'SELL' && evalRes.bias === 'BEARISH');
          if (evalRes.regime === 'CHOP_NO_TRADE' || !aligned) {
            continue;
          }
        }
        const lotSize = getLotSize(
          instruments,
          strategyConfig.underlyingSymbol,
          'OPT',
          sig.selectedStrike,
          sig.optionType
        );
        const quantity = strategyConfig.lots * lotSize;
        const entryPrice = optionPriceLookup
          ? optionPriceLookup(sig.optionSymbol, sig.barTime, sig.spotPrice)
          : defaultOptionPriceLookup(
              sig.optionSymbol,
              sig.barTime,
              sig.spotPrice,
              sig.selectedStrike,
              sig.optionType
            );

        openPos = {
          optionSymbol: sig.optionSymbol,
          side: sig.signalType === 'BUY' ? 'LONG' : 'SHORT',
          entryTime: sig.barTime,
          entryPrice,
          quantity,
          strike: sig.selectedStrike,
          optionType: sig.optionType,
        };
      }
    }
  }

  const equityCurve = buildEquityCurve(
    trades,
    config.initialCapital,
    config.startDate
  );
  const dailyReturns = buildDailyReturns(trades, config.initialCapital);
  const metrics = calculateBacktestMetrics(
    trades,
    equityCurve,
    dailyReturns,
    config.initialCapital
  );

  return {
    runId: `bt-${config.strategyId}-${Date.now()}`,
    ...metrics,
    trades,
    equityCurve,
    dailyReturns,
  };
}
