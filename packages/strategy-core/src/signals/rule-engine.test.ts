import { describe, expect, it } from 'bun:test';
import type { CandleResampled } from '../types';
import { calculateADX } from '../indicators/adx';
import { calculateRSI } from '../indicators/rsi';
import { calculateSuperTrend } from '../indicators/supertrend';
import { calculateSessionVWAP } from '../indicators/vwap';
import { DEFAULT_RULE_SPEC, evaluateRuleSetup, evaluateRunnerExit } from './rule-engine';

function makeTrendingCandles(count: number, step: number): CandleResampled[] {
  const base = Date.UTC(2026, 10, 30, 4, 0, 0);
  const candles: CandleResampled[] = [];
  for (let i = 0; i < count; i++) {
    const close = 24000 + i * step;
    candles.push({
      instrumentId: 1,
      timeframe: '5m',
      barTime: new Date(base + i * 5 * 60_000),
      open: close - step * 0.4,
      high: close + Math.abs(step) * 0.6 + 8,
      low: close - Math.abs(step) * 0.6 - 8,
      close,
      volume: 10_000 + i * 250,
    });
  }
  return candles;
}

describe('Phase 2 indicators & rule-engine', () => {
  it('computes Session VWAP, RSI, ADX, and SuperTrend without NaN tail on valid series', () => {
    const candles = makeTrendingCandles(45, 18);
    const vwap = calculateSessionVWAP(candles);
    const rsi = calculateRSI(candles.map((c) => c.close), 14);
    const adx = calculateADX(candles, 14);
    const st = calculateSuperTrend(candles, 10, 3);

    expect(vwap.length).toBe(45);
    expect(Number.isFinite(vwap[44])).toBe(true);
    expect(rsi[44]).toBeGreaterThan(70);
    expect(adx.adx[44]).toBeGreaterThan(20);
    expect(st.direction[44]).toBe('BULLISH');
  });

  it('detects TRENDING_BULLISH on strong uptrend', () => {
    const candles = makeTrendingCandles(45, 18);
    const evalRes = evaluateRuleSetup(candles, DEFAULT_RULE_SPEC);
    expect(evalRes.regime).toBe('TRENDING_BULLISH');
    expect(evalRes.bias).toBe('BULLISH');
    expect(evalRes.confluenceScore).toBeGreaterThanOrEqual(3);
  });

  it('detects TRENDING_BEARISH on strong downtrend', () => {
    const candles = makeTrendingCandles(45, -18);
    const evalRes = evaluateRuleSetup(candles, DEFAULT_RULE_SPEC);
    expect(evalRes.regime).toBe('TRENDING_BEARISH');
    expect(evalRes.bias).toBe('BEARISH');
    expect(evalRes.confluenceScore).toBeGreaterThanOrEqual(3);
  });

  it('locks breakeven at 1R, scales out at 1.5R, and trails runner on 21 EMA', () => {
    const be = evaluateRunnerExit({
      side: 'LONG',
      entryPrice: 100,
      currentPrice: 120,
      currentStopLoss: 80,
      initialRiskPoints: 20,
      partialScaledOut: false,
    });
    expect(be.action).toBe('MOVE_SL');
    expect(be.nextStopLoss).toBe(100);

    const scaleOut = evaluateRunnerExit({
      side: 'LONG',
      entryPrice: 100,
      currentPrice: 132,
      currentStopLoss: 100,
      initialRiskPoints: 20,
      partialScaledOut: false,
      ema21: 118,
    });
    expect(scaleOut.action).toBe('SCALE_OUT_PARTIAL');
    expect(scaleOut.nextStopLoss).toBe(118);
  });
});
