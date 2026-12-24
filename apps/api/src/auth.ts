// ============================================
// Better Auth Configuration
// ============================================

import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { asc, eq } from 'drizzle-orm';
import { db } from './db/index';
import * as schema from './db/schema';
import { config } from './config';
import { getBetterAuthTrustedOrigins } from './utils/cors-policy';

export const MAX_ACTIVE_SESSIONS = 3;

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema,
  }),

  emailAndPassword: {
    enabled: true,
    autoSignIn: false,
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days absolute cap
    updateAge: 60 * 30, // Rotate / extend session every 30 mins on activity
  },

  advanced: {
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: config.nodeEnv === 'production' ? 'none' : 'lax',
      secure: config.nodeEnv === 'production',
    },
  },

  databaseHooks: {
    session: {
      create: {
        after: async (newSession) => {
          const active = await db
            .select({ id: schema.session.id })
            .from(schema.session)
            .where(eq(schema.session.userId, newSession.userId))
            .orderBy(asc(schema.session.createdAt));

          if (active.length > MAX_ACTIVE_SESSIONS) {
            const toEvict = active.slice(0, active.length - MAX_ACTIVE_SESSIONS);
            for (const old of toEvict) {
              await db.delete(schema.session).where(eq(schema.session.id, old.id));
            }
          }
        },
      },
    },
  },

  baseURL: config.betterAuthUrl,
  secret: config.betterAuthSecret,
  trustedOrigins: getBetterAuthTrustedOrigins({
    frontendUrl: config.frontendUrl,
    betterAuthUrl: config.betterAuthUrl,
    nodeEnv: config.nodeEnv,
    extraOrigins: process.env['CORS_ALLOWED_ORIGINS'],
  }),
});

export const hasRole = (user: { role?: string }, role: string) => {
  return user.role === role;
};

export const isSuperAdmin = (user: { role?: string }) => hasRole(user, 'SUPER_ADMIN');
export const isDemo = (user: { role?: string }) => hasRole(user, 'DEMO');

// Legacy aliases
export const isOwner = (user: { role?: string }) => isSuperAdmin(user);
export const isViewer = (user: { role?: string }) => isDemo(user);
