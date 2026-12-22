import { Elysia } from 'elysia';
import { z } from 'zod';
import { db } from '../db';
import { marketNews } from '../db/schema';
import { logger } from '../logger';
import { createRateLimitPlugin } from '../middleware/rate-limit-middleware';
import { verifyWebhookSignature } from '../services/bot-auth';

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

    const sigCheck = verifyWebhookSignature({
      secret,
      timestampHeader: request.headers.get('x-webhook-timestamp'),
      signatureHeader: request.headers.get('x-webhook-signature'),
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

    if (parsed.data.type === 'ping') {
      return { ok: true, type: 'ping', receivedAt: new Date().toISOString() };
    }

    const rows = parsed.data.items.map((item) => ({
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
    }));

    const inserted = await db
      .insert(marketNews)
      .values(rows)
      .onConflictDoNothing({ target: marketNews.url })
      .returning({ id: marketNews.id });

      logger.info({ received: rows.length, inserted: inserted.length }, 'Processed signed bot news_batch webhook');
      return { ok: true, received: rows.length, inserted: inserted.length };
    },
    { parse: 'text' },
  );
