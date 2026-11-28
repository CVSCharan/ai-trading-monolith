import type {
  BacktestConfig,
  BacktestResult,
  CandleResampled,
  Instrument,
} from '../types';
import { runBacktest, type OptionPriceLookup } from './engine';

export interface WalkForwardWindow {
  windowIndex: number;
  inSampleRange: {
    start: Date;
    end: Date;
    candleCount: number;
  };
  outOfSampleRange: {
    start: Date;
    end: Date;
    candleCount: number;
  };
  inSampleResult: BacktestResult;
  outOfSampleResult: BacktestResult;
  efficiencyRatio: number; // OOS annual return / IS annual return
  isProfitableOOS: boolean;
}

export interface WalkForwardOptions {
  inSampleBars?: number;       // Number of bars in training window (default: 300)
  outOfSampleBars?: number;    // Number of bars in test window (default: 100)
  stepBars?: number;           // Roll step in bars (default: 100)
  minEfficiencyRatio?: number; // Threshold for robustness (default: 0.50 = 50%)
  optionPriceLookup?: OptionPriceLookup;
}

export interface WalkForwardReport {
  windows: WalkForwardWindow[];
  totalWindows: number;
  profitableOOSWindows: number;
  averageEfficiencyRatio: number;
  aggregateISNetPnl: number;
  aggregateOOSNetPnl: number;
  isRobust: boolean;
}

/**
 * Runs rolling walk-forward out-of-sample backtest validation (GAP-17).
 * Evaluates whether strategy edge persists out-of-sample across rolling forward windows.
 */
export function runWalkForwardAnalysis(
  config: BacktestConfig,
  spotCandles: CandleResampled[],
  instruments: Instrument[],
  options: WalkForwardOptions = {}
): WalkForwardReport {
  const {
    inSampleBars = 300,
    outOfSampleBars = 100,
    stepBars = 100,
    minEfficiencyRatio = 0.5,
    optionPriceLookup,
  } = options;

  const sortedCandles = [...spotCandles].sort(
    (a, b) => a.barTime.getTime() - b.barTime.getTime()
  );

  const totalBars = sortedCandles.length;
  const windows: WalkForwardWindow[] = [];
  let windowIndex = 0;

  for (
    let startIdx = 0;
    startIdx + inSampleBars + outOfSampleBars <= totalBars;
    startIdx += stepBars
  ) {
    const isStart = startIdx;
    const isEnd = startIdx + inSampleBars;
    const oosStart = isEnd;
    const oosEnd = oosStart + outOfSampleBars;

    const isCandles = sortedCandles.slice(isStart, isEnd);
    const oosCandles = sortedCandles.slice(oosStart, oosEnd);

    const isResult = runBacktest(config, isCandles, instruments, optionPriceLookup);
    const oosResult = runBacktest(config, oosCandles, instruments, optionPriceLookup);

    const isCapital = isResult.finalCapital || 1;
    const oosCapital = oosResult.finalCapital || 1;

    const isDays = Math.max(1, (isCandles[isCandles.length - 1].barTime.getTime() - isCandles[0].barTime.getTime()) / 86_400_000);
    const oosDays = Math.max(1, (oosCandles[oosCandles.length - 1].barTime.getTime() - oosCandles[0].barTime.getTime()) / 86_400_000);

    const isAnnualizedReturn = (isResult.netPnl / isCapital) * (252 / isDays);
    const oosAnnualizedReturn = (oosResult.netPnl / oosCapital) * (252 / oosDays);

    let efficiencyRatio = 0;
    if (isAnnualizedReturn > 0) {
      efficiencyRatio = oosAnnualizedReturn / isAnnualizedReturn;
    } else if (isAnnualizedReturn === 0) {
      efficiencyRatio = oosAnnualizedReturn >= 0 ? 1 : 0;
    } else {
      efficiencyRatio = oosAnnualizedReturn >= 0 ? 1 : oosAnnualizedReturn / isAnnualizedReturn;
    }

    windows.push({
      windowIndex,
      inSampleRange: {
        start: isCandles[0].barTime,
        end: isCandles[isCandles.length - 1].barTime,
        candleCount: isCandles.length,
      },
      outOfSampleRange: {
        start: oosCandles[0].barTime,
        end: oosCandles[oosCandles.length - 1].barTime,
        candleCount: oosCandles.length,
      },
      inSampleResult: isResult,
      outOfSampleResult: oosResult,
      efficiencyRatio: Number(efficiencyRatio.toFixed(3)),
      isProfitableOOS: oosResult.netPnl > 0,
    });

    windowIndex++;
  }

  const totalWindows = windows.length;
  const profitableOOSWindows = windows.filter((w) => w.isProfitableOOS).length;
  const aggregateISNetPnl = windows.reduce((acc, w) => acc + w.inSampleResult.netPnl, 0);
  const aggregateOOSNetPnl = windows.reduce((acc, w) => acc + w.outOfSampleResult.netPnl, 0);

  const averageEfficiencyRatio =
    totalWindows > 0
      ? Number((windows.reduce((acc, w) => acc + w.efficiencyRatio, 0) / totalWindows).toFixed(3))
      : 0;

  const isRobust =
    totalWindows > 0 &&
    averageEfficiencyRatio >= minEfficiencyRatio &&
    profitableOOSWindows >= Math.ceil(totalWindows / 2) &&
    aggregateOOSNetPnl > 0;

  return {
    windows,
    totalWindows,
    profitableOOSWindows,
    averageEfficiencyRatio,
    aggregateISNetPnl,
    aggregateOOSNetPnl,
    isRobust,
  };
}
