// ============================================
// LoginPage — AI Trader branded sign-in
// ============================================

import { Suspense, lazy, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';

const QuantFieldCanvas = lazy(() =>
  import('../components/three/QuantFieldCanvas').then((m) => ({ default: m.QuantFieldCanvas }))
);
import { Eye, EyeOff, Loader2, TrendingUp, LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchJson } from '../lib/api';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';

export function LoginPage() {
  const navigate = useNavigate();
  const { refetch } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    try {
      await fetchJson('/api/auth/sign-in/email', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      await refetch();
      navigate('/', { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setIsLoading(false);
    }
  }

  function fillDemo() {
    setEmail('demo@aitrader.in');
    setPassword('Demo@2025');
    setError(null);
  }

  return (
    <div className="h-full overflow-y-auto thin-scrollbar bg-slate-950 relative">
      {/* Subtle quant dot-matrix & interactive Three.js 3D volatility surface */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 bg-[radial-gradient(rgba(30,41,59,0.55)_1px,transparent_1px)] [background-size:24px_24px]" />
        <Suspense fallback={null}>
          <QuantFieldCanvas interactive />
        </Suspense>
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[480px] w-[480px] rounded-full bg-gradient-to-tr from-emerald-500/10 via-sky-500/10 to-cyan-500/5 blur-3xl" />
      </div>

      <div className="relative min-h-full flex items-center justify-center p-4 py-8">
        <div className="w-full max-w-sm">
          {/* Brand header */}
          <div className="mb-6 text-center">
            <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900/90 border border-slate-700/80 p-2.5 mb-3.5 shadow-inner">
              <img src="/logo.svg" alt="AI Trader" className="h-full w-full object-contain drop-shadow" />
            </div>
            <div className="flex items-center justify-center gap-2">
              <h1 className="text-xl font-bold tracking-widest uppercase text-slate-50">AI Trader</h1>
              <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-emerald-300">
                QUANT
              </span>
            </div>
            <p className="mt-1 text-xs uppercase tracking-wider text-slate-400">
              Options &amp; Multi-Broker Terminal
            </p>
          </div>

          {/* Card */}
          <div className="rounded-2xl border border-slate-800/85 bg-slate-900/75 backdrop-blur-xl p-6 shadow-[0_0_60px_-15px_rgba(14,165,233,0.14)]">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <LogIn className="h-4 w-4 text-emerald-400" />
                <h2 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">Terminal Sign In</h2>
              </div>
              <span className="font-mono text-[10px] text-slate-500">9/21 EMA</span>
            </div>

            {error && (
              <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@aitrader.in"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition"
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end">
                <Link
                  to="/forgot-password"
                  className="text-xs text-sky-400 hover:text-sky-300 transition"
                >
                  Forgot password?
                </Link>
              </div>

              <Button
                type="submit"
                variant="primary"
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold"
              >
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                {isLoading ? 'Authenticating…' : 'Sign In'}
              </Button>
            </form>

            {/* Demo shortcut */}
            <div className="mt-5 pt-4 border-t border-slate-800/80">
              <p className="text-center text-xs text-slate-400 mb-2.5">Want to explore first?</p>
              <Button
                type="button"
                variant="outline"
                onClick={fillDemo}
                className="w-full flex items-center justify-center gap-2 border-amber-500/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:border-amber-400/55 font-medium"
              >
                <TrendingUp className="h-4 w-4" />
                Fill Demo Credentials
              </Button>
              <p className="mt-2 text-center text-[11px] text-slate-500">
                Read-only · Pre-seeded paper trades · Simulated execution
              </p>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between px-1 text-[10px] tracking-wider text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              NSE · BSE · MCX
            </span>
            <span className="font-mono">AES-256 GCM · v1.0.0</span>
          </div>
        </div>
      </div>
    </div>
  );
}
