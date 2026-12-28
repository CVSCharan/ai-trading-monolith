// ============================================
// Trading Engine - Long-lived process for paper/live trading
// Runs on dedicated host with fixed IP for Groww API access
// ============================================

import { Elysia } from 'elysia';
import { cors } from '@elysiajs/cors';
import { jwt } from '@elysiajs/jwt';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import pino from 'pino';
import { config } from './config';
import { engineCommands, engineState, engineHealth, reconciliationState } from './db/command-state';
import { eq, and, lt, isNull, desc, sql } from 'drizzle-orm';
import { StreamingSignalGenerator, type Signal, type CandleResampled } from '@groww-trading/strategy-core';
import { WebSocketManager } from './services/websocket-manager';
import { AlertingService } from './services/alerting';
import { GrowwClient } from './services/groww-client';
import { CommandProcessor, type GeneratorSession } from './services/command-processor';
import { ReconciliationService } from './services/reconciliation';
import { MarketDataService } from './services/market-data';
import { PaperTradingEngine } from './services/paper-trading';
import { LiveTradingEngine, type LiveRiskConfig } from './services/live-trading';
import { BrokerOrderSyncService } from './services/broker-order-sync';
import { TradingScheduler } from './services/scheduler';
import { AlertEvaluatorService } from './services/alert-evaluator';
import { LeaderLockService } from './services/leader-lock';
import {
  EngineMetricsRegistry,
  evaluateEngineReadiness,
  isAuthorizedMetricsRequest,
} from './services/observability';

// Logger (human-readable in dev, JSON + secret redaction in production)
const logger = pino({
  name: 'ai-trader-engine',
  level: config.logLevel,
  redact: {
    paths: [
      '*.totp',
      '*.totpSecret',
      '*.totpToken',
      '*.accessToken',
      '*.refreshToken',
      '*.apiKey',
      '*.apiSecret',
      '*.masterKey',
    ],
    censor: '[REDACTED]',
  },
  ...(process.env.NODE_ENV !== 'production'
    ? {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:HH:MM:ss.l',
            ignore: 'pid,hostname',
          },
        },
      }
    : {}),
});

// Database connections
const pgClient = postgres(config.databaseUrl, { max: config.dbPoolSize });
export const db = drizzle(pgClient);

// Inter-process PostgreSQL NOTIFY bridge to API WebSockets
async function notifyTradingEvent(channel: string, payload: unknown, targetUserId?: string): Promise<void> {
  try {
    const raw = JSON.stringify({ channel, data: payload, userId: targetUserId });
    await pgClient.notify('trading_events', raw);
  } catch (err) {
    logger.warn({ err, channel }, 'Failed to send PostgreSQL NOTIFY for trading event');
  }
}

// Services
const wsManager = new WebSocketManager(logger);
wsManager.setExternalBroadcaster((channel, data, userId) => {
  void notifyTradingEvent(channel, data, userId);
});
const alerting = new AlertingService(logger);
const growwClient = new GrowwClient(config.groww, logger);
const reconciliation = new ReconciliationService(db, logger);
const marketData = new MarketDataService(growwClient, db, logger);
const commandProcessor = new CommandProcessor(db, logger, growwClient);
const paperEngine = new PaperTradingEngine(db, logger, growwClient, marketData);
const liveEngine = new LiveTradingEngine(db, logger, growwClient);
commandProcessor.setLiveEngine(liveEngine);
const orderSync = new BrokerOrderSyncService(liveEngine, marketData.getBrokerRouter(), wsManager, logger);
const scheduler = new TradingScheduler(db, logger, growwClient, alerting, wsManager);
const alertEvaluator = new AlertEvaluatorService(db, logger, alerting, (channel, payload, targetUserId) => {
  wsManager.broadcast(channel, payload, targetUserId);
});
const leaderLock = new LeaderLockService(logger);

// Main engine loop state
let isShuttingDown = false;
let engineReady = false;
const metricsRegistry = new EngineMetricsRegistry();

// Elysia app for health checks and metrics
const app = new Elysia()
  .use(cors())
  .use(jwt({ secret: config.jwtSecret }))
  .get('/health', () => ({ status: 'ok', timestamp: new Date().toISOString() }))
  .get('/ready', ({ set }) => {
    const report = evaluateEngineReadiness({
      liveness: !isShuttingDown,
      engineStarted: engineReady,
      dbConnected: true,
      leaderLeaseHeld: leaderLock.isLeader(),
      fencingEpoch: 1,
      brokerAuthOk: process.env['ENABLE_LIVE_TRADING'] !== 'true',
      reconciliationHealthy: engineReady,
      marketDataAgeMs: null,
      tradingHalted: false,
      enableLiveTrading: process.env['ENABLE_LIVE_TRADING'] === 'true',
      useDurableOrderIntents: config.features.useDurableOrderIntents,
      hostId: config.hostId,
    });
    set.status = report.statusCode;
    return report;
  })
  .get('/metrics', ({ request, set }) => {
    const metricsToken = process.env['ENGINE_METRICS_TOKEN'];
    if (metricsToken && !isAuthorizedMetricsRequest(request.headers.get('authorization'), metricsToken)) {
      set.status = 401;
      return { error: 'Unauthorized metrics access' };
    }
    return metricsRegistry.snapshot();
  })
  .listen(config.port);

logger.info({ port: config.port }, 'Engine HTTP server started');

// Main engine loop
const HEARTBEAT_INTERVAL = 10000; // 10 seconds
const COMMAND_POLL_INTERVAL = 2000; // 2 seconds
const STATE_PUBLISH_INTERVAL = 5000; // 5 seconds

async function startEngine() {
  logger.info('Starting trading engine...');

  // 0. Acquire PostgreSQL Session Advisory Lock (Split-Brain Disaster Prevention)
  await leaderLock.acquire();

  // Load Groww credentials and authenticate (non-fatal in dev if none configured yet)
  try {
    await growwClient.initialize();
  } catch (err) {
    logger.warn({ err }, 'Groww credentials not initialized — live Groww calls disabled until configured');
    if (process.env['ENABLE_LIVE_TRADING'] === 'true') {
      throw new Error('Live trading requires successful broker authentication at startup', { cause: err });
    }
  }

  // Reconcile persisted and broker state before opening feeds, starting the
  // scheduler, or accepting commands. A reconciliation error must keep this
  // process unready rather than allowing trading against unknown state.
  if (process.env['ENABLE_LIVE_TRADING'] === 'true' && !config.reconcileOnStart) {
    throw new Error('Live trading requires startup reconciliation to be enabled');
  }
  if (config.reconcileOnStart) {
    const reconStart = Date.now();
    const activeUsers = await db
      .selectDistinct({ userId: engineCommands.userId })
      .from(engineCommands);
    for (const { userId } of activeUsers) {
      if (!userId) continue;
      await reconciliation.reconcileOnStart(userId, 'paper', growwClient);
      if (process.env['ENABLE_LIVE_TRADING'] === 'true') {
        await reconciliation.reconcileOnStart(userId, 'live', growwClient);
        await liveEngine.hydratePositionsFromDb(userId);
      }
    }
    metricsRegistry.setReconciliationLagMs(Date.now() - reconStart);
    logger.info({ reconciledUsers: activeUsers.length }, 'Startup reconciliation complete');
  }

  // Forward live market ticks to WebSocket subscribers and evaluate price alerts
  marketData.onTick((tick) => {
    const tickTime = tick.timestamp ? new Date(tick.timestamp).getTime() : Date.now();
    metricsRegistry.setMarketDataAgeMs(Math.max(0, Date.now() - tickTime));
    wsManager.broadcast('ticks', tick);
    void alertEvaluator.evaluateTick(tick);
  });

  // Route closed live bars (5m/15m/30m) into active paper and live trading strategies
  marketData.onBarClose(async (closedBar) => {
    for (const [userId, session] of commandProcessor.getActiveSessions().entries()) {
      // 1. Process active paper trading strategies
      const paperGenerators = session.paper?.generators as
        | Map<string, GeneratorSession>
        | undefined;
      if (paperGenerators) {
        for (const entry of paperGenerators.values()) {
          if (
            entry.strategy.underlyingSymbol === closedBar.symbol &&
            entry.strategy.timeframe === closedBar.timeframe
          ) {
            try {
              const signals = await paperEngine.onBarClose(
                userId,
                entry.generator,
                {
                  instrumentId: entry.instruments[0]?.id ?? 1,
                  timeframe: closedBar.timeframe as CandleResampled['timeframe'],
                  barTime: closedBar.barTime,
                  open: closedBar.open,
                  high: closedBar.high,
                  low: closedBar.low,
                  close: closedBar.close,
                  volume: closedBar.volume,
                },
                entry.instruments ?? [],
              );
              for (const sig of signals) {
                wsManager.broadcast('signals', sig);
              }
            } catch (err) {
              logger.error({ err, userId, symbol: closedBar.symbol }, 'Failed processing closed live bar for paper');
            }
          }
        }
      }

      // 2. Process active live trading strategies (when ENABLE_LIVE_TRADING=true)
      const liveGenerators = session.live?.generators as
        | Map<string, GeneratorSession>
        | undefined;
      if (liveGenerators && process.env['ENABLE_LIVE_TRADING'] === 'true') {
        const resolveOptionPriceBySymbol = async (sym: string): Promise<number | undefined> => {
          if (!sym) return undefined;

          // 1. Check in-memory tick cache from MarketDataService
          const cached = marketData.getLatestPrice(sym) ?? marketData.getLatestPrice(`NSE_FO|${sym}`);
          if (cached !== undefined && cached > 0) {
            return cached;
          }

          // 2. Query active data broker
          try {
            const router = marketData.getBrokerRouter();
            const quotes = await router.dataBroker.getQuote([sym]);
            const quote = quotes[sym];
            if (quote && quote.ltp && quote.ltp > 0) {
              return quote.ltp;
            }
          } catch (err) {
            logger.warn({ err, symbol: sym }, 'Failed fetching live option quote from dataBroker');
          }

          // 3. Fallback to execution broker if distinct
          try {
            const router = marketData.getBrokerRouter();
            if (router.activeExecutionBrokerName !== router.activeDataBrokerName) {
              const quotes = await router.executionBroker.getQuote([sym]);
              const quote = quotes[sym];
              if (quote && quote.ltp && quote.ltp > 0) {
                return quote.ltp;
              }
            }
          } catch (err) {
            logger.warn({ err, symbol: sym }, 'Failed fetching live option quote from executionBroker');
          }

          return undefined;
        };

        const resolveOptionPrice = (sig: Signal) => resolveOptionPriceBySymbol(sig.optionSymbol);

        for (const entry of liveGenerators.values()) {
          if (
            entry.strategy.underlyingSymbol === closedBar.symbol &&
            entry.strategy.timeframe === closedBar.timeframe
          ) {
            try {
              const strategy = entry.strategy;
              const risk: LiveRiskConfig = {
                capital: strategy.capital ?? 1000000,
                maxDailyLossPct: strategy.maxDailyLossPct ?? 2,
                maxOpenPositions: strategy.maxOpenPositions ?? 3,
                lotSize: strategy.lotSize ?? (closedBar.symbol.includes('BANK') ? 15 : 25),
                maxLotsPerOrder: strategy.maxLotsPerOrder ?? 4,
                longOptionStopLossPct: strategy.risk?.longOptionStopLossPct ?? undefined,
                shortOptionStopLossPct: strategy.risk?.shortOptionStopLossPct ?? 100,
              };

              // Per-trade option premium stop-loss on open positions (GAP-05).
              // Option LTPs come from the same broker quote resolution used for order pricing.
              for (const openPos of liveEngine.getOpenPositions()) {
                if (openPos.status !== 'OPEN') continue;
                const ltp = await resolveOptionPriceBySymbol(openPos.optionSymbol);
                if (ltp === undefined) continue;
                const triggered = await liveEngine.onOptionTick(openPos.optionSymbol, ltp, risk);
                if (triggered) {
                  logger.warn(
                    { userId, symbol: openPos.optionSymbol, ltp },
                    'Option premium stop-loss triggered on live position'
                  );
                }
              }

              const signals = await liveEngine.onBarClose(
                userId,
                entry.generator,
                {
                  instrumentId: entry.instruments[0]?.id ?? 1,
                  timeframe: closedBar.timeframe as CandleResampled['timeframe'],
                  barTime: closedBar.barTime,
                  open: closedBar.open,
                  high: closedBar.high,
                  low: closedBar.low,
                  close: closedBar.close,
                  volume: closedBar.volume,
                },
                entry.instruments ?? [],
                risk,
                resolveOptionPrice,
              );
              for (const sig of signals) {
                wsManager.broadcast('signals', sig);
              }
            } catch (err) {
              logger.error({ err, userId, symbol: closedBar.symbol }, 'Failed processing closed live bar for live execution');
            }
          }
        }
      }
    }
  });

  // Start market data WebSocket
  await marketData.connect();

  // Start IST scheduler
  scheduler.start();

  // Start resilient broker order fill stream / sync poller (S19-008)
  orderSync.start();

  // Start command polling
  setInterval(pollCommands, COMMAND_POLL_INTERVAL);

  // Start heartbeat
  setInterval(publishHeartbeat, HEARTBEAT_INTERVAL);

  // Start state publishing
  setInterval(publishState, STATE_PUBLISH_INTERVAL);

  // Start real-time price alerts evaluator (ALERTS-001)
  await alertEvaluator.start();

  engineReady = true;

  // Handle graceful shutdown
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  logger.info('Trading engine started');
}

async function pollCommands() {
  if (isShuttingDown) return;

  try {
    // Get pending commands for all users
    const pending = await db
      .select()
      .from(engineCommands)
      .where(eq(engineCommands.status, 'pending'))
      .orderBy(engineCommands.createdAt);

    for (const cmd of pending) {
      await commandProcessor.processCommand(cmd);
    }
  } catch (error) {
    logger.error({ err: error }, 'Error polling commands');
  }
}

async function publishHeartbeat() {
  if (isShuttingDown) return;

  try {
    const health: typeof engineHealth.$inferInsert = {
      hostId: config.hostId,
      status: 'healthy',
      lastCheck: new Date(),
      metrics: {
        memory: process.memoryUsage(),
        uptime: process.uptime(),
        wsConnections: wsManager.getConnectionCount(),
      },
      activeSessions: commandProcessor.getActiveSessionCount(),
      errorsLastHour: commandProcessor.getErrorCount(),
    };

    await db
      .insert(engineHealth)
      .values(health)
      .onConflictDoUpdate({
        target: engineHealth.hostId,
        set: {
          status: health.status,
          lastCheck: health.lastCheck,
          metrics: health.metrics,
          activeSessions: health.activeSessions,
          errorsLastHour: health.errorsLastHour,
        },
      });
  } catch (error) {
    logger.error({ err: error }, 'Error publishing heartbeat');
  }
}

async function publishState() {
  if (isShuttingDown) return;

  try {
    const sessions = commandProcessor.getActiveSessions();
    const now = new Date();
    for (const [userId, session] of sessions.entries()) {
      for (const runType of ['paper', 'live'] as const) {
        const isRunning = Boolean(session[runType]);
        await db
          .insert(engineState)
          .values({
            userId,
            runType,
            isRunning,
            lastHeartbeat: now,
            openOrders: runType === 'live' ? liveEngine.getOpenPositions() : [],
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [engineState.userId, engineState.runType],
            set: {
              isRunning,
              lastHeartbeat: now,
              openOrders: runType === 'live' ? liveEngine.getOpenPositions() : [],
              updatedAt: now,
            },
          });
      }
    }
  } catch (error) {
    logger.error({ err: error }, 'Error publishing state');
  }
}

async function shutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  engineReady = false;

  logger.info('Shutting down trading engine...');

  // Stop scheduler
  scheduler.stop();

  // Stop price alert evaluator
  alertEvaluator.stop();

  // Stop broker order fill sync
  orderSync.stop();

  // Stop all active sessions
  await commandProcessor.stopAllSessions();

  // Close market data WebSocket
  await marketData.disconnect();

  // Close Groww client
  await growwClient.close();

  // Release PostgreSQL single-leader advisory lock
  await leaderLock.release();

  // Close database
  await pgClient.end();

  // Close HTTP server
  app.stop();

  logger.info('Trading engine stopped');
  process.exit(0);
}

// Global process crash handlers (S6-013)
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled promise rejection in trading engine');
});

process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Uncaught exception in trading engine — initiating shutdown');
  void shutdown();
});

// Start the engine
startEngine().catch((error) => {
  logger.fatal({ err: error }, 'Failed to start engine');
  process.exit(1);
});
