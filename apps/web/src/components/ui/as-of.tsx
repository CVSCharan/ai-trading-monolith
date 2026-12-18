import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

/**
 * AsOf — shows how recently a data source was updated, so users can tell
 * fresh from stale data. Re-renders only when the displayed label changes
 * (not every second), and honours `prefers-reduced-motion`.
 *
 * The label granularity is seconds/minutes/hours, so a 500ms interval is
 * plenty: it catches every visible label change without a per-frame
 * requestAnimationFrame loop.
 */
const TICK_MS = 500;

export function AsOf({
  timestamp,
  className,
  fallback = '—',
}: {
  timestamp?: string | number | Date | null;
  className?: string;
  fallback?: string;
}) {
  const [label, setLabel] = useState<string | null>(null);
  const labelRef = useRef<string | null>(null);

  useEffect(() => {
    const render = () => {
      const next = formatAge(timestamp);
      if (next !== labelRef.current) {
        labelRef.current = next;
        setLabel(next);
      }
    };

    if (timestamp === undefined || timestamp === null) {
      render(); // render once for the fallback, then stop
      labelRef.current = formatAge(timestamp);
      return;
    }

    render();
    const timer = setInterval(render, TICK_MS);
    return () => clearInterval(timer);
  }, [timestamp]);

  return (
    <span
      className={cn('text-[11px] font-normal text-slate-500 tabular-nums', className)}
      title={timestamp ? new Date(timestamp).toLocaleString('en-IN') : 'No timestamp'}
    >
      {label ?? (timestamp === undefined || timestamp === null ? fallback : 'just now')}
    </span>
  );
}

function formatAge(timestamp?: string | number | Date | null): string | null {
  if (timestamp === undefined || timestamp === null) return null;
  const t = new Date(timestamp).getTime();
  if (Number.isNaN(t)) return null;
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ago`;
}

/**
 * LiveDot — a small status pulse. Pulses only when enabled and motion is allowed.
 */
export function LiveDot({
  tone = 'success',
  pulse = false,
  className,
}: {
  tone?: 'success' | 'info' | 'warning' | 'danger';
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block h-1.5 w-1.5 shrink-0 rounded-full',
        tone === 'success' && 'bg-emerald-400',
        tone === 'info' && 'bg-sky-400',
        tone === 'warning' && 'bg-amber-400',
        tone === 'danger' && 'bg-rose-500',
        pulse && 'animate-pulse motion-reduce:animate-none',
        className,
      )}
    />
  );
}

/**
 * useLastUpdated — returns a stable Date for the most recent successful data
 * load so `AsOf` can display it without passing raw query internals around.
 */
export function useLastUpdated(lastFetchAt?: number): Date | null {
  return lastFetchAt ? new Date(lastFetchAt) : null;
}
