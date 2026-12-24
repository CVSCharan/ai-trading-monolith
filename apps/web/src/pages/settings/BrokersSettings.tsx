// ============================================
// BrokersSettings — Groww TOTP & Upstox OAuth connection status
// ============================================

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Activity, ChevronDown, RefreshCw, ShieldCheck } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { QueryErrorState } from '../../components/ui/query-feedback';
import { toast } from '../../components/ui/use-toast';
import { fetchJson } from '../../lib/api';

export interface GrowwStatusResponse {
  connected: boolean;
  isActive?: boolean;
  source?: 'env' | 'db' | 'none';
  envConfigured?: boolean;
  maskedKey?: string | null;
  tokenValid?: boolean;
  tokenExpiresAt?: string;
  lastRefreshAt?: string;
}

export interface UpstoxStatusResponse {
  analyticsConnected: boolean;
  tradingConnected: boolean;
  oauthConfigured: boolean;
  maskedAnalyticsToken: string | null;
  maskedAccessToken: string | null;
  algoName: string | null;
  activeDataBroker: 'groww' | 'upstox';
  activeExecutionBroker: 'groww' | 'upstox';
}

export function BrokersSettings() {
  const [totpToken, setTotpToken] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [showManualOverride, setShowManualOverride] = useState(false);

  const { data: growwStatus, refetch, error: growwError } = useQuery<GrowwStatusResponse>({
    queryKey: ['groww-status'],
    queryFn: () => fetchJson<GrowwStatusResponse>('/api/groww/status', { credentials: 'include' }),
  });

  const { data: upstoxStatus, refetch: refetchUpstox, error: upstoxError } = useQuery<UpstoxStatusResponse>({
    queryKey: ['upstox-status'],
    queryFn: () => fetchJson<UpstoxStatusResponse>('/api/upstox/status', { credentials: 'include' }),
  });

  const syncTokenMutation = useMutation({
    mutationFn: () =>
      fetchJson<{ source?: string }>('/api/groww/sync', {
        method: 'POST',
        credentials: 'include',
      }),
    onSuccess: (data) => {
      toast({
        title: 'Groww token synced',
        description: `Access token refreshed from ${data.source ?? 'env'}.`,
        variant: 'success',
      });
      void refetch();
    },
    onError: (e: Error) => toast({ title: 'Groww sync failed', description: e.message, variant: 'error' }),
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
      toast({
        title: 'Groww credentials saved',
        description: 'TOTP credentials encrypted & saved in DB.',
        variant: 'success',
      });
      setTotpToken('');
      setTotpSecret('');
      setShowManualOverride(false);
      void refetch();
    },
    onError: (e: Error) => toast({ title: 'Save failed', description: e.message, variant: 'error' }),
  });

  return (
    <>
      {growwError && (
        <QueryErrorState error={growwError} onRetry={() => void refetch()} title="Groww credential status is unavailable" />
      )}
      {upstoxError && (
        <QueryErrorState error={upstoxError} onRetry={() => void refetchUpstox()} title="Upstox status is unavailable" />
      )}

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
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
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
    </>
  );
}
