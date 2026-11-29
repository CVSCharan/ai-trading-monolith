import { describe, expect, test } from 'bun:test';
import {
  resolveFuturesInstrument,
  StreamingSignalGenerator,
  type CandleResampled,
  type Instrument,
  type StrategyConfig,
} from '../src';
import { createISTDate } from '@groww-trading/shared';

function buildFuturesInstruments(): Instrument[] {
  return [
    {
      id: 101,
      symbol: 'NIFTY',
      instrumentType: 'FUT',
      lotSize: 75,
      tickSize: 0.05,
      strikeStep: 50,
      expiryDate: new Date('2026-12-31T00:00:00Z'),
      expiryType: 'MONTHLY',
      validFrom: new Date('2026-01-01T00:00:00Z'),
      validTo: null,
      growwToken: 'NIFTY26DECFUT',
      isActive: true,
    },
    {
      id: 102,
      symbol: 'NIFTY',
      instrumentType: 'FUT',
      lotSize: 75,
      tickSize: 0.05,
      strikeStep: 50,
      expiryDate: new Date('2027-01-28T00:00:00Z'),
      expiryType: 'MONTHLY',
      validFrom: new Date('2026-01-01T00:00:00Z'),
      validTo: null,
      growwToken: 'NIFTY27JANFUT',
      isActive: true,
    },
  ];
}

function makeBar(day: number, hour: number, minute: number, close: number): CandleResampled {
  const barTime = createISTDate(2026, 11, day, hour, minute);
  return {
    instrumentId: 1,
    timeframe: '15m',
    barTime,
    open: close - 2,
    high: close + 5,
    low: close - 5,
    close,
    volume: 1000,
  };
}

describe('Futures & Positional (NRML/CNC) Support', () => {
  test('resolveFuturesInstrument picks nearest active front-month FUT contract', () => {
    const instruments = buildFuturesInstruments();
    const fut = resolveFuturesInstrument(instruments, 'NIFTY', new Date('2026-12-10T00:00:00Z'));
    expect(fut).not.toBeNull();
    expect(fut?.growwToken).toBe('NIFTY26DECFUT');
  });

  test('StreamingSignalGenerator holds NRML FUTURES position past 15:00 IST while MIS squares off', () => {
    const instruments = buildFuturesInstruments();

    const baseConfig: StrategyConfig = {
      id: 'strat-fut-1',
      name: 'NIFTY Positional Futures',
      underlyingSymbol: 'NIFTY',
      timeframe: '15m',
      entryWindow: { start: '09:30', end: '15:15' },
      exitTime: '15:00',
      executionMode: 'ATM_BUY',
      contractType: 'FUTURES',
      productType: 'NRML',
      strikeOffset: 0,
      lots: 1,
      expiryPreference: 'MONTHLY',
      avoidExpiryDays: 2,
      risk: {
        maxDailyLossPct: 2,
        maxPositions: 3,
        maxPositionsPerStrategy: 1,
        perTradeRiskPct: 1,
        blockedPeriods: [],
      },
    };

    const nrmlGen = new StreamingSignalGenerator(baseConfig, instruments, 'paper');
    const misGen = new StreamingSignalGenerator({ ...baseConfig, productType: 'MIS' }, instruments, 'paper');

    // Warmup 21 bars with downtrend then bullish crossover inside 09:30-11:30 IST
    for (let i = 0; i < 21; i++) {
      const bar = makeBar(10, 9 + Math.floor(i / 4), (i % 4) * 15, 24000 - i * 5);
      nrmlGen.processBar(bar);
      misGen.processBar(bar);
    }

    // Trigger bullish crossover at 10:15 IST
    const entryBar = makeBar(11, 10, 0, 24250);
    const nrmlEntry = nrmlGen.processBar(entryBar);
    const misEntry = misGen.processBar(entryBar);

    expect(nrmlEntry.length).toBe(1);
    expect(nrmlEntry[0]?.optionSymbol).toBe('NIFTY26DECFUT');
    expect(nrmlEntry[0]?.metadata?.['productType']).toBe('NRML');
    expect(misEntry.length).toBe(1);
    expect(misEntry[0]?.metadata?.['productType']).toBe('MIS');

    // 14:45 bar closes at 15:00 IST -> MIS must square off, NRML must hold overnight!
    const squareOffBar = makeBar(11, 14, 45, 24260);
    const nrmlAt1500 = nrmlGen.processBar(squareOffBar);
    const misAt1500 = misGen.processBar(squareOffBar);

    expect(nrmlAt1500.length).toBe(0);
    expect(misAt1500.length).toBe(1);
    expect(misAt1500[0]?.metadata?.['exitReason']).toBe('SQUARE_OFF_1500');
  });
});
