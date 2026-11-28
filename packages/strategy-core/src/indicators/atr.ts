import type { CandleResampled } from '../types';

/**
 * Calculates True Range (TR) for a bar given previous close.
 * TR = max(high - low, abs(high - prevClose), abs(low - prevClose))
 */
export function calculateTrueRange(
  high: number,
  low: number,
  prevClose?: number | null
): number {
  if (prevClose === undefined || prevClose === null || !Number.isFinite(prevClose)) {
    return high - low;
  }
  const hl = high - low;
  const hc = Math.abs(high - prevClose);
  const lc = Math.abs(low - prevClose);
  return Math.max(hl, hc, lc);
}

/**
 * Calculates Average True Range (ATR) across an array of resampled candles using Wilder's smoothing.
 * First value is simple SMA of first N true ranges.
 * Subsequent values: ATR_t = (ATR_{t-1} * (period - 1) + TR_t) / period
 */
export function calculateATR(
  candles: Array<Pick<CandleResampled, 'high' | 'low' | 'close'>>,
  period: number = 14
): number[] {
  if (!candles || candles.length === 0) return [];
  if (candles.length < period) {
    return new Array(candles.length).fill(NaN);
  }

  const trs: number[] = new Array(candles.length);
  trs[0] = candles[0].high - candles[0].low;

  for (let i = 1; i < candles.length; i++) {
    trs[i] = calculateTrueRange(candles[i].high, candles[i].low, candles[i - 1].close);
  }

  const atrs: number[] = new Array(candles.length).fill(NaN);

  // Initial SMA of first `period` true ranges
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += trs[i];
  }
  atrs[period - 1] = sum / period;

  // Wilder's smoothing for subsequent values
  for (let i = period; i < candles.length; i++) {
    atrs[i] = (atrs[i - 1] * (period - 1) + trs[i]) / period;
  }

  return atrs;
}

/**
 * Streaming ATR calculator for incremental real-time bar evaluation.
 */
export class StreamingATR {
  private prevClose: number | null = null;
  private currentATR: number | null = null;
  private trBuffer: number[] = [];

  constructor(private readonly period: number = 14) {}

  add(candle: Pick<CandleResampled, 'high' | 'low' | 'close'>): number {
    const tr = calculateTrueRange(candle.high, candle.low, this.prevClose);
    this.prevClose = candle.close;

    if (this.currentATR === null) {
      this.trBuffer.push(tr);
      if (this.trBuffer.length === this.period) {
        const sum = this.trBuffer.reduce((a, b) => a + b, 0);
        this.currentATR = sum / this.period;
        this.trBuffer = [];
        return this.currentATR;
      }
      return NaN;
    }

    this.currentATR = (this.currentATR * (this.period - 1) + tr) / this.period;
    return this.currentATR;
  }

  getLatest(): number | null {
    return this.currentATR;
  }

  isWarmedUp(): boolean {
    return this.currentATR !== null;
  }

  reset(): void {
    this.prevClose = null;
    this.currentATR = null;
    this.trBuffer = [];
  }
}
