import { Elysia } from 'elysia';
import { eq } from 'drizzle-orm';
import { db } from '../db';
import { engineState } from '../db/schema';
import { authPlugin, requireAuth } from '../middleware/auth-middleware';
import { engineWatchdog } from '../services/engine-watchdog';

export const engineRoutes = new Elysia({ prefix: '/api/engine' })
  .use(authPlugin)
  .get('/health', async ({ userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const watchdogState = await engineWatchdog.checkHeartbeat();
    return {
      status: watchdogState.status,
      circuitBreakerActive: watchdogState.circuitBreakerActive,
      ageSeconds: watchdogState.ageSeconds,
      hostId: watchdogState.hostId,
      lastCheck: watchdogState.lastCheck,
      activeSessions: watchdogState.activeSessions,
      metrics: watchdogState.metrics,
    };
  })
  .get('/state', async ({ userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };

    const states = await db
      .select()
      .from(engineState)
      .where(eq(engineState.userId, userId));

    return { states };
  });
