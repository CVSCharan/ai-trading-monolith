import { useEffect, useState } from 'react';
import { Activity, ArrowUpRight, CheckCircle2, Lock, ShieldCheck, Split, Workflow } from 'lucide-react';
import { Button } from './ui/button';

interface LoginShowcasePanelProps {
  onTryDemo: () => void;
}

type ShowcaseTab = 'pipeline' | 'risk' | 'brokers';

const TABS: Array<{ id: ShowcaseTab; label: string }> = [
  { id: 'pipeline', label: 'Execution Flow' },
  { id: 'risk', label: 'Safety Gates' },
  { id: 'brokers', label: 'Broker Mesh' },
];

const PIPELINE_NODES = [
  { title: 'Feed', meta: 'Tick WS' },
  { title: 'Resample', meta: 'IST Bars' },
  { title: 'Strategy', meta: '4 Engines' },
  { title: 'Risk Gate', meta: 'Pre-Trade' },
  { title: 'Order', meta: 'Limit Buffer' },
];

const RISK_GATES = [
  { label: 'Live Routing', value: 'Fail-Closed', note: 'ENABLE_LIVE_TRADING=false default' },
  { label: 'NSE INSP77559', value: 'Static IP', note: 'Algo tag + tick-rounded limit orders' },
  { label: 'Operator Auth', value: 'Passkey + TOTP', note: 'WebAuthn & RFC 6238 step-up 2FA' },
  { label: 'Resilience', value: '3-Pillar DR', note: '0x41495452 lock · 25s/45s watchdog' },
];

const BROKER_LANES = [
  {
    name: 'Market Data Plane',
    broker: 'Upstox Analytics WS',
    detail: 'Live option chain, Greeks, IV & 1m bar aggregation without daily re-auth.',
    dot: 'bg-sky-400',
  },
  {
    name: 'Order Execution Plane',
    broker: 'Groww TOTP / Breeze',
    detail: 'Static-IP bound order router with sequential reversal & fill reconciliation.',
    dot: 'bg-emerald-400',
  },
];

/**
 * Clean, viewport-fit architectural showcase for /login.
 * Inspired by Kilo Code's minimal framing and Render's glowing circuit flow.
 * Exposes zero balances, live P&L, broker secrets, or internal endpoints.
 */
export function LoginShowcasePanel({ onTryDemo }: LoginShowcasePanelProps) {
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('pipeline');
  const [paused, setPaused] = useState(false);
  const [activeNode, setActiveNode] = useState(0);

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || paused) return;

    const timer = window.setInterval(() => {
      setActiveNode((prev) => (prev + 1) % PIPELINE_NODES.length);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [paused]);

  return (
    <section
      aria-label="Platform overview"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-slate-900/70 backdrop-blur-2xl p-6 lg:p-8 space-y-6 shadow-[0_0_80px_-20px_rgba(16,185,129,0.16)]"
    >
      {/* Top editorial header */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-wider text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            NSE INSP77559
          </span>
          <span className="font-mono text-[11px] text-slate-500">NSE · BSE · MCX · PAPER DEFAULT</span>
        </div>

        <h2 className="text-2xl lg:text-[26px] font-semibold tracking-tight text-white leading-snug">
          <span className="bg-gradient-to-r from-emerald-300 via-sky-300 to-slate-100 bg-clip-text text-transparent">
            Multi-Market
          </span>{' '}
          Equities, Futures &amp; Options Execution
        </h2>

        <p className="text-sm text-slate-400 leading-relaxed max-w-xl">
          Intraday (MIS) and positional (NRML/CNC) strategies with passkey auth, walk-forward backtesting, and a
          fail-closed live trading desk.
        </p>
      </div>

      {/* Interactive central surface */}
      <div className="rounded-xl border border-slate-800/90 bg-slate-950/75 p-4 lg:p-5 space-y-5">
        {/* Mode switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
          <div
            role="tablist"
            aria-label="Platform overview"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900/90 p-1 border border-slate-800/80"
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              e.preventDefault();
              const idx = TABS.findIndex((t) => t.id === activeTab);
              const next = (idx + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
              setActiveTab(TABS[next]!.id);
              document.getElementById(`showcase-tab-${TABS[next]!.id}`)?.focus();
            }}
          >
            {TABS.map((t) => {
              const selected = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  id={`showcase-tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="showcase-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(t.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    selected
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          <span className="font-mono text-[10px] text-slate-500 flex items-center gap-1.5">
            <Activity className="h-3 w-3 text-emerald-400" />
            deterministic core
          </span>
        </div>

        {/* Tab panel: one surface, three views */}
        <div
          id="showcase-panel"
          role="tabpanel"
          aria-labelledby={`showcase-tab-${activeTab}`}
          tabIndex={0}
          className="focus:outline-none"
        >
        {/* Tab 1: Execution Pipeline */}
        {activeTab === 'pipeline' && (
          <div className="space-y-4">
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
              {PIPELINE_NODES.map((node, idx) => {
                const isCurrent = idx === activeNode;
                return (
                  <div key={node.title} className="flex items-center gap-1.5 flex-1 min-w-[82px]">
                    <div
                      className={`w-full rounded-lg border px-2.5 py-2.5 text-center transition-all duration-300 ${
                        isCurrent
                          ? 'border-emerald-500/50 bg-emerald-500/10 shadow-[0_0_24px_-8px_rgba(16,185,129,0.5)]'
                          : 'border-slate-800/90 bg-slate-900/60'
                      }`}
                    >
                      <div className={`font-mono text-[11px] font-semibold ${isCurrent ? 'text-emerald-300' : 'text-slate-200'}`}>
                        {node.title}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">{node.meta}</div>
                    </div>
                    {idx < PIPELINE_NODES.length - 1 && (
                      <svg className="hidden sm:block h-3 w-4 shrink-0 text-emerald-400/70" viewBox="0 0 20 12" fill="none" aria-hidden="true">
                        <path d="M1 6h16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="animate-signal-flow" />
                        <path d="M14 2.5L17.5 6 14 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/70 bg-slate-900/40 px-3 py-2 text-[11px] text-slate-400">
              <span className="font-mono text-slate-300">EMA 9/21 · ORB · VWAP · RSI</span>
              <span className="font-mono text-slate-500">MIS 15:00 Square-Off · NRML / CNC</span>
            </div>
          </div>
        )}

        {/* Tab 2: Safety Gates */}
        {activeTab === 'risk' && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {RISK_GATES.map((g) => (
              <div key={g.label} className="rounded-lg border border-slate-800/80 bg-slate-900/50 px-3 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">{g.label}</span>
                  <span className="font-mono text-[11px] font-semibold text-emerald-300 flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3" />
                    {g.value}
                  </span>
                </div>
                <p className="mt-1 text-[10px] text-slate-500 font-mono">{g.note}</p>
              </div>
            ))}
          </div>
        )}

        {/* Tab 3: Broker Mesh */}
        {activeTab === 'brokers' && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {BROKER_LANES.map((lane) => (
              <div key={lane.name} className="rounded-lg border border-slate-800/80 bg-slate-900/50 p-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className={`h-2 w-2 rounded-full ${lane.dot}`} />
                  <span className="text-[11px] font-medium text-slate-300">{lane.name}</span>
                </div>
                <div className="font-mono text-xs font-semibold text-white">{lane.broker}</div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{lane.detail}</p>
              </div>
            ))}
          </div>
        )}
        </div>
      </div>

      {/* Bottom capability strip + Demo CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-800/70">
        <div className="grid grid-cols-3 gap-4 text-[11px]">
          <div className="flex items-center gap-2 text-slate-300">
            <Split className="h-3.5 w-3.5 text-sky-400 shrink-0" />
            <span>Dual-Broker</span>
          </div>
          <div className="flex items-center gap-2 text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>TOTP 2FA</span>
          </div>
          <div className="flex items-center gap-2 text-slate-300">
            <Workflow className="h-3.5 w-3.5 text-violet-400 shrink-0" />
            <span>Leader Lock</span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onTryDemo}
          className="shrink-0 gap-1.5 border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 hover:text-emerald-200"
        >
          <Lock className="h-3.5 w-3.5" />
          Explore Demo
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </section>
  );
}
