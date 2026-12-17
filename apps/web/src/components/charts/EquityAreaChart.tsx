import { useEffect, useRef, useState } from 'react';
import { createChart, type LineData, type Time, type MouseEventParams } from 'lightweight-charts';
import { AsOf } from '../ui/as-of';

export interface EquityPoint {
  label: string;
  equity: number;
}

interface Props {
  data: EquityPoint[];
  height?: number;
  /** Optional timestamp for the "as of" staleness label in the corner. */
  updatedAt?: string | number | Date | null;
}

/** Fixed epoch so arbitrary labels map to ascending, unique chart times. */
const BASE_TS = Date.UTC(2024, 0, 1) / 1000;

export function EquityAreaChart({ data, height = 220, updatedAt }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<EquityPoint | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || data.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height,
      layout: {
        background: { color: 'transparent' },
        textColor: '#94a3b8',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(30, 41, 59, 0.6)' },
        horzLines: { color: 'rgba(30, 41, 59, 0.6)' },
      },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: false, secondsVisible: false },
      crosshair: { vertLine: { color: '#38bdf8', width: 1, style: 2 }, horzLine: { visible: false } },
      handleScroll: false,
      handleScale: false,
    });

    const series = chart.addAreaSeries({
      lineColor: '#10b981',
      lineWidth: 2,
      topColor: 'rgba(16, 185, 129, 0.35)',
      bottomColor: 'rgba(16, 185, 129, 0)',
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const indexByTime = new Map<number, number>();
    const lineData: LineData<Time>[] = data.map((d, i) => {
      const time = (BASE_TS + i * 60) as Time;
      indexByTime.set(time as unknown as number, i);
      return { time, value: d.equity };
    });
    series.setData(lineData);
    chart.timeScale().fitContent();

    const onCrosshair = (param: MouseEventParams<Time>) => {
      if (param.time === undefined || !param.point) {
        setHover(null);
        return;
      }
      const idx = indexByTime.get(param.time as unknown as number);
      setHover(idx !== undefined ? (data[idx] ?? null) : null);
    };
    chart.subscribeCrosshairMove(onCrosshair);

    const observer = new ResizeObserver(() => {
      if (containerRef.current) chart.applyOptions({ width: containerRef.current.clientWidth });
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.unsubscribeCrosshairMove(onCrosshair);
      chart.remove();
    };
  }, [data, height]);

  const active = hover ?? data[data.length - 1] ?? null;

  if (data.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-slate-500">
        No equity points available yet.
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
        <span className="truncate">{active?.label ?? 'Equity'}</span>
        <span className="flex items-center gap-2 font-mono font-semibold tabular-nums text-emerald-400">
          ₹{(active?.equity ?? 0).toLocaleString('en-IN')}
          <AsOf timestamp={updatedAt} className="font-sans" />
        </span>
      </div>
      <div ref={containerRef} className="w-full" style={{ height }} />
    </div>
  );
}
