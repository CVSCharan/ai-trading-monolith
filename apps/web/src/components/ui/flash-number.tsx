import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

export type FlashDirection = 'up' | 'down' | null;

/** Pure helper so unit tests can verify directional flash logic without DOM. */
export function getFlashDirection(prev: number | null, next: number | null): FlashDirection {
  if (prev === null || next === null) return null;
  if (!Number.isFinite(prev) || !Number.isFinite(next)) return null;
  if (next > prev) return 'up';
  if (next < prev) return 'down';
  return null;
}

interface FlashNumberProps {
  value: number | null | undefined;
  formatted: string;
  className?: string;
}

/**
 * Renders a formatted numeric cell and flashes emerald/rose for 300ms
 * whenever `value` changes, matching Hyperliquid / institutional blotters.
 */
export function FlashNumber({ value, formatted, className }: FlashNumberProps) {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? value : null;
  const prevRef = useRef<number | null>(numeric);
  const [flash, setFlash] = useState<FlashDirection>(null);

  useEffect(() => {
    const dir = getFlashDirection(prevRef.current, numeric);
    prevRef.current = numeric;
    if (!dir) return;
    setFlash(dir);
    const timer = window.setTimeout(() => setFlash(null), 320);
    return () => window.clearTimeout(timer);
  }, [numeric]);

  return (
    <span
      className={cn(
        'inline-block px-1 -mx-1 font-mono tabular-nums transition-colors duration-150',
        flash === 'up' && 'animate-tick-up',
        flash === 'down' && 'animate-tick-down',
        className,
      )}
    >
      {formatted}
    </span>
  );
}
