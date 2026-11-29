# Authentication, Passkeys (WebAuthn), Sessions & Device Strategy

> **Status:** Authoritative Security & Auth Reference (`ai-trading-monolith`)  
> **Scope:** Better Auth, WebAuthn Passkeys (`@simplewebauthn/server`), TOTP 2FA, Session Lifetimes, and Device Recognition.

---

## 1. Authentication Stack

| Layer | Implementation | Location |
|---|---|---|
| **Session & Email/Password** | Better Auth (`v1.7.x`) + Drizzle PG adapter | `apps/api/src/auth.ts` |
| **WebAuthn / Passkeys** | `@simplewebauthn/server` (`v14.x`) + native browser WebAuthn APIs | `apps/api/src/routes/passkey.ts`, `apps/web/src/lib/passkey.ts` |
| **Operator 2FA (Live Trading)** | RFC 6238 TOTP (`otplib`) encrypted with AES-256-GCM | `apps/api/src/routes/auth-extra.ts` |
| **Role-Based Access Control** | `SUPER_ADMIN` (full control) vs `DEMO` (read-only sandbox) | `apps/api/src/middleware/auth-middleware.ts`, `apps/web/src/components/AuthGuard.tsx` |

---

## 2. Device-Aware WebAuthn Passkeys (Face ID, Touch ID, Windows Hello)

### A. Hybrid Flow (Upstox / Broker Standard)
1. **First-Time Password Login -> Post-Login Enrollment Prompt:**
   - User signs in via Email + Password on `/login` (`LoginPage.tsx`).
   - If the user is `SUPER_ADMIN` (never `DEMO`), the device supports platform biometrics (`PublicKeyCredential.getClientCapabilities()`), `0` passkeys are registered, and the user has not dismissed the prompt, an **"Enable Face ID / Passkey?"** prompt appears immediately before entering `/`.
2. **Returning User Sign-In:**
   - **Explicit Button:** *"Sign in with {methodLabel}"* uses discoverable credentials (`allowCredentials: []`) so no email typing is required.
   - **Conditional UI Autofill:** The email input uses `autoComplete="username webauthn"` to surface saved passkeys directly in the browser autofill bar.
3. **Passkey Device Manager (`/settings/security`):**
   - `SUPER_ADMIN` users can view registered passkeys (`Cloud Synced`, `deviceType`, created date), add new passkeys with optional labels, and revoke devices.

### B. Mobile vs. Desktop Selection Rules
| Client Platform | Registration Mode | `authenticatorAttachment` | `userVerification` |
|---|---|---|---|
| **Mobile (iOS / Android)** | Platform biometrics (Face ID / Touch ID / Fingerprint) | `'platform'` | `'required'` |
| **Desktop (Post-Login Prompt)** | Platform biometrics (Touch ID / Windows Hello) | `'platform'` | `'required'` |
| **Desktop (`/settings/security`)** | Auto (Touch ID / Windows Hello, phone QR `hybrid`, or USB security key) | Omitted (`auto`) | `'preferred'` |

### C. WebAuthn Security Invariants
- **Secure Context:** Requires `https://` in production (`http://localhost` for local dev).
- **RP ID Integrity:** `rpID` is configured server-side from `FRONTEND_URL` hostname and read from server options on the client (`publicKey.rp.id` / `publicKey.rpId`) — never derived from `window.location.hostname`.
- **Challenge Storage:** Single-use, 5-minute TTL challenges stored in PostgreSQL `verification` table.
- **Orphaned Credential Cleanup:** Failed server verification invokes `PublicKeyCredential.signalUnknownCredential` (feature-detected).
- **Audit Trail:** `PASSKEY_REGISTERED`, `PASSKEY_DELETED`, and `PASSKEY_SIGN_IN` are recorded in `audit_logs`.

---

## 3. Session & Token Lifetimes

### Current Web Terminal Policy (`apps/api/src/auth.ts`)
- **Cookie Mechanism:** Stateful `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie (`better-auth.session_token`), signed via `better-auth/crypto` (`makeSignature`).
- **Session Expiry (`expiresIn`):** `7 days` rolling expiry.
- **Activity Refresh (`updateAge`):** `1 hour` sliding extension.
- **Concurrency Limit (`MAX_ACTIVE_SESSIONS`):** `3` active sessions per user (4th sign-in evicts the oldest session).
- **Session Management:** Users inspect active sessions (`GET /api/auth/sessions`) and revoke individual devices (`DELETE /api/auth/sessions/:id`) or all sessions (`POST /api/auth/logout-all`) from **Profile & Devices** (`/profile`).

### Recommended Production Enhancements (Next Hardening)
1. **Persistent `deviceId` + FCM Push Registry:**
   - Generate an opaque client UUID (`X-Device-Id`) stored in `localStorage` / Keychain and register `(userId, deviceId, deviceName, platform, fcmToken)` in a `user_devices` table so `GET /api/auth/sessions` shows named devices and revocation invalidates push tokens.
2. **Tighter FinTech Idle Timeout:**
   - Add a 30–60 minute idle timeout for `SUPER_ADMIN` sessions while retaining step-up TOTP/Passkey verification before enabling live trading.
3. **Mobile / Native API Clients (if added later):**
   - Use **5–15 minute** stateless JWT Access Tokens + **7–30 day** hashed, rotating opaque Refresh Tokens bound to `(userId, deviceId)` with reuse detection.
