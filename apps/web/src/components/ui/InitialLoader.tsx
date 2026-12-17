import { Suspense, lazy, useEffect, useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useThreeEffects } from '../../context/EffectsPreferenceContext';

const QuantFieldCanvas = lazy(() =>
  import('../three/QuantFieldCanvas').then((m) => ({ default: m.QuantFieldCanvas }))
);

interface BootStep {
  id: string;
  label: string;
  detail: string;
  progress: number;
}

const BOOT_STEPS: BootStep[] = [
  {
    id: 'session',
    label: 'Cryptographic Session',
    detail: 'Verifying HTTP-only cookie & role',
    progress: 28,
  },
  {
    id: 'brokers',
    label: 'Multi-Broker Gateway',
    detail: 'Checking Groww & Upstox adapters',
    progress: 56,
  },
  {
    id: 'registry',
    label: 'Market Registry',
    detail: 'Syncing NSE · BSE · MCX contracts',
    progress: 82,
  },
  {
    id: 'engine',
    label: '9/21 EMA Engine & WS',
    detail: 'Preparing live tick & signal streams',
    progress: 96,
  },
];

interface InitialLoaderProps {
  message?: string;
}

export function InitialLoader({ message }: InitialLoaderProps) {
  const [activeStep, setActiveStep] = useState(0);
  const { threeEnabled } = useThreeEffects();

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveStep((prev) => (prev < BOOT_STEPS.length - 1 ? prev + 1 : prev));
    }, 650);
    return () => clearInterval(timer);
  }, []);

  const current = BOOT_STEPS[activeStep] ?? BOOT_STEPS[0];

  return (
    <div
      role="status"
      aria-live="polite"
      className="h-full min-h-screen flex items-center justify-center bg-slate-950 px-4 relative overflow-hidden select-none"
    >
      {/* Subtle quant dot-matrix & Three.js 3D trading matrix */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(rgba(30,41,59,0.55)_1px,transparent_1px)] [background-size:24px_24px]" />
        <Suspense fallback={null}>
          {threeEnabled && <QuantFieldCanvas interactive={false} />}
        </Suspense>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[480px] h-[480px] rounded-full bg-gradient-to-tr from-emerald-500/10 via-sky-500/10 to-cyan-500/5 blur-3xl animate-[pulse_6s_ease-in-out_infinite]" />
      </div>

      {/* Glassmorphic terminal boot card */}
      <div className="relative w-full max-w-md rounded-2xl border border-slate-800/85 bg-slate-900/80 p-7 backdrop-blur-xl shadow-[0_0_60px_-15px_rgba(14,165,233,0.18)] flex flex-col gap-5">
        {/* Brand header */}
        <div className="flex items-center gap-3.5">
          <div className="relative h-12 w-12 shrink-0 rounded-xl bg-slate-900/90 border border-slate-700/80 p-2 shadow-inner flex items-center justify-center">
            <img src="/logo.svg" alt="AI Trader Logo" className="h-full w-full object-contain drop-shadow" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-widest uppercase text-slate-50">
                AI Trader
              </h1>
              <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-emerald-300">
                QUANT
              </span>
            </div>
            <p className="text-[11px] font-medium tracking-wide uppercase text-slate-400 truncate">
              {message ?? 'Initializing Multi-Broker Terminal'}
            </p>
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-emerald-400">
            {current.progress}%
          </span>
        </div>

        {/* Stepped progress bar */}
        <div className="h-1.5 w-full bg-slate-800/90 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${current.progress}%` }}
          />
        </div>

        {/* Live subsystem boot sequence ("loading what is what") */}
        <div className="space-y-2 rounded-xl border border-slate-800/80 bg-slate-950/65 p-3.5">
          {BOOT_STEPS.map((step, idx) => {
            const done = idx < activeStep;
            const running = idx === activeStep;
            return (
              <div
                key={step.id}
                className={`flex items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 transition-all duration-300 ${
                  running
                    ? 'bg-slate-900/90 border border-sky-500/25'
                    : done
                      ? 'opacity-85'
                      : 'opacity-40'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {done ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : running ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 text-sky-400 animate-spin" />
                  ) : (
                    <span className="h-3.5 w-3.5 shrink-0 flex items-center justify-center">
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-200 truncate">{step.label}</div>
                    <div className="text-[10px] text-slate-400 truncate">{step.detail}</div>
                  </div>
                </div>
                <span
                  className={`font-mono text-[10px] uppercase tracking-wider shrink-0 ${
                    done ? 'text-emerald-400' : running ? 'text-sky-400' : 'text-slate-500'
                  }`}
                >
                  {done ? 'READY' : running ? 'SYNC' : 'WAIT'}
                </span>
              </div>
            );
          })}
        </div>

        {/* Security badges & exchanges footer */}
        <div className="pt-2 border-t border-slate-800/70 w-full flex items-center justify-between text-[10px] text-slate-500 tracking-wider">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            NSE · BSE · MCX
          </span>
          <span className="font-mono">AES-256 GCM</span>
        </div>
      </div>
    </div>
  );
}
