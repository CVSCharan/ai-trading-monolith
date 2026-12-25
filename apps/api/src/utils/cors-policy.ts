export interface CorsPolicyConfig {
  frontendUrl: string;
  betterAuthUrl: string;
  nodeEnv: 'development' | 'production' | 'test';
  extraOrigins?: string;
}

const DEV_LOCAL_ORIGINS = ['http://localhost:5173', 'http://localhost:4173'];
const VERCEL_PROJECT_PREVIEW_RE = /^https:\/\/ai-trading-[a-z0-9-]+-cvs-charans-projects\.vercel\.app$/;
const VERCEL_PROJECT_PRIMARY = 'https://ai-trading.vercel.app';

function normalizeExactOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function buildExactOriginAllowlist(cfg: CorsPolicyConfig): Set<string> {
  const allowed = new Set<string>();
  const primaryFrontend = normalizeExactOrigin(cfg.frontendUrl);
  if (primaryFrontend) allowed.add(primaryFrontend);

  const primaryAuth = normalizeExactOrigin(cfg.betterAuthUrl);
  if (primaryAuth) allowed.add(primaryAuth);

  allowed.add(VERCEL_PROJECT_PRIMARY);

  if (cfg.nodeEnv !== 'production') {
    for (const devOrigin of DEV_LOCAL_ORIGINS) {
      allowed.add(devOrigin);
    }
  }

  if (cfg.extraOrigins) {
    for (const part of cfg.extraOrigins.split(',')) {
      const normalized = normalizeExactOrigin(part);
      if (normalized) allowed.add(normalized);
    }
  }

  return allowed;
}

/**
 * Fail-closed origin check shared by API CORS and Better Auth.
 * Rejects literal "null", malformed URLs, credentialed URLs, non-HTTPS origins in production,
 * and arbitrary *.vercel.app subdomains outside this project's team previews.
 */
export function isOriginAllowed(origin: string | null | undefined, cfg: CorsPolicyConfig): boolean {
  // Non-browser / same-origin requests without Origin header are allowed; literal "null" is rejected.
  if (origin === undefined || origin === null || origin === '') return true;
  if (origin === 'null') return false;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  if (parsed.username || parsed.password) return false;
  if (parsed.origin !== origin) return false;
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (cfg.nodeEnv === 'production' && parsed.protocol !== 'https:') return false;

  const exactAllowlist = buildExactOriginAllowlist(cfg);
  if (exactAllowlist.has(parsed.origin)) return true;

  if (VERCEL_PROJECT_PREVIEW_RE.test(parsed.origin)) return true;

  return false;
}

export function getBetterAuthTrustedOrigins(cfg: CorsPolicyConfig): string[] {
  return Array.from(buildExactOriginAllowlist(cfg));
}
