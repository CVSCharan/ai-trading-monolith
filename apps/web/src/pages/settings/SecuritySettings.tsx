// ============================================
// SecuritySettings — operator sign-in, 2FA TOTP & WebAuthn passkeys
// ============================================

import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Fingerprint, KeyRound, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { toast } from '../../components/ui/use-toast';
import { fetchJson } from '../../lib/api';
import { getPasskeyCapabilities, registerDevicePasskey, type PasskeyCapabilities, type PasskeyItem } from '../../lib/passkey';

export interface TwoFactorStatusResponse {
  enabled: boolean;
  enabledAt: string | null;
}

export function SecuritySettings() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    onError: (e: Error) => toast({ title: 'Passkey registration failed', description: e.message, variant: 'error' }),
  });

  const deletePasskeyMutation = useMutation({
    mutationFn: (id: string) =>
      fetchJson(`/api/auth/passkey/${id}`, { method: 'DELETE', credentials: 'include' }),
    onSuccess: () => {
      toast({ title: 'Passkey removed', variant: 'default' });
      void refetchPasskeys();
    },
    onError: (e: Error) => toast({ title: 'Could not remove passkey', description: e.message, variant: 'error' }),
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
      toast({ title: '2FA secret generated', description: 'Scan or copy it into your authenticator app.', variant: 'default' });
    },
    onError: (e: Error) => toast({ title: '2FA setup failed', description: e.message, variant: 'error' }),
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
      toast({ title: 'Operator 2FA activated', variant: 'success' });
      void refetch2FA();
    },
    onError: (e: Error) => toast({ title: 'Verification failed', description: e.message, variant: 'error' }),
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
      toast({ title: 'Operator 2FA disabled', variant: 'default' });
      void refetch2FA();
    },
    onError: (e: Error) => toast({ title: 'Could not disable 2FA', description: e.message, variant: 'error' }),
  });

  const signInMutation = useMutation({
    mutationFn: () =>
      fetchJson('/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email, password }),
      }),
    onSuccess: () => toast({ title: 'Signed in to AI Trader', variant: 'success' }),
    onError: (e: Error) => toast({ title: 'Sign-in failed', description: e.message, variant: 'error' }),
  });

  return (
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
                <Button variant="outline" size="sm" onClick={() => setShowDisable2FA(true)}>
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
                ? 'Mobile device detected: uses platform Face ID / Touch ID / Biometrics'
                : 'Desktop detected: supports Touch ID / Windows Hello, phone QR, or hardware security keys'}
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
  );
}
