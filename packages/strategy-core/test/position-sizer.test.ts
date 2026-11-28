import { describe, expect, test } from 'bun:test';
import { calculatePositionSize } from '../src/execution/position-sizer';

describe('Dynamic Position Sizer (GAP-16)', () => {
  test('scales lots dynamically based on capital, perTradeRiskPct, and ATR', () => {
    // Capital: ₹10,00,000, 1% risk budget = ₹10,000
    // NIFTY lotSize: 75. ATR: 40 points, multiplier 1.5 -> effectiveRisk = 60 points
    // Risk per lot = 60 * 75 = ₹4,500
    // Lots = floor(10,000 / 4,500) = 2 lots
    const res = calculatePositionSize({
      capital: 1000000,
      perTradeRiskPct: 1.0,
      lotSize: 75,
      atr: 40,
      atrMultiplier: 1.5,
      minLots: 1,
      maxLots: 10,
    });

    expect(res.sizingMethod).toBe('ATR_DYNAMIC');
    expect(res.riskBudgetAmount).toBe(10000);
    expect(res.effectiveRiskPoints).toBe(60);
    expect(res.lots).toBe(2);
    expect(res.quantity).toBe(150);
    expect(res.actualRiskAmount).toBe(9000); // 2 * 4500
  });

  test('falls back to fixed stop loss when ATR is unavailable', () => {
    // Capital: ₹5,00,000, 2% risk budget = ₹10,000
    // BANKNIFTY lotSize: 25. StopLoss: 100 points
    // Risk per lot = 100 * 25 = ₹2,500
    // Lots = floor(10,000 / 2,500) = 4 lots
    const res = calculatePositionSize({
      capital: 500000,
      perTradeRiskPct: 2.0,
      lotSize: 25,
      stopLossPoints: 100,
      minLots: 1,
      maxLots: 5,
    });

    expect(res.sizingMethod).toBe('FIXED_STOP_LOSS');
    expect(res.riskBudgetAmount).toBe(10000);
    expect(res.effectiveRiskPoints).toBe(100);
    expect(res.lots).toBe(4);
    expect(res.quantity).toBe(100);
    expect(res.actualRiskAmount).toBe(10000);
  });

  test('respects maxLots and maxCapitalAllocationPct ceilings', () => {
    // Risk suggests 6 lots, but maxLots is capped at 3
    const res = calculatePositionSize({
      capital: 1000000,
      perTradeRiskPct: 2.0, // ₹20,000 risk
      lotSize: 25,
      stopLossPoints: 50, // ₹1,250 risk per lot -> would give 16 lots
      minLots: 1,
      maxLots: 3,
    });

    expect(res.lots).toBe(3);
    expect(res.quantity).toBe(75);

    // Capital allocation cap: max 10% capital (₹1,00,000), premium ₹500, lotSize 75
    // Cost per lot = 500 * 75 = ₹37,500
    // Max lots allowed by capital = floor(100,000 / 37,500) = 2 lots
    const capRes = calculatePositionSize({
      capital: 1000000,
      perTradeRiskPct: 2.0,
      lotSize: 75,
      stopLossPoints: 20, // would allow 13 lots by risk
      minLots: 1,
      maxLots: 10,
      maxCapitalAllocationPct: 10,
      estimatedPremium: 500,
    });

    expect(capRes.lots).toBe(2);
  });

  test('falls back safely to minLots on invalid or non-positive inputs', () => {
    const res = calculatePositionSize({
      capital: 0,
      perTradeRiskPct: -1,
      lotSize: 75,
      minLots: 1,
    });

    expect(res.lots).toBe(1);
    expect(res.quantity).toBe(75);
    expect(res.sizingMethod).toBe('DEFAULT_MIN');
  });
});
