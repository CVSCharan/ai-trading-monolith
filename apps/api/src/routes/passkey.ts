// ============================================
// WebAuthn / Passkey Routes (Face ID, Touch ID, Windows Hello, Security Keys)
// Uses @simplewebauthn/server + Better Auth session & passkey tables
// ============================================

import { Elysia, t } from 'elysia';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from '@simplewebauthn/server';
import { and, asc, desc, eq } from 'drizzle-orm';
import { makeSignature } from 'better-auth/crypto';
import { auth, MAX_ACTIVE_SESSIONS } from '../auth';
import { config } from '../config';
import { db } from '../db';
import { passkey, session, user, verification } from '../db/better-auth-schema';
import { authPlugin, requireAuth, requireRole } from '../middleware/auth-middleware';
import { createRateLimitPlugin } from '../middleware/rate-limit-middleware';
import { logAuditEvent } from '../middleware/audit-middleware';

const RP_NAME = 'AI Trader Quant Terminal';
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

function getRpConfig(request?: Request) {
  const frontendUrl = new URL(config.frontendUrl);
  const authUrl = new URL(config.betterAuthUrl);
  const origins = new Set<string>([
    frontendUrl.origin,
    authUrl.origin,
    'http://localhost:5173',
    'http://localhost:4173',
  ]);
  const reqOrigin = request?.headers.get('origin');
  if (reqOrigin) {
    try {
      const parsed = new URL(reqOrigin);
      if (parsed.hostname === frontendUrl.hostname || parsed.hostname === 'localhost') {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignore malformed Origin header
    }
  }
  return {
    rpID: frontendUrl.hostname,
    expectedOrigin: Array.from(origins),
  };
}

function isMobileUserAgent(ua: string | null): boolean {
  if (!ua) return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
}

function inferDefaultPasskeyName(ua: string | null): string {
  if (!ua) return 'Passkey Device';
  if (/iPhone|iPad/i.test(ua)) return 'iPhone / iPad Face ID';
  if (/Android/i.test(ua)) return 'Android Biometrics';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac Touch ID';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  return 'Passkey Device';
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> {
  const buf = Buffer.from(str, 'base64url');
  const out = new Uint8Array(new ArrayBuffer(buf.length));
  out.set(buf);
  return out;
}

export const passkeyRoutes = new Elysia({ prefix: '/api/auth/passkey' })
  .use(authPlugin)
  .use(createRateLimitPlugin({ name: 'passkey-auth', maxRequests: 30, windowMs: 60_000 }))

  // ── List user's registered passkeys ────────────────────────────────────────
  .get('/list', async ({ userId, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };
    const rows = await db
      .select({
        id: passkey.id,
        name: passkey.name,
        deviceType: passkey.deviceType,
        backedUp: passkey.backedUp,
        transports: passkey.transports,
        createdAt: passkey.createdAt,
      })
      .from(passkey)
      .where(eq(passkey.userId, userId))
      .orderBy(desc(passkey.createdAt));
    return { items: rows };
  })

  // ── Generate Registration Options (SUPER_ADMIN only; device-aware) ─────────
  .post(
    '/register/options',
    async ({ body, userId, userRole, sessionUser, request, set }) => {
      if (!requireAuth(userId, set)) return { error: 'Unauthorized' };
      if (!requireRole(userRole, 'SUPER_ADMIN', set)) {
        return { error: 'DEMO accounts cannot register passkeys' };
      }

      const ua = request.headers.get('user-agent');
      const mobile = isMobileUserAgent(ua);
      const mode = body?.mode ?? (mobile ? 'platform' : 'auto');
      const { rpID } = getRpConfig(request);

      const existing = await db
        .select({
          credentialId: passkey.credentialId,
          transports: passkey.transports,
        })
        .from(passkey)
        .where(eq(passkey.userId, userId));

      const userVerification: 'required' | 'preferred' = mobile || mode === 'platform' ? 'required' : 'preferred';

      const options = await generateRegistrationOptions({
        rpName: RP_NAME,
        rpID,
        userName: sessionUser?.email ?? userId,
        userDisplayName: sessionUser?.name || sessionUser?.email || 'Operator',
        userID: new TextEncoder().encode(userId),
        attestationType: 'none',
        excludeCredentials: existing.map((c) => ({
          id: c.credentialId,
          transports: c.transports
            ? (c.transports.split(',').filter(Boolean) as AuthenticatorTransport[])
            : undefined,
        })),
        authenticatorSelection: {
          residentKey: 'required',
          requireResidentKey: true,
          userVerification,
          ...(mode === 'platform' || mobile
            ? { authenticatorAttachment: 'platform' as const }
            : mode === 'cross-platform'
              ? { authenticatorAttachment: 'cross-platform' as const }
              : {}),
        },
      });

      const challengeToken = crypto.randomUUID();
      const identifier = `passkey_reg:${userId}:${challengeToken}`;
      await db.insert(verification).values({
        id: crypto.randomUUID(),
        identifier,
        value: JSON.stringify({
          challenge: options.challenge,
          userVerification,
          rpID,
        }),
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
      });

      return { options, challengeToken };
    },
    {
      body: t.Optional(
        t.Object({
          mode: t.Optional(t.Union([t.Literal('platform'), t.Literal('cross-platform'), t.Literal('auto')])),
        }),
      ),
    },
  )

  // ── Verify & Store Passkey Registration ────────────────────────────────────
  .post(
    '/register/verify',
    async ({ body, userId, userRole, request, set }) => {
      if (!requireAuth(userId, set)) return { error: 'Unauthorized' };
      if (!requireRole(userRole, 'SUPER_ADMIN', set)) {
        return { error: 'DEMO accounts cannot register passkeys' };
      }

      const identifier = `passkey_reg:${userId}:${body.challengeToken}`;
      const [challengeRow] = await db
        .select()
        .from(verification)
        .where(eq(verification.identifier, identifier))
        .limit(1);

      if (!challengeRow || challengeRow.expiresAt < new Date()) {
        if (challengeRow) await db.delete(verification).where(eq(verification.id, challengeRow.id));
        set.status = 400;
        return { error: 'Passkey registration challenge expired or invalid' };
      }

      await db.delete(verification).where(eq(verification.id, challengeRow.id));

      const stored = JSON.parse(challengeRow.value) as {
        challenge: string;
        userVerification: 'required' | 'preferred';
        rpID: string;
      };
      const { expectedOrigin } = getRpConfig(request);

      let verifiedResult;
      try {
        verifiedResult = await verifyRegistrationResponse({
          response: body.credential as unknown as RegistrationResponseJSON,
          expectedChallenge: stored.challenge,
          expectedOrigin,
          expectedRPID: stored.rpID,
          requireUserVerification: stored.userVerification === 'required',
        });
      } catch (err) {
        set.status = 400;
        return { error: err instanceof Error ? err.message : 'Passkey verification failed' };
      }

      if (!verifiedResult.verified || !verifiedResult.registrationInfo) {
        set.status = 400;
        return { error: 'Passkey registration could not be verified' };
      }

      const { credential, credentialDeviceType, credentialBackedUp } = verifiedResult.registrationInfo;
      const ua = request.headers.get('user-agent');
      const deviceName = body.name?.trim() || inferDefaultPasskeyName(ua);
      const transports = Array.isArray(credential.transports) ? credential.transports.join(',') : '';

      const id = crypto.randomUUID();
      await db.insert(passkey).values({
        id,
        name: deviceName,
        publicKey: toBase64Url(credential.publicKey),
        userId,
        credentialId: credential.id,
        counter: credential.counter,
        deviceType: credentialDeviceType,
        backedUp: credentialBackedUp,
        transports,
      });

      await logAuditEvent({
        userId,
        action: 'PASSKEY_REGISTERED',
        entityType: 'passkey',
        entityId: id,
        details: {
          name: deviceName,
          deviceType: credentialDeviceType,
          backedUp: credentialBackedUp,
        },
      });

      return { ok: true, id, name: deviceName, deviceType: credentialDeviceType, backedUp: credentialBackedUp };
    },
    {
      body: t.Object({
        challengeToken: t.String({ minLength: 1 }),
        name: t.Optional(t.String()),
        credential: t.Record(t.String(), t.Any()),
      }),
    },
  )

  // ── Rename a Passkey ───────────────────────────────────────────────────────
  .patch(
    '/:id',
    async ({ params, body, userId, userRole, set }) => {
      if (!requireAuth(userId, set)) return { error: 'Unauthorized' };
      if (!requireRole(userRole, 'SUPER_ADMIN', set)) return { error: 'Forbidden' };

      const [updated] = await db
        .update(passkey)
        .set({ name: body.name.trim().slice(0, 100) })
        .where(and(eq(passkey.id, params.id), eq(passkey.userId, userId)))
        .returning({ id: passkey.id, name: passkey.name });

      if (!updated) {
        set.status = 404;
        return { error: 'Passkey not found' };
      }
      return { ok: true, item: updated };
    },
    {
      body: t.Object({ name: t.String({ minLength: 1, maxLength: 100 }) }),
    },
  )

  // ── Delete / Revoke a Passkey ──────────────────────────────────────────────
  .delete('/:id', async ({ params, userId, userRole, set }) => {
    if (!requireAuth(userId, set)) return { error: 'Unauthorized' };
    if (!requireRole(userRole, 'SUPER_ADMIN', set)) return { error: 'Forbidden' };

    const [deleted] = await db
      .delete(passkey)
      .where(and(eq(passkey.id, params.id), eq(passkey.userId, userId)))
      .returning({ id: passkey.id, name: passkey.name });

    if (!deleted) {
      set.status = 404;
      return { error: 'Passkey not found' };
    }

    await logAuditEvent({
      userId,
      action: 'PASSKEY_DELETED',
      entityType: 'passkey',
      entityId: deleted.id,
      details: { name: deleted.name },
    });
    return { ok: true };
  })

  // ── Generate Authentication Options (Discoverable or Email-Targeted) ─────
  .post(
    '/authenticate/options',
    async ({ request, body }) => {
      const { rpID } = getRpConfig(request);
      const ua = request.headers.get('user-agent');
      const userVerification: 'required' | 'preferred' = isMobileUserAgent(ua) ? 'required' : 'preferred';

      const email = body?.email?.trim().toLowerCase();
      let allowCredentials: Array<{ id: string; transports?: AuthenticatorTransport[] }> = [];
      let hasPasskey = false;
      let userExists = false;

      if (email) {
        const [targetUser] = await db
          .select({ id: user.id })
          .from(user)
          .where(eq(user.email, email))
          .limit(1);

        if (targetUser) {
          userExists = true;
          const userPasskeys = await db
            .select({
              credentialId: passkey.credentialId,
              transports: passkey.transports,
            })
            .from(passkey)
            .where(eq(passkey.userId, targetUser.id));

          if (userPasskeys.length > 0) {
            hasPasskey = true;
            allowCredentials = userPasskeys.map((p) => ({
              id: p.credentialId,
              transports: p.transports
                ? (p.transports.split(',').filter(Boolean) as AuthenticatorTransport[])
                : undefined,
            }));
          }
        }
      }

      const options = await generateAuthenticationOptions({
        rpID,
        allowCredentials,
        userVerification,
      });

      const challengeToken = crypto.randomUUID();
      await db.insert(verification).values({
        id: crypto.randomUUID(),
        identifier: `passkey_auth:${challengeToken}`,
        value: JSON.stringify({
          challenge: options.challenge,
          userVerification,
          rpID,
        }),
        expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
      });

      return { options, challengeToken, hasPasskey, userExists };
    },
    {
      body: t.Optional(
        t.Object({
          email: t.Optional(t.String()),
        }),
      ),
    },
  )

  // ── Verify Passkey Assertion & Issue Better Auth Session Cookie ────────────
  .post(
    '/authenticate/verify',
    async ({ body, request, set }) => {
      const identifier = `passkey_auth:${body.challengeToken}`;
      const [challengeRow] = await db
        .select()
        .from(verification)
        .where(eq(verification.identifier, identifier))
        .limit(1);

      if (!challengeRow || challengeRow.expiresAt < new Date()) {
        if (challengeRow) await db.delete(verification).where(eq(verification.id, challengeRow.id));
        set.status = 400;
        return { error: 'Passkey sign-in challenge expired or invalid' };
      }

      await db.delete(verification).where(eq(verification.id, challengeRow.id));

      const stored = JSON.parse(challengeRow.value) as {
        challenge: string;
        userVerification: 'required' | 'preferred';
        rpID: string;
      };
      const credential = body.credential as unknown as AuthenticationResponseJSON;
      const [storedPasskey] = await db
        .select()
        .from(passkey)
        .where(eq(passkey.credentialId, credential.id))
        .limit(1);

      if (!storedPasskey) {
        set.status = 401;
        return { error: 'No matching passkey found on this server' };
      }

      const [accountUser] = await db
        .select()
        .from(user)
        .where(eq(user.id, storedPasskey.userId))
        .limit(1);

      if (!accountUser) {
        set.status = 401;
        return { error: 'Account not found' };
      }

      const { expectedOrigin } = getRpConfig(request);
      let verificationResult;
      try {
        verificationResult = await verifyAuthenticationResponse({
          response: credential,
          expectedChallenge: stored.challenge,
          expectedOrigin,
          expectedRPID: stored.rpID,
          requireUserVerification: stored.userVerification === 'required',
          credential: {
            id: storedPasskey.credentialId,
            publicKey: fromBase64Url(storedPasskey.publicKey),
            counter: storedPasskey.counter,
            transports: storedPasskey.transports
              ? (storedPasskey.transports.split(',').filter(Boolean) as AuthenticatorTransport[])
              : undefined,
          },
        });
      } catch (err) {
        set.status = 401;
        return { error: err instanceof Error ? err.message : 'Passkey assertion failed' };
      }

      if (!verificationResult.verified) {
        set.status = 401;
        return { error: 'Passkey signature verification failed' };
      }

      await db
        .update(passkey)
        .set({ counter: verificationResult.authenticationInfo.newCounter })
        .where(eq(passkey.id, storedPasskey.id));

      // Create authentic Better Auth session & sign cookie
      const ctx = await auth.$context;
      const createdSession = await ctx.internalAdapter.createSession(accountUser.id);

      // Enforce MAX_ACTIVE_SESSIONS eviction
      const activeSessions = await db
        .select({ id: session.id })
        .from(session)
        .where(eq(session.userId, accountUser.id))
        .orderBy(asc(session.createdAt));

      if (activeSessions.length > MAX_ACTIVE_SESSIONS) {
        const toEvict = activeSessions.slice(0, activeSessions.length - MAX_ACTIVE_SESSIONS);
        for (const old of toEvict) {
          await db.delete(session).where(eq(session.id, old.id));
        }
      }

      const signature = await makeSignature(createdSession.token, config.betterAuthSecret);
      const signedToken = `${createdSession.token}.${signature}`;
      const cookieAttrs = ctx.authCookies.sessionToken.attributes;
      const maxAge = cookieAttrs.maxAge ?? 60 * 60 * 24 * 7;
      const parts = [
        `${ctx.authCookies.sessionToken.name}=${encodeURIComponent(signedToken)}`,
        `Path=${cookieAttrs.path ?? '/'}`,
        `Max-Age=${maxAge}`,
        `SameSite=${cookieAttrs.sameSite === 'none' ? 'None' : cookieAttrs.sameSite === 'strict' ? 'Strict' : 'Lax'}`,
        'HttpOnly',
      ];
      if (cookieAttrs.secure) parts.push('Secure');

      set.headers['Set-Cookie'] = parts.join('; ');

      await logAuditEvent({
        userId: accountUser.id,
        action: 'PASSKEY_SIGN_IN',
        entityType: 'passkey',
        entityId: storedPasskey.id,
        details: { passkeyName: storedPasskey.name },
      });

      return {
        ok: true,
        user: { id: accountUser.id, email: accountUser.email, name: accountUser.name },
      };
    },
    {
      body: t.Object({
        challengeToken: t.String({ minLength: 1 }),
        credential: t.Record(t.String(), t.Any()),
      }),
    },
  );
