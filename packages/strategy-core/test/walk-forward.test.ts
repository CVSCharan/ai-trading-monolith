import { describe, expect, test } from 'bun:test';
import { runWalkForwardAnalysis } from '../src/backtest/walk-forward';
import { createStrategyConfig, createUTCForIST } from './test-utils';
import type { BacktestConfig, CandleResampled, Instrument } from '../src/types';

function buildWideInstruments(): Instrument[] {
  const list: Instrument[] = [
    { id: 1, symbol: 'NIFTY', instrumentType: 'INDEX', lotSize: 75, tickSize: 0.05, strikeStep: 50, validFrom: new Date('2024-01-01'), validTo: null, growwToken: 'NIFTY-IDX', isActive: true },
  ];
  let id = 2;
  for (let s = 23500; s <= 24500; s += 50) {
    list.push({
      id: id++,
      symbol: 'NIFTY',
      instrumentType: 'OPT',
      underlyingSymbol: 'NIFTY',
      strikePrice: s,
      optionType: 'CE',
      expiryDate: new Date('2024-01-25'),
      expiryType: 'WEEKLY',
      lotSize: 75,
      tickSize: 0.05,
      strikeStep: 50,
      validFrom: new Date('2024-01-01'),
      validTo: null,
      growwToken: `NIFTY24JAN${s}CE`,
      isActive: true,
    });
    list.push({
      id: id++,
      symbol: 'NIFTY',
      instrumentType: 'OPT',
      underlyingSymbol: 'NIFTY',
      strikePrice: s,
      optionType: 'PE',
      expiryDate: new Date('2024-01-25'),
      expiryType: 'WEEKLY',
      lotSize: 75,
      tickSize: 0.05,
      strikeStep: 50,
      validFrom: new Date('2024-01-01'),
      validTo: null,
      growwToken: `NIFTY24JAN${s}PE`,
      isActive: true,
    });
  }
  return list;
}

function buildLongCandleSeries(daysCount: number = 10): CandleResampled[] {
  const candles: CandleResampled[] = [];
  for (let d = 0; d < daysCount; d++) {
    const day = d + 1;
    for (let i = 0; i < 23; i++) {
      const totalMin = 9 * 60 + 15 + i * 15;
      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      let close = 24000;
      if (i < 5) {
        close = 23980;
      } else if (i >= 5 && i <= 12) {
        close = 24030; // Bullish crossover
      } else {
        close = 23970; // Bearish exit
      }
      candles.push({
        instrumentId: 1,
        timeframe: '15m',
        barTime: createUTCForIST(2024, 1, day, h, m),
        open: close,
        high: close + 5,
        low: close - 5,
        close,
        volume: 5000,
      });
    }
  }
  return candles;
}

describe('Walk-Forward Out-of-Sample Backtest Validation (GAP-17)', () => {
  const btConfig: BacktestConfig = {
    strategyId: 'wf-test-strategy',
    startDate: createUTCForIST(2024, 1, 1, 9, 15),
    endDate: createUTCForIST(2024, 1, 15, 15, 30),
    initialCapital: 1_000_000,
    configSnapshot: createStrategyConfig(),
  };

  test('partitions data into rolling in-sample and out-of-sample windows and calculates efficiency ratio', () => {
    const candles = buildLongCandleSeries(12); // ~276 bars
    const instruments = buildWideInstruments();

    const report = runWalkForwardAnalysis(btConfig, candles, instruments, {
      inSampleBars: 100,
      outOfSampleBars: 40,
      stepBars: 40,
      minEfficiencyRatio: 0.3,
    });

    expect(report.totalWindows).toBeGreaterThanOrEqual(3);
    expect(report.windows.length).toBe(report.totalWindows);

    for (const w of report.windows) {
      expect(w.inSampleRange.candleCount).toBe(100);
      expect(w.outOfSampleRange.candleCount).toBe(40);
      expect(w.inSampleResult).toBeDefined();
      expect(w.outOfSampleResult).toBeDefined();
      expect(Number.isFinite(w.efficiencyRatio)).toBe(true);
    }

    expect(Number.isFinite(report.averageEfficiencyRatio)).toBe(true);
    expect(report.profitableOOSWindows).toBeGreaterThanOrEqual(0);
    expect(typeof report.isRobust).toBe('boolean');
  });

  test('handles small datasets where total bars are less than inSample + outOfSample', () => {
    const candles = buildLongCandleSeries(2); // only 46 bars
    const instruments = buildWideInstruments();

    const report = runWalkForwardAnalysis(btConfig, candles, instruments, {
      inSampleBars: 100,
      outOfSampleBars: 40,
    });

    expect(report.totalWindows).toBe(0);
    expect(report.windows.length).toBe(0);
    expect(report.isRobust).toBe(false);
  });
});

