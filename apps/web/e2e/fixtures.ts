// ============================================
// Authenticated Playwright fixtures (Item 4)
// Logs in once via the real API and reuses the session cookie for every
// authenticated spec. Requires the dev stack (docker-compose.dev.yml or
// `bun run dev`) with a seeded database (`bun run db:seed`).
// ============================================

import { expect, test as base } from '@playwright/test';

const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:3000';
const DEMO_EMAIL = process.env['DEMO_EMAIL'] ?? 'demo@aitrader.in';
const DEMO_PASSWORD = process.env['DEMO_PASSWORD'] ?? 'Demo@2025';

/** True when the API is reachable; authenticated specs skip instead of hanging when it is not. */
export async function apiReachable(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/health`, { signal: AbortSignal.timeout(3_000) });
    return res.ok;
  } catch {
    return false;
  }
}

let cachedCookie: string | null = null;

/** Sign in once through the API and reuse the raw Cookie header value across specs. */
export async function loginCookie(): Promise<string> {
  if (cachedCookie) return cachedCookie;
  const res = await fetch(`${API_URL}/api/auth/sign-in/email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify({ email: DEMO_EMAIL, password: DEMO_PASSWORD }),
  });
  if (!res.ok) throw new Error(`Demo login failed: HTTP ${res.status} ${await res.text()}`);
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) throw new Error('Login response had no set-cookie header');
  cachedCookie = setCookie
    .split(/,(?=[^;]+?=)/) // multiple cookies may be joined
    .map((c) => c.split(';')[0]!.trim())
    .join('; ');
  return cachedCookie;
}

export const test = base.extend<{ authedPage: import('@playwright/test').Page }>({
  authedPage: async ({ page, context, baseURL }, use) => {
    const cookieHeader = await loginCookie();
    const url = new URL(baseURL ?? 'http://localhost:5173');
    const cookies = cookieHeader.split('; ').map((pair) => {
      const [name, ...rest] = pair.split('=');
      return {
        name: name!,
        value: rest.join('='),
        domain: url.hostname,
        path: '/',
        httpOnly: true,
        secure: false,
        sameSite: 'Lax' as const,
      };
    });
    await context.addCookies(cookies);
    await use(page);
  },
});

export { expect };
