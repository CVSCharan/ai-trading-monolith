import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Activity, ArrowRight, CheckCircle2, ChevronDown, Fingerprint, KeyRound, RefreshCw, ShieldAlert, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { QueryErrorState } from '../components/ui/query-feedback';
import { toast } from '../components/ui/use-toast';
import { fetchJson } from '../lib/api';
import { getPasskeyCapabilities, registerDevicePasskey, type PasskeyCapabilities, type PasskeyItem } from '../lib/passkey';
import { PageFrame } from '../components/layout/PageFrame';
import { cn } from '../lib/utils';

const SETTINGS_SECTIONS = [
  { key: 'brokers', to: '/settings/brokers', label: 'Brokers (Groww & Upstox)', icon: Activity },
  { key: 'risk', to: '/settings/risk', label: 'Risk Guardrails', icon: ShieldAlert },
  { key: 'security', to: '/settings/security', label: 'Security & 2FA', icon: ShieldCheck },
] as const;

type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['key'];

interface GrowwStatusResponse {
  connected: boolean;
  isActive?: boolean;
  source?: 'env' | 'db' | 'none';
  envConfigured?: boolean;
  maskedKey?: string | null;
  tokenValid?: boolean;
  tokenExpiresAt?: string;
  lastRefreshAt?: string;
}

interface UpstoxStatusResponse {
  analyticsConnected: boolean;
  tradingConnected: boolean;
  oauthConfigured: boolean;
  maskedAnalyticsToken: string | null;
  maskedAccessToken: string | null;
  algoName: string | null;
  activeDataBroker: 'groww' | 'upstox';
  activeExecutionBroker: 'groww' | 'upstox';
}

interface TwoFactorStatusResponse {
  enabled: boolean;
  enabledAt: string | null;
}

export function SettingsPage() {
  const { section } = useParams<{ section?: string }>();
  const activeSection: SettingsSection = SETTINGS_SECTIONS.some((s) => s.key === section)
    ? (section as SettingsSection)
    : 'brokers';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpToken, setTotpToken] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [showManualOverride, setShowManualOverride] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [maxDailyLossPct, setMaxDailyLossPct] = useState(2);
  const [maxPositions, setMaxPositions] = useState(3);
  const [perTradeRiskPct, setPerTradeRiskPct] = useState(1);
  const [shortOptionStopLossPct, setShortOptionStopLossPct] = useState(100);
  const [dailyProfitTargetPct, setDailyProfitTargetPct] = useState<number>(2.5);
  const [profitLockFloorPct, setProfitLockFloorPct] = useState<number>(1.2);
  const [maxTradesPerDay, setMaxTradesPerDay] = useState<number>(6);
  const [consecutiveLossCooldownMins, setConsecutiveLossCooldownMins] = useState<number>(30);
  const [twoFactorSetupData, setTwoFactorSetupData] = useState<{ secret: string; uri: string } | null>(null);
  const [twoFactorVerifyCode, setTwoFactorVerifyCode] = useState('');
  const [twoFactorDisableCode, setTwoFactorDisableCode] = useState('');
  const [showDisable2FA, setShowDisable2FA] = useState(false);
  const [passkeyName, setPasskeyName] = useState('');
  const [passkeyCaps, setPasskeyCaps] = useState<PasskeyCapabilities>({
    supported: false,
    platformAvailable: false,
    conditionalGet: false,
    isMobile: false,
    methodLabel: 'Passkey',
  });

  useEffect(() => {
    void getPasskeyCapabilities().then(setPasskeyCaps);
  }, []);

  const { data: passkeysRes, refetch: refetchPasskeys } = useQuery<{ items: PasskeyItem[] }>({
    queryKey: ['passkey-list'],
    queryFn: () => fetchJson('/api/auth/passkey/list', { credentials: 'include' }),
    retry: false,
  });

  const addPasskeyMutation = useMutation({
    mutationFn: () =>
      registerDevicePasskey({
        mode: passkeyCaps.isMobile ? 'platform' : 'auto',
        name: passkeyName.trim() || undefined,
      }),
    onSuccess: (res) => {
      setPasskeyName('');
      toast({
        title: `${passkeyCaps.methodLabel} registered`,
        description: `${res.name} is ready for passwordless sign-in.`,
        variant: 'success',
      });
      void refetchPasskeys();
    },
    onError: (e: Error) => setStatusMsg(e.message),
  });

  const deletePasskeyMutation = useMutation({
    mutationFn: (id: string) =>
      fetchJson(`/api/auth/passkey/${id}`, { method: 'DELETE', credentials: 'include' }),
    onSuccess: () => {
      toast({ title: 'Passkey removed', variant: 'default' });
      void refetchPasskeys();
    },
    onError: (e: Error) => setStatusMsg(e.message),
  });

  const { data: twoFactorStatus, refetch: refetch2FA } = useQuery<TwoFactorStatusResponse>({
    queryKey: ['2fa-status'],
    queryFn: () => fetchJson<TwoFactorStatusResponse>('/api/auth/2fa/status', { credentials: 'include' }),
  });

  const setup2FAMutation = useMutation({
    mutationFn: () =>
      fetchJson<{ secret: string; uri: string }>('/api/auth/2fa/setup', {
        method: 'POST',
        credentials: 'include',
      }),
    onSuccess: (data) => {
      setTwoFactorSetupData(data);
      setStatusMsg('2FA secret generated. Scan or copy it into your authenticator app.');
    },
    onError: (e: Error) => setStatusMsg(e.message),
  });

  const verify2FAMutation = useMutation({
    mutationFn: ({ code, secret }: { code: string; secret: string }) =>
      fetchJson('/api/auth/2fa/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ code, secret }),
      }),
    onSuccess: () => {
      setTwoFactorSetupData(null);
      setTwoFactorVerifyCode('');
      setStatusMsg('Operator 2FA successfully activated.');
      void refetch2FA();
    },
    onError: (e: Error) => setStatusMsg(e.message),
  });

  const disable2FAMutation = useMutation({
    mutationFn: (code: string) =>
      fetchJson('/api/auth/2fa/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ code }),
      }),
    onSuccess: () => {
      setShowDisable2FA(false);
      setTwoFactorDisableCode('');
      setStatusMsg('Operator 2FA disabled.');
      void refetch2FA();
    },
    onError: (e: Error) => setStatusMsg(e.message),
  });

  const { error: profileError, isLoading: isProfileLoading } = useQuery({
    queryKey: ['user-profile'],
    queryFn: async () => {
      const json = await fetchJson<{
        profile?: {
          riskLimits?: {
            maxDailyLossPct?: number;
            maxPositions?: number;
            perTradeRiskPct?: number;
            shortOptionStopLossPct?: number;
            dailyProfitTargetPct?: number | null;
            profitLockFloorPct?: number | null;
            maxTradesPerDay?: number | null;
            consecutiveLossCooldownMins?: number | null;
          };
        };
      }>('/api/user/profile', { credentials: 'include' });
      const rl = json.profile?.riskLimits;
      if (rl) {
        if (rl.maxDailyLossPct !== undefined) setMaxDailyLossPct(rl.maxDailyLossPct);
        if (rl.maxPositions !== undefined) setMaxPositions(rl.maxPositions);
        if (rl.perTradeRiskPct !== undefined) setPerTradeRiskPct(rl.perTradeRiskPct);
        if (rl.shortOptionStopLossPct !== undefined) setShortOptionStopLossPct(rl.shortOptionStopLossPct);
        if (rl.dailyProfitTargetPct !== undefined && rl.dailyProfitTargetPct !== null) setDailyProfitTargetPct(rl.dailyProfitTargetPct);
        if (rl.profitLockFloorPct !== undefined && rl.profitLockFloorPct !== null) setProfitLockFloorPct(rl.profitLockFloorPct);
        if (rl.maxTradesPerDay !== undefined && rl.maxTradesPerDay !== null) setMaxTradesPerDay(rl.maxTradesPerDay);
        if (rl.consecutiveLossCooldownMins !== undefined && rl.consecutiveLossCooldownMins !== null) setConsecutiveLossCooldownMins(rl.consecutiveLossCooldownMins);
      }
      return json;
    },
  });

  const saveRiskMutation = useMutation({
    mutationFn: () =>
      fetchJson('/api/user/risk-limits', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          maxDailyLossPct,
          maxPositions,
          perTradeRiskPct,
          shortOptionStopLossPct,
          dailyProfitTargetPct,
          profitLockFloorPct,
          maxTradesPerDay,
          consecutiveLossCooldownMins,
        }),
      }),
    onSuccess: () => {
      const msg = 'Risk guardrails saved & audit-logged.';
      setStatusMsg(msg);
      toast({ title: 'Risk guardrails updated', description: msg, variant: 'success' });
    },
    onError: (e: Error) => setStatusMsg(e.message),
  });

  const { data: growwStatus, refetch, error: growwError } = useQuery<GrowwStatusResponse>({
    queryKey: ['groww-status'],
    queryFn: () => fetchJson<GrowwStatusResponse>('/api/groww/status', { credentials: 'include' }),
  });

  const { data: upstoxStatus, refetch: refetchUpstox, error: upstoxError } = useQuery<UpstoxStatusResponse>({
    queryKey: ['upstox-status'],
    queryFn: () => fetchJson<UpstoxStatusResponse>('/api/upstox/status', { credentials: 'include' }),
  });

  const signInMutation = useMutation({
    mutationFn: () =>
      fetchJson('/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      }),
    onSuccess: () => {
      setStatusMsg('Signed in to AI Trader.');
      void refetch();
    },
    onError: (e: Error) => setStatusMsg(e.message),
  });

  const syncTokenMutation = useMutation({
    mutationFn: () =>
      fetchJson<{ source?: string }>('/api/groww/sync', {
        method: 'POST',
        credentials: 'include',
      }),
    onSuccess: (data) => {
      const msg = `Groww access token synced successfully (source: ${data.source ?? 'env'}).`;
      setStatusMsg(msg);
      toast({ title: 'Groww token synced', description: msg, variant: 'success' });
      void refetch();
    },
    onError: (e: Error) => setStatusMsg(e.message),
  });

  const connectGrowwMutation = useMutation({
    mutationFn: () =>
      fetchJson('/api/groww/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ totpToken, totpSecret }),
      }),
    onSuccess: () => {
      const msg = 'Groww TOTP credentials encrypted & saved in DB.';
      setStatusMsg(msg);
      toast({ title: 'Groww credentials saved', description: msg, variant: 'success' });
      setTotpToken('');
      setTotpSecret('');
      setShowManualOverride(false);
      void refetch();
    },
    onError: (e: Error) => setStatusMsg(e.message),
  });

  return (
    <PageFrame pattern="split">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-white">Settings &amp; Broker Connections</h2>
        <p className="text-sm text-slate-400">
          Operator session, broker TOTP &amp; OAuth integrations (Groww &amp; Upstox), and risk guardrails
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-sm text-sky-200">
          {statusMsg}
        </div>
      )}
      {profileError && <QueryErrorState error={profileError} title="Saved risk limits could not be loaded" />}
      {growwError && <QueryErrorState error={growwError} onRetry={() => void refetch()} title="Groww credential status is unavailable" />}
      {upstoxError && <QueryErrorState error={upstoxError} onRetry={() => void refetchUpstox()} title="Upstox status is unavailable" />}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
        <div className="min-w-0 space-y-6">
        {activeSection === 'security' && (
          <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-sky-400" />
              Account Sign-In (Better Auth)
            </CardTitle>
            <CardDescription>Required to manage strategies, paper runs, and broker connections</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input
              type="email"
              placeholder="Operator Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button variant="primary" onClick={() => signInMutation.mutate()} disabled={!email || !password}>
              Sign In
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-sky-400" />
                Operator Two-Factor Authentication (2FA)
              </CardTitle>
              <CardDescription>
                RFC 6238 TOTP authenticator required for live trading step-up verification
              </CardDescription>
            </div>
            <Badge variant={twoFactorStatus?.enabled ? 'success' : 'warning'}>
              {twoFactorStatus?.enabled ? '2FA Enrolled & Active' : '2FA Not Enrolled'}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {twoFactorStatus?.enabled ? (
              <div className="space-y-3">
                <div className="space-y-1.5 rounded-lg border border-emerald-900/40 bg-emerald-950/20 p-3 text-xs">
                  <div className="flex items-center gap-2 text-emerald-400 font-medium">
                    <ShieldCheck className="h-4 w-4" />
                    Operator hardware/app TOTP protection is active
                  </div>
                  <p className="text-slate-400">
                    Live trading activation gate passes. Every live enablement requires a 6-digit dynamic TOTP code.
                  </p>
                  {twoFactorStatus.enabledAt && (
                    <div className="text-[11px] text-slate-500 font-mono">
                      Enrolled: {new Date(twoFactorStatus.enabledAt).toLocaleString('en-IN')}
                    </div>
                  )}
                </div>

                {!showDisable2FA ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowDisable2FA(true)}
                  >
                    Disable Operator 2FA
                  </Button>
                ) : (
                  <div className="space-y-2.5 rounded-lg border border-rose-900/40 bg-rose-950/20 p-3 text-xs">
                    <p className="text-rose-300 font-medium">
                      Enter current 6-digit TOTP code to confirm disabling 2FA:
                    </p>
                    <div className="flex gap-2">
                      <Input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="6-digit code"
                        value={twoFactorDisableCode}
                        onChange={(e) => setTwoFactorDisableCode(e.target.value.replace(/\D/g, ''))}
                        className="w-36 font-mono text-center tracking-widest text-sm text-white"
                      />
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => disable2FAMutation.mutate(twoFactorDisableCode)}
                        disabled={twoFactorDisableCode.length !== 6 || disable2FAMutation.isPending}
                      >
                        {disable2FAMutation.isPending ? 'Disabling…' : 'Confirm Disable'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setShowDisable2FA(false);
                          setTwoFactorDisableCode('');
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {!twoFactorSetupData ? (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-400">
                      Link Google Authenticator, Authy, or 1Password to protect live capital deployment and satisfy the mandatory live trading gate.
                    </p>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setup2FAMutation.mutate()}
                      disabled={setup2FAMutation.isPending}
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      {setup2FAMutation.isPending ? 'Generating Secret…' : 'Enroll Authenticator 2FA'}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
                    <div>
                      <span className="text-slate-400">Manual Entry Key (Base32):</span>
                      <div className="mt-1 select-all rounded bg-slate-900 p-2 font-mono text-xs font-semibold text-sky-300">
                        {twoFactorSetupData.secret}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400">Authenticator URI:</span>
                      <div className="mt-1 break-all rounded bg-slate-900 p-1.5 font-mono text-[10px] text-slate-400">
                        {twoFactorSetupData.uri}
                      </div>
                    </div>
                    <div className="pt-2">
                      <span className="text-slate-300 font-medium">Verify with 6-digit code from your app:</span>
                      <div className="mt-2 flex gap-2">
                        <Input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="6-digit code"
                          value={twoFactorVerifyCode}
                          onChange={(e) => setTwoFactorVerifyCode(e.target.value.replace(/\D/g, ''))}
                          className="w-36 font-mono text-center tracking-widest text-sm text-white"
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() =>
                            verify2FAMutation.mutate({
                              code: twoFactorVerifyCode,
                              secret: twoFactorSetupData.secret,
                            })
                          }
                          disabled={twoFactorVerifyCode.length !== 6 || verify2FAMutation.isPending}
                        >
                          {verify2FAMutation.isPending ? 'Verifying…' : 'Verify & Activate'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setTwoFactorSetupData(null);
                            setTwoFactorVerifyCode('');
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Fingerprint className="h-4 w-4 text-emerald-400" />
                Passkeys &amp; Biometric Devices ({passkeyCaps.methodLabel})
              </CardTitle>
              <CardDescription>
                {passkeyCaps.isMobile
                  ? 'Mobile device detected — uses platform Face ID / Touch ID / Biometrics'
                  : 'Desktop detected — supports Touch ID / Windows Hello, phone QR, or hardware security keys'}
              </CardDescription>
            </div>
            <Badge variant={(passkeysRes?.items.length ?? 0) > 0 ? 'success' : 'default'}>
              {passkeysRes?.items.length ?? 0} Registered
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                placeholder={`Device label (optional, e.g. ${passkeyCaps.isMobile ? 'My iPhone' : 'MacBook Pro'})`}
                value={passkeyName}
                onChange={(e) => setPasskeyName(e.target.value)}
                className="sm:max-w-xs"
              />
              <Button
                variant="primary"
                disabled={!passkeyCaps.supported || addPasskeyMutation.isPending}
                onClick={() => addPasskeyMutation.mutate()}
                className="gap-2"
              >
                <Fingerprint className="h-4 w-4" />
                {addPasskeyMutation.isPending ? 'Waiting for device…' : `Add ${passkeyCaps.methodLabel}`}
              </Button>
            </div>

            {!passkeyCaps.supported && (
              <p className="text-xs text-amber-300">
                WebAuthn passkeys require a modern browser on HTTPS (or localhost).
              </p>
            )}

            {(passkeysRes?.items.length ?? 0) > 0 ? (
              <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800/80 bg-slate-950/50">
                {passkeysRes?.items.map((pk) => (
                  <div key={pk.id} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-white truncate">{pk.name || 'Passkey Device'}</span>
                        {pk.backedUp && <Badge variant="info">Cloud Synced</Badge>}
                        {pk.deviceType && <Badge variant="default">{pk.deviceType}</Badge>}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Added {new Date(pk.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={deletePasskeyMutation.isPending}
                      onClick={() => deletePasskeyMutation.mutate(pk.id)}
                      className="text-rose-300 hover:text-rose-200 border-rose-500/30 hover:bg-rose-500/10"
                      aria-label={`Remove ${pk.name || 'passkey'}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                No passkeys registered yet. Add one above for passwordless {passkeyCaps.methodLabel} sign-in.
              </p>
            )}
          </CardContent>
        </Card>
          </div>
        )}

        {activeSection === 'brokers' && (
          <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Groww API &amp; TOTP Status
              </CardTitle>
              <CardDescription>Uses `.env` TOTP secrets automatically or DB-encrypted keys</CardDescription>
            </div>
            <Badge variant={growwStatus?.connected ? 'success' : 'warning'}>
              {growwStatus?.connected ? `Connected (${growwStatus.source ?? 'env'})` : 'Sign in / Not linked'}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Credential Source</span>
                <span className="font-mono text-slate-100 uppercase">{growwStatus?.source ?? 'none'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Masked Key</span>
                <span className="font-mono text-slate-200">{growwStatus?.maskedKey ?? '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Access Token</span>
                <span className="font-mono text-slate-200">
                  {growwStatus?.tokenValid ? 'Valid' : 'Needs sync'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => syncTokenMutation.mutate()}
                disabled={syncTokenMutation.isPending}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Test / Refresh Access Token
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowManualOverride((v) => !v)}
              >
                <ChevronDown className="h-3.5 w-3.5" />
                Override Keys Manually
              </Button>
            </div>

            {showManualOverride && (
              <div className="space-y-2.5 border-t border-slate-800 pt-3">
                <Input
                  placeholder="Groww TOTP Token (JWT)"
                  value={totpToken}
                  onChange={(e) => setTotpToken(e.target.value)}
                />
                <Input
                  type="password"
                  placeholder="Base32 TOTP Secret (from QR)"
                  value={totpSecret}
                  onChange={(e) => setTotpSecret(e.target.value)}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => connectGrowwMutation.mutate()}
                  disabled={!totpToken || !totpSecret}
                >
                  Encrypt &amp; Save Override
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

      <Card>
        <CardHeader className="flex-row items-start justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-violet-400" />
              Upstox Analytics &amp; Trading (API v3)
            </CardTitle>
            <CardDescription>
              1-year read-only Analytics Token for market data &amp; option chain; Static IP + OAuth required for v3 live orders
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={upstoxStatus?.analyticsConnected ? 'success' : 'warning'}>
              {upstoxStatus?.analyticsConnected ? 'Analytics Linked (.env)' : 'Analytics Not Set'}
            </Badge>
            <Badge variant={upstoxStatus?.tradingConnected ? 'success' : 'info'}>
              {upstoxStatus?.tradingConnected ? 'v3 Trading Ready' : 'Read-Only'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-slate-400">Active Data Broker</div>
              <div className="mt-1 font-mono font-semibold uppercase text-emerald-400">
                {upstoxStatus?.activeDataBroker ?? 'groww'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-slate-400">Active Execution Broker</div>
              <div className="mt-1 font-mono font-semibold uppercase text-sky-400">
                {upstoxStatus?.activeExecutionBroker ?? 'groww'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-slate-400">Analytics Token (.env)</div>
              <div className="mt-1 font-mono text-slate-200">
                {upstoxStatus?.maskedAnalyticsToken ?? 'Not configured'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="text-slate-400">Algo Name (X-Algo-Name)</div>
              <div className="mt-1 font-mono text-slate-200">
                {upstoxStatus?.algoName ?? '—'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800/80 bg-slate-950/50 px-3 py-2 text-xs text-slate-400">
            <span>
              Set <code className="text-slate-200">UPSTOX_ANALYTICS_TOKEN</code> in <code className="text-slate-200">.env</code> for 1-year Option Chain, Historical Candles &amp; Quotes (no Static IP needed).
            </span>
            <Button variant="outline" size="sm" onClick={() => void refetchUpstox()}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Status
            </Button>
          </div>
        </CardContent>
      </Card>
          </div>
        )}

        {activeSection === 'risk' && (
          <div>
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle>Risk &amp; Execution Guardrails</CardTitle>
            <CardDescription>Server-enforced limits applied to all Paper &amp; Live 9/21 EMA sessions</CardDescription>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => saveRiskMutation.mutate()}
            disabled={saveRiskMutation.isPending || isProfileLoading || Boolean(profileError)}
          >
            {saveRiskMutation.isPending ? 'Saving…' : 'Save Risk Limits'}
          </Button>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <label className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 block">
            <span className="text-slate-400">Max Daily Loss (%)</span>
            <Input
              type="number"
              step="0.1"
              min={0.1}
              max={20}
              value={maxDailyLossPct}
              onChange={(e) => setMaxDailyLossPct(Number(e.target.value))}
              className="mt-1.5 font-mono text-sm font-semibold text-rose-400"
            />
          </label>
          <label className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 block">
            <span className="text-slate-400">Max Open Positions</span>
            <Input
              type="number"
              min={1}
              max={20}
              value={maxPositions}
              onChange={(e) => setMaxPositions(Number(e.target.value))}
              className="mt-1.5 font-mono text-sm font-semibold text-white"
            />
          </label>
          <label className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 block">
            <span className="text-slate-400">Per-Trade Risk (%)</span>
            <Input
              type="number"
              step="0.1"
              min={0.1}
              max={10}
              value={perTradeRiskPct}
              onChange={(e) => setPerTradeRiskPct(Number(e.target.value))}
              className="mt-1.5 font-mono text-sm font-semibold text-sky-400"
            />
          </label>
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-slate-400">Unconditional Square-Off</div>
            <div className="mt-2 flex items-center gap-1.5 font-mono text-base font-semibold text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> 15:00 IST
            </div>
          </div>
          <label className="rounded-lg border border-emerald-500/20 bg-slate-950/60 p-3 block">
            <span className="text-slate-400">Daily Profit Target (%)</span>
            <Input
              type="number"
              step="0.1"
              min={0.5}
              max={50}
              value={dailyProfitTargetPct}
              onChange={(e) => setDailyProfitTargetPct(Number(e.target.value))}
              className="mt-1.5 font-mono text-sm font-semibold text-emerald-400"
            />
          </label>
          <label className="rounded-lg border border-emerald-500/20 bg-slate-950/60 p-3 block">
            <span className="text-slate-400">Trailing Profit Lock (%)</span>
            <Input
              type="number"
              step="0.1"
              min={0.1}
              max={25}
              value={profitLockFloorPct}
              onChange={(e) => setProfitLockFloorPct(Number(e.target.value))}
              className="mt-1.5 font-mono text-sm font-semibold text-emerald-300"
            />
          </label>
          <label className="rounded-lg border border-amber-500/20 bg-slate-950/60 p-3 block">
            <span className="text-slate-400">Max Trades / Day</span>
            <Input
              type="number"
              min={1}
              max={50}
              value={maxTradesPerDay}
              onChange={(e) => setMaxTradesPerDay(Number(e.target.value))}
              className="mt-1.5 font-mono text-sm font-semibold text-amber-300"
            />
          </label>
          <label className="rounded-lg border border-amber-500/20 bg-slate-950/60 p-3 block">
            <span className="text-slate-400">Loss Cooldown (mins)</span>
            <Input
              type="number"
              min={0}
              max={240}
              value={consecutiveLossCooldownMins}
              onChange={(e) => setConsecutiveLossCooldownMins(Number(e.target.value))}
              className="mt-1.5 font-mono text-sm font-semibold text-amber-300"
            />
          </label>
        </CardContent>
      </Card>
          </div>
        )}
        </div>

        {/* LinkedIn-Style Sticky Right-Half Operator Readiness Rail */}
        <aside className="lg:sticky lg:top-6 space-y-4">
          <Card className="border-slate-800/80 bg-slate-900/75 backdrop-blur-xl">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-white">Settings Sections</CardTitle>
              <CardDescription className="text-xs">Switch configuration modules</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1">
              {SETTINGS_SECTIONS.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.key;
                return (
                  <Link
                    key={item.key}
                    to={item.to}
                    className={cn(
                      'flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs transition-colors border',
                      isActive
                        ? 'bg-emerald-500/15 text-emerald-300 font-medium border-emerald-500/30'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white border-transparent',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </CardContent>
          </Card>

          <Card className="border-slate-800/80 bg-slate-900/75 backdrop-blur-xl">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-white">Operator Readiness</CardTitle>
              <CardDescription className="text-xs">Live broker &amp; security snapshot</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <span className="text-slate-400">Groww TOTP</span>
                <Badge variant={growwStatus?.connected ? 'success' : 'warning'}>
                  {growwStatus?.connected ? 'Connected' : 'Pending'}
                </Badge>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <span className="text-slate-400">Upstox OAuth</span>
                <Badge variant={upstoxStatus?.tradingConnected ? 'success' : 'default'}>
                  {upstoxStatus?.tradingConnected ? 'Trading Ready' : 'Not Linked'}
                </Badge>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <span className="text-slate-400">Operator 2FA</span>
                <Badge variant={twoFactorStatus?.enabled ? 'success' : 'warning'}>
                  {twoFactorStatus?.enabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <span className="text-slate-400">Passkeys</span>
                <Badge variant={(passkeysRes?.items.length ?? 0) > 0 ? 'success' : 'default'}>
                  {passkeysRes?.items.length ?? 0} Active
                </Badge>
              </div>
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                <span className="text-slate-400">Daily Loss Cap</span>
                <span className="font-mono text-emerald-300">{maxDailyLossPct}%</span>
              </div>
              <div className="flex items-center justify-between pb-1">
                <span className="text-slate-400">Max Positions</span>
                <span className="font-mono text-sky-300">{maxPositions}</span>
              </div>
              <div className="pt-1 flex flex-col gap-2">
                <Link to="/live-trading">
                  <Button variant="outline" size="sm" className="w-full justify-between text-xs">
                    Open Live Trading Desk
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
                <Link to="/profile">
                  <Button variant="outline" size="sm" className="w-full justify-between text-xs">
                    Profile &amp; Devices
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </aside>
      </div>
    </PageFrame>
  );
}
