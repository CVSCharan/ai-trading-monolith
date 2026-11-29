import type { CandleResampled } from '../types';
import { calculateTrueRange } from './atr';

export interface AdxResult {
  adx: number[];
  plusDi: number[];
  minusDi: number[];
}

/**
 * Calculates Average Directional Index (ADX) with +DI and -DI using Wilder's smoothing.
 * Used to separate trending regimes (ADX >= 18-20) from sideways chop.
 */
export function calculateADX(
  candles: Array<Pick<CandleResampled, 'high' | 'low' | 'close'>>,
  period: number = 14
): AdxResult {
  const n = candles.length;
  const adx = new Array<number>(n).fill(NaN);
  const plusDi = new Array<number>(n).fill(NaN);
  const minusDi = new Array<number>(n).fill(NaN);

  if (n < period * 2) {
    return { adx, plusDi, minusDi };
  }

  const tr = new Array<number>(n).fill(0);
  const plusDm = new Array<number>(n).fill(0);
  const minusDm = new Array<number>(n).fill(0);

  for (let i = 1; i < n; i++) {
    tr[i] = calculateTrueRange(candles[i].high, candles[i].low, candles[i - 1].close);
    const upMove = candles[i].high - candles[i - 1].high;
    const downMove = candles[i - 1].low - candles[i].low;
    plusDm[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDm[i] = downMove > upMove && downMove > 0 ? downMove : 0;
  }

  let smoothTr = 0;
  let smoothPlusDm = 0;
  let smoothMinusDm = 0;
  for (let i = 1; i <= period; i++) {
    smoothTr += tr[i];
    smoothPlusDm += plusDm[i];
    smoothMinusDm += minusDm[i];
  }

  const dx = new Array<number>(n).fill(NaN);
  for (let i = period; i < n; i++) {
    if (i > period) {
      smoothTr = smoothTr - smoothTr / period + tr[i];
      smoothPlusDm = smoothPlusDm - smoothPlusDm / period + plusDm[i];
      smoothMinusDm = smoothMinusDm - smoothMinusDm / period + minusDm[i];
    }

    const pDi = smoothTr > 0 ? (100 * smoothPlusDm) / smoothTr : 0;
    const mDi = smoothTr > 0 ? (100 * smoothMinusDm) / smoothTr : 0;
    plusDi[i] = pDi;
    minusDi[i] = mDi;

    const sumDi = pDi + mDi;
    dx[i] = sumDi > 0 ? (100 * Math.abs(pDi - mDi)) / sumDi : 0;
  }

  let adxSum = 0;
  for (let i = period; i < period * 2; i++) {
    adxSum += dx[i];
  }
  const firstAdxIdx = period * 2 - 1;
  adx[firstAdxIdx] = adxSum / period;

  for (let i = firstAdxIdx + 1; i < n; i++) {
    adx[i] = (adx[i - 1] * (period - 1) + dx[i]) / period;
  }

  return { adx, plusDi, minusDi };
}
