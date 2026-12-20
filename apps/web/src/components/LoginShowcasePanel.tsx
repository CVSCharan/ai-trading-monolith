import { Activity, ArrowUpRight, LineChart, ShieldCheck, Split, Workflow } from 'lucide-react';
import { Button } from './ui/button';

interface LoginShowcasePanelProps {
  onTryDemo: () => void;
}

const PIPELINE_STEPS = [
  { label: 'Tick', sub: 'Broker WS' },
  { label: '5m Bar', sub: '09:15 IST' },
  { label: '9/21 EMA', sub: 'Signal' },
  { label: 'Risk Gate', sub: '7 Checks' },
  { label: 'Limit Order', sub: '1% Buffer' },
];

const PILLARS = [
  {
    icon: Split,
    title: 'Multi-Broker Routing',
    detail: 'Groww order execution paired with Upstox live option chain & Greeks.',
    accent: 'text-sky-400 border-sky-500/25 bg-sky-500/10',
  },
  {
    icon: ShieldCheck,
    title: 'NSE INSP77559 Gates',
    detail: 'Static-IP engine, tick-rounded limit buffers, and TOTP step-up 2FA.',
    accent: 'text-emerald-400 border-emerald-500/25 bg-emerald-500/10',
  },
  {
    icon: LineChart,
    title: 'Walk-Forward & Auditor',
    detail: '1m candlestick replay, OOS efficiency checks, and STT/slippage math.',
    accent: 'text-amber-400 border-amber-500/25 bg-amber-500/10',
  },
  {
    icon: Workflow,
    title: '3-Pillar Resilience',
    detail: 'Postgres advisory leader-lock, heartbeat circuit breaker, startup sync.',
    accent: 'text-violet-400 border-violet-500/25 bg-violet-500/10',
  },
];

/**
 * Zero-risk public showcase for the desktop /login split view.
 * Renders only architectural capabilities and an animated signal pipeline —
 * never balances, live P&L, broker status, or internal endpoints.
 */
export function LoginShowcasePanel({ onTryDemo }: LoginShowcasePanelProps) {
  return (
    <section
      aria-label="Platform capabilities"
      className="rounded-2xl border border-slate-800/80 bg-slate-900/55 backdrop-blur-xl p-6 lg:p-7 space-y-6 shadow-[0_0_80px_-25px_rgba(16,185,129,0.14)]"
    >
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-semibold tracking-wider text-emerald-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          NSE INSP77559 COMPLIANT
        </div>
        <span className="font-mono text-[11px] text-slate-500">IST 09:15–15:30 · PAPER DEFAULT</span>
      </div>

      {/* Headline */}
      <div className="space-y-2">
        <h2 className="text-lg lg:text-xl font-semibold tracking-tight text-white">
          Deterministic Indian Options &amp; Multi-Broker Execution
        </h2>
        <p className="text-xs lg:text-sm text-slate-400 leading-relaxed max-w-xl">
          Built for NIFTY &amp; BANKNIFTY intraday rules with passkey auth, walk-forward backtesting, and a fail-closed live trading desk.
        </p>
      </div>

      {/* Animated Signal-to-Order Pipeline */}
      <div className="rounded-xl border border-slate-800/90 bg-slate-950/75 p-4 space-y-3">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
          <span className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            Execution Pipeline
          </span>
          <span className="text-slate-500">Zero-dep strategy-core</span>
        </div>

        <div className="relative flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 pt-1">
          {PIPELINE_STEPS.map((step, idx) => (
            <div key={step.label} className="flex items-center gap-2 flex-1 min-w-[90px]">
              <div className="w-full rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-2 text-center transition-colors hover:border-emerald-500/40">
                <div className="font-mono text-[11px] font-semibold text-slate-100">{step.label}</div>
                <div className="text-[10px] text-slate-500">{step.sub}</div>
              </div>
              {idx < PIPELINE_STEPS.length - 1 && (
                <svg
                  className="hidden sm:block h-3 w-5 shrink-0 text-emerald-400/80"
                  viewBox="0 0 24 12"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M1 6h20"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    className="animate-signal-flow"
                  />
                  <path
                    d="M17 2l4 4-4 4"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 4-Pillar Grid */}
      <div className="grid gap-3 sm:grid-cols-2">
        {PILLARS.map((p) => {
          const Icon = p.icon;
          return (
            <div
              key={p.title}
              className="rounded-xl border border-slate-800/85 bg-slate-950/50 p-3.5 transition-colors hover:border-slate-700"
            >
              <div className="flex items-center gap-2.5 mb-1.5">
                <div className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${p.accent}`}>
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <h3 className="text-xs font-semibold text-slate-100">{p.title}</h3>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">{p.detail}</p>
            </div>
          );
        })}
      </div>

      {/* Footer CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
        <span className="text-[11px] text-slate-400">
          Inspect pre-seeded paper trades, Market Pulse, and Academy in read-only mode.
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
    </section>
  );
}
