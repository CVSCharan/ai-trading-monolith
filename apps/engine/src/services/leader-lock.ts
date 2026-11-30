// ============================================
// LeaderLockService — Split-Brain Disaster Prevention
// PostgreSQL Session-Level Advisory Lock Mutual Exclusion
// ============================================

import postgres from 'postgres';
import type { Logger } from 'pino';
import { config } from '../config';

export class LeaderLockService {
  private client: postgres.Sql | null = null;
  private hasLock = false;
  private aborted = false;
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger.child({ module: 'leader-lock' });
  }

  /**
   * Acquires the session-level advisory lock.
   * If another instance holds it, either throws/exits (fail-fast)
   * or waits in hot-standby mode based on configuration.
   */
  async acquire(): Promise<boolean> {
    if (!config.leaderLock.enabled) {
      this.logger.warn('Leader lock disabled via config (ENABLE_LEADER_LOCK=false). Proceeding without split-brain protection.');
      this.hasLock = true;
      return true;
    }

    // Dedicated single connection is mandatory so the session lock is exclusively bound to this connection.
    if (!this.client) {
      this.client = postgres(config.databaseUrl, {
        max: 1,
        idle_timeout: 0,
        connect_timeout: 10,
        connection: {
          application_name: `aitrader-engine-leader-${config.hostId}`,
        },
      });
    }

    const lockKey = config.leaderLock.key;

    while (!this.aborted) {
      try {
        const result = await this.client`SELECT pg_try_advisory_lock(${lockKey}) AS acquired`;
        const acquired = Boolean(result[0]?.['acquired']);

        if (acquired) {
          this.hasLock = true;
          this.logger.info(
            { lockKey: `0x${lockKey.toString(16)}`, hostId: config.hostId },
            'LEADER LOCK ACQUIRED. Single-leader active status confirmed. Disaster prevention active.',
          );
          return true;
        }

        // Another engine holds the lock
        if (!config.leaderLock.standbyMode) {
          const msg = `FATAL: Split-brain disaster prevention triggered! Another trading engine instance holds the active leader lock (0x${lockKey.toString(16)}). Terminating to avoid duplicate order routing.`;
          this.logger.fatal({ lockKey, hostId: config.hostId }, msg);
          await this.cleanup();
          throw new Error(msg);
        }

        // Standby mode: poll every 3 seconds
        this.logger.warn(
          { lockKey, hostId: config.hostId },
          'Another engine instance holds leader lock. Idling in hot-standby mode (retrying in 3s)...',
        );
        await new Promise((resolve) => setTimeout(resolve, 3000));
      } catch (err: unknown) {
        if (err instanceof Error && err.message.includes('Split-brain disaster prevention')) {
          throw err;
        }
        this.logger.error({ err }, 'Error attempting to query PostgreSQL advisory lock. Retrying in 3s...');
        await new Promise((resolve) => setTimeout(resolve, 3000));
      }
    }

    return false;
  }

  abort(): void {
    this.aborted = true;
    void this.cleanup();
  }

  /**
   * Releases the session-level advisory lock and closes the dedicated connection.
   */
  async release(): Promise<void> {
    if (!this.hasLock) return;

    try {
      if (this.client) {
        const lockKey = config.leaderLock.key;
        await this.client`SELECT pg_advisory_unlock(${lockKey})`;
        this.logger.info({ lockKey: `0x${lockKey.toString(16)}` }, 'LEADER LOCK RELEASED.');
      }
    } catch (err) {
      this.logger.warn({ err }, 'Error releasing leader lock on shutdown (will auto-release on connection close)');
    } finally {
      this.hasLock = false;
      await this.cleanup();
    }
  }

  private async cleanup() {
    if (this.client) {
      try {
        await this.client.end({ timeout: 5 });
      } catch {
        // Ignore connection close errors
      }
      this.client = null;
    }
  }

  isLeader(): boolean {
    return this.hasLock;
  }
}
