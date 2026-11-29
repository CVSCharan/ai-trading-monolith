import { getISTDateString } from '@groww-trading/shared';
import type { CandleResampled } from '../types';

/**
 * Calculates Session VWAP (resets at each IST trading day boundary).
 * Falls back to cumulative typical price when volume is 0.
 */
export function calculateSessionVWAP(
  candles: Array<Pick<CandleResampled, 'high' | 'low' | 'close' | 'volume'> & { barTime?: Date | string; timestamp?: Date | string }>
): number[] {
  if (!candles || candles.length === 0) return [];

  const result: number[] = new Array(candles.length).fill(NaN);
  let currentDay = '';
  let cumPV = 0;
  let cumVol = 0;
  let cumTP = 0;
  let barCount = 0;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const ts = c.barTime ?? c.timestamp;
    const dayKey = ts ? getISTDateString(new Date(ts)) : 'SESSION';
    if (dayKey !== currentDay) {
      currentDay = dayKey;
      cumPV = 0;
      cumVol = 0;
      cumTP = 0;
      barCount = 0;
    }

    const tp = (c.high + c.low + c.close) / 3;
    const vol = Math.max(0, Number(c.volume ?? 0));
    cumPV += tp * vol;
    cumVol += vol;
    cumTP += tp;
    barCount += 1;

    result[i] = cumVol > 0 ? cumPV / cumVol : cumTP / barCount;
  }

  return result;
}
