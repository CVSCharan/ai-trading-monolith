import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';

const INTEGRATION_DB_URL = process.env['INTEGRATION_DATABASE_URL'];
const TEST_SECRET = 'integration-test-webhook-secret-32-chars';

function signPayload(secret: string, tsSec: number, body: string): { ts: string; sig: string } {
  const ts = String(tsSec);
  const sig = `sha256=${createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}`;
  return { ts, sig };
}

describe.skipIf(!INTEGRATION_DB_URL)('Webhook durability & Postgres replay integration', () => {
  let webhookRoutes: typeof import('../src/routes/webhooks').webhookRoutes;
  let buildWebhookReplayKey: typeof import('../src/routes/webhooks').buildWebhookReplayKey;
  let claimDurableWebhookReplayKey: typeof import('../src/routes/webhooks').claimDurableWebhookReplayKey;
  let db: typeof import('../src/db').db;
  let pgClient: typeof import('../src/db').pgClient;
  let verification: typeof import('../src/db/better-auth-schema').verification;
  let marketNews: typeof import('../src/db/schema').marketNews;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = INTEGRATION_DB_URL;
    process.env['BOT_WEBHOOK_SECRET'] = TEST_SECRET;
    ({ db, pgClient } = await import('../src/db'));
    ({ verification } = await import('../src/db/better-auth-schema'));
    ({ marketNews } = await import('../src/db/schema'));
    ({ webhookRoutes, buildWebhookReplayKey, claimDurableWebhookReplayKey } = await import(
      '../src/routes/webhooks'
    ));
  });

  afterAll(async () => {
    // Shared pgClient singleton is cleaned up when the test process exits.
  });

  async function sendWebhook(body: string, ts: string, sig: string): Promise<Response> {
    return webhookRoutes.handle(
      new Request('http://localhost/api/webhooks/bot', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-webhook-timestamp': ts,
          'x-webhook-signature': sig,
        },
        body,
      }),
    );
  }

  it('rejects concurrent duplicate deliveries atomically (1 x 200, 4 x 409)', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({ type: 'ping', source: 'concurrent-test' });
    const { ts, sig } = signPayload(TEST_SECRET, nowSec, body);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => sendWebhook(body, ts, sig)),
    );
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409, 409, 409, 409]);
  });

  it('rejects duplicate deliveries across two independent API instances sharing Postgres', async () => {
    const { Elysia } = await import('elysia');
    const instanceA = new Elysia().use(webhookRoutes);
    const instanceB = new Elysia().use(webhookRoutes);
    const nowSec = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({ type: 'ping', source: 'multi-instance-test' });
    const { ts, sig } = signPayload(TEST_SECRET, nowSec, body);
    const makeReq = () =>
      new Request('http://localhost/api/webhooks/bot', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-webhook-timestamp': ts,
          'x-webhook-signature': sig,
        },
        body,
      });

    const [resA, resB] = await Promise.all([
      instanceA.handle(makeReq()),
      instanceB.handle(makeReq()),
    ]);
    expect([resA.status, resB.status].sort()).toEqual([200, 409]);
  });

  it('rejects invalid signatures, expired timestamps, and future timestamps > 300s', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({ type: 'ping', source: 'boundary-test' });

    const invalidSig = await sendWebhook(body, String(nowSec), 'sha256=deadbeef');
    expect(invalidSig.status).toBe(401);

    const expired = signPayload(TEST_SECRET, nowSec - 305, body);
    expect((await sendWebhook(body, expired.ts, expired.sig)).status).toBe(401);

    const tooFarFuture = signPayload(TEST_SECRET, nowSec + 305, body);
    expect((await sendWebhook(body, tooFarFuture.ts, tooFarFuture.sig)).status).toBe(401);

    const allowedFuture = signPayload(TEST_SECRET, nowSec + 120, body);
    expect((await sendWebhook(body, allowedFuture.ts, allowedFuture.sig)).status).toBe(200);
  });

  it('rolls back replay claim if transaction fails so retry does not lose the event', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({ type: 'ping', source: 'rollback-test' });
    const { ts, sig } = signPayload(TEST_SECRET, nowSec, body);
    const replayKey = buildWebhookReplayKey(ts, sig);

    await expect(
      db.transaction(async (tx) => {
        const claimed = await claimDurableWebhookReplayKey(tx, replayKey);
        expect(claimed).toBe(true);
        throw new Error('Simulated crash before commit');
      }),
    ).rejects.toThrow('Simulated crash before commit');

    // Retry must succeed because the failed transaction rolled back the replay key
    const retryRes = await sendWebhook(body, ts, sig);
    expect(retryRes.status).toBe(200);
  });

  it('deduplicates identical news URLs when re-signed with a new timestamp and isolates Better Auth rows', async () => {
    const authId = `ba-isolation-${Date.now()}`;
    await db.insert(verification).values({
      id: authId,
      identifier: 'email-otp:test@example.com',
      value: '123456',
      expiresAt: new Date(Date.now() - 60_000),
    });

    const url = `https://example.com/news/${Date.now()}`;
    const payload = JSON.stringify({
      type: 'news_batch',
      items: [{ title: 'NIFTY holds key support', source: 'ET', url }],
    });

    const t1 = Math.floor(Date.now() / 1000) - 1;
    const s1 = signPayload(TEST_SECRET, t1, payload);
    const r1 = await sendWebhook(payload, s1.ts, s1.sig);
    expect(r1.status).toBe(200);
    expect((await r1.json()).inserted).toBe(1);

    const t2 = Math.floor(Date.now() / 1000);
    const s2 = signPayload(TEST_SECRET, t2, payload);
    const r2 = await sendWebhook(payload, s2.ts, s2.sig);
    expect(r2.status).toBe(200);
    expect((await r2.json()).inserted).toBe(0);

    const [authRow] = await db.select().from(verification).where(eq(verification.id, authId));
    expect(authRow?.id).toBe(authId);

    await db.delete(verification).where(eq(verification.id, authId));
    await db.delete(marketNews).where(eq(marketNews.url, url));
  });
});
