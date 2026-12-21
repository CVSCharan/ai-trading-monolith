import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export type BotScope = 'research:read' | 'news:write' | 'strategy:draft' | 'backtest:run';

export interface BotKeyConfig {
  name: string;
  tokenDigest: Buffer;
  scopes: BotScope[];
  userId?: string;
}

const VALID_SCOPES = new Set<BotScope>([
  'research:read',
  'news:write',
  'strategy:draft',
  'backtest:run',
]);

/** Paths that service-account Bearer tokens are NEVER permitted to call. */
const BLOCKED_BOT_PATH_PREFIXES = [
  '/api/live',
  '/api/groww',
  '/api/upstox/connect',
  '/api/upstox/callback',
  '/api/paper/order',
  '/api/auth/',
  '/api/user/',
];

function sha256Buffer(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

export function isBotPathBlocked(pathname: string): boolean {
  return BLOCKED_BOT_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function parseBotApiKeys(env: Record<string, string | undefined> = process.env): BotKeyConfig[] {
  const keys: BotKeyConfig[] = [];

  const singleToken = env['BOT_API_KEY']?.trim();
  if (singleToken) {
    const rawScopes = (env['BOT_API_SCOPES'] ?? 'research:read,news:write,strategy:draft,backtest:run')
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is BotScope => VALID_SCOPES.has(s as BotScope));
    keys.push({
      name: env['BOT_API_NAME']?.trim() || 'default-bot',
      tokenDigest: sha256Buffer(singleToken),
      scopes: rawScopes.length > 0 ? rawScopes : ['research:read'],
      userId: env['BOT_SERVICE_USER_ID']?.trim() || undefined,
    });
  }

  const jsonRaw = env['BOT_API_KEYS']?.trim();
  if (jsonRaw) {
    try {
      const parsed = JSON.parse(jsonRaw) as Array<{
        name?: unknown;
        token?: unknown;
        scopes?: unknown;
        userId?: unknown;
      }>;
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (typeof entry.token !== 'string' || !entry.token.trim()) continue;
          const scopes = Array.isArray(entry.scopes)
            ? entry.scopes.filter((s): s is BotScope => typeof s === 'string' && VALID_SCOPES.has(s as BotScope))
            : (['research:read'] as BotScope[]);
          keys.push({
            name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : 'bot',
            tokenDigest: sha256Buffer(entry.token.trim()),
            scopes: scopes.length > 0 ? scopes : ['research:read'],
            userId: typeof entry.userId === 'string' && entry.userId.trim() ? entry.userId.trim() : undefined,
          });
        }
      }
    } catch {
      // Malformed BOT_API_KEYS JSON is ignored safely (fail-closed)
    }
  }

  return keys;
}

export function verifyBotBearerToken(
  authHeader: string | null | undefined,
  configuredKeys: BotKeyConfig[],
): { name: string; scopes: BotScope[]; userId?: string } | null {
  if (!authHeader || configuredKeys.length === 0) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match?.[1]) return null;

  const candidateDigest = sha256Buffer(match[1].trim());
  for (const key of configuredKeys) {
    if (key.tokenDigest.length === candidateDigest.length && timingSafeEqual(key.tokenDigest, candidateDigest)) {
      return { name: key.name, scopes: key.scopes, userId: key.userId };
    }
  }
  return null;
}

export function hasBotScope(scopes: BotScope[] | null | undefined, required: BotScope): boolean {
  return Array.isArray(scopes) && scopes.includes(required);
}

const DEFAULT_REPLAY_WINDOW_SEC = 300;

export function verifyWebhookSignature(params: {
  secret: string;
  timestampHeader: string | null;
  signatureHeader: string | null;
  rawBody: string;
  nowSec?: number;
  replayWindowSec?: number;
}): { ok: true } | { ok: false; reason: string } {
  const { secret, timestampHeader, signatureHeader, rawBody } = params;
  if (!secret) return { ok: false, reason: 'Webhook secret not configured' };
  if (!timestampHeader || !signatureHeader) {
    return { ok: false, reason: 'Missing X-Webhook-Timestamp or X-Webhook-Signature header' };
  }

  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts)) {
    return { ok: false, reason: 'Invalid X-Webhook-Timestamp' };
  }

  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const windowSec = params.replayWindowSec ?? DEFAULT_REPLAY_WINDOW_SEC;
  if (Math.abs(nowSec - ts) > windowSec) {
    return { ok: false, reason: 'Webhook timestamp outside replay window' };
  }

  const providedHex = signatureHeader.trim().replace(/^sha256=/i, '');
  if (!/^[a-f0-9]{64}$/i.test(providedHex)) {
    return { ok: false, reason: 'Malformed signature format' };
  }

  const expectedHex = createHmac('sha256', secret)
    .update(`${timestampHeader}.${rawBody}`, 'utf8')
    .digest('hex');

  const a = Buffer.from(providedHex.toLowerCase(), 'hex');
  const b = Buffer.from(expectedHex.toLowerCase(), 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: 'Invalid webhook signature' };
  }

  return { ok: true };
}
