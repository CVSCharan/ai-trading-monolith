import { createHash } from 'node:crypto';
import { Elysia } from 'elysia';
import { and, eq, like, lt } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db';
import { verification } from '../db/better-auth-schema';
import { marketNews } from '../db/schema';
import { logger } from '../logger';
import { createRateLimitPlugin } from '../middleware/rate-limit-middleware';
import { verifyWebhookSignature } from '../services/bot-auth';

const REPLAY_TTL_MS = 660_000;

export function buildWebhookReplayKey(timestampHeader: string, signatureHeader: string): string {
  const digest = createHash('sha256')
    .update(`${timestampHeader.trim()}.${signatureHeader.trim()}`, 'utf8')
    .digest('hex')
    .slice(0, 48);
  return `wh:${digest}`;
}

type DbExecutor = Pick<typeof db, 'insert' | 'delete'>;

/**
 * Atomically claims a webhook delivery key in Postgres (`verification` table)
 * inside the caller's transaction so an intercepted valid request cannot be
 * replayed within the ±300s HMAC window, while a crash/failure rolls back the claim.
 */
export async function claimDurableWebhookReplayKey(
  executor: DbExecutor,
  replayKey: string,
  nowMs = Date.now(),
): Promise<boolean> {
  const now = new Date(nowMs);
  const expiresAt = new Date(nowMs + REPLAY_TTL_MS);

  // Opportunistic bounded cleanup of expired webhook replay markers (~5% of calls)
  if (Math.random() < 0.05) {
    void db
      .delete(verification)
      .where(and(like(verification.id, 'wh:%'), lt(verification.expiresAt, now)))
      .catch(() => undefined);
  }

  const inserted = await executor
    .insert(verification)
    .values({
      id: replayKey,
      identifier: 'webhook:replay',
      value: now.toISOString(),
      expiresAt,
    })
    .onConflictDoNothing({ target: verification.id })
    .returning({ id: verification.id });

  if (inserted.length > 0) return true;

  // If an expired row somehow collided, prune expired row and retry once atomically.
  await executor
    .delete(verification)
    .where(and(eq(verification.id, replayKey), lt(verification.expiresAt, now)));

  const retried = await executor
    .insert(verification)
    .values({
      id: replayKey,
      identifier: 'webhook:replay',
      value: now.toISOString(),
      expiresAt,
    })
    .onConflictDoNothing({ target: verification.id })
    .returning({ id: verification.id });

  return retried.length > 0;
}

const NewsItemInputSchema = z.object({
  symbol: z.string().max(50).nullable().optional(),
  title: z.string().min(3).max(500),
  summary: z.string().max(2000).optional().default(''),
  source: z.string().min(1).max(100),
  url: z.string().url(),
  publishedAt: z.string().datetime().optional(),
  sentiment: z.enum(['BULLISH', 'BEARISH', 'NEUTRAL']).optional().default('NEUTRAL'),
  impactLevel: z.enum(['HIGH', 'MEDIUM', 'LOW']).optional().default('MEDIUM'),
  eventType: z.string().max(30).optional().default('GENERAL'),
  aiRationale: z.string().max(1000).optional().default(''),
  suggestedRegime: z.string().max(50).optional().default('TREND_FOLLOWING'),
});

const WebhookPayloadSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('ping'),
    source: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal('news_batch'),
    items: z.array(NewsItemInputSchema).min(1).max(50),
  }),
]);

export const webhookRoutes = new Elysia({ prefix: '/api/webhooks' })
  .use(createRateLimitPlugin({ name: 'webhooks', maxRequests: 60, windowMs: 60_000 }))
  .post(
    '/bot',
    async ({ body, request, set }) => {
      const secret = process.env['BOT_WEBHOOK_SECRET']?.trim() ?? '';
      const rawBody = typeof body === 'string' ? body : JSON.stringify(body ?? {});
      const timestampHeader = request.headers.get('x-webhook-timestamp');
      const signatureHeader = request.headers.get('x-webhook-signature');

      const sigCheck = verifyWebhookSignature({
        secret,
        timestampHeader,
        signatureHeader,
        rawBody,
      });

      if (!sigCheck.ok) {
        set.status = secret ? 401 : 503;
        return { error: sigCheck.reason };
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawBody);
      } catch {
        set.status = 400;
        return { error: 'Invalid JSON body' };
      }

      const parsed = WebhookPayloadSchema.safeParse(parsedJson);
      if (!parsed.success) {
        set.status = 400;
        return { error: 'Invalid webhook payload', issues: parsed.error.issues };
      }

      const replayKey = buildWebhookReplayKey(timestampHeader!, signatureHeader!);

      const rows =
        parsed.data.type === 'news_batch'
          ? parsed.data.items.map((item) => ({
              symbol: item.symbol ? item.symbol.trim().toUpperCase() : null,
              title: item.title.trim(),
              summary: item.summary,
              source: item.source.trim(),
              url: item.url.trim(),
              publishedAt: item.publishedAt ? new Date(item.publishedAt) : new Date(),
              sentiment: item.sentiment,
              impactLevel: item.impactLevel,
              eventType: item.eventType.trim().toUpperCase(),
              aiRationale: item.aiRationale,
              suggestedRegime: item.suggestedRegime,
            }))
          : [];

      const outcome = await db.transaction(async (tx) => {
        const firstSeen = await claimDurableWebhookReplayKey(tx, replayKey);
        if (!firstSeen) {
          return { duplicate: true as const, insertedCount: 0 };
        }

        if (rows.length === 0) {
          return { duplicate: false as const, insertedCount: 0 };
        }

        const inserted = await tx
          .insert(marketNews)
          .values(rows)
          .onConflictDoNothing({ target: marketNews.url })
          .returning({ id: marketNews.id });

        return { duplicate: false as const, insertedCount: inserted.length };
      });

      if (outcome.duplicate) {
        set.status = 409;
        return { error: 'Duplicate or replayed webhook delivery' };
      }

      if (parsed.data.type === 'ping') {
        return { ok: true, type: 'ping', receivedAt: new Date().toISOString() };
      }

      logger.info({ received: rows.length, inserted: outcome.insertedCount }, 'Processed signed bot news_batch webhook');
      return { ok: true, received: rows.length, inserted: outcome.insertedCount };
    },
    { parse: 'text' },
  );
