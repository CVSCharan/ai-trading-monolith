export interface DisciplineGuardrailInput {
  dayStartCapital: number;
  dailyPnl: number;
  peakDailyPnl?: number;
  tradesToday?: number;
  consecutiveLosses?: number;
  lastLossAt?: Date | null;
  now?: Date;
  dailyProfitTargetPct?: number | null;
  profitLockFloorPct?: number | null;
  maxTradesPerDay?: number | null;
  consecutiveLossCooldownMins?: number | null;
}

export type DisciplineBlockCode =
  | 'PROFIT_TARGET_LOCK'
  | 'PROFIT_FLOOR_LOCK'
  | 'MAX_TRADES_DAY'
  | 'LOSS_COOLDOWN';

export interface DisciplineGuardrailResult {
  allowed: boolean;
  code?: DisciplineBlockCode;
  reason?: string;
}

/**
 * Evaluates EOD Profit Lock & Mindset Discipline guardrails before opening a new position.
 * Pure function shared across API validation and Engine execution.
 */
export function evaluateDisciplineGuardrails(input: DisciplineGuardrailInput): DisciplineGuardrailResult {
  const {
    dayStartCapital,
    dailyPnl,
    peakDailyPnl = dailyPnl,
    tradesToday = 0,
    consecutiveLosses = 0,
    lastLossAt = null,
    now = new Date(),
    dailyProfitTargetPct,
    profitLockFloorPct,
    maxTradesPerDay,
    consecutiveLossCooldownMins,
  } = input;

  if (dayStartCapital > 0 && dailyProfitTargetPct && dailyProfitTargetPct > 0) {
    const targetAmount = dayStartCapital * (dailyProfitTargetPct / 100);
    if (dailyPnl >= targetAmount) {
      return {
        allowed: false,
        code: 'PROFIT_TARGET_LOCK',
        reason: `EOD daily profit target (+${dailyProfitTargetPct}%) reached — new entries locked`,
      };
    }
  }

  if (dayStartCapital > 0 && profitLockFloorPct && profitLockFloorPct > 0) {
    const floorAmount = dayStartCapital * (profitLockFloorPct / 100);
    const triggerPct =
      dailyProfitTargetPct && dailyProfitTargetPct > profitLockFloorPct
        ? Math.max(profitLockFloorPct * 1.25, dailyProfitTargetPct * 0.75)
        : profitLockFloorPct * 1.5;
    const triggerAmount = dayStartCapital * (triggerPct / 100);

    if (peakDailyPnl >= triggerAmount && dailyPnl <= floorAmount) {
      return {
        allowed: false,
        code: 'PROFIT_FLOOR_LOCK',
        reason: `Trailing EOD profit floor (+${profitLockFloorPct}%) triggered after +${triggerPct.toFixed(1)}% peak`,
      };
    }
  }

  if (maxTradesPerDay && maxTradesPerDay > 0 && tradesToday >= maxTradesPerDay) {
    return {
      allowed: false,
      code: 'MAX_TRADES_DAY',
      reason: `Daily trade cap (${maxTradesPerDay}) reached — preventing overtrading`,
    };
  }

  if (
    consecutiveLossCooldownMins &&
    consecutiveLossCooldownMins > 0 &&
    consecutiveLosses >= 2 &&
    lastLossAt
  ) {
    const elapsedMs = now.getTime() - lastLossAt.getTime();
    const cooldownMs = consecutiveLossCooldownMins * 60_000;
    if (elapsedMs >= 0 && elapsedMs < cooldownMs) {
      const remainingMins = Math.ceil((cooldownMs - elapsedMs) / 60_000);
      return {
        allowed: false,
        code: 'LOSS_COOLDOWN',
        reason: `Consecutive-loss cooldown active (${remainingMins}m remaining after ${consecutiveLosses} losses)`,
      };
    }
  }

  return { allowed: true };
}
