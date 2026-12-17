import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import { useEngineCircuitBreaker } from '../hooks/useEngineCircuitBreaker';

export function EngineCircuitBreakerBanner() {
  const { isOffline, isDegraded, ageSeconds, hostId, circuitBreakerActive } = useEngineCircuitBreaker();

  if (!isOffline && !isDegraded) {
    return null;
  }

  if (isOffline || circuitBreakerActive) {
    return (
      <div className="bg-rose-500/15 border-b border-rose-500/40 px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-3 shadow-md animate-in fade-in slide-in-from-top-1 duration-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-500/20 text-rose-400">
            <ShieldAlert className="h-4 w-4 animate-pulse text-rose-300" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-bold tracking-wider uppercase text-rose-300 text-[11px]">
                Engine Disconnected — Circuit Breaker Active
              </span>
              <span className="rounded bg-rose-500/30 px-1.5 py-0.2 text-[10px] font-mono text-rose-200">
                {ageSeconds >= 9000 ? 'No heartbeat' : `Lag: ${ageSeconds}s`}
              </span>
            </div>
            <p className="text-[11px] text-rose-300/80 truncate">
              Order submission and strategy execution are suspended to prevent desync. Auto-reconnecting...
            </p>
          </div>
        </div>

        {hostId && (
          <span className="hidden md:inline-block font-mono text-[10px] text-rose-400/60 shrink-0">
            Target Host: {hostId}
          </span>
        )}
      </div>
    );
  }

  // Degraded state (heartbeat lagging past the watchdog degraded threshold)
  return (
    <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 py-1.5 text-xs text-amber-200 flex items-center justify-between gap-3 shadow-sm">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
        <span className="text-[11px]">
          Trading Engine Heartbeat Delayed ({ageSeconds}s). Monitoring broker connectivity...
        </span>
      </div>
      <RefreshCw className="h-3 w-3 animate-spin text-amber-400/60" />
    </div>
  );
}
