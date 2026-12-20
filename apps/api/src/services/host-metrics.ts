// ============================================
// Host resource telemetry (disk / memory / load)
// Reads are cheap OS calls (statfs, sysctl via node:os), so they can run on
// every /health hit. The pressure evaluator is pure and unit-tested.
// ============================================

import { statfsSync } from 'node:fs';
import { loadavg, totalmem, freemem, cpus } from 'node:os';

// Type alias (not interface) so it is assignable to Record<string, unknown>
// in alert metadata without casts.
export type HostMetrics = {
  diskTotalGb: number;
  diskFreeGb: number;
  diskUsedPct: number;
  memTotalGb: number;
  memFreeGb: number;
  memUsedPct: number;
  loadAvg1m: number;
  loadPerCpu: number;
  cpuCount: number;
};

export type PressureLevel = 'ok' | 'warning' | 'critical';

export interface PressureReading {
  resource: 'disk' | 'memory';
  usedPct: number;
  level: PressureLevel;
}

/** Thresholds: warn early enough to act, critical when the host is about to fail. */
export const PRESSURE_THRESHOLDS = { warning: 80, critical: 90 } as const;

/** Pure: classify one used-percentage reading. */
export function evaluatePressure(resource: 'disk' | 'memory', usedPct: number): PressureReading {
  const level: PressureLevel =
    usedPct >= PRESSURE_THRESHOLDS.critical
      ? 'critical'
      : usedPct >= PRESSURE_THRESHOLDS.warning
        ? 'warning'
        : 'ok';
  return { resource, usedPct: Math.round(usedPct * 10) / 10, level };
}

function roundGb(bytes: number): number {
  return Math.round((bytes / 1024 ** 3) * 10) / 10;
}

export function readHostMetrics(): HostMetrics | null {
  try {
    const disk = statfsSync('/');
    const blockSize = Number(disk.bsize);
    const total = Number(disk.blocks) * blockSize;
    const free = Number(disk.bavail) * blockSize;

    const memTotal = totalmem();
    const memFree = freemem();
    // Linux reports "free" excluding cache; approximate available memory with freemem.
    const cpuCount = cpus().length || 1;

    return {
      diskTotalGb: roundGb(total),
      diskFreeGb: roundGb(free),
      diskUsedPct: total > 0 ? Math.round(((total - free) / total) * 1000) / 10 : 0,
      memTotalGb: roundGb(memTotal),
      memFreeGb: roundGb(memFree),
      memUsedPct: memTotal > 0 ? Math.round(((memTotal - memFree) / memTotal) * 1000) / 10 : 0,
      loadAvg1m: Math.round(loadavg()[0]! * 100) / 100,
      loadPerCpu: Math.round((loadavg()[0]! / cpuCount) * 100) / 100,
      cpuCount,
    };
  } catch {
    return null;
  }
}
