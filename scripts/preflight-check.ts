#!/usr/bin/env bun
/**
 * Production Pre-Flight Environment Validator (PROD-001)
 * Usage: bun run scripts/preflight-check.ts
 */

interface CheckResult {
  name: string;
  ok: boolean;
  severity: 'ERROR' | 'WARN' | 'INFO';
  detail: string;
}

const results: CheckResult[] = [];
const env = process.env;

// 1. Database URL
const dbUrl = env['DATABASE_URL'] ?? '';
results.push({
  name: 'DATABASE_URL',
  ok: dbUrl.startsWith('postgres://') || dbUrl.startsWith('postgresql://'),
  severity: 'ERROR',
  detail: dbUrl ? 'PostgreSQL connection string configured' : 'Missing DATABASE_URL',
});

// 2. Better Auth Secret (>= 32 chars, not dev default)
const authSecret = env['BETTER_AUTH_SECRET'] ?? '';
const isDevDefault = authSecret.includes('dev-secret-change-me');
results.push({
  name: 'BETTER_AUTH_SECRET',
  ok: authSecret.length >= 32 && !isDevDefault,
  severity: 'ERROR',
  detail:
    authSecret.length < 32
      ? `Too short (${authSecret.length}/32 chars minimum)`
      : isDevDefault
        ? 'Still using development default secret'
        : `Valid (${authSecret.length} chars)`,
});

// 3. Master Encryption Key (64 hex chars = 32 bytes AES-256-GCM)
const masterKey = env['ENCRYPTION_MASTER_KEY'] ?? env['MASTER_ENCRYPTION_KEY'] ?? '';
const validHex64 = /^[a-fA-F0-9]{64}$/.test(masterKey);
results.push({
  name: 'ENCRYPTION_MASTER_KEY',
  ok: validHex64,
  severity: 'ERROR',
  detail: validHex64
    ? 'Valid 64-char hex (256-bit AES-GCM)'
    : 'Must be exactly 64 hex characters (32 bytes)',
});

// 4. Live Trading Fail-Closed Gate
const liveEnabled = env['ENABLE_LIVE_TRADING'] === 'true';
results.push({
  name: 'ENABLE_LIVE_TRADING',
  ok: true,
  severity: liveEnabled ? 'WARN' : 'INFO',
  detail: liveEnabled
    ? 'LIVE TRADING IS ARMED (ENABLE_LIVE_TRADING=true) — verify static IP & 2FA!'
    : 'Fail-closed safe default (ENABLE_LIVE_TRADING=false)',
});

// 5. Upstash Redis Distributed Rate Limiter
const hasRedis = Boolean(env['UPSTASH_REDIS_REST_URL'] && env['UPSTASH_REDIS_REST_TOKEN']);
results.push({
  name: 'UPSTASH_REDIS',
  ok: true,
  severity: hasRedis ? 'INFO' : 'WARN',
  detail: hasRedis
    ? 'Distributed sliding-window rate limiter configured'
    : 'Not set — falling back to single-instance in-memory rate limiter',
});

// 6. External Alerting (Telegram / Webhook)
const hasTelegram = Boolean(env['TELEGRAM_BOT_TOKEN'] && env['TELEGRAM_CHAT_ID']);
const hasWebhook = Boolean(env['ALERT_WEBHOOK_URL']);
results.push({
  name: 'ALERTING',
  ok: true,
  severity: hasTelegram || hasWebhook ? 'INFO' : 'WARN',
  detail:
    hasTelegram || hasWebhook
      ? `Configured (${[hasTelegram && 'Telegram', hasWebhook && 'Webhook'].filter(Boolean).join(', ')})`
      : 'No external Telegram/Webhook configured — alerts log to stdout only',
});

// 7. Single-Leader Mutual Exclusion (Disaster Prevention)
const leaderLockEnabled = env['ENABLE_LEADER_LOCK'] !== 'false';
results.push({
  name: 'ENABLE_LEADER_LOCK',
  ok: true,
  severity: leaderLockEnabled ? 'INFO' : 'WARN',
  detail: leaderLockEnabled
    ? 'Single-leader PostgreSQL advisory lock enabled (prevents split-brain execution)'
    : 'Disabled via config — only safe in single-process local dev environments',
});

console.log('\n=== AI Trader Production Pre-Flight Check ===\n');
let hasErrors = false;
for (const r of results) {
  const icon = r.ok ? (r.severity === 'WARN' ? '⚠️ ' : '✅') : '❌';
  if (!r.ok && r.severity === 'ERROR') hasErrors = true;
  console.log(`${icon} [${r.name}] ${r.detail}`);
}
console.log('');

if (hasErrors) {
  console.error('Pre-flight check FAILED. Fix ❌ errors before deploying to production.\n');
  process.exit(1);
}

console.log('Pre-flight check PASSED.\n');
