import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { Elysia } from 'elysia';
import { eq } from 'drizzle-orm';
import { hashPassword } from 'better-auth/crypto';

const INTEGRATION_DB_URL = process.env['INTEGRATION_DATABASE_URL'];

describe.skipIf(!INTEGRATION_DB_URL)('RBAC, Cross-User Isolation & CSP Collector Integration', () => {
  let db: typeof import('../src/db').db;
  let auth: typeof import('../src/auth').auth;
  let user: typeof import('../src/db/better-auth-schema').user;
  let account: typeof import('../src/db/better-auth-schema').account;
  let userProfiles: typeof import('../src/db/schema').userProfiles;
  let paperPortfolios: typeof import('../src/db/schema').paperPortfolios;
  let paperPositions: typeof import('../src/db/schema').paperPositions;
  let paperTradingRoutes: typeof import('../src/routes/paper-trading').paperTradingRoutes;
  let createRateLimitPlugin: typeof import('../src/middleware/rate-limit-middleware').createRateLimitPlugin;

  let demoUserId: string;
  let adminAId: string;
  let adminBId: string;
  let adminBPosId: string;
  let demoPosId: string;
  let demoCookie: string;
  let adminACookie: string;
  let adminBCookie: string;

  async function signInCookie(email: string, password: string): Promise<string> {
    const authApp = new Elysia().all('/api/auth/*', ({ request }) => auth.handler(request));
    const res = await authApp.handle(
      new Request('http://localhost:3000/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://ai-trader.charan-cvs.dev' },
        body: JSON.stringify({ email, password }),
      }),
    );
    expect(res.status).toBe(200);
    const rawCookie = res.headers.get('set-cookie') ?? '';
    return rawCookie.split(';')[0] ?? '';
  }

  beforeAll(async () => {
    process.env['DATABASE_URL'] = INTEGRATION_DB_URL;
    process.env['BETTER_AUTH_SECRET'] = 'integration-test-auth-secret-32-chars';
    process.env['BETTER_AUTH_URL'] = 'http://localhost:3000';
    ({ db } = await import('../src/db'));
    ({ auth } = await import('../src/auth'));
    ({ user, account } = await import('../src/db/better-auth-schema'));
    ({ userProfiles, paperPortfolios, paperPositions } = await import('../src/db/schema'));
    ({ paperTradingRoutes } = await import('../src/routes/paper-trading'));
    ({ createRateLimitPlugin } = await import('../src/middleware/rate-limit-middleware'));

    demoUserId = crypto.randomUUID();
    adminAId = crypto.randomUUID();
    adminBId = crypto.randomUUID();
    const pw = 'TestPass@2026!';
    const hashed = await hashPassword(pw);

    const demoEmail = `demo-${Date.now()}@test.local`;
    const adminAEmail = `admin-a-${Date.now()}@test.local`;
    const adminBEmail = `admin-b-${Date.now()}@test.local`;

    for (const [id, email, role] of [
      [demoUserId, demoEmail, 'DEMO'],
      [adminAId, adminAEmail, 'SUPER_ADMIN'],
      [adminBId, adminBEmail, 'SUPER_ADMIN'],
    ] as const) {
      await db.insert(user).values({ id, name: email, email, emailVerified: true });
      await db.insert(account).values({
        id: crypto.randomUUID(),
        accountId: id,
        providerId: 'credential',
        userId: id,
        password: hashed,
      });
      await db.insert(userProfiles).values({ userId: id, displayName: email, role });
    }

    demoCookie = await signInCookie(demoEmail, pw);
    adminACookie = await signInCookie(adminAEmail, pw);
    adminBCookie = await signInCookie(adminBEmail, pw);

    const [demoPort] = await db
      .insert(paperPortfolios)
      .values({ userId: demoUserId, cashBalance: '500000', totalValue: '500000', dayStartValue: '500000' })
      .returning({ id: paperPortfolios.id });
    const [adminBPort] = await db
      .insert(paperPortfolios)
      .values({ userId: adminBId, cashBalance: '1000000', totalValue: '1000000', dayStartValue: '1000000' })
      .returning({ id: paperPortfolios.id });

    const [dPos] = await db
      .insert(paperPositions)
      .values({
        portfolioId: demoPort!.id,
        optionSymbol: 'NIFTY24JAN24000CE',
        side: 'LONG',
        quantity: 75,
        avgEntryPrice: '150',
        currentPrice: '160',
      })
      .returning({ id: paperPositions.id });
    const [bPos] = await db
      .insert(paperPositions)
      .values({
        portfolioId: adminBPort!.id,
        optionSymbol: 'BANKNIFTY24JAN48000CE',
        side: 'LONG',
        quantity: 15,
        avgEntryPrice: '300',
        currentPrice: '320',
      })
      .returning({ id: paperPositions.id });

    demoPosId = dPos!.id;
    adminBPosId = bPos!.id;
  });

  afterAll(async () => {
    if (db) {
      for (const id of [demoUserId, adminAId, adminBId]) {
        await db.delete(user).where(eq(user.id, id));
      }
    }
  });

  it('rejects DEMO user closing a position with 403 and leaves DB unchanged', async () => {
    const app = new Elysia().use(paperTradingRoutes);
    const res = await app.handle(
      new Request(`http://localhost/api/paper/close/${demoPosId}`, {
        method: 'POST',
        headers: { cookie: demoCookie },
        body: '{}',
      }),
    );
    expect(res.status).toBe(403);

    const [row] = await db.select().from(paperPositions).where(eq(paperPositions.id, demoPosId));
    expect(row?.closedAt).toBeNull();
  });

  it('rejects cross-user position closure (Admin A closing Admin B position) with 404 and leaves DB unchanged', async () => {
    const app = new Elysia().use(paperTradingRoutes);
    const res = await app.handle(
      new Request(`http://localhost/api/paper/close/${adminBPosId}`, {
        method: 'POST',
        headers: { cookie: adminACookie },
        body: '{}',
      }),
    );
    expect(res.status).toBe(404);

    const [row] = await db.select().from(paperPositions).where(eq(paperPositions.id, adminBPosId));
    expect(row?.closedAt).toBeNull();
  });

  it('allows Admin B to close their own paper position with 200', async () => {
    const app = new Elysia().use(paperTradingRoutes);
    const res = await app.handle(
      new Request(`http://localhost/api/paper/close/${adminBPosId}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: adminBCookie },
        body: JSON.stringify({ exitPrice: 325 }),
      }),
    );
    expect(res.status).toBe(200);

    const [row] = await db.select().from(paperPositions).where(eq(paperPositions.id, adminBPosId));
    expect(row?.closedAt).not.toBeNull();
    expect(row?.closedReason).toBe('MANUAL');
  });

  it('enforces CSP collector 8KB limit, malformed JSON handling, and rate limit', async () => {
    const cspApp = new Elysia()
      .use(createRateLimitPlugin({ name: 'csp-report-test', maxRequests: 3, windowMs: 60_000 }))
      .post(
        '/api/csp-report',
        ({ body, request, set }) => {
          const contentLength = Number(request.headers.get('content-length') ?? '0');
          if (Number.isFinite(contentLength) && contentLength > 8192) {
            set.status = 413;
            return { error: 'CSP report payload too large' };
          }
          const textBody = typeof body === 'string' ? body : JSON.stringify(body ?? '');
          if (textBody.length > 8192) {
            set.status = 413;
            return { error: 'CSP report payload too large' };
          }
          set.status = 204;
          return '';
        },
        { parse: 'text' },
      );

    // 1. Oversized payload -> 413
    const huge = await cspApp.handle(
      new Request('http://localhost/api/csp-report', {
        method: 'POST',
        headers: { 'x-forwarded-for': '198.51.100.10' },
        body: 'x'.repeat(9000),
      }),
    );
    expect(huge.status).toBe(413);

    // 2. Malformed JSON -> 204 (safe ignore)
    const malformed = await cspApp.handle(
      new Request('http://localhost/api/csp-report', {
        method: 'POST',
        headers: { 'x-forwarded-for': '198.51.100.10' },
        body: '{bad-json',
      }),
    );
    expect(malformed.status).toBe(204);

    // 3. Valid report -> 204, then 4th request exceeds limit -> 429
    const ok = await cspApp.handle(
      new Request('http://localhost/api/csp-report', {
        method: 'POST',
        headers: { 'x-forwarded-for': '198.51.100.10' },
        body: JSON.stringify({ 'csp-report': { 'blocked-uri': 'https://evil.test/x?token=secret' } }),
      }),
    );
    expect(ok.status).toBe(204);

    const limited = await cspApp.handle(
      new Request('http://localhost/api/csp-report', {
        method: 'POST',
        headers: { 'x-forwarded-for': '198.51.100.10' },
        body: '{}',
      }),
    );
    expect(limited.status).toBe(429);
  });
});
