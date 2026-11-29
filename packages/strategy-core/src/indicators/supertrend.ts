import type { CandleResampled } from '../types';
import { calculateATR } from './atr';

export type SuperTrendDirection = 'BULLISH' | 'BEARISH';

export interface SuperTrendResult {
  values: number[];
  direction: Array<SuperTrendDirection | null>;
}

/**
 * Calculates SuperTrend indicator for trend direction and dynamic trailing stop levels.
 */
export function calculateSuperTrend(
  candles: Array<Pick<CandleResampled, 'high' | 'low' | 'close'>>,
  period: number = 10,
  multiplier: number = 3
): SuperTrendResult {
  const n = candles.length;
  const values = new Array<number>(n).fill(NaN);
  const direction = new Array<SuperTrendDirection | null>(n).fill(null);

  if (n < period) {
    return { values, direction };
  }

  const atrs = calculateATR(candles, period);
  const finalUpper = new Array<number>(n).fill(NaN);
  const finalLower = new Array<number>(n).fill(NaN);

  for (let i = period - 1; i < n; i++) {
    const atr = atrs[i];
    if (!Number.isFinite(atr)) continue;

    const hl2 = (candles[i].high + candles[i].low) / 2;
    const basicUpper = hl2 + multiplier * atr;
    const basicLower = hl2 - multiplier * atr;

    if (i === period - 1 || !Number.isFinite(finalUpper[i - 1])) {
      finalUpper[i] = basicUpper;
      finalLower[i] = basicLower;
      direction[i] = candles[i].close >= hl2 ? 'BULLISH' : 'BEARISH';
      values[i] = direction[i] === 'BULLISH' ? finalLower[i] : finalUpper[i];
      continue;
    }

    const prevClose = candles[i - 1].close;
    finalUpper[i] =
      basicUpper < finalUpper[i - 1] || prevClose > finalUpper[i - 1]
        ? basicUpper
        : finalUpper[i - 1];
    finalLower[i] =
      basicLower > finalLower[i - 1] || prevClose < finalLower[i - 1]
        ? basicLower
        : finalLower[i - 1];

    const prevDir = direction[i - 1];
    if (prevDir === 'BULLISH') {
      direction[i] = candles[i].close < finalLower[i] ? 'BEARISH' : 'BULLISH';
    } else {
      direction[i] = candles[i].close > finalUpper[i] ? 'BULLISH' : 'BEARISH';
    }

    values[i] = direction[i] === 'BULLISH' ? finalLower[i] : finalUpper[i];
  }

  return { values, direction };
}
