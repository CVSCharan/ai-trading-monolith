// ============================================
// RiskSettings — server-enforced risk guardrails form
// ============================================

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { QueryErrorState } from '../../components/ui/query-feedback';
import { toast } from '../../components/ui/use-toast';
import { fetchJson } from '../../lib/api';

interface RiskLimits {
  maxDailyLossPct?: number;
  maxPositions?: number;
  perTradeRiskPct?: number;
  shortOptionStopLossPct?: number;
  dailyProfitTargetPct?: number | null;
  profitLockFloorPct?: number | null;
  maxTradesPerDay?: number | null;
  consecutiveLossCooldownMins?: number | null;
}

export function RiskSettings() {
  const [maxDailyLossPct, setMaxDailyLossPct] = useState(2);
  const [maxPositions, setMaxPositions] = useState(3);
  const [perTradeRiskPct, setPerTradeRiskPct] = useState(1);
  const [dailyProfitTargetPct, setDailyProfitTargetPct] = useState<number>(2.5);
  const [profitLockFloorPct, setProfitLockFloorPct] = useState<number>(1.2);
  const [maxTradesPerDay, setMaxTradesPerDay] = useState<number>(6);
  const [consecutiveLossCooldownMins, setConsecutiveLossCooldownMins] = useState<number>(30);

  const { error: profileError, isLoading: isProfileLoading } = useQuery({
    queryKey: ['user-profile'],
    queryFn: async () => {
      const json = await fetchJson<{ profile?: { riskLimits?: RiskLimits } }>('/api/user/profile', {
        credentials: 'include',
      });
      const rl = json.profile?.riskLimits;
      if (rl) {
        if (rl.maxDailyLossPct !== undefined) setMaxDailyLossPct(rl.maxDailyLossPct);
        if (rl.maxPositions !== undefined) setMaxPositions(rl.maxPositions);
        if (rl.perTradeRiskPct !== undefined) setPerTradeRiskPct(rl.perTradeRiskPct);
        if (rl.dailyProfitTargetPct !== undefined && rl.dailyProfitTargetPct !== null) setDailyProfitTargetPct(rl.dailyProfitTargetPct);
        if (rl.profitLockFloorPct !== undefined && rl.profitLockFloorPct !== null) setProfitLockFloorPct(rl.profitLockFloorPct);
        if (rl.maxTradesPerDay !== undefined && rl.maxTradesPerDay !== null) setMaxTradesPerDay(rl.maxTradesPerDay);
        if (rl.consecutiveLossCooldownMins !== undefined && rl.consecutiveLossCooldownMins !== null) {
          setConsecutiveLossCooldownMins(rl.consecutiveLossCooldownMins);
        }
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
          dailyProfitTargetPct,
          profitLockFloorPct,
          maxTradesPerDay,
          consecutiveLossCooldownMins,
        }),
      }),
    onSuccess: () => {
      toast({
        title: 'Risk guardrails updated',
        description: 'Risk guardrails saved & audit-logged.',
        variant: 'success',
      });
    },
    onError: (e: Error) => toast({ title: 'Save failed', description: e.message, variant: 'error' }),
  });

  return (
    <>
      {profileError && <QueryErrorState error={profileError} title="Saved risk limits could not be loaded" />}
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
            <span className="mt-1 block text-[11px] text-slate-500">Trading stops for the day after this loss.</span>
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
            <span className="mt-1 block text-[11px] text-slate-500">Positions allowed at the same time.</span>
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
            <span className="mt-1 block text-[11px] text-slate-500">Most capital risked on one trade.</span>
          </label>
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-slate-400">Unconditional Square-Off</div>
            <div className="mt-2 flex items-center gap-1.5 font-mono text-base font-semibold text-emerald-400">
              <CheckCircle2 className="h-4 w-4" /> 15:00 IST
            </div>
            <span className="mt-1 block text-[11px] text-slate-500">Open intraday trades are closed automatically.</span>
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
            <span className="mt-1 block text-[11px] text-slate-500">Stop opening new trades once reached.</span>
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
            <span className="mt-1 block text-[11px] text-slate-500">Locks in gains once profit peaks.</span>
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
            <span className="mt-1 block text-[11px] text-slate-500">Caps overtrading after losses or chop.</span>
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
            <span className="mt-1 block text-[11px] text-slate-500">Pause after consecutive losing trades.</span>
          </label>
        </CardContent>
      </Card>
    </>
  );
}
