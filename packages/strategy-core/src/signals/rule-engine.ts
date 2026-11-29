import type { CandleResampled } from '../types';
import { calculateADX } from '../indicators/adx';
import { calculateATR } from '../indicators/atr';
import { calculateEMA } from '../indicators/ema';
import { calculateRSI } from '../indicators/rsi';
import { calculateSuperTrend, type SuperTrendDirection } from '../indicators/supertrend';
import { calculateSessionVWAP } from '../indicators/vwap';

export type RunnerTrailMode = 'EMA_21' | 'SUPERTREND' | 'ATR_CHANDELIER';

export interface RuleSpec {
  regime: {
    minAdx: number;
    requireVwapAlignment: boolean;
  };
  entry: {
    useEmaCrossover: boolean;
    useSuperTrend: boolean;
    useRsiFilter: boolean;
    rsiBullMin: number;
    rsiBearMax: number;
    minConfluence: number;
  };
  exit: {
    atrStopMultiplier: number;
    breakevenAtR: number;
    partialScaleOutAtR: number;
    partialScaleOutPct: number;
    runnerTrailMode: RunnerTrailMode;
  };
}

export const DEFAULT_RULE_SPEC: RuleSpec = {
  regime: {
    minAdx: 18,
    requireVwapAlignment: true,
  },
  entry: {
    useEmaCrossover: true,
    useSuperTrend: true,
    useRsiFilter: true,
    rsiBullMin: 55,
    rsiBearMax: 45,
    minConfluence: 3,
  },
  exit: {
    atrStopMultiplier: 1.5,
    breakevenAtR: 1.0,
    partialScaleOutAtR: 1.5,
    partialScaleOutPct: 50,
    runnerTrailMode: 'EMA_21',
  },
};

export interface RuleSetupEvaluation {
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  regime: 'TRENDING_BULLISH' | 'TRENDING_BEARISH' | 'CHOP_NO_TRADE';
  confluenceScore: number;
  maxScore: number;
  adx: number | null;
  vwap: number | null;
  rsi: number | null;
  atr: number | null;
  superTrendDir: SuperTrendDirection | null;
  reasons: string[];
}

/**
 * Evaluates a composable RuleSpec against a candle series to determine
 * market regime (Bullish / Bearish / Chop) and entry confluence score.
 */
export function evaluateRuleSetup(
  candles: Array<CandleResampled>,
  spec: RuleSpec = DEFAULT_RULE_SPEC
): RuleSetupEvaluation {
  if (candles.length < 30) {
    return {
      bias: 'NEUTRAL',
      regime: 'CHOP_NO_TRADE',
      confluenceScore: 0,
      maxScore: 0,
      adx: null,
      vwap: null,
      rsi: null,
      atr: null,
      superTrendDir: null,
      reasons: ['Insufficient bars (< 30) for multi-indicator regime evaluation'],
    };
  }

  const closes = candles.map((c) => c.close);
  const ema9 = calculateEMA(closes, 9);
  const ema21 = calculateEMA(closes, 21);
  const vwapArr = calculateSessionVWAP(candles);
  const rsiArr = calculateRSI(closes, 14);
  const adxRes = calculateADX(candles, 14);
  const stRes = calculateSuperTrend(candles, 10, 3);
  const atrArr = calculateATR(candles, 14);

  const i = candles.length - 1;
  const price = closes[i];
  const e9 = ema9[i];
  const e21 = ema21[i];
  const vwap = Number.isFinite(vwapArr[i]) ? vwapArr[i] : null;
  const rsi = Number.isFinite(rsiArr[i]) ? rsiArr[i] : null;
  const adx = Number.isFinite(adxRes.adx[i]) ? adxRes.adx[i] : null;
  const atr = Number.isFinite(atrArr[i]) ? atrArr[i] : null;
  const superTrendDir = stRes.direction[i];

  const reasons: string[] = [];

  if (adx !== null && adx < spec.regime.minAdx) {
    reasons.push(`ADX ${adx.toFixed(1)} < ${spec.regime.minAdx} (sideways chop — stay flat)`);
    return {
      bias: 'NEUTRAL',
      regime: 'CHOP_NO_TRADE',
      confluenceScore: 0,
      maxScore: 0,
      adx,
      vwap,
      rsi,
      atr,
      superTrendDir,
      reasons,
    };
  }

  let bullScore = 0;
  let bearScore = 0;
  let maxScore = 0;

  if (spec.entry.useEmaCrossover) {
    maxScore += 1;
    if (e9 > e21) {
      bullScore += 1;
      reasons.push('9 EMA > 21 EMA (bullish momentum)');
    } else if (e9 < e21) {
      bearScore += 1;
      reasons.push('9 EMA < 21 EMA (bearish momentum)');
    }
  }

  if (spec.regime.requireVwapAlignment && vwap !== null) {
    maxScore += 1;
    if (price > vwap) {
      bullScore += 1;
      reasons.push('Price > Session VWAP');
    } else if (price < vwap) {
      bearScore += 1;
      reasons.push('Price < Session VWAP');
    }
  }

  if (spec.entry.useSuperTrend && superTrendDir !== null) {
    maxScore += 1;
    if (superTrendDir === 'BULLISH') {
      bullScore += 1;
      reasons.push('SuperTrend(10,3) BULLISH');
    } else {
      bearScore += 1;
      reasons.push('SuperTrend(10,3) BEARISH');
    }
  }

  if (spec.entry.useRsiFilter && rsi !== null) {
    maxScore += 1;
    if (rsi >= spec.entry.rsiBullMin) {
      bullScore += 1;
      reasons.push(`RSI(14) ${rsi.toFixed(1)} >= ${spec.entry.rsiBullMin}`);
    } else if (rsi <= spec.entry.rsiBearMax) {
      bearScore += 1;
      reasons.push(`RSI(14) ${rsi.toFixed(1)} <= ${spec.entry.rsiBearMax}`);
    }
  }

  const required = Math.min(spec.entry.minConfluence, Math.max(1, maxScore));
  if (bullScore >= required && bullScore > bearScore) {
    return {
      bias: 'BULLISH',
      regime: 'TRENDING_BULLISH',
      confluenceScore: bullScore,
      maxScore,
      adx,
      vwap,
      rsi,
      atr,
      superTrendDir,
      reasons,
    };
  }

  if (bearScore >= required && bearScore > bullScore) {
    return {
      bias: 'BEARISH',
      regime: 'TRENDING_BEARISH',
      confluenceScore: bearScore,
      maxScore,
      adx,
      vwap,
      rsi,
      atr,
      superTrendDir,
      reasons,
    };
  }

  reasons.push(`Confluence below threshold (bull ${bullScore}/${required}, bear ${bearScore}/${required})`);
  return {
    bias: 'NEUTRAL',
    regime: 'CHOP_NO_TRADE',
    confluenceScore: Math.max(bullScore, bearScore),
    maxScore,
    adx,
    vwap,
    rsi,
    atr,
    superTrendDir,
    reasons,
  };
}

export interface RunnerExitInput {
  side: 'LONG' | 'SHORT';
  entryPrice: number;
  currentPrice: number;
  currentStopLoss: number;
  initialRiskPoints: number;
  partialScaledOut: boolean;
  ema21?: number | null;
  superTrendValue?: number | null;
  atr?: number | null;
  highestSinceEntry?: number;
  lowestSinceEntry?: number;
  exitSpec?: RuleSpec['exit'];
}

export interface RunnerExitDecision {
  action: 'HOLD' | 'MOVE_SL' | 'SCALE_OUT_PARTIAL' | 'EXIT_ALL';
  nextStopLoss: number;
  rMultiple: number;
  reason?: string;
}

/**
 * 3-Stage Exit & Big-Move Runner Manager:
 * 1) Hard SL protection
 * 2) 1R Breakeven lock + 1.5R partial scale-out
 * 3) Structure-based trailing stop (21 EMA / SuperTrend / ATR Chandelier)
 */
export function evaluateRunnerExit(input: RunnerExitInput): RunnerExitDecision {
  const {
    side,
    entryPrice,
    currentPrice,
    currentStopLoss,
    initialRiskPoints,
    partialScaledOut,
    ema21,
    superTrendValue,
    atr,
    highestSinceEntry = currentPrice,
    lowestSinceEntry = currentPrice,
    exitSpec = DEFAULT_RULE_SPEC.exit,
  } = input;

  const isLong = side === 'LONG';
  const favorableMove = isLong ? currentPrice - entryPrice : entryPrice - currentPrice;
  const rMultiple = initialRiskPoints > 0 ? favorableMove / initialRiskPoints : 0;

  if ((isLong && currentPrice <= currentStopLoss) || (!isLong && currentPrice >= currentStopLoss)) {
    return {
      action: 'EXIT_ALL',
      nextStopLoss: currentStopLoss,
      rMultiple,
      reason: 'Stop-loss triggered',
    };
  }

  let nextSL = currentStopLoss;

  if (rMultiple >= exitSpec.breakevenAtR) {
    nextSL = isLong ? Math.max(nextSL, entryPrice) : Math.min(nextSL, entryPrice);
  }

  // Structure-based trailing stop once partial profit is locked
  if (partialScaledOut || rMultiple >= exitSpec.partialScaleOutAtR) {
    let structureSL: number | null = null;
    if (exitSpec.runnerTrailMode === 'EMA_21' && ema21 !== undefined && ema21 !== null && Number.isFinite(ema21)) {
      structureSL = ema21;
    } else if (
      exitSpec.runnerTrailMode === 'SUPERTREND' &&
      superTrendValue !== undefined &&
      superTrendValue !== null &&
      Number.isFinite(superTrendValue)
    ) {
      structureSL = superTrendValue;
    } else if (exitSpec.runnerTrailMode === 'ATR_CHANDELIER' && atr !== undefined && atr !== null && Number.isFinite(atr)) {
      structureSL = isLong ? highestSinceEntry - atr * 2.5 : lowestSinceEntry + atr * 2.5;
    }

    if (structureSL !== null) {
      nextSL = isLong ? Math.max(nextSL, structureSL) : Math.min(nextSL, structureSL);
    }
  }

  if (!partialScaledOut && rMultiple >= exitSpec.partialScaleOutAtR) {
    return {
      action: 'SCALE_OUT_PARTIAL',
      nextStopLoss: nextSL,
      rMultiple,
      reason: `Reached +${exitSpec.partialScaleOutAtR}R — scaling out ${exitSpec.partialScaleOutPct}% & trailing runner`,
    };
  }

  if (nextSL !== currentStopLoss) {
    return {
      action: 'MOVE_SL',
      nextStopLoss: nextSL,
      rMultiple,
      reason: rMultiple >= exitSpec.partialScaleOutAtR ? 'Trailing runner SL updated' : 'Moved SL to breakeven',
    };
  }

  return {
    action: 'HOLD',
    nextStopLoss: currentStopLoss,
    rMultiple,
  };
}
