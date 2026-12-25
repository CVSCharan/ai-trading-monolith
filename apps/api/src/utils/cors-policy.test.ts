import { describe, expect, it } from 'bun:test';
import { getBetterAuthTrustedOrigins, isOriginAllowed } from './cors-policy';

const PROD_CFG = {
  frontendUrl: 'https://ai-trader.charan-cvs.dev',
  betterAuthUrl: 'https://ai-trader-api-jpl9.onrender.com',
  nodeEnv: 'production' as const,
};

const DEV_CFG = {
  frontendUrl: 'http://localhost:5173',
  betterAuthUrl: 'http://localhost:3000',
  nodeEnv: 'development' as const,
};

describe('centralized CORS & trusted-origin policy', () => {
  it('allows exact configured production and team-scoped Vercel preview origins', () => {
    expect(isOriginAllowed('https://ai-trader.charan-cvs.dev', PROD_CFG)).toBe(true);
    expect(isOriginAllowed('https://ai-trader-api-jpl9.onrender.com', PROD_CFG)).toBe(true);
    expect(isOriginAllowed('https://ai-trading.vercel.app', PROD_CFG)).toBe(true);
    expect(
      isOriginAllowed('https://ai-trading-git-feat-test-cvs-charans-projects.vercel.app', PROD_CFG),
    ).toBe(true);
  });

  it('rejects arbitrary *.vercel.app subdomains, evil origins, null, and malformed URLs', () => {
    expect(isOriginAllowed('https://evil-attacker.vercel.app', PROD_CFG)).toBe(false);
    expect(isOriginAllowed('https://ai-trading-evil-other-team.vercel.app', PROD_CFG)).toBe(false);
    expect(isOriginAllowed('https://evil-probe.invalid', PROD_CFG)).toBe(false);
    expect(isOriginAllowed('null', PROD_CFG)).toBe(false);
    expect(isOriginAllowed('not-a-url', PROD_CFG)).toBe(false);
    expect(isOriginAllowed('https://user:pass@ai-trader.charan-cvs.dev', PROD_CFG)).toBe(false);
    expect(isOriginAllowed('https://ai-trader.charan-cvs.dev/login', PROD_CFG)).toBe(false);
  });

  it('rejects http:// origins in production while allowing localhost in development', () => {
    expect(isOriginAllowed('http://localhost:5173', PROD_CFG)).toBe(false);
    expect(isOriginAllowed('http://ai-trader.charan-cvs.dev', PROD_CFG)).toBe(false);
    expect(isOriginAllowed('http://localhost:5173', DEV_CFG)).toBe(true);
    expect(isOriginAllowed('http://localhost:4173', DEV_CFG)).toBe(true);
  });

  it('does not include wildcard *.vercel.app in Better Auth trustedOrigins', () => {
    const trusted = getBetterAuthTrustedOrigins(PROD_CFG);
    expect(trusted).toContain('https://ai-trader.charan-cvs.dev');
    expect(trusted.some((o) => o.includes('*'))).toBe(false);
  });
});
