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

### A. Identifier-First Login Flow (Google / Apple / Upstox Standard)
1. **Step 1: Email / Identifier Only (`LoginPage.tsx`)**
   - User arrives at `/login` and sees only the **Email** input (`autoFocus`, `autoComplete="username webauthn"`).
   - **Conditional UI Autofill:** If the browser or password manager has a saved passkey for this RP ID, it surfaces directly in the browser's native autofill dropdown. Clicking it signs in immediately with zero typing.
   - User enters their work email and submits (`Continue` or presses Enter).
2. **On Submit Email:**
   - The client invokes `POST /api/auth/passkey/authenticate/options` with `{ email }`.
   - The backend looks up whether the account has registered passkeys (`hasPasskey: boolean`) and populates `allowCredentials` with the user's credential IDs.
   - **If user has a passkey & device supports WebAuthn:**
     - The terminal immediately triggers platform biometric authentication (`navigator.credentials.get()`).
     - Face ID / Touch ID / Windows Hello prompts right away.
     - Upon confirmation, the backend verifies the cryptographic signature, issues the signed session cookie, and redirects to `/`.
     - If the user cancels or dismisses the biometric prompt, the app smoothly transitions to Step 2 without blocking.
   - **If user has no passkey:**
     - Transitions directly to Step 2 (Password).
3. **Step 2: Password Entry with Fallback Biometric Option**
   - Displays an account badge with the entered email and a **"Change"** button to revert back.
   - Password input with `autoComplete="current-password"`, `autoFocus`, and show/hide toggle.
   - If the account has passkeys, a secondary button **"Use Face ID / Passkey instead"** allows re-triggering biometric authentication at any time.
4. **First-Time Password Login -> Post-Login Enrollment Prompt:**
   - When a `SUPER_ADMIN` signs in via password, the device supports platform biometrics, and `0` passkeys are registered, an **"Enable Face ID / Passkey?"** enrollment sheet appears before entering `/`.
5. **Passkey Device Manager (`/settings/security`):**
   - `SUPER_ADMIN` users can view registered passkeys (`Cloud Synced`, `deviceType`, created date), rename devices, add new passkeys with optional labels, and revoke keys.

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
