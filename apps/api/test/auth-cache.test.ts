import { beforeEach, describe, expect, it } from 'bun:test';
import {
  clearSessionCache,
  getSessionCacheEntryForTest,
  getSessionCacheSizeForTest,
  invalidateSessionCacheByCookie,
  invalidateSessionCacheByUserId,
  isCacheEligibleRequest,
  setSessionCacheEntryForTest,
  shouldSkipAuthLookup,
  type AuthContext,
} from '../src/middleware/auth-middleware';

const sampleCtx = (userId = 'u-1', role = 'DEMO'): AuthContext => ({
  userId,
  userRole: role,
  sessionId: 's-1',
  botName: null,
  botScopes: null,
  sessionUser: { id: userId, email: 'demo@aitrader.in', name: 'Demo', role },
});

describe('Sprint 30-B.1 auth middleware security & cache hardening', () => {
  beforeEach(() => {
    clearSessionCache();
  });

  it('skips redundant session DB lookups only for public and Better Auth endpoints', () => {
    expect(shouldSkipAuthLookup('/health')).toBe(true);
    expect(shouldSkipAuthLookup('/ready')).toBe(true);
    expect(shouldSkipAuthLookup('/metrics')).toBe(true);
    expect(shouldSkipAuthLookup('/api/csp-report')).toBe(true);
    expect(shouldSkipAuthLookup('/api/auth/get-session')).toBe(true);
    expect(shouldSkipAuthLookup('/api/auth/sign-in/email')).toBe(true);
    expect(shouldSkipAuthLookup('/api/webhooks/bot')).toBe(true);
    expect(shouldSkipAuthLookup('/api/auth/session')).toBe(false);
    expect(shouldSkipAuthLookup('/api/auth/change-password')).toBe(false);
    expect(shouldSkipAuthLookup('/api/market/sessions')).toBe(false);
    expect(shouldSkipAuthLookup('/api/live/enable')).toBe(false);
  });

  it('bypasses session/role cache for ALL mutating requests and privileged/trading routes', () => {
    expect(isCacheEligibleRequest('GET', '/api/market/sessions')).toBe(true);
    expect(isCacheEligibleRequest('GET', '/api/strategies')).toBe(true);
    expect(isCacheEligibleRequest('GET', '/api/trades/recent')).toBe(true);

    // Mutating methods NEVER use cached session/role
    expect(isCacheEligibleRequest('POST', '/api/strategies')).toBe(false);
    expect(isCacheEligibleRequest('PATCH', '/api/strategies/1')).toBe(false);
    expect(isCacheEligibleRequest('DELETE', '/api/strategies/1')).toBe(false);
    expect(isCacheEligibleRequest('POST', '/api/paper/orders')).toBe(false);

    // Privileged / trading-sensitive GET routes NEVER use cached session/role
    expect(isCacheEligibleRequest('GET', '/api/live/gates')).toBe(false);
    expect(isCacheEligibleRequest('GET', '/api/live/orders')).toBe(false);
    expect(isCacheEligibleRequest('GET', '/api/engine/state')).toBe(false);
    expect(isCacheEligibleRequest('GET', '/api/user/profile')).toBe(false);
    expect(isCacheEligibleRequest('GET', '/api/audit/logs')).toBe(false);
    expect(isCacheEligibleRequest('GET', '/api/groww/status')).toBe(false);
    expect(isCacheEligibleRequest('GET', '/api/upstox/status')).toBe(false);
  });

  it('invalidates cached session on logout cookie and on userId role/suspension change', () => {
    const cookie = '__Secure-better-auth.session_token=tok_abc123; Path=/';
    const ok = setSessionCacheEntryForTest(cookie, sampleCtx('u-1', 'SUPER_ADMIN'), Date.now() + 60_000);
    expect(ok).toBe(true);
    expect(getSessionCacheEntryForTest(cookie)?.userRole).toBe('SUPER_ADMIN');

    invalidateSessionCacheByUserId('u-1');
    expect(getSessionCacheEntryForTest(cookie)).toBeNull();

    setSessionCacheEntryForTest(cookie, sampleCtx('u-1', 'DEMO'), Date.now() + 60_000);
    invalidateSessionCacheByCookie(cookie);
    expect(getSessionCacheEntryForTest(cookie)).toBeNull();
  });

  it('never extends cache lifetime past underlying session expiry', () => {
    const cookie = 'better-auth.session_token=tok_exp; Path=/';
    const now = Date.now();
    // Expired session cannot be cached
    expect(setSessionCacheEntryForTest(cookie, sampleCtx(), now - 1000, now)).toBe(false);
    expect(getSessionCacheEntryForTest(cookie)).toBeNull();
  });

  it('bounds cache capacity to 500 entries with eviction', () => {
    const future = Date.now() + 60_000;
    for (let i = 0; i < 520; i++) {
      setSessionCacheEntryForTest(`better-auth.session_token=tok_${i}`, sampleCtx(`u-${i}`), future);
    }
    expect(getSessionCacheSizeForTest()).toBe(500);
    // Oldest entry evicted
    expect(getSessionCacheEntryForTest('better-auth.session_token=tok_0')).toBeNull();
    expect(getSessionCacheEntryForTest('better-auth.session_token=tok_519')?.userId).toBe('u-519');
  });
});
