import { describe, expect, it } from 'bun:test';
import { evaluateDisciplineGuardrails } from './discipline';

describe('evaluateDisciplineGuardrails', () => {
  it('allows entry when all discipline limits are within bounds', () => {
    const res = evaluateDisciplineGuardrails({
      dayStartCapital: 1_000_000,
      dailyPnl: 8_000,
      peakDailyPnl: 10_000,
      tradesToday: 2,
      consecutiveLosses: 1,
      dailyProfitTargetPct: 2.5,
      profitLockFloorPct: 1.2,
      maxTradesPerDay: 6,
      consecutiveLossCooldownMins: 30,
    });
    expect(res.allowed).toBe(true);
  });

  it('blocks new entries when EOD daily profit target is reached', () => {
    const res = evaluateDisciplineGuardrails({
      dayStartCapital: 1_000_000,
      dailyPnl: 25_000,
      dailyProfitTargetPct: 2.5,
    });
    expect(res.allowed).toBe(false);
    expect(res.code).toBe('PROFIT_TARGET_LOCK');
  });

  it('blocks new entries when trailing EOD profit floor is triggered after peak', () => {
    const res = evaluateDisciplineGuardrails({
      dayStartCapital: 1_000_000,
      dailyPnl: 11_000,
      peakDailyPnl: 20_000,
      dailyProfitTargetPct: 2.5,
      profitLockFloorPct: 1.2,
    });
    expect(res.allowed).toBe(false);
    expect(res.code).toBe('PROFIT_FLOOR_LOCK');
  });

  it('blocks new entries when maxTradesPerDay cap is reached', () => {
    const res = evaluateDisciplineGuardrails({
      dayStartCapital: 1_000_000,
      dailyPnl: 2_000,
      tradesToday: 6,
      maxTradesPerDay: 6,
    });
    expect(res.allowed).toBe(false);
    expect(res.code).toBe('MAX_TRADES_DAY');
  });

  it('blocks new entries during consecutive-loss cooldown window', () => {
    const now = new Date('2026-11-30T11:00:00+05:30');
    const lastLossAt = new Date('2026-11-30T10:45:00+05:30');
    const res = evaluateDisciplineGuardrails({
      dayStartCapital: 1_000_000,
      dailyPnl: -4_000,
      consecutiveLosses: 2,
      lastLossAt,
      now,
      consecutiveLossCooldownMins: 30,
    });
    expect(res.allowed).toBe(false);
    expect(res.code).toBe('LOSS_COOLDOWN');
  });

  it('allows new entries once consecutive-loss cooldown expires', () => {
    const now = new Date('2026-11-30T11:20:00+05:30');
    const lastLossAt = new Date('2026-11-30T10:45:00+05:30');
    const res = evaluateDisciplineGuardrails({
      dayStartCapital: 1_000_000,
      dailyPnl: -4_000,
      consecutiveLosses: 2,
      lastLossAt,
      now,
      consecutiveLossCooldownMins: 30,
    });
    expect(res.allowed).toBe(true);
  });
});
