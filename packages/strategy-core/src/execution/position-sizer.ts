/**
 * Dynamic Volatility & Risk-Budget Position Sizer (GAP-16)
 *
 * Implements volatility-scaled risk budgeting:
 * Lots = floor((Capital * perTradeRiskPct) / (RiskPoints * lotSize))
 */

export interface PositionSizingOptions {
  capital: number;                  // Total portfolio capital in ₹ (e.g. ₹10,00,000)
  perTradeRiskPct: number;          // Percent of capital to risk per trade (e.g. 1.0 = 1%)
  lotSize: number;                  // Contract lot size (e.g. 75 for NIFTY, 25 for BANKNIFTY)
  stopLossPoints?: number;          // Explicit stop-loss in points
  atr?: number | null;              // Average True Range (ATR)
  atrMultiplier?: number;           // Multiplier applied to ATR for stop loss (default 1.5)
  minLots?: number;                 // Minimum lot constraint (default 1)
  maxLots?: number;                 // Maximum lot constraint (default 10)
  maxCapitalAllocationPct?: number; // Maximum capital allocated to this single position (e.g. 20%)
  estimatedPremium?: number;        // Estimated option contract premium
}

export interface PositionSizingResult {
  lots: number;
  quantity: number;
  riskBudgetAmount: number;
  effectiveRiskPoints: number;
  actualRiskAmount: number;
  sizingMethod: 'ATR_DYNAMIC' | 'FIXED_STOP_LOSS' | 'DEFAULT_MIN';
}

export function calculatePositionSize(options: PositionSizingOptions): PositionSizingResult {
  const {
    capital,
    perTradeRiskPct,
    lotSize,
    stopLossPoints,
    atr,
    atrMultiplier = 1.5,
    minLots = 1,
    maxLots = 10,
    maxCapitalAllocationPct,
    estimatedPremium,
  } = options;

  if (capital <= 0 || perTradeRiskPct <= 0 || lotSize <= 0) {
    return {
      lots: minLots,
      quantity: minLots * Math.max(1, lotSize),
      riskBudgetAmount: 0,
      effectiveRiskPoints: 0,
      actualRiskAmount: 0,
      sizingMethod: 'DEFAULT_MIN',
    };
  }

  // Calculate target risk budget in ₹
  const riskBudgetAmount = (capital * perTradeRiskPct) / 100;

  // Determine effective risk points per share
  let effectiveRiskPoints = 0;
  let sizingMethod: PositionSizingResult['sizingMethod'] = 'DEFAULT_MIN';

  if (atr !== undefined && atr !== null && Number.isFinite(atr) && atr > 0) {
    effectiveRiskPoints = atr * atrMultiplier;
    sizingMethod = 'ATR_DYNAMIC';
  } else if (stopLossPoints !== undefined && stopLossPoints > 0) {
    effectiveRiskPoints = stopLossPoints;
    sizingMethod = 'FIXED_STOP_LOSS';
  }

  if (effectiveRiskPoints <= 0) {
    return {
      lots: minLots,
      quantity: minLots * lotSize,
      riskBudgetAmount,
      effectiveRiskPoints: 0,
      actualRiskAmount: 0,
      sizingMethod: 'DEFAULT_MIN',
    };
  }

  const riskPerLot = effectiveRiskPoints * lotSize;
  let computedLots = Math.floor(riskBudgetAmount / riskPerLot);

  // Apply capital allocation ceiling if premium provided
  if (
    maxCapitalAllocationPct !== undefined &&
    maxCapitalAllocationPct > 0 &&
    estimatedPremium !== undefined &&
    estimatedPremium > 0
  ) {
    const maxCapitalAllowed = (capital * maxCapitalAllocationPct) / 100;
    const costPerLot = estimatedPremium * lotSize;
    if (costPerLot > 0) {
      const maxLotsByCapital = Math.floor(maxCapitalAllowed / costPerLot);
      computedLots = Math.min(computedLots, maxLotsByCapital);
    }
  }

  // Enforce bounds [minLots, maxLots]
  const finalLots = Math.max(minLots, Math.min(computedLots, maxLots));

  return {
    lots: finalLots,
    quantity: finalLots * lotSize,
    riskBudgetAmount,
    effectiveRiskPoints,
    actualRiskAmount: finalLots * riskPerLot,
    sizingMethod,
  };
}
