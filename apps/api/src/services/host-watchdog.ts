// ============================================
// Host pressure watchdog
// Checks disk/memory every 5 minutes and alerts (Telegram/webhook) when a
// threshold is crossed. Alerts once per level change per resource, not every
// tick, and sends a recovery notice when back to ok. This is the cheap
// guard against the disk-full failure mode we hit locally.
// ============================================

import { AlertingService } from '@groww-trading/shared';
import { logger } from '../logger';
import { evaluatePressure, readHostMetrics, type PressureLevel } from './host-metrics';

const CHECK_INTERVAL_MS = 5 * 60_000;

const alerting = new AlertingService(logger);

const lastLevel: Record<'disk' | 'memory', PressureLevel> = { disk: 'ok', memory: 'ok' };
let timer: ReturnType<typeof setInterval> | null = null;

export async function checkHostPressure(): Promise<void> {
  const metrics = readHostMetrics();
  if (!metrics) return;

  for (const reading of [
    evaluatePressure('disk', metrics.diskUsedPct),
    evaluatePressure('memory', metrics.memUsedPct),
  ]) {
    const previous = lastLevel[reading.resource];
    if (reading.level === previous) continue;
    lastLevel[reading.resource] = reading.level;

    if (reading.level === 'ok') {
      await alerting.sendAlert({
        severity: 'INFO',
        event: `HOST_${reading.resource.toUpperCase()}_RECOVERED`,
        message: `${reading.resource} back to normal at ${reading.usedPct}%`,
        metadata: metrics,
      });
      continue;
    }

    await alerting.sendAlert({
      severity: reading.level === 'critical' ? 'CRITICAL' : 'WARNING',
      event: reading.resource === 'disk' ? 'HOST_DISK_PRESSURE' : 'HOST_MEMORY_PRESSURE',
      message: `${reading.resource} at ${reading.usedPct}% on the API host (threshold ${reading.level === 'critical' ? '90' : '80'}%)`,
      metadata: metrics,
    });
  }
}

export function startHostWatchdog(): void {
  if (timer) return;
  timer = setInterval(() => {
    checkHostPressure().catch((err) => logger.error({ err }, 'Host pressure check failed'));
  }, CHECK_INTERVAL_MS);
  timer.unref?.();
  // First check after one interval, not at boot, so startup stays fast.
}

export function stopHostWatchdog(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
