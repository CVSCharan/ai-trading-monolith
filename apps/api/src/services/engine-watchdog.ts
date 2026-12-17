// ============================================
// Engine Watchdog Service — Monitors Engine Heartbeat
// Dead-man's switch / Circuit Breaker detection
// ============================================

import { desc } from 'drizzle-orm';
import { db } from '../db';
import { engineHealth } from '../db/schema';
import { logger } from '../logger';
import { wsManager } from './ws-manager';

export type EngineOperationalStatus = 'HEALTHY' | 'DEGRADED' | 'OFFLINE';

export interface EngineWatchdogState {
  status: EngineOperationalStatus;
  hostId: string | null;
  lastCheck: string | null;
  ageSeconds: number;
  circuitBreakerActive: boolean;
  activeSessions: number;
  metrics: Record<string, unknown>;
}

// Thresholds in milliseconds (allows for 10s heartbeat interval + remote Neon DB latency)
const DEGRADED_THRESHOLD_MS = 25_000; // 25 seconds
const OFFLINE_THRESHOLD_MS = 45_000;  // 45 seconds (circuit breaker trips)
const WATCHDOG_POLL_INTERVAL_MS = 5_000; // 5 seconds

class EngineWatchdog {
  private timer: NodeJS.Timeout | null = null;
  private lastStatus: EngineOperationalStatus = 'OFFLINE';
  private lastBroadcastAt = 0;
  private currentState: EngineWatchdogState = {
    status: 'OFFLINE',
    hostId: null,
    lastCheck: null,
    ageSeconds: 9999,
    circuitBreakerActive: true,
    activeSessions: 0,
    metrics: {},
  };

  start() {
    if (this.timer) return;
    logger.info('Starting Engine Heartbeat Watchdog (5s interval)...');
    // Run immediately once
    void this.checkHeartbeat();
    this.timer = setInterval(() => {
      void this.checkHeartbeat();
    }, WATCHDOG_POLL_INTERVAL_MS);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      logger.info('Stopped Engine Heartbeat Watchdog.');
    }
  }

  getState(): EngineWatchdogState {
    return this.currentState;
  }

  async checkHeartbeat(): Promise<EngineWatchdogState> {
    try {
      const [latest] = await db
        .select()
        .from(engineHealth)
        .orderBy(desc(engineHealth.lastCheck))
        .limit(1);

      const now = Date.now();
      let status: EngineOperationalStatus = 'OFFLINE';
      let ageSeconds = 9999;
      let lastCheckIso: string | null = null;
      let hostId: string | null = null;
      let activeSessions = 0;
      let metrics: Record<string, unknown> = {};

      if (latest) {
        hostId = latest.hostId;
        lastCheckIso = latest.lastCheck.toISOString();
        activeSessions = latest.activeSessions ?? 0;
        metrics = (latest.metrics as Record<string, unknown>) ?? {};
        const ageMs = now - latest.lastCheck.getTime();
        ageSeconds = Math.max(0, Math.round(ageMs / 1000));

        if (ageMs < DEGRADED_THRESHOLD_MS) {
          status = 'HEALTHY';
        } else if (ageMs < OFFLINE_THRESHOLD_MS) {
          status = 'DEGRADED';
        } else {
          status = 'OFFLINE';
        }
      }

      const circuitBreakerActive = status === 'OFFLINE';

      this.currentState = {
        status,
        hostId,
        lastCheck: lastCheckIso,
        ageSeconds,
        circuitBreakerActive,
        activeSessions,
        metrics,
      };

      // Broadcast event on state transition or every 10s if offline
      const statusChanged = this.lastStatus !== status;
      if (statusChanged) {
        if (status === 'OFFLINE') {
          logger.error(
            { hostId, ageSeconds, lastCheck: lastCheckIso },
            'CRITICAL: Engine heartbeat lost! Dead-man switch / circuit breaker ACTIVATED.',
          );
        } else if (status === 'DEGRADED') {
          logger.warn(
            { hostId, ageSeconds },
            'WARNING: Engine heartbeat delayed (>25s). Engine marked DEGRADED.',
          );
        } else {
          logger.info(
            { hostId, ageSeconds },
            'RESOLVED: Engine heartbeat restored. Circuit breaker DISENGAGED.',
          );
        }
        this.lastStatus = status;
      }

      // Broadcast on state transition or every 30s heartbeat interval to minimize WS chatter
      if (statusChanged || now - this.lastBroadcastAt >= 30_000) {
        this.lastBroadcastAt = now;
        wsManager.broadcast('engine_status', this.currentState);
      }

      return this.currentState;
    } catch (err) {
      logger.error({ err }, 'Error checking engine heartbeat in watchdog');
      this.currentState = {
        ...this.currentState,
        status: 'OFFLINE',
        circuitBreakerActive: true,
      };
      return this.currentState;
    }
  }
}

export const engineWatchdog = new EngineWatchdog();
