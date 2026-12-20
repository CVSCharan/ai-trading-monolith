import { Activity, ArrowUpRight, Database, LineChart, Lock, ShieldCheck, Split, Timer, Workflow } from 'lucide-react';
import { Button } from './ui/button';
import { useScrollParallax } from '../hooks/useScrollParallax';

interface LoginShowcasePanelProps {
  onTryDemo: () => void;
}

const PIPELINE_STEPS = [
  { label: 'Tick', sub: 'Broker WS' },
  { label: '5m Bar', sub: '09:15 IST' },
  { label: '9/21 EMA', sub: 'Signal' },
  { label: 'Risk Gate', sub: 'Pre-trade' },
  { label: 'Limit Order', sub: 'Tick-rounded' },
];

/** Reusable terminal-chrome window. `depth` sets how far it drifts on scroll. */
function Window({
  title,
  status,
  depth,
  scrollTop,
  children,
}: {
  title: string;
  status: string;
  depth: number;
  scrollTop: number;
  children: React.ReactNode;
}) {
  const offset = Math.max(-depth * 60, Math.min(depth * 60, -scrollTop * depth));
  return (
    <div
      className="rounded-xl border border-slate-800/90 bg-slate-950/80 shadow-[0_16px_48px_-24px_rgba(0,0,0,0.8)] backdrop-blur-sm will-change-transform"
      style={{ transform: `translate3d(0, ${offset}px, 0)` }}
    >
      <div className="flex items-center justify-between rounded-t-xl border-b border-slate-800/80 bg-slate-900/70 px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-500/70" />
          <span className="h-2 w-2 rounded-full bg-amber-500/70" />
          <span className="h-2 w-2 rounded-full bg-emerald-500/70" />
          <span className="ml-2 font-mono text-[10px] uppercase tracking-wider text-slate-400">{title}</span>
        </div>
        <span className="font-mono text-[9px] text-slate-500">{status}</span>
      </div>
      <div className="p-3.5">{children}</div>
    </div>
  );
}

/**
 * Zero-risk public showcase for the desktop /login split view.
 * Three stacked windows parallax on the Y axis while the page scrolls.
 * Renders only architectural capabilities, never balances, live P&L,
 * broker status, or internal endpoints.
 */
export function LoginShowcasePanel({ onTryDemo }: LoginShowcasePanelProps) {
  const { ref, scrollTop } = useScrollParallax();
  const activeStep = Math.floor(scrollTop / 180) % PIPELINE_STEPS.length;

  return (
    <div ref={ref} className="space-y-4">
      {/* Header */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold tracking-wider text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            NSE INSP77559 COMPLIANT
          </div>
          <span className="font-mono text-[11px] text-slate-500">NSE · BSE · MCX · PAPER DEFAULT</span>
        </div>
        <h2 className="text-lg lg:text-xl font-semibold tracking-tight text-white">
          Multi-Market Indian Equities, Futures &amp; Options Execution
        </h2>
        <p className="text-xs lg:text-sm text-slate-400 leading-relaxed max-w-xl">
          Supports intraday (MIS) and positional (NRML/CNC) rules across indices, futures, and equities — with
          passkey auth, walk-forward backtesting, and a fail-closed live desk.
        </p>
      </div>

      {/* Window 1: pipeline, drifts slowest */}
      <Window title="signal.pipeline" status="streaming" depth={0.15} scrollTop={scrollTop}>
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
          <span className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            Execution Pipeline
          </span>
          <span className="text-slate-500">zero-dep core</span>
        </div>
        <ol className="mt-3 space-y-1.5">
          {PIPELINE_STEPS.map((step, idx) => (
            <li
              key={step.label}
              className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition-colors duration-300 ${
                idx === activeStep
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-slate-800/80 bg-slate-900/60 text-slate-300'
              }`}
            >
              <span className="text-slate-500">{String(idx + 1).padStart(2, '0')}</span>
              <span className="flex-1">{step.label}</span>
              <span className="text-[10px] text-slate-500">{step.sub}</span>
            </li>
          ))}
        </ol>
      </Window>

      {/* Window 2: capabilities, mid speed */}
      <Window title="capability.pillars" status="4 modules" depth={0.3} scrollTop={scrollTop}>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {[
            { icon: Split, title: 'Multi-Broker', detail: 'Groww execution + Upstox chain & Greeks.', accent: 'text-sky-400 border-sky-500/25 bg-sky-500/10' },
            { icon: ShieldCheck, title: 'NSE Gates', detail: 'Static-IP engine, limit buffers, TOTP 2FA.', accent: 'text-emerald-400 border-emerald-500/25 bg-emerald-500/10' },
            { icon: LineChart, title: 'Walk-Forward', detail: 'OOS efficiency checks + trade auditor.', accent: 'text-amber-400 border-amber-500/25 bg-amber-500/10' },
            { icon: Workflow, title: 'Resilience', detail: 'Leader-lock, heartbeat breaker, startup sync.', accent: 'text-violet-400 border-violet-500/25 bg-violet-500/10' },
          ].map((p) => {
            const Icon = p.icon;
            return (
              <div key={p.title} className="rounded-lg border border-slate-800/85 bg-slate-900/50 p-2.5">
                <div className="mb-1 flex items-center gap-2">
                  <span className={`inline-flex h-6 w-6 items-center justify-center rounded-md border ${p.accent}`}>
                    <Icon className="h-3 w-3" />
                  </span>
                  <h3 className="text-[11px] font-semibold text-slate-100">{p.title}</h3>
                </div>
                <p className="text-[10px] leading-relaxed text-slate-400">{p.detail}</p>
              </div>
            );
          })}
        </div>
      </Window>

      {/* Window 3: ops telemetry, fastest drift */}
      <Window title="ops.invariants" status="fail-closed" depth={0.5} scrollTop={scrollTop}>
        <div className="space-y-1.5 font-mono text-[10px]">
          {[
            { icon: Lock, k: 'live_orders', v: 'ENABLE_LIVE_TRADING gate', ok: true },
            { icon: Database, k: 'leader_lock', v: 'pg advisory 0x41495452', ok: true },
            { icon: Timer, k: 'heartbeat', v: 'watchdog 25s / 45s', ok: true },
          ].map((row) => {
            const Icon = row.icon;
            return (
              <div key={row.k} className="flex items-center gap-2 rounded-md bg-slate-900/60 px-2 py-1">
                <Icon className="h-3 w-3 text-emerald-400" />
                <span className="w-24 text-slate-400">{row.k}</span>
                <span className="flex-1 text-slate-300">{row.v}</span>
                <span className="text-emerald-400">{row.ok ? 'OK' : '--'}</span>
              </div>
            );
          })}
        </div>
      </Window>

      {/* Footer CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
        <span className="text-[11px] text-slate-400">
          Inspect seeded paper trades, Market Pulse, and Academy read-only.
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onTryDemo}
          className="gap-1.5 border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200"
        >
          Try Demo
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
