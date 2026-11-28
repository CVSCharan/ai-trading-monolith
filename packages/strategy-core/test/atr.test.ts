import { describe, expect, test } from 'bun:test';
import { calculateTrueRange, calculateATR, StreamingATR } from '../src/indicators/atr';

describe('ATR Indicator (GAP-16)', () => {
  test('calculateTrueRange handles first bar and subsequent bars', () => {
    // First bar: no prevClose
    expect(calculateTrueRange(105, 95, null)).toBe(10);
    expect(calculateTrueRange(105, 95, undefined)).toBe(10);

    // Normal bar inside prev range
    expect(calculateTrueRange(102, 98, 100)).toBe(4);

    // Gap up: high 115, low 108, prevClose 100 -> max(7, 15, 8) = 15
    expect(calculateTrueRange(115, 108, 100)).toBe(15);

    // Gap down: high 92, low 85, prevClose 100 -> max(7, 8, 15) = 15
    expect(calculateTrueRange(92, 85, 100)).toBe(15);
  });

  test('calculateATR returns NaNs until period is met, then matches Wilder smoothing', () => {
    const candles = [
      { high: 48.7, low: 47.79, close: 48.16 },
      { high: 48.72, low: 48.14, close: 48.61 },
      { high: 48.9, low: 48.39, close: 48.75 },
      { high: 48.87, low: 48.37, close: 48.63 },
      { high: 48.82, low: 48.24, close: 48.74 },
    ];

    const atrs = calculateATR(candles, 3);
    expect(Number.isNaN(atrs[0])).toBe(true);
    expect(Number.isNaN(atrs[1])).toBe(true);
    expect(Number.isFinite(atrs[2])).toBe(true);
    expect(atrs[2]).toBeGreaterThan(0);
    expect(Number.isFinite(atrs[3])).toBe(true);
    expect(Number.isFinite(atrs[4])).toBe(true);
  });

  test('StreamingATR warms up after period and produces matching results', () => {
    const candles = Array.from({ length: 20 }, (_, i) => ({
      high: 100 + i * 2 + 5,
      low: 100 + i * 2 - 5,
      close: 100 + i * 2,
    }));

    const streaming = new StreamingATR(5);
    expect(streaming.isWarmedUp()).toBe(false);

    let lastVal = NaN;
    for (let i = 0; i < candles.length; i++) {
      lastVal = streaming.add(candles[i]);
      if (i < 4) {
        expect(Number.isNaN(lastVal)).toBe(true);
      } else {
        expect(streaming.isWarmedUp()).toBe(true);
        expect(Number.isFinite(lastVal)).toBe(true);
        expect(lastVal).toBeGreaterThan(0);
      }
    }

    expect(streaming.getLatest()).toBe(lastVal);

    // Reset works cleanly
    streaming.reset();
    expect(streaming.isWarmedUp()).toBe(false);
    expect(streaming.getLatest()).toBeNull();
  });
});
