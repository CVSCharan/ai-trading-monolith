// ============================================
// LoginPage — AI Trader branded sign-in
// ============================================

import { Suspense, lazy, useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';

const QuantFieldCanvas = lazy(() =>
  import('../components/three/QuantFieldCanvas').then((m) => ({ default: m.QuantFieldCanvas }))
);
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Fingerprint,
  Loader2,
  LogIn,
  ShieldCheck,
  TrendingUp,
  User,
} from 'lucide-react';
import { useThreeEffects } from '../context/EffectsPreferenceContext';
import { useAuth } from '../context/AuthContext';
import { fetchJson } from '../lib/api';
import {
  authenticateWithPasskey,
  getPasskeyAuthOptions,
  getPasskeyCapabilities,
  registerDevicePasskey,
  type PasskeyCapabilities,
  type PasskeyItem,
} from '../lib/passkey';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { LoginShowcasePanel } from '../components/LoginShowcasePanel';
import { Label } from '../components/ui/label';
import { toast } from '../components/ui/use-toast';

const PROMPT_DISMISSED_KEY = 'aitrader.passkey_prompt_dismissed';

export function LoginPage() {
  const navigate = useNavigate();
  const { refetch } = useAuth();
  const { threeEnabled } = useThreeEffects();

  const [step, setStep] = useState<'email' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isBiometricPrompting, setIsBiometricPrompting] = useState(false);
  const [hasPasskey, setHasPasskey] = useState(false);
  const [showEnrollPrompt, setShowEnrollPrompt] = useState(false);
  const [enrollingPasskey, setEnrollingPasskey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [caps, setCaps] = useState<PasskeyCapabilities>({
    supported: false,
    platformAvailable: false,
    conditionalGet: false,
    isMobile: false,
    methodLabel: 'Passkey',
  });

  useEffect(() => {
    let active = true;
    const abortController = new AbortController();

    void getPasskeyCapabilities().then((detected) => {
      if (!active) return;
      setCaps(detected);

      // WebAuthn Conditional UI runs silently in background.
      // If user taps an autofill suggestion in the email input,
      // browser authenticates instantly without clicking any button.
      if (detected.conditionalGet && !showEnrollPrompt) {
        void authenticateWithPasskey({
          mediation: 'conditional',
          signal: abortController.signal,
        })
          .then(async () => {
            if (!active) return;
            await refetch();
            navigate('/', { replace: true });
          })
          .catch(() => {
            // Conditional UI abort or user dismissal is expected
          });
      }
    });

    return () => {
      active = false;
      abortController.abort();
    };
  }, [navigate, refetch, showEnrollPrompt]);

  // ── Step 1: Handle Email Submit (Identifier-First Flow) ───────────────────────
  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim();
    if (!trimmed || !/^\S+@\S+\.\S+$/.test(trimmed)) {
      setError('Please enter a valid email address');
      return;
    }

    setIsLoading(true);
    try {
      const authOpts = await getPasskeyAuthOptions({ email: trimmed });
      setHasPasskey(authOpts.hasPasskey);

      // Industry standard (Google / Apple / Upstox):
      // If account has a registered passkey and client supports WebAuthn,
      // trigger biometric (Face ID / Touch ID) immediately upon submitting email.
      if (authOpts.hasPasskey && caps.supported) {
        setIsLoading(false);
        setIsBiometricPrompting(true);
        try {
          await authenticateWithPasskey({
            options: authOpts.options,
            challengeToken: authOpts.challengeToken,
          });
          await refetch();
          navigate('/', { replace: true });
          return;
        } catch {
          // If biometric is cancelled / dismissed by user, gracefully
          // fall back to password entry step without blocking login.
          setStep('password');
          return;
        } finally {
          setIsBiometricPrompting(false);
        }
      }

      // No passkey registered or browser lacks support: advance to password step
      setStep('password');
    } catch {
      // Network/server fallback: still advance to password step
      setStep('password');
    } finally {
      setIsLoading(false);
    }
  }

  // ── Step 2: Handle Password Submit ──────────────────────────────────────────
  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    try {
      await fetchJson('/api/auth/sign-in/email', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      // Check if eligible for post-login biometric / passkey enrollment prompt
      if (caps.platformAvailable && localStorage.getItem(PROMPT_DISMISSED_KEY) !== '1') {
        try {
          const sessionRes = await fetchJson<{ user?: { role?: string } }>('/api/auth/session', {
            credentials: 'include',
          });
          if (sessionRes.user?.role !== 'DEMO') {
            const listRes = await fetchJson<{ items: PasskeyItem[] }>('/api/auth/passkey/list', {
              credentials: 'include',
            });
            if ((listRes.items?.length ?? 0) === 0) {
              setShowEnrollPrompt(true);
              return;
            }
          }
        } catch {
          // Non-blocking: proceed straight to terminal
        }
      }

      const authed = await refetch();
      if (!authed) {
        setError('Session cookie was not accepted. Allow third-party cookies for this site or use a non-incognito window.');
        return;
      }
      navigate('/', { replace: true });
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : 'Login failed';
      if (raw.includes('(405)') || raw.includes('(404)')) {
        setError('Backend API is not connected on this deployment yet. Set VITE_API_URL to sign in.');
      } else {
        setError(raw);
      }
    } finally {
      setIsLoading(false);
    }
  }

  // ── Trigger Biometric Re-attempt from Password Step ─────────────────────────
  async function handleTriggerPasskey() {
    setError(null);
    setIsBiometricPrompting(true);
    try {
      await authenticateWithPasskey({ email: email.trim() });
      const authed = await refetch();
      if (!authed) {
        setError('Session cookie was not accepted. Allow third-party cookies for this site or use a non-incognito window.');
        return;
      }
      navigate('/', { replace: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Passkey verification failed';
      if (!/cancel|abort|notallowed/i.test(msg)) {
        setError(msg);
      }
    } finally {
      setIsBiometricPrompting(false);
    }
  }

  // ── Post-login Enrollment Handlers ──────────────────────────────────────────
  async function handleEnrollPasskey() {
    setError(null);
    setEnrollingPasskey(true);
    try {
      const res = await registerDevicePasskey({ mode: 'platform' });
      toast({
        title: `${caps.methodLabel} enabled`,
        description: `${res.name} registered for instant sign-in.`,
        variant: 'success',
      });
      const authed = await refetch();
      if (!authed) {
        setError('Session cookie was not accepted. Allow third-party cookies for this site or use a non-incognito window.');
        return;
      }
      navigate('/', { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Passkey setup failed');
    } finally {
      setEnrollingPasskey(false);
    }
  }

  async function handleSkipEnroll() {
    localStorage.setItem(PROMPT_DISMISSED_KEY, '1');
    const authed = await refetch();
    if (!authed) {
      setShowEnrollPrompt(false);
      setError('Session expired or cookie blocked. Please sign in again.');
      return;
    }
    navigate('/', { replace: true });
  }

  function fillDemo() {
    setEmail('demo@aitrader.in');
    setPassword('Demo@2025');
    setError(null);
    setStep('password');
  }

  return (
    <div className="h-full overflow-y-auto thin-scrollbar bg-slate-950 relative">
      {/* Subtle quant dot-matrix & interactive Three.js 3D volatility surface */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 bg-[radial-gradient(rgba(30,41,59,0.55)_1px,transparent_1px)] [background-size:24px_24px]" />
        <Suspense fallback={null}>
          {threeEnabled && <QuantFieldCanvas interactive />}
        </Suspense>
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[480px] w-[480px] rounded-full bg-gradient-to-tr from-emerald-500/10 via-sky-500/10 to-cyan-500/5 blur-3xl" />
      </div>

      <div className="relative min-h-full flex items-center justify-center p-4 py-8 lg:px-8">
        <div className="mx-auto w-full max-w-6xl grid gap-8 lg:grid-cols-[384px_minmax(0,1fr)] items-center">
          <div className="w-full max-w-sm mx-auto lg:mx-0">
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
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/80 backdrop-blur-2xl p-6 shadow-[0_0_60px_-15px_rgba(14,165,233,0.16)]">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <LogIn className="h-4 w-4 text-emerald-400" />
                <h2 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                  {step === 'email' ? 'Terminal Sign In' : 'Enter Password'}
                </h2>
              </div>
              <span className="font-mono text-[10px] text-slate-500">9/21 EMA</span>
            </div>

            {error && (
              <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            {showEnrollPrompt ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-center space-y-2">
                  <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                    <Fingerprint className="h-6 w-6" />
                  </div>
                  <h3 className="text-sm font-semibold text-white">Enable {caps.methodLabel}?</h3>
                  <p className="text-xs text-slate-300">
                    Sign in faster next time on this {caps.isMobile ? 'mobile device' : 'computer'} using{' '}
                    {caps.methodLabel} instead of typing your password.
                  </p>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  disabled={enrollingPasskey}
                  onClick={() => void handleEnrollPasskey()}
                  className="w-full flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold"
                >
                  {enrollingPasskey ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  {enrollingPasskey ? 'Registering Passkey…' : `Enable ${caps.methodLabel}`}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={enrollingPasskey}
                  onClick={() => void handleSkipEnroll()}
                  className="w-full text-slate-300"
                >
                  Maybe Later (Continue to Terminal)
                </Button>
              </div>
            ) : step === 'email' ? (
              <>
                {/* ── STEP 1: Email / Identifier Only ─────────────────────── */}
                <form onSubmit={handleEmailSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Work Email</Label>
                    <Input
                      id="email"
                      type="email"
                      autoComplete="username webauthn"
                      autoFocus
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@aitrader.in"
                    />
                    <p className="text-[11px] text-slate-400">
                      We’ll verify your credentials or prompt biometric sign-in.
                    </p>
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    disabled={isLoading || isBiometricPrompting}
                    className="w-full flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold"
                  >
                    {isLoading || isBiometricPrompting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowRight className="h-4 w-4" />
                    )}
                    {isBiometricPrompting
                      ? `Authenticating with ${caps.methodLabel}…`
                      : isLoading
                        ? 'Checking account…'
                        : 'Continue'}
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
              </>
            ) : (
              <>
                {/* ── STEP 2: Password with Account Badge & Biometric Fallback ─ */}
                <div className="space-y-4">
                  {/* Selected Account Badge with Change button */}
                  <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                        <User className="h-3.5 w-3.5" />
                      </div>
                      <span className="truncate font-medium text-slate-200">{email}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('email');
                        setError(null);
                      }}
                      className="shrink-0 text-[11px] font-medium text-sky-400 hover:text-sky-300 ml-2"
                    >
                      Change
                    </button>
                  </div>

                  <form onSubmit={handlePasswordSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="password">Password</Label>
                      <div className="relative">
                        <Input
                          id="password"
                          type={showPw ? 'text' : 'password'}
                          autoComplete="current-password"
                          autoFocus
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
                      disabled={isLoading || isBiometricPrompting}
                      className="w-full flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold"
                    >
                      {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                      {isLoading ? 'Authenticating…' : 'Sign In'}
                    </Button>

                    {/* If this account has passkeys, offer direct biometric re-attempt */}
                    {hasPasskey && caps.supported && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isLoading || isBiometricPrompting}
                        onClick={() => void handleTriggerPasskey()}
                        className="w-full flex items-center justify-center gap-2 border-slate-700/80 bg-slate-800/40 text-slate-300 hover:bg-slate-800/80 hover:text-white text-xs font-medium"
                      >
                        {isBiometricPrompting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                        ) : (
                          <Fingerprint className="h-3.5 w-3.5 text-emerald-400" />
                        )}
                        {isBiometricPrompting
                          ? `Authenticating with ${caps.methodLabel}…`
                          : `Use ${caps.methodLabel} instead`}
                      </Button>
                    )}
                  </form>

                  {/* Back to Email */}
                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setStep('email');
                        setError(null);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      Back to email entry
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="mt-5 flex items-center justify-between px-1 text-[10px] tracking-wider text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              NSE · BSE · MCX
            </span>
            <span className="font-mono">AES-256 GCM · v1.0.0</span>
          </div>
          </div>

          <LoginShowcasePanel onTryDemo={fillDemo} />
        </div>
      </div>
    </div>
  );
}
