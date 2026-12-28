// ============================================
// Engine Configuration
// ============================================

import { z } from 'zod';

const EnvSchema = z.object({
  // Database
  DATABASE_URL: z.string().url(),
  DATABASE_POOL_SIZE: z.coerce.number().default(10),

  // JWT for internal auth
  JWT_SECRET: z.string().min(32),

  // Groww API (encrypted credentials from DB, but need some config)
  GROWW_API_BASE_URL: z.string().url().default('https://api.groww.in'),

  // Engine
  HOST_ID: z.string().default('engine-1'),
  ENGINE_PORT: z.coerce.number().default(3001),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),

  // Market hours
  MARKET_OPEN: z.string().default('09:15'),
  MARKET_CLOSE: z.string().default('15:30'),
  TIMEZONE: z.string().default('Asia/Kolkata'),

  // Polling intervals (ms)
  COMMAND_POLL_INTERVAL: z.coerce.number().default(2000),
  HEARTBEAT_INTERVAL: z.coerce.number().default(10000),
  STATE_PUBLISH_INTERVAL: z.coerce.number().default(5000),

  // Reconciliation
  RECONCILE_ON_START: z.coerce.boolean().default(true),
  MAX_RECONCILIATION_DAYS: z.coerce.number().default(1),

  // Risk defaults
  DEFAULT_MAX_DAILY_LOSS_PCT: z.coerce.number().default(2),
  DEFAULT_MAX_POSITIONS: z.coerce.number().default(3),
  DEFAULT_PER_TRADE_RISK_PCT: z.coerce.number().default(1),

  // Disaster Prevention: Single-Leader PostgreSQL Advisory Lock
  ENABLE_LEADER_LOCK: z.coerce.boolean().default(true),
  LEADER_LOCK_STANDBY_MODE: z.coerce.boolean().default(false),
  LEADER_LOCK_KEY: z.coerce.number().default(1095325010), // 0x41495452 ('AITR')

  // S2.1 Feature Flag (disabled by default; never overrides ENABLE_LIVE_TRADING=false)
  USE_DURABLE_ORDER_INTENTS: z.string().optional().default('false'),
  ENABLE_LIVE_TRADING: z.string().optional().default('false'),
});

export type Env = z.infer<typeof EnvSchema>;

const env = EnvSchema.parse(process.env);

export const config = {
  databaseUrl: env.DATABASE_URL,
  dbPoolSize: env.DATABASE_POOL_SIZE,
  jwtSecret: env.JWT_SECRET,
  groww: {
    apiBaseUrl: env.GROWW_API_BASE_URL,
  },
  hostId: env.HOST_ID,
  port: env.ENGINE_PORT,
  logLevel: env.LOG_LEVEL,
  marketOpen: env.MARKET_OPEN,
  marketClose: env.MARKET_CLOSE,
  timezone: env.TIMEZONE,
  commandPollInterval: env.COMMAND_POLL_INTERVAL,
  heartbeatInterval: env.HEARTBEAT_INTERVAL,
  statePublishInterval: env.STATE_PUBLISH_INTERVAL,
  reconcileOnStart: env.RECONCILE_ON_START,
  maxReconciliationDays: env.MAX_RECONCILIATION_DAYS,
  leaderLock: {
    enabled: env.ENABLE_LEADER_LOCK,
    standbyMode: env.LEADER_LOCK_STANDBY_MODE,
    key: env.LEADER_LOCK_KEY,
  },
  defaultRisk: {
    maxDailyLossPct: env.DEFAULT_MAX_DAILY_LOSS_PCT,
    maxPositions: env.DEFAULT_MAX_POSITIONS,
    perTradeRiskPct: env.DEFAULT_PER_TRADE_RISK_PCT,
  },
  features: {
    useDurableOrderIntents: env.USE_DURABLE_ORDER_INTENTS === 'true',
    enableLiveTrading: env.ENABLE_LIVE_TRADING === 'true',
  },
};