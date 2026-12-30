// ============================================
// API App - Elysia Entry Point
// ============================================

import { Elysia } from 'elysia';
import { cors } from '@elysiajs/cors';
import { jwt } from '@elysiajs/jwt';
import { swagger } from '@elysiajs/swagger';
import { config } from './config';
import { logger } from './logger';
import { pgClient } from './db';
import { seed } from './db/seed';
import { readHostMetrics } from './services/host-metrics';
import { startHostWatchdog } from './services/host-watchdog';
import { authPlugin } from './middleware/auth-middleware';
import { createRateLimitPlugin } from './middleware/rate-limit-middleware';
import { wsManager, wsPlugin } from './services/ws-manager';
import { startBacktestWorker, stopBacktestWorker } from './services/backtest-runner';
import { startNewsScheduler, stopNewsScheduler } from './services/news-scheduler';
import { engineWatchdog } from './services/engine-watchdog';
import { userRoutes } from './routes/user';
import { strategyRoutes } from './routes/strategy';
import { backtestRoutes } from './routes/backtest';
import { tradeRoutes } from './routes/trade';
import { marketDataRoutes } from './routes/market-data';
import { paperTradingRoutes } from './routes/paper-trading';
import { liveTradingRoutes } from './routes/live-trading';
import { growwRoutes } from './routes/groww';
import { watchlistRoutes } from './routes/watchlist';
import { instrumentRoutes } from './routes/instruments';
import { engineRoutes } from './routes/engine';
import { auditRoutes } from './routes/audit';
import { authExtraRoutes } from './routes/auth-extra';
import { passkeyRoutes } from './routes/passkey';
import { upstoxRoutes } from './routes/upstox';
import { newsRoutes } from './routes/news';
import { academyRoutes } from './routes/academy';
import { journalRoutes } from './routes/journal';
import { alertRoutes } from './routes/alerts';
import { aiRoutes } from './routes/ai';
import { webhookRoutes } from './routes/webhooks';
import { auth } from './auth';
import { isOriginAllowed } from './utils/cors-policy';

const app = new Elysia()
  .derive(({ request, set }) => {
    const reqStartMs = performance.now();
    const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID();
    set.headers['x-request-id'] = requestId;
    set.headers['x-content-type-options'] = 'nosniff';
    set.headers['x-frame-options'] = 'DENY';
    set.headers['referrer-policy'] = 'strict-origin-when-cross-origin';
    return { requestId, reqStartMs };
  })
  .onAfterHandle(({ set, reqStartMs }) => {
    if (typeof reqStartMs === 'number') {
      set.headers['server-timing'] = `total;dur=${(performance.now() - reqStartMs).toFixed(1)}`;
    }
  })
  .onError(({ code, error, requestId, request, set }) => {
    const url = new URL(request.url);
    const message = error instanceof Error ? error.message : 'Internal server error';
    if (code === 'NOT_FOUND') {
      logger.warn({ code, requestId, method: request.method, path: url.pathname }, `Route not found (404): ${request.method} ${url.pathname}`);
    } else {
      logger.error({ code, requestId, method: request.method, path: url.pathname, err: error }, 'Unhandled API error');
    }
    if (!set.status || set.status === 200) {
      set.status = code === 'NOT_FOUND' ? 404 : code === 'VALIDATION' ? 400 : 500;
    }
    return {
      error: message,
      code,
      requestId,
    };
  })
  .use(
    cors({
      origin: (request) => {
        const origin = request.headers.get('origin');
        return isOriginAllowed(origin, {
          frontendUrl: config.frontendUrl,
          betterAuthUrl: config.betterAuthUrl,
          nodeEnv: config.nodeEnv,
          extraOrigins: process.env['CORS_ALLOWED_ORIGINS'],
        });
      },
      credentials: true,
    }),
  )
  .use(jwt({ name: 'auth', secret: config.betterAuthSecret }))
  .use(swagger({ path: '/api-docs' }))
  .use(createRateLimitPlugin({ name: 'api-global', maxRequests: 300, windowMs: 60_000 }))
  .use(authPlugin)
  .use(wsPlugin)
  .use(userRoutes)
  .use(strategyRoutes)
  .use(backtestRoutes)
  .use(tradeRoutes)
  .use(marketDataRoutes)
  .use(paperTradingRoutes)
  .use(liveTradingRoutes)
  .use(growwRoutes)
  .use(watchlistRoutes)
  .use(instrumentRoutes)
  .use(upstoxRoutes)
  .use(engineRoutes)
  .use(auditRoutes)
  .use(authExtraRoutes)
  .use(passkeyRoutes)
  .use(newsRoutes)
  .use(academyRoutes)
  .use(journalRoutes)
  .use(alertRoutes)
  .use(aiRoutes)
  .use(webhookRoutes)
  .all('/api/auth/*', ({ request }) => auth.handler(request))
  .get('/', () => ({ status: 'ok' }))
  .get('/health', async ({ set }) => {
    try {
      await pgClient`SELECT 1`;
      const host = readHostMetrics();
      return { status: 'ok', db: 'connected', host, timestamp: new Date().toISOString() };
    } catch (err) {
      logger.error({ err }, 'Database health check failed');
      set.status = 503;
      return { status: 'degraded', db: 'disconnected', host: readHostMetrics(), timestamp: new Date().toISOString() };
    }
  })
  .use(
    new Elysia()
      .use(createRateLimitPlugin({ name: 'csp-report', maxRequests: 30, windowMs: 60_000 }))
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
          const raw = typeof body === 'string' ? (() => { try { return JSON.parse(body); } catch { return null; } })() : body;
          const report = (raw && typeof raw === 'object' && 'csp-report' in raw
            ? (raw as Record<string, unknown>)['csp-report']
            : raw) as Record<string, unknown> | null;
          const sanitizeUri = (val: unknown): string | undefined =>
            typeof val === 'string' ? val.split(/[?#]/)[0]?.slice(0, 160) : undefined;
          if (report && typeof report === 'object') {
            logger.warn(
              {
                blockedUri: sanitizeUri(report['blocked-uri']),
                violatedDirective: typeof report['violated-directive'] === 'string' ? report['violated-directive'].slice(0, 100) : undefined,
                effectiveDirective: typeof report['effective-directive'] === 'string' ? report['effective-directive'].slice(0, 100) : undefined,
                documentUri: sanitizeUri(report['document-uri']),
              },
              'CSP violation report',
            );
          }
          set.status = 204;
          return '';
        },
        { parse: 'text' },
      ),
  )
  .get('/favicon.ico', ({ set }) => {
    set.status = 204;
    return '';
  })
  .listen(config.port);

logger.info({ port: config.port, url: app.server?.hostname }, 'API app started');
startHostWatchdog();

// Only seed database on startup if explicitly requested via SEED_ON_START=true
if (process.env['SEED_ON_START'] === 'true') {
  logger.info('SEED_ON_START=true detected; executing database seed...');
  seed().catch((err) => {
    logger.error({ err }, 'Database seed failed');
  });
}
void wsManager.startPostgresBridge();
startBacktestWorker();
startNewsScheduler();
engineWatchdog.start();

// Graceful shutdown
async function shutdown(signal: string) {
  logger.info({ signal }, 'Shutting down API server...');
  engineWatchdog.stop();
  stopBacktestWorker();
  stopNewsScheduler();
  app.stop();
  await pgClient.end();
  process.exit(0);
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection in API server (kept alive)');
});

process.on('uncaughtException', (err) => {
  const code = (err as { code?: string })?.code;
  if (code === 'CONNECTION_CLOSED' || code === 'ENOTFOUND' || code === 'ECONNRESET') {
    logger.warn({ err }, 'Transient DB/network socket error caught (kept alive)');
    return;
  }
  logger.fatal({ err }, 'Uncaught exception in API server');
  process.exit(1);
});
