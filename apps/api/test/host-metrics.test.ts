import { describe, expect, test } from 'bun:test';
import {
  evaluatePressure,
  PRESSURE_THRESHOLDS,
  readHostMetrics,
} from '../src/services/host-metrics';

describe('evaluatePressure', () => {
  test('is ok below the warning threshold', () => {
    expect(evaluatePressure('disk', 42.3)).toEqual({ resource: 'disk', usedPct: 42.3, level: 'ok' });
  });

  test('warns at and above 80%', () => {
    expect(evaluatePressure('disk', PRESSURE_THRESHOLDS.warning).level).toBe('warning');
    expect(evaluatePressure('memory', 85).level).toBe('warning');
  });

  test('is critical at and above 90%', () => {
    expect(evaluatePressure('disk', PRESSURE_THRESHOLDS.critical).level).toBe('critical');
    expect(evaluatePressure('memory', 99.9).level).toBe('critical');
  });

  test('rounds the reported percentage to one decimal', () => {
    expect(evaluatePressure('disk', 81.26).usedPct).toBe(81.3);
  });
});

describe('readHostMetrics', () => {
  test('returns plausible disk and memory readings', () => {
    const m = readHostMetrics();
    expect(m).not.toBeNull();
    expect(m!.diskTotalGb).toBeGreaterThan(0);
    expect(m!.diskUsedPct).toBeGreaterThanOrEqual(0);
    expect(m!.diskUsedPct).toBeLessThanOrEqual(100);
    expect(m!.memTotalGb).toBeGreaterThan(0);
    expect(m!.cpuCount).toBeGreaterThanOrEqual(1);
  });
});
