import { describe, expect, it } from 'bun:test';
import { shouldSkipAuthLookup } from '../src/middleware/auth-middleware';

describe('Sprint 30-B auth middleware fast-path', () => {
  it('skips redundant session DB lookups for public and Better Auth endpoints', () => {
    expect(shouldSkipAuthLookup('/health')).toBe(true);
    expect(shouldSkipAuthLookup('/ready')).toBe(true);
    expect(shouldSkipAuthLookup('/metrics')).toBe(true);
    expect(shouldSkipAuthLookup('/api/csp-report')).toBe(true);
    expect(shouldSkipAuthLookup('/api/auth/get-session')).toBe(true);
    expect(shouldSkipAuthLookup('/api/auth/sign-in/email')).toBe(true);
    expect(shouldSkipAuthLookup('/api/webhooks/bot')).toBe(true);
  });

  it('does not skip auth lookup on protected API routes', () => {
    expect(shouldSkipAuthLookup('/api/market/sessions')).toBe(false);
    expect(shouldSkipAuthLookup('/api/strategies')).toBe(false);
    expect(shouldSkipAuthLookup('/api/trades/recent')).toBe(false);
    expect(shouldSkipAuthLookup('/api/live/enable')).toBe(false);
  });
});
