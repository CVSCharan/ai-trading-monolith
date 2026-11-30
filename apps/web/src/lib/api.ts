import { getOrCreateDeviceId } from './device';

const AUTH_PUBLIC_PATHS = ['/api/auth/sign-in', '/api/auth/forgot-password', '/api/auth/reset-password', '/api/auth/session'];
const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

/** Fetch JSON responses without turning HTTP or malformed responses into empty data. */
export async function fetchJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  let target = input;
  if (typeof input === 'string' && API_BASE && (input.startsWith('/api') || input.startsWith('/health'))) {
    target = `${API_BASE}${input}`;
  }

  const headers = new Headers(init?.headers);
  if (typeof window !== 'undefined' && !headers.has('X-Device-Id')) {
    headers.set('X-Device-Id', getOrCreateDeviceId());
  }
  const response = await fetch(target, { ...init, headers });
  const body: unknown = await response.json().catch(() => null);

  if (response.status === 401 && typeof window !== 'undefined') {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url;
    if (!AUTH_PUBLIC_PATHS.some((p) => urlStr.includes(p))) {
      window.dispatchEvent(new CustomEvent('auth:expired'));
    }
  }

  if (!response.ok) {
    const payload = body as { error?: unknown; message?: unknown } | null;
    const message =
      typeof payload?.error === 'string'
        ? payload.error
        : typeof payload?.message === 'string'
          ? payload.message
          : `Request failed (${response.status})`;
    throw new Error(message);
  }

  if (body === null) {
    throw new Error('The server returned an invalid JSON response.');
  }

  return body as T;
}
