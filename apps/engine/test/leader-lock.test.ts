import { describe, expect, test } from 'bun:test';
import pino from 'pino';
import { LeaderLockService } from '../src/services/leader-lock';
import { config } from '../src/config';

describe('LeaderLockService (Disaster Prevention)', () => {
  const logger = pino({ level: 'silent' });

  test('reports not leader initially before acquiring', () => {
    const service = new LeaderLockService(logger);
    expect(service.isLeader()).toBe(false);
  });

  test('bypasses mutual exclusion when ENABLE_LEADER_LOCK is false', async () => {
    const orig = config.leaderLock.enabled;
    try {
      config.leaderLock.enabled = false;
      const service = new LeaderLockService(logger);
      const acquired = await service.acquire();
      expect(acquired).toBe(true);
      expect(service.isLeader()).toBe(true);
      await service.release();
      expect(service.isLeader()).toBe(false);
    } finally {
      config.leaderLock.enabled = orig;
    }
  });
});
