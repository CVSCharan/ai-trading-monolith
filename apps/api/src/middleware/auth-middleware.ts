import { Elysia } from 'elysia';
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { auth } from '../auth';
import { db } from '../db';
import { user as userTable } from '../db/better-auth-schema';
import { userProfiles } from '../db/schema';
import { logger } from '../logger';
import {
  isBotPathBlocked,
  parseBotApiKeys,
  verifyBotBearerToken,
  type BotScope,
} from '../services/bot-auth';

export type AuthContext = {
  userId: string | null;
  userRole: string | null;
  sessionId: string | null;
  botName: string | null;
  botScopes: BotScope[] | null;
  sessionUser: {
    id: string;
    email: string;
    name: string;
    role?: string;
  } | null;
}

let cachedDefaultBotUserId: string | null = null;

const SESSION_CACHE_TTL_MS = 15_000;
const SESSION_CACHE_MAX_ENTRIES = 500;
const AUTH_SKIP_EXACT = new Set([
  '/health',
  '/ready',
  '/metrics',
  '/api/csp-report',
  '/api/auth/get-session',
  '/api/auth/sign-in/email',
  '/api/auth/sign-up/email',
  '/api/auth/sign-out',
]);
const AUTH_SKIP_WEBHOOK_PREFIX = '/api/webhooks/';
const AUTH_INVALIDATE_PATHS = new Set([
  '/api/auth/sign-out',
  '/api/auth/change-password',
  '/api/auth/reset-password',
]);
const PRIVILEGED_OR_SENSITIVE_PREFIXES = [
  '/api/live',
  '/api/engine',
  '/api/user',
  '/api/audit',
  '/api/groww',
  '/api/upstox',
  '/api/auth',
  '/api/backtest',
];

type CachedAuthEntry = {
  ctx: AuthContext;
  expiresAt: number;
};

const sessionCache = new Map<string, CachedAuthEntry>();
let cacheEpoch = 0;

function extractSessionCookieKey(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(/(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=([^;]+)/);
  if (!match?.[1]) return null;
  return createHash('sha256').update(match[1]).digest('hex');
}

export function invalidateSessionCacheByCookie(cookieHeader: string | null): void {
  cacheEpoch += 1;
  const key = extractSessionCookieKey(cookieHeader);
  if (key) sessionCache.delete(key);
}

export function invalidateSessionCacheByUserId(userId: string): void {
  cacheEpoch += 1;
  for (const [k, entry] of sessionCache.entries()) {
    if (entry.ctx.userId === userId) {
      sessionCache.delete(k);
    }
  }
}

export function clearSessionCache(): void {
  cacheEpoch += 1;
  sessionCache.clear();
}

export function shouldSkipAuthLookup(pathname: string): boolean {
  return AUTH_SKIP_EXACT.has(pathname) || pathname.startsWith(AUTH_SKIP_WEBHOOK_PREFIX);
}

export function isCacheEligibleRequest(method: string, pathname: string): boolean {
  const upper = method.toUpperCase();
  if (upper !== 'GET' && upper !== 'HEAD') return false;
  return !PRIVILEGED_OR_SENSITIVE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function getSessionCacheEntryForTest(cookieHeader: string | null): AuthContext | null {
  const key = extractSessionCookieKey(cookieHeader);
  if (!key) return null;
  const entry = sessionCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) sessionCache.delete(key);
    return null;
  }
  return entry.ctx;
}

export function setSessionCacheEntryForTest(
  cookieHeader: string | null,
  ctx: AuthContext,
  sessionExpiresAtMs: number,
  nowMs = Date.now(),
): boolean {
  const key = extractSessionCookieKey(cookieHeader);
  if (!key || !ctx.userId || sessionExpiresAtMs <= nowMs) return false;
  const boundedExpiry = Math.min(nowMs + SESSION_CACHE_TTL_MS, sessionExpiresAtMs);
  if (sessionCache.size >= SESSION_CACHE_MAX_ENTRIES) {
    const oldestKey = sessionCache.keys().next().value;
    if (oldestKey) sessionCache.delete(oldestKey);
  }
  sessionCache.set(key, { ctx, expiresAt: boundedExpiry });
  return true;
}

export function getSessionCacheSizeForTest(): number {
  return sessionCache.size;
}

async function resolveDefaultBotUserId(): Promise<string | null> {
  if (cachedDefaultBotUserId) return cachedDefaultBotUserId;
  const configured = process.env['BOT_SERVICE_USER_ID']?.trim();
  if (configured) {
    cachedDefaultBotUserId = configured;
    return configured;
  }
  const [demo] = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.email, 'demo@aitrader.in'))
    .limit(1);
  if (demo?.id) {
    cachedDefaultBotUserId = demo.id;
    return demo.id;
  }
  return null;
}

/**
 * Resolves Better Auth session from request cookies/headers OR a scoped service-account
 * Bearer token (for n8n, OpenBot, Google ADK, and MCP clients) and attaches auth context.
 */
export const authPlugin = new Elysia({ name: 'auth-plugin' }).derive(
  { as: 'global' },
  async ({ request }) => {
    try {
      const pathname = new URL(request.url).pathname;
      if (AUTH_INVALIDATE_PATHS.has(pathname)) {
        invalidateSessionCacheByCookie(request.headers.get('cookie'));
      }
      if (shouldSkipAuthLookup(pathname)) {
        return {
          userId: null,
          userRole: null,
          sessionId: null,
          botName: null,
          botScopes: null,
          sessionUser: null,
        };
      }

      const authHeader = request.headers.get('authorization');
      if (authHeader?.toLowerCase().startsWith('bearer ')) {
        if (!isBotPathBlocked(pathname)) {
          const botMatch = verifyBotBearerToken(authHeader, parseBotApiKeys());
          if (botMatch) {
            const resolvedUserId = botMatch.userId ?? (await resolveDefaultBotUserId());
            if (resolvedUserId) {
              return {
                userId: resolvedUserId,
                userRole: 'BOT',
                sessionId: null,
                botName: botMatch.name,
                botScopes: botMatch.scopes,
                sessionUser: null,
              };
            }
          }
        }
        return {
          userId: null,
          userRole: null,
          sessionId: null,
          botName: null,
          botScopes: null,
          sessionUser: null,
        };
      }

      const cacheEligible = isCacheEligibleRequest(request.method, pathname);
      const cacheKey = cacheEligible ? extractSessionCookieKey(request.headers.get('cookie')) : null;
      if (cacheKey) {
        const cached = sessionCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          return cached.ctx;
        }
        if (cached) sessionCache.delete(cacheKey);
      }

      const epochAtStart = cacheEpoch;
      const session = await auth.api.getSession({ headers: request.headers });
      const rawUser = session?.user as (AuthContext['sessionUser'] & { banned?: boolean | null }) | undefined;
      if (!rawUser || rawUser.banned) {
        return {
          userId: null,
          userRole: null,
          sessionId: null,
          botName: null,
          botScopes: null,
          sessionUser: null,
        };
      }
      const user: AuthContext['sessionUser'] = rawUser;
      let role = user?.role ?? null;
      if (!role && user?.id) {
        const [profile] = await db
          .select({ role: userProfiles.role })
          .from(userProfiles)
          .where(eq(userProfiles.userId, user.id))
          .limit(1);
        role = profile?.role ?? 'DEMO';
      }
      const resolvedCtx = {
        userId: user?.id ?? null,
        userRole: role ?? 'DEMO',
        sessionId: session?.session?.id ?? null,
        botName: null,
        botScopes: null,
        sessionUser: user ? { ...user, role: role ?? 'DEMO' } : null,
      } satisfies AuthContext;
      const sessionExpiresAtMs = session?.session?.expiresAt
        ? new Date(session.session.expiresAt).getTime()
        : Date.now() + SESSION_CACHE_TTL_MS;
      if (cacheKey && resolvedCtx.userId && cacheEpoch === epochAtStart && sessionExpiresAtMs > Date.now()) {
        if (sessionCache.size >= SESSION_CACHE_MAX_ENTRIES) {
          const oldestKey = sessionCache.keys().next().value;
          if (oldestKey) sessionCache.delete(oldestKey);
        }
        sessionCache.set(cacheKey, {
          ctx: resolvedCtx,
          expiresAt: Math.min(Date.now() + SESSION_CACHE_TTL_MS, sessionExpiresAtMs),
        });
      }
      return resolvedCtx;
    } catch (err) {
      logger.warn({ err }, 'Failed to resolve Better Auth session');
      return {
        userId: null,
        userRole: null,
        sessionId: null,
        botName: null,
        botScopes: null,
        sessionUser: null,
      };
    }
  }
);

export function requireAuth(userId: string | null, set: { status?: number | string }): userId is string {
  if (!userId) {
    set.status = 401;
    return false;
  }
  return true;
}

/**
 * Guards a route to SUPER_ADMIN role only.
 * Usage: if (!requireRole(userRole, 'SUPER_ADMIN', set)) return { error: 'Forbidden' };
 */
export function requireRole(
  userRole: string | null,
  role: 'SUPER_ADMIN',
  set: { status?: number | string },
): boolean {
  if (userRole !== role) {
    set.status = 403;
    return false;
  }
  return true;
}

/**
 * Returns true if the authenticated user is SUPER_ADMIN.
 */
export function isSuperAdmin(userRole: string | null): boolean {
  return userRole === 'SUPER_ADMIN';
}

/**
 * Returns true if the authenticated user is in DEMO mode (read-only).
 */
export function isDemoUser(userRole: string | null): boolean {
  return userRole === 'DEMO';
}
