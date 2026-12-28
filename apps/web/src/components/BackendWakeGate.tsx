import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, RefreshCw, ShieldCheck, Sparkles, Terminal } from 'lucide-react';
import { resolveApiUrl } from '../lib/api';
import { Button } from './ui/button';

interface WakeTip {
  badge: string;
  title: string;
  body: string;
}

const WAKE_TIPS: WakeTip[] = [
  {
    badge: 'Safety First',
    title: 'Paper Default Mode',
    body: 'Every session starts in Paper mode. Live broker orders stay locked behind TOTP 2FA and explicit risk limits.',
  },
  {
    badge: 'Market Pulse',
    title: 'AI News Triage',
    body: 'Market Pulse filters NSE/RSS feeds into Bullish, Bearish, and Neutral signals tailored to your pinned watchlist.',
  },
  {
    badge: '9/21 EMA Core',
    title: '7 Pre-Trade Risk Gates',
    body: 'Signals are checked for daily loss caps, position sizing, cooldowns, and market hours before any order is routed.',
  },
  {
    badge: 'Resilience',
    title: 'Static-IP Engine Active',
    body: 'The trading engine runs 24/7 on a dedicated static-IP host while the API server wakes on demand.',
  },
];

const HEALTH_POLL_MS = 2500;
const SHOW_UI_DELAY_MS = 900;

/**
 * R25-01: Validates HTTP status, JSON content type, and health payload schema
 * so HTTP 200 HTML suspension/proxy pages are never treated as healthy.
 */
export async function isHealthyHealthResponse(res: Response): Promise<boolean> {
  if (!res.ok) return false;
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return false;
  }
  try {
    const body = (await res.json()) as { status?: unknown; db?: unknown } | null;
    return Boolean(body && body.status === 'ok' && body.db === 'connected');
  } catch {
    return false;
  }
}

/**
 * Preflights GET /health when a remote VITE_API_URL is configured.
 * Renders children immediately when warm (<900ms), or shows a helpful
 * wake-up screen with rotating tips during free-tier cold starts.
 */
export function BackendWakeGate({ children }: { children: React.ReactNode }) {
  const hasRemoteApi = Boolean(import.meta.env.VITE_API_URL?.trim());
  const [ready, setReady] = useState(!hasRemoteApi);
  const [showWakeUi, setShowWakeUi] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [tipIndex, setTipIndex] = useState(0);
  const [checking, setChecking] = useState(false);
  const mountedRef = useRef(true);

  const checkHealth = useCallback(async (): Promise<boolean> => {
    setChecking(true);
    try {
      const res = await fetch(resolveApiUrl('/health'), {
        method: 'GET',
        cache: 'no-store',
        signal: AbortSignal.timeout(4500),
      });
      if (await isHealthyHealthResponse(res)) {
        if (mountedRef.current) setReady(true);
        return true;
      }
    } catch {
      // Cold start / network waking up — retry on next tick
    } finally {
      if (mountedRef.current) setChecking(false);
    }
    return false;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    if (!hasRemoteApi || ready) return;

    let cancelled = false;
    const uiTimer = setTimeout(() => {
      if (!cancelled) setShowWakeUi(true);
    }, SHOW_UI_DELAY_MS);

    const secTimer = setInterval(() => {
      if (!cancelled) setElapsedSec((s) => s + 1);
    }, 1000);

    const tipTimer = setInterval(() => {
      if (!cancelled) setTipIndex((i) => (i + 1) % WAKE_TIPS.length);
    }, 5500);

    let pollTimer: ReturnType<typeof setTimeout> | null = null;

    async function loop() {
      const ok = await checkHealth();
      if (ok || cancelled) return;
      pollTimer = setTimeout(() => void loop(), HEALTH_POLL_MS);
    }

    void loop();

    return () => {
      cancelled = true;
      mountedRef.current = false;
      clearTimeout(uiTimer);
      clearInterval(secTimer);
      clearInterval(tipTimer);
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [hasRemoteApi, ready, checkHealth]);

  if (ready) {
    return <>{children}</>;
  }

  if (!showWakeUi) {
    return <div className="min-h-screen bg-[#070b14]" aria-busy="true" />;
  }

  const tip = WAKE_TIPS[tipIndex] ?? WAKE_TIPS[0];

  return (
    <div
      className="min-h-screen bg-[#070b14] text-slate-100 flex items-center justify-center p-6"
      role="status"
      aria-live="polite"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-800/90 bg-slate-950/90 p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <Terminal className="h-4 w-4 text-emerald-400" />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-white tracking-wide">AI TRADER TERMINAL</h1>
              <p className="text-[11px] text-slate-400 font-mono">Waking API server…</p>
            </div>
          </div>
          <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-emerald-400">
            {elapsedSec}s
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
              Checking backend &amp; database readiness
            </span>
            <span className="font-mono text-[11px] text-slate-500">~30–45s cold start</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900 border border-slate-800">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-sky-400 transition-all duration-700"
              style={{ width: `${Math.min(92, Math.max(15, elapsedSec * 2.2))}%` }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-4 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-400">
            <Sparkles className="h-3.5 w-3.5" />
            <span>{tip.badge}</span>
          </div>
          <p className="text-sm font-medium text-white">{tip.title}</p>
          <p className="text-xs text-slate-400 leading-relaxed">{tip.body}</p>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500/80" />
            Auto-proceeds as soon as API responds
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() => void checkHealth()}
            disabled={checking}
          >
            <RefreshCw className={`h-3 w-3 ${checking ? 'animate-spin' : ''}`} />
            Retry now
          </Button>
        </div>
      </div>
    </div>
  );
}
