// ============================================
// API Database Schema (Drizzle ORM)
// Shared with engine via Postgres
// ============================================

import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  boolean,
  integer,
  jsonb,
  decimal,
  date,
  bigint,
  index,
  uniqueIndex,
  primaryKey,
  pgEnum,
  time,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// ============================================
// Enums
// ============================================

export const executionModeEnum = pgEnum('execution_mode', [
  'DEEP_ITM_BUY',
  'ATM_BUY',
  'ATM_SELL',
]);

export const userRoleEnum = pgEnum('user_role', ['SUPER_ADMIN', 'DEMO']);

export const timeframeEnum = pgEnum('timeframe', ['5m', '15m', '30m']);

export const signalTypeEnum = pgEnum('signal_type', ['BUY', 'SELL']);

export const tradeSideEnum = pgEnum('trade_side', ['LONG', 'SHORT']);

export const orderSideEnum = pgEnum('order_side', ['BUY', 'SELL']);

export const exitReasonEnum = pgEnum('exit_reason', [
  'OPPOSITE_CROSSOVER',
  'SQUARE_OFF_1500',
  'REVERSAL',
  'DAILY_LOSS_LIMIT',
  'MARGIN_CALL',
  'MANUAL',
  'STOP_LOSS_SHORT',
  'STOP_LOSS_LONG',
]);

export const runTypeEnum = pgEnum('run_type', ['backtest', 'paper', 'live']);

export const orderStatusEnum = pgEnum('order_status', [
  'PENDING',
  'OPEN',
  'COMPLETE',
  'CANCELLED',
  'REJECTED',
  'PARTIAL',
]);

export const orderTypeEnum = pgEnum('order_type', ['MARKET', 'LIMIT', 'SL', 'SL-M']);

export const optionTypeEnum = pgEnum('option_type', ['CE', 'PE']);

export const instrumentTypeEnum = pgEnum('instrument_type', ['INDEX', 'FUT', 'OPT']);

export const expiryTypeEnum = pgEnum('expiry_type', ['WEEKLY', 'MONTHLY']);

// ============================================
// Better Auth Tables (managed by Better Auth)
// These are created by Better Auth migrations
// ============================================
// user, session, account, verification, passkey

// ============================================
// User Profiles (extends Better Auth user)
// ============================================

export const userProfiles = pgTable('user_profiles', {
  userId: varchar('user_id', { length: 255 }).primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  displayName: varchar('display_name', { length: 100 }),
  timezone: varchar('timezone', { length: 50 }).default('Asia/Kolkata'),
  paperCapital: decimal('paper_capital', { precision: 15, scale: 2 }).default('1000000'),
  riskLimits: jsonb('risk_limits').notNull().default(sql`'{
    "maxDailyLossPct": 2,
    "maxPositions": 3,
    "maxPositionsPerStrategy": 1,
    "perTradeRiskPct": 1,
    "blockedPeriods": ["09:15-09:30", "15:15-15:30"],
    "shortOptionStopLossPct": 100
  }'`),
  role: varchar('role', { length: 20 }).notNull().default('SUPER_ADMIN'),
  liveTradingEnabled: boolean('live_trading_enabled').default(false),
  liveTradingApprovedAt: timestamp('live_trading_approved_at', { withTimezone: true }),
  twoFactorSecretEncrypted: text('two_factor_secret_encrypted'),
  twoFactorEnabledAt: timestamp('two_factor_enabled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================
// Groww Credentials (Envelope Encrypted)
// ============================================

export const growwCredentials = pgTable('groww_credentials', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().unique().references(() => user.id, { onDelete: 'cascade' }),
  apiKeyEncrypted: text('api_key_encrypted').notNull(), // Holds TOTP Token (or API Key)
  apiSecretEncrypted: text('api_secret_encrypted'),     // Optional: null in Groww TOTP flow
  totpSecretEncrypted: text('totp_secret_encrypted').notNull(), // Base32 secret from QR
  accessTokenEncrypted: text('access_token_encrypted'),
  refreshTokenEncrypted: text('refresh_token_encrypted'),
  tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
  lastRefreshAt: timestamp('last_refresh_at', { withTimezone: true }),
  refreshCountToday: integer('refresh_count_today').default(0),
  isActive: boolean('is_active').default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================
// Upstox Credentials (Envelope Encrypted - GAP-14 / GAP-29)
// ============================================

export const upstoxCredentials = pgTable('upstox_credentials', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().unique().references(() => user.id, { onDelete: 'cascade' }),
  upstoxUserId: varchar('upstox_user_id', { length: 100 }),
  accessTokenEncrypted: text('access_token_encrypted'),
  analyticsTokenEncrypted: text('analytics_token_encrypted'),
  tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
  isActive: boolean('is_active').default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================
// Instrument Master (Lot sizes, strike steps, validity)
// ============================================

export const instruments = pgTable('instruments', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
  symbol: varchar('symbol', { length: 50 }).notNull(),
  instrumentType: instrumentTypeEnum('instrument_type').notNull(),
  name: varchar('name', { length: 200 }),
  exchange: varchar('exchange', { length: 20 }).default('NSE'),
  segment: varchar('segment', { length: 20 }).default('FO'),
  lotSize: integer('lot_size').notNull(),
  tickSize: decimal('tick_size', { precision: 10, scale: 4 }).default('0.05'),
  strikeStep: integer('strike_step'),
  underlyingSymbol: varchar('underlying_symbol', { length: 50 }),
  strikePrice: decimal('strike_price', { precision: 12, scale: 2 }),
  optionType: optionTypeEnum('option_type'),
  expiryDate: date('expiry_date'),
  expiryType: expiryTypeEnum('expiry_type'),
  isActive: boolean('is_active').default(true),
  validFrom: date('valid_from').notNull(),
  validTo: date('valid_to'),
  growwToken: varchar('groww_token', { length: 100 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  lookupIdx: index('instruments_lookup_idx').on(table.symbol, table.instrumentType, table.isActive, table.validFrom, table.validTo),
  growwTokenUid: uniqueIndex('instruments_groww_token_uidx').on(table.growwToken),
  // Unique constraint for non-NULL fields
  // For index rows: strike_price, option_type, expiry_date are NULL
  // Use partial indexes for better uniqueness
}));

// Partial unique indexes for better deduplication
// (Applied via migration)

// ============================================
// 1-Minute Candles (Raw)
// Partitioned by month in production
// ============================================

export const candles1m = pgTable('candles_1m', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
  instrumentId: bigint('instrument_id', { mode: 'number' }).notNull().references(() => instruments.id, { onDelete: 'cascade' }),
  barTime: timestamp('bar_time', { withTimezone: true }).notNull(),
  open: decimal('open', { precision: 12, scale: 4 }).notNull(),
  high: decimal('high', { precision: 12, scale: 4 }).notNull(),
  low: decimal('low', { precision: 12, scale: 4 }).notNull(),
  close: decimal('close', { precision: 12, scale: 4 }).notNull(),
  volume: bigint('volume', { mode: 'number' }).notNull(),
  oi: bigint('oi', { mode: 'number' }),
  bid: decimal('bid', { precision: 12, scale: 4 }),
  ask: decimal('ask', { precision: 12, scale: 4 }),
  source: varchar('source', { length: 20 }).default('groww'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  instTimeIdx: index('candles_1m_inst_time_idx').on(table.instrumentId, table.barTime),
  timeIdx: index('candles_1m_time_idx').on(table.barTime),
  uniqueInstTime: uniqueIndex('candles_1m_unique_inst_time').on(table.instrumentId, table.barTime),
}));

// ============================================
// Resampled Candles (Raw OHLCV only - indicators computed on read)
// ============================================

export const candlesResampled = pgTable('candles_resampled', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
  instrumentId: bigint('instrument_id', { mode: 'number' }).notNull().references(() => instruments.id, { onDelete: 'cascade' }),
  timeframe: timeframeEnum('timeframe').notNull(),
  barTime: timestamp('bar_time', { withTimezone: true }).notNull(),
  open: decimal('open', { precision: 12, scale: 4 }).notNull(),
  high: decimal('high', { precision: 12, scale: 4 }).notNull(),
  low: decimal('low', { precision: 12, scale: 4 }).notNull(),
  close: decimal('close', { precision: 12, scale: 4 }).notNull(),
  volume: bigint('volume', { mode: 'number' }).notNull(),
  oi: bigint('oi', { mode: 'number' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  lookupIdx: index('candles_resampled_lookup_idx').on(table.instrumentId, table.timeframe, table.barTime),
  uniqueInstTfTime: uniqueIndex('candles_resampled_unique_inst_tf_time').on(table.instrumentId, table.timeframe, table.barTime),
}));

// ============================================
// Strategies
// ============================================

export const strategies = pgTable('strategies', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().references(() => user.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  underlyingSymbol: varchar('underlying_symbol', { length: 50 }).notNull(),
  timeframe: timeframeEnum('timeframe').notNull(),
  entryStartTime: time('entry_start_time').notNull(),
  entryEndTime: time('entry_end_time').notNull(),
  exitTime: time('exit_time').default('15:00:00').notNull(),
  executionMode: executionModeEnum('execution_mode').notNull(),
  strikeOffset: integer('strike_offset').default(5),
  lots: integer('lots').default(1),
  expiryPreference: varchar('expiry_preference', { length: 10 }).default('WEEKLY'),
  avoidExpiryDays: integer('avoid_expiry_days').default(2),
  riskParams: jsonb('risk_params').notNull().default('{}'),
  isActive: boolean('is_active').default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userIdx: index('strategies_user_idx').on(table.userId),
  activeIdx: index('strategies_active_idx').on(table.isActive),
}));

// ============================================
// Signals (Audit trail for every signal generated)
// ============================================

export const signals = pgTable('signals', {
  id: uuid('id').primaryKey().defaultRandom(),
  strategyId: uuid('strategy_id').notNull().references(() => strategies.id, { onDelete: 'cascade' }),
  runType: runTypeEnum('run_type').notNull(),
  barTime: timestamp('bar_time', { withTimezone: true }).notNull(),
  signalType: signalTypeEnum('signal_type').notNull(),
  ema9: decimal('ema_9', { precision: 12, scale: 4 }).notNull(),
  ema21: decimal('ema_21', { precision: 12, scale: 4 }).notNull(),
  spotPrice: decimal('spot_price', { precision: 12, scale: 2 }).notNull(),
  selectedStrike: decimal('selected_strike', { precision: 12, scale: 2 }),
  optionType: optionTypeEnum('option_type'),
  optionSymbol: varchar('option_symbol', { length: 100 }),
  expiryDate: date('expiry_date'),
  entryWindowValid: boolean('entry_window_valid').notNull(),
  isReversal: boolean('is_reversal').default(false),
  currentPosition: tradeSideEnum('current_position'),
  metadata: jsonb('metadata').notNull().default('{}'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  strategyTimeIdx: index('signals_strategy_time_idx').on(table.strategyId, table.barTime),
  runTypeIdx: index('signals_run_type_idx').on(table.runType, table.barTime),
}));

// ============================================
// Backtest Runs
// ============================================

export const backtestRuns = pgTable('backtest_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  strategyId: uuid('strategy_id').notNull().references(() => strategies.id, { onDelete: 'cascade' }),
  userId: varchar('user_id', { length: 255 }).notNull().references(() => user.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  initialCapital: decimal('initial_capital', { precision: 15, scale: 2 }).notNull(),
  finalCapital: decimal('final_capital', { precision: 15, scale: 2 }),
  totalTrades: integer('total_trades').default(0),
  winningTrades: integer('winning_trades').default(0),
  losingTrades: integer('losing_trades').default(0),
  maxDrawdown: decimal('max_drawdown', { precision: 10, scale: 2 }),
  sharpeRatio: decimal('sharpe_ratio', { precision: 10, scale: 4 }),
  sortinoRatio: decimal('sortino_ratio', { precision: 10, scale: 4 }),
  calmarRatio: decimal('calmar_ratio', { precision: 10, scale: 4 }),
  profitFactor: decimal('profit_factor', { precision: 10, scale: 4 }),
  winRate: decimal('win_rate', { precision: 5, scale: 2 }),
  avgWin: decimal('avg_win', { precision: 12, scale: 2 }),
  avgLoss: decimal('avg_loss', { precision: 12, scale: 2 }),
  maxConsecutiveWins: integer('max_consecutive_wins'),
  maxConsecutiveLosses: integer('max_consecutive_losses'),
  status: varchar('status', { length: 20 }).default('pending'),
  errorMessage: text('error_message'),
  configSnapshot: jsonb('config_snapshot').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  strategyIdx: index('backtest_runs_strategy_idx').on(table.strategyId),
  userIdx: index('backtest_runs_user_idx').on(table.userId),
}));

// ============================================
// Backtest Trades (Separate from live/paper)
// ============================================

export const backtestTrades = pgTable('backtest_trades', {
  id: uuid('id').primaryKey().defaultRandom(),
  backtestRunId: uuid('backtest_run_id').notNull().references(() => backtestRuns.id, { onDelete: 'cascade' }),
  signalId: uuid('signal_id').references(() => signals.id, { onDelete: 'set null' }),
  tradeNum: integer('trade_num').notNull(),
  symbol: varchar('symbol', { length: 50 }).notNull(),
  optionSymbol: varchar('option_symbol', { length: 100 }).notNull(),
  side: tradeSideEnum('side').notNull(),
  entryTime: timestamp('entry_time', { withTimezone: true }).notNull(),
  entryPrice: decimal('entry_price', { precision: 12, scale: 4 }).notNull(),
  exitTime: timestamp('exit_time', { withTimezone: true }),
  exitPrice: decimal('exit_price', { precision: 12, scale: 4 }),
  quantity: integer('quantity').notNull(),
  grossPnl: decimal('gross_pnl', { precision: 12, scale: 2 }),
  costs: decimal('costs', { precision: 12, scale: 2 }),
  netPnl: decimal('net_pnl', { precision: 12, scale: 2 }),
  exitReason: exitReasonEnum('exit_reason'),
  metadata: jsonb('metadata').notNull().default('{}'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  runIdx: index('backtest_trades_run_idx').on(table.backtestRunId, table.entryTime),
}));

// ============================================
// Paper Trading
// ============================================

export const paperPortfolios = pgTable('paper_portfolios', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().unique().references(() => user.id, { onDelete: 'cascade' }),
  cashBalance: decimal('cash_balance', { precision: 15, scale: 2 }).default('1000000').notNull(),
  totalValue: decimal('total_value', { precision: 15, scale: 2 }).default('1000000').notNull(),
  dailyPnl: decimal('daily_pnl', { precision: 15, scale: 2 }).default('0'),
  dayStartValue: decimal('day_start_value', { precision: 15, scale: 2 }).default('1000000'),
  isActive: boolean('is_active').default(true),
  sessionStartedAt: timestamp('session_started_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const paperPositions = pgTable('paper_positions', {
  id: uuid('id').primaryKey().defaultRandom(),
  portfolioId: uuid('portfolio_id').notNull().references(() => paperPortfolios.id, { onDelete: 'cascade' }),
  optionSymbol: varchar('option_symbol', { length: 100 }).notNull(),
  side: tradeSideEnum('side').notNull(),
  quantity: integer('quantity').notNull(),
  avgEntryPrice: decimal('avg_entry_price', { precision: 12, scale: 4 }).notNull(),
  currentPrice: decimal('current_price', { precision: 12, scale: 4 }),
  unrealizedPnl: decimal('unrealized_pnl', { precision: 12, scale: 2 }).default('0'),
  realizedPnl: decimal('realized_pnl', { precision: 12, scale: 2 }).default('0'),
  openedAt: timestamp('opened_at', { withTimezone: true }).defaultNow().notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  closedReason: varchar('closed_reason', { length: 50 }),
}, (table) => ({
  portfolioSymbolIdx: uniqueIndex('paper_positions_unique_open').on(table.portfolioId, table.optionSymbol).where(sql`closed_at IS NULL`),
}));

export const paperTrades = pgTable('paper_trades', {
  id: uuid('id').primaryKey().defaultRandom(),
  portfolioId: uuid('portfolio_id').notNull().references(() => paperPortfolios.id, { onDelete: 'cascade' }),
  signalId: uuid('signal_id').references(() => signals.id, { onDelete: 'set null' }),
  optionSymbol: varchar('option_symbol', { length: 100 }).notNull(),
  side: orderSideEnum('side').notNull(),
  entryTime: timestamp('entry_time', { withTimezone: true }).notNull(),
  entryPrice: decimal('entry_price', { precision: 12, scale: 4 }).notNull(),
  exitTime: timestamp('exit_time', { withTimezone: true }),
  exitPrice: decimal('exit_price', { precision: 12, scale: 4 }),
  quantity: integer('quantity').notNull(),
  grossPnl: decimal('gross_pnl', { precision: 12, scale: 2 }),
  costs: decimal('costs', { precision: 12, scale: 2 }),
  netPnl: decimal('net_pnl', { precision: 12, scale: 2 }),
  exitReason: exitReasonEnum('exit_reason'),
  fillMetadata: jsonb('fill_metadata').notNull().default('{}'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  portfolioIdx: index('paper_trades_portfolio_idx').on(table.portfolioId, table.entryTime),
}));

// ============================================
// Live Trading (Audit-critical)
// ============================================

export const liveFills = pgTable('live_fills', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().references(() => user.id, { onDelete: 'cascade' }),
  strategyId: uuid('strategy_id').references(() => strategies.id, { onDelete: 'set null' }),
  signalId: uuid('signal_id').references(() => signals.id, { onDelete: 'set null' }),
  growwOrderId: varchar('groww_order_id', { length: 100 }),
  idempotencyKey: uuid('idempotency_key').notNull().unique(),
  symbol: varchar('symbol', { length: 50 }).notNull(),
  optionSymbol: varchar('option_symbol', { length: 100 }).notNull(),
  side: orderSideEnum('side').notNull(),
  orderType: orderTypeEnum('order_type').notNull(),
  quantity: integer('quantity').notNull(),
  limitPrice: decimal('limit_price', { precision: 12, scale: 4 }),
  triggerPrice: decimal('trigger_price', { precision: 12, scale: 4 }),
  status: orderStatusEnum('status').notNull(),
  filledQuantity: integer('filled_quantity').default(0),
  avgFillPrice: decimal('avg_fill_price', { precision: 12, scale: 4 }),
  placedAt: timestamp('placed_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (table) => ({
  userTimeIdx: index('live_fills_user_time_idx').on(table.userId, table.placedAt),
  growwOrderIdx: index('live_fills_groww_order_idx').on(table.growwOrderId),
  idempotencyIdx: index('live_fills_idempotency_idx').on(table.idempotencyKey),
}));

export const livePositions = pgTable('live_positions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().references(() => user.id, { onDelete: 'cascade' }),
  optionSymbol: varchar('option_symbol', { length: 100 }).notNull(),
  side: tradeSideEnum('side').notNull(),
  quantity: integer('quantity').notNull(),
  avgEntryPrice: decimal('avg_entry_price', { precision: 12, scale: 4 }).notNull(),
  currentPrice: decimal('current_price', { precision: 12, scale: 4 }),
  unrealizedPnl: decimal('unrealized_pnl', { precision: 12, scale: 2 }).default('0'),
  realizedPnl: decimal('realized_pnl', { precision: 12, scale: 2 }).default('0'),
  openedAt: timestamp('opened_at', { withTimezone: true }).defaultNow().notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  closedReason: varchar('closed_reason', { length: 50 }),
}, (table) => ({
  userSymbolIdx: uniqueIndex('live_positions_unique_open').on(table.userId, table.optionSymbol).where(sql`closed_at IS NULL`),
}));

// ============================================
// Audit Logs (Immutable - enforced by revoked privileges + trigger)
// ============================================

export const auditLogs = pgTable('audit_logs', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
  userId: varchar('user_id', { length: 255 }).references(() => user.id, { onDelete: 'set null' }),
  action: varchar('action', { length: 100 }).notNull(),
  entityType: varchar('entity_type', { length: 50 }).notNull(),
  entityId: uuid('entity_id'),
  oldValues: jsonb('old_values'),
  newValues: jsonb('new_values'),
  ipAddress: varchar('ip_address', { length: 45 }),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userTimeIdx: index('audit_logs_user_time_idx').on(table.userId, table.createdAt),
  entityIdx: index('audit_logs_entity_idx').on(table.entityType, table.entityId),
}));

// ============================================
// Cost Configs (Dated - single source of truth)
// ============================================

export const costConfigs = pgTable('cost_configs', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity(),
  effectiveFrom: date('effective_from').notNull(),
  effectiveTo: date('effective_to'),
  brokeragePerOrder: decimal('brokerage_per_order', { precision: 10, scale: 2 }).notNull(),
  sttPct: decimal('stt_pct', { precision: 8, scale: 6 }).notNull(),
  exchangePct: decimal('exchange_pct', { precision: 8, scale: 6 }).notNull(),
  gstPct: decimal('gst_pct', { precision: 6, scale: 4 }).notNull(),
  sebiPerCrore: decimal('sebi_per_crore', { precision: 10, scale: 2 }).notNull(),
  stampPct: decimal('stamp_pct', { precision: 8, scale: 6 }).notNull(),
  defaultSpreadPct: decimal('default_spread_pct', { precision: 6, scale: 4 }),
  slippageSpreadFraction: decimal('slippage_spread_fraction', { precision: 4, scale: 2 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  effectiveFromUid: uniqueIndex('cost_configs_effective_from_uidx').on(table.effectiveFrom),
}));

// ============================================
// Market Data Cache
// ============================================

export const marketDataCache = pgTable('market_data_cache', {
  cacheKey: varchar('cache_key', { length: 255 }).primaryKey(),
  data: jsonb('data').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  expiresIdx: index('market_data_cache_expires_idx').on(table.expiresAt),
}));

// ============================================
// Engine Command & State Tables (Shared with engine app)
// ============================================

export const engineCommands = pgTable('engine_commands', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull(),
  commandType: varchar('command_type', { length: 50 }).notNull(),
  payload: jsonb('payload').notNull().default('{}'),
  status: varchar('status', { length: 20 }).notNull().default('pending'),
  result: jsonb('result'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }),
}, (table) => ({
  userIdx: index('engine_commands_user_idx').on(table.userId),
  statusIdx: index('engine_commands_status_idx').on(table.status),
}));

export const engineState = pgTable('engine_state', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull(),
  runType: varchar('run_type', { length: 20 }).notNull(),
  isRunning: boolean('is_running').notNull().default(false),
  sessionId: uuid('session_id'),
  lastHeartbeat: timestamp('last_heartbeat', { withTimezone: true }).defaultNow().notNull(),
  currentPositions: jsonb('current_positions').notNull().default('[]'),
  dailyPnl: jsonb('daily_pnl').notNull().default('{}'),
  openOrders: jsonb('open_orders').notNull().default('[]'),
  lastSignal: jsonb('last_signal'),
  riskMetrics: jsonb('risk_metrics').notNull().default('{}'),
  metadata: jsonb('metadata').notNull().default('{}'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userRunIdx: uniqueIndex('engine_state_user_run_idx').on(table.userId, table.runType),
  heartbeatIdx: index('engine_state_heartbeat_idx').on(table.lastHeartbeat),
}));

export const engineHealth = pgTable('engine_health', {
  id: uuid('id').primaryKey().defaultRandom(),
  hostId: varchar('host_id', { length: 100 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('healthy'),
  lastCheck: timestamp('last_check', { withTimezone: true }).defaultNow().notNull(),
  metrics: jsonb('metrics').notNull().default('{}'),
  activeSessions: integer('active_sessions').notNull().default(0),
  errorsLastHour: integer('errors_last_hour').notNull().default(0),
  metadata: jsonb('metadata').notNull().default('{}'),
}, (table) => ({
  hostIdx: uniqueIndex('engine_health_host_uidx').on(table.hostId),
}));

// ============================================
// Reconciliation State (Crash Recovery)
// ============================================

export const reconciliationState = pgTable('reconciliation_state', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull(),
  runType: varchar('run_type', { length: 20 }).notNull(),
  lastProcessedBar: timestamp('last_processed_bar', { withTimezone: true }),
  openSignals: jsonb('open_signals').notNull().default('[]'),
  openPositionsSnapshot: jsonb('open_positions_snapshot'),
  growwPositionsSnapshot: jsonb('groww_positions_snapshot'),
  pendingCommands: jsonb('pending_commands').notNull().default('[]'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userRunIdx: uniqueIndex('reconciliation_state_user_run_idx').on(table.userId, table.runType),
}));

// ============================================
// Watchlists (S8-001: DB-backed Custom Watchlist)
// ============================================

export const watchlists = pgTable('watchlists', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().references(() => user.id, { onDelete: 'cascade' }),
  symbol: varchar('symbol', { length: 100 }).notNull(),
  exchange: varchar('exchange', { length: 20 }).notNull().default('NSE'),
  segment: varchar('segment', { length: 20 }).notNull().default('FO'),
  instrumentKey: varchar('instrument_key', { length: 100 }),
  notes: varchar('notes', { length: 255 }),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userSymbolIdx: uniqueIndex('watchlists_user_symbol_idx').on(table.userId, table.symbol, table.exchange),
  userSortIdx: index('watchlists_user_idx').on(table.userId, table.sortOrder),
}));

// ============================================
// TypeScript Types
// ============================================

export type UserProfile = typeof userProfiles.$inferSelect;
export type NewUserProfile = typeof userProfiles.$inferInsert;

export type GrowwCredential = typeof growwCredentials.$inferSelect;
export type NewGrowwCredential = typeof growwCredentials.$inferInsert;

export type Instrument = typeof instruments.$inferSelect;
export type NewInstrument = typeof instruments.$inferInsert;

export type Candle1m = typeof candles1m.$inferSelect;
export type NewCandle1m = typeof candles1m.$inferInsert;

export type CandleResampled = typeof candlesResampled.$inferSelect;
export type NewCandleResampled = typeof candlesResampled.$inferInsert;

export type Strategy = typeof strategies.$inferSelect;
export type NewStrategy = typeof strategies.$inferInsert;

export type Signal = typeof signals.$inferSelect;
export type NewSignal = typeof signals.$inferInsert;

export type BacktestRun = typeof backtestRuns.$inferSelect;
export type NewBacktestRun = typeof backtestRuns.$inferInsert;

export type BacktestTrade = typeof backtestTrades.$inferSelect;
export type NewBacktestTrade = typeof backtestTrades.$inferInsert;

export type PaperPortfolio = typeof paperPortfolios.$inferSelect;
export type NewPaperPortfolio = typeof paperPortfolios.$inferInsert;

export type PaperPosition = typeof paperPositions.$inferSelect;
export type NewPaperPosition = typeof paperPositions.$inferInsert;

export type PaperTrade = typeof paperTrades.$inferSelect;
export type NewPaperTrade = typeof paperTrades.$inferInsert;

export type LiveFill = typeof liveFills.$inferSelect;
export type NewLiveFill = typeof liveFills.$inferInsert;

export type LivePosition = typeof livePositions.$inferSelect;
export type NewLivePosition = typeof livePositions.$inferInsert;

export type AuditLog = typeof auditLogs.$inferSelect;
export type NewAuditLog = typeof auditLogs.$inferInsert;

export type CostConfig = typeof costConfigs.$inferSelect;
export type NewCostConfig = typeof costConfigs.$inferInsert;

export type EngineCommand = typeof engineCommands.$inferSelect;
export type NewEngineCommand = typeof engineCommands.$inferInsert;

export type EngineState = typeof engineState.$inferSelect;
export type NewEngineState = typeof engineState.$inferInsert;

export type EngineHealth = typeof engineHealth.$inferSelect;
export type NewEngineHealth = typeof engineHealth.$inferInsert;

export type ReconciliationState = typeof reconciliationState.$inferSelect;
export type NewReconciliationState = typeof reconciliationState.$inferInsert;

// ============================================
// Track 2: Market News & AI Decision Briefs
// ============================================

export const marketNews = pgTable('market_news', {
  id: uuid('id').primaryKey().defaultRandom(),
  symbol: varchar('symbol', { length: 50 }),
  title: text('title').notNull(),
  summary: text('summary').notNull().default(''),
  source: varchar('source', { length: 100 }).notNull(),
  url: text('url').notNull().unique(),
  publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
  sentiment: varchar('sentiment', { length: 20 }).notNull().default('NEUTRAL'),
  impactLevel: varchar('impact_level', { length: 20 }).notNull().default('MEDIUM'),
  eventType: varchar('event_type', { length: 30 }).notNull().default('GENERAL'),
  aiRationale: text('ai_rationale').notNull().default(''),
  suggestedRegime: varchar('suggested_regime', { length: 50 }).notNull().default('TREND_FOLLOWING'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  symbolPubIdx: index('market_news_symbol_pub_idx').on(table.symbol, table.publishedAt),
  pubIdx: index('market_news_pub_idx').on(table.publishedAt),
}));

export const aiMarketBriefs = pgTable('ai_market_briefs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).references(() => user.id, { onDelete: 'cascade' }),
  briefType: varchar('brief_type', { length: 20 }).notNull().default('INTRADAY'),
  istDate: date('ist_date').notNull(),
  headline: text('headline').notNull(),
  summaryMarkdown: text('summary_markdown').notNull(),
  marketRegime: varchar('market_regime', { length: 30 }).notNull().default('TRENDING'),
  watchlistHighlights: jsonb('watchlist_highlights').notNull().default('[]'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userDateIdx: index('ai_market_briefs_user_date_idx').on(table.userId, table.istDate),
}));

// ============================================
// Track 3: Zero-to-Trader Academy Progress
// ============================================

export const academyProgress = pgTable('academy_progress', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().references(() => user.id, { onDelete: 'cascade' }),
  moduleId: varchar('module_id', { length: 50 }).notNull(),
  lessonId: varchar('lesson_id', { length: 50 }).notNull(),
  quizScore: integer('quiz_score').default(0),
  quizAttempts: integer('quiz_attempts').default(0),
  completedAt: timestamp('completed_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userLessonUid: uniqueIndex('academy_progress_user_lesson_uidx').on(table.userId, table.moduleId, table.lessonId),
}));

// ============================================
// Track 4: Trade Journal Entries
// ============================================

export const tradeJournalEntries = pgTable('trade_journal_entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().references(() => user.id, { onDelete: 'cascade' }),
  tradeId: varchar('trade_id', { length: 100 }).notNull(),
  tradeSource: varchar('trade_source', { length: 20 }).notNull().default('BACKTEST'),
  setupTag: varchar('setup_tag', { length: 50 }).notNull().default('9_21_EMA'),
  emotionTag: varchar('emotion_tag', { length: 30 }).notNull().default('CALM'),
  followedRules: boolean('followed_rules').notNull().default(true),
  rating: integer('rating').notNull().default(4),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userTradeUid: uniqueIndex('trade_journal_user_trade_uidx').on(table.userId, table.tradeId),
}));

export type MarketNewsRow = typeof marketNews.$inferSelect;
export type AiMarketBriefRow = typeof aiMarketBriefs.$inferSelect;
export type AcademyProgressRow = typeof academyProgress.$inferSelect;
export type TradeJournalEntryRow = typeof tradeJournalEntries.$inferSelect;

// ============================================
// Watchlist Price Alerts
// ============================================

export const priceAlerts = pgTable('price_alerts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().references(() => user.id, { onDelete: 'cascade' }),
  symbol: varchar('symbol', { length: 50 }).notNull(),
  condition: varchar('condition', { length: 10 }).notNull().default('ABOVE'),
  targetPrice: decimal('target_price', { precision: 12, scale: 2 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  triggeredAt: timestamp('triggered_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userActiveIdx: index('price_alerts_user_active_idx').on(table.userId, table.isActive),
}));

export type PriceAlertRow = typeof priceAlerts.$inferSelect;

// ============================================
// Registered Devices (FCM-Ready Device Registry)
// ============================================

export const userDevices = pgTable('user_devices', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().references(() => user.id, { onDelete: 'cascade' }),
  deviceId: varchar('device_id', { length: 128 }).notNull(),
  deviceName: varchar('device_name', { length: 120 }).notNull(),
  platform: varchar('platform', { length: 32 }).notNull().default('web'),
  fcmToken: text('fcm_token'),
  userAgent: text('user_agent'),
  lastIp: varchar('last_ip', { length: 45 }),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  userDeviceIdx: uniqueIndex('user_devices_user_device_idx').on(table.userId, table.deviceId),
  userIdx: index('user_devices_user_idx').on(table.userId),
}));

export type UserDeviceRow = typeof userDevices.$inferSelect;

// ============================================
// S2.1 Durable Order Intents & Submission Attempts
// ============================================

export const orderIntents = pgTable('order_intents', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: varchar('user_id', { length: 255 }).notNull().references(() => user.id, { onDelete: 'cascade' }),
  tradingAccountId: varchar('trading_account_id', { length: 64 }).notNull(),
  executionMode: varchar('execution_mode', { length: 10 }).notNull(), // 'paper' | 'live'
  broker: varchar('broker', { length: 20 }).notNull(), // 'paper' | 'groww' | 'upstox' | 'simulated'
  strategyId: uuid('strategy_id').references(() => strategies.id, { onDelete: 'set null' }),
  idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
  requestFingerprint: varchar('request_fingerprint', { length: 64 }).notNull(),
  clientOrderId: varchar('client_order_id', { length: 64 }).notNull(),
  brokerOrderId: varchar('broker_order_id', { length: 128 }),
  fencingEpoch: integer('fencing_epoch').notNull().default(1),
  leaseOwner: varchar('lease_owner', { length: 64 }),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }),
  optionSymbol: varchar('option_symbol', { length: 100 }).notNull(),
  side: varchar('side', { length: 4 }).notNull(), // 'BUY' | 'SELL'
  quantity: integer('quantity').notNull(),
  filledQuantity: integer('filled_quantity').notNull().default(0),
  orderType: varchar('order_type', { length: 16 }).notNull().default('LIMIT'),
  limitPrice: decimal('limit_price', { precision: 12, scale: 4 }),
  product: varchar('product', { length: 16 }).notNull().default('MIS'),
  state: varchar('state', { length: 24 }).notNull().default('CREATED'),
  stateVersion: integer('state_version').notNull().default(1),
  lastError: text('last_error'),
  correlationId: uuid('correlation_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
  idempotencyIdx: uniqueIndex('order_intents_idempotency_idx').on(
    table.userId,
    table.tradingAccountId,
    table.executionMode,
    table.idempotencyKey,
  ),
  clientOrderIdIdx: uniqueIndex('order_intents_client_order_id_idx').on(table.clientOrderId),
  brokerOrderIdx: index('order_intents_broker_order_idx').on(table.broker, table.brokerOrderId),
  stateIdx: index('order_intents_state_idx').on(table.state),
  qtyPositiveCheck: check('order_intents_qty_positive_chk', sql`${table.quantity} > 0`),
  filledBoundsCheck: check(
    'order_intents_filled_bounds_chk',
    sql`${table.filledQuantity} >= 0 AND ${table.filledQuantity} <= ${table.quantity}`,
  ),
  modeCheck: check('order_intents_mode_chk', sql`${table.executionMode} IN ('paper', 'live')`),
  sideCheck: check('order_intents_side_chk', sql`${table.side} IN ('BUY', 'SELL')`),
  epochCheck: check('order_intents_epoch_chk', sql`${table.fencingEpoch} >= 1`),
}));

export type OrderIntentRow = typeof orderIntents.$inferSelect;

export const orderSubmissionAttempts = pgTable('order_submission_attempts', {
  id: uuid('id').primaryKey().defaultRandom(),
  intentId: uuid('intent_id').notNull().references(() => orderIntents.id, { onDelete: 'cascade' }),
  attemptNumber: integer('attempt_number').notNull(),
  fencingEpoch: integer('fencing_epoch').notNull(),
  workerId: varchar('worker_id', { length: 64 }).notNull(),
  status: varchar('status', { length: 24 }).notNull().default('PENDING'), // 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'AMBIGUOUS'
  brokerOrderId: varchar('broker_order_id', { length: 128 }),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (table) => ({
  intentAttemptIdx: uniqueIndex('order_attempts_intent_num_idx').on(table.intentId, table.attemptNumber),
}));

export type OrderSubmissionAttemptRow = typeof orderSubmissionAttempts.$inferSelect;

export const leaderLeases = pgTable('leader_leases', {
  lockKey: varchar('lock_key', { length: 64 }).primaryKey(),
  fencingEpoch: integer('fencing_epoch').notNull().default(1),
  leaderHostId: varchar('leader_host_id', { length: 100 }).notNull(),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export type LeaderLeaseRow = typeof leaderLeases.$inferSelect;

// Import user table from Better Auth (it creates its own)
import { user, session, account, verification, passkey } from './better-auth-schema';
export { user, session, account, verification, passkey };