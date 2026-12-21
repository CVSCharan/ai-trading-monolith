import { Elysia } from 'elysia';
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

export interface AuthContext {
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
      const authHeader = request.headers.get('authorization');
      if (authHeader?.toLowerCase().startsWith('bearer ')) {
        const pathname = new URL(request.url).pathname;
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

      const session = await auth.api.getSession({ headers: request.headers });
      if (!session?.user) {
        return {
          userId: null,
          userRole: null,
          sessionId: null,
          botName: null,
          botScopes: null,
          sessionUser: null,
        };
      }
      const user = session.user as AuthContext['sessionUser'];
      let role = user?.role ?? null;
      if (!role && user?.id) {
        const [profile] = await db
          .select({ role: userProfiles.role })
          .from(userProfiles)
          .where(eq(userProfiles.userId, user.id))
          .limit(1);
        role = profile?.role ?? 'DEMO';
      }
      return {
        userId: user?.id ?? null,
        userRole: role ?? 'DEMO',
        sessionId: session.session?.id ?? null,
        botName: null,
        botScopes: null,
        sessionUser: user ? { ...user, role: role ?? 'DEMO' } : null,
      };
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
