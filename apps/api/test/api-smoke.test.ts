import { describe, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { tradeRoutes } from '../src/routes/trade';
import { marketDataRoutes } from '../src/routes/market-data';
import { liveTradingRoutes } from '../src/routes/live-trading';
import { watchlistRoutes } from '../src/routes/watchlist';
import { auditRoutes } from '../src/routes/audit';
import { userRoutes } from '../src/routes/user';
import { growwRoutes } from '../src/routes/groww';
import { upstoxRoutes } from '../src/routes/upstox';
import { aiRoutes } from '../src/routes/ai';
import { backtestRoutes } from '../src/routes/backtest';
import { enforceRateLimit } from '../src/middleware/rate-limit-middleware';

describe('Control Plane & API Smoke Suite (GAP-07 / S6-012)', () => {
  test('blocks unauthorized access to /api/trades/recent without session cookie', async () => {
    const res = await tradeRoutes.handle(new Request('http://localhost/api/trades/recent'));
    expect(res.status).toBe(401);
  });

  test('blocks unauthorized access to /api/market/sessions without session cookie', async () => {
    const res = await marketDataRoutes.handle(new Request('http://localhost/api/market/sessions'));
    expect(res.status).toBe(401);
  });

  test('blocks unauthorized access to /api/live/gates without session cookie', async () => {
    const res = await liveTradingRoutes.handle(new Request('http://localhost/api/live/gates'));
    expect(res.status).toBe(401);
  });

  test('blocks unauthorized access to /api/watchlist without session cookie', async () => {
    const res = await watchlistRoutes.handle(new Request('http://localhost/api/watchlist'));
    expect(res.status).toBe(401);
  });

  test('blocks unauthorized access to /api/audit without session cookie', async () => {
    const res = await auditRoutes.handle(new Request('http://localhost/api/audit'));
    expect(res.status).toBe(401);
  });

  test('blocks unauthorized access to /api/user/profile without session cookie', async () => {
    const res = await userRoutes.handle(new Request('http://localhost/api/user/profile'));
    expect(res.status).toBe(401);
  });

  test('blocks unauthorized access to analytics, holdings, positions, and margins endpoints', async () => {
    const endpoints = [
      tradeRoutes.handle(new Request('http://localhost/api/trades/analytics')),
      growwRoutes.handle(new Request('http://localhost/api/groww/holdings')),
      upstoxRoutes.handle(new Request('http://localhost/api/upstox/holdings')),
      upstoxRoutes.handle(new Request('http://localhost/api/upstox/positions')),
      upstoxRoutes.handle(new Request('http://localhost/api/upstox/margins')),
      marketDataRoutes.handle(new Request('http://localhost/api/market/scanner')),
      aiRoutes.handle(new Request('http://localhost/api/ai/forecast')),
      backtestRoutes.handle(
        new Request('http://localhost/api/backtest/walk-forward', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        }),
      ),
    ];
    const responses = await Promise.all(endpoints);
    for (const res of responses) {
      expect(res.status).toBe(401);
    }
  });

  test('enforces strict rate limits on sensitive auth endpoints', async () => {
    // Isolated route testing enforceRateLimit without relying on active database socket
    const testApp = new Elysia().post('/api/auth/forgot-password-test', async ({ request, set }) => {
      const rl = await enforceRateLimit('auth-forgot-pwd-test', request, set, 3, 60_000);
      if (!rl.allowed) return { error: rl.error, retryAfterSec: rl.retryAfterSec };
      return { ok: true };
    });

    let lastStatus = 200;
    for (let i = 0; i < 4; i++) {
      const res = await testApp.handle(
        new Request('http://localhost/api/auth/forgot-password-test', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '198.51.100.99',
          },
          body: JSON.stringify({ email: 'nonexistent-user@example.com' }),
        })
      );
      lastStatus = res.status;
    }

    expect(lastStatus).toBe(429);
  });
});

