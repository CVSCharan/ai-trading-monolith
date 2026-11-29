import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '../components/ui/button';
import { Switch } from '../components/ui/switch';
import { SymbolSearchInput } from '../components/SymbolSearchInput';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Select } from '../components/ui/select';
import { QueryErrorState } from '../components/ui/query-feedback';
import { toast } from '../components/ui/use-toast';
import { fetchJson } from '../lib/api';
import { cn } from '../lib/utils';

interface StrategyRow {
  id: string;
  name: string;
  underlyingSymbol: string;
  timeframe: string;
  executionMode: string;
  lots: number;
  isActive: boolean;
}

export function StrategyBuilderPage() {
  const qc = useQueryClient();
  const [name, setName] = useState('NIFTY 15m 9/21 EMA');
  const [underlyingSymbol, setUnderlyingSymbol] = useState('NIFTY');
  const [timeframe, setTimeframe] = useState<'5m' | '15m' | '30m'>('15m');
  const [executionMode, setExecutionMode] = useState<'DEEP_ITM_BUY' | 'ATM_BUY' | 'ATM_SELL'>('DEEP_ITM_BUY');
  const [entryStartTime, setEntryStartTime] = useState('09:30');
  const [entryEndTime, setEntryEndTime] = useState('11:30');
  const [strategyTemplate, setStrategyTemplate] = useState<'EMA_9_21' | 'ORB_BREAKOUT' | 'VWAP_PULLBACK' | 'RSI_MEAN_REVERSION'>('EMA_9_21');
  const [assetClass, setAssetClass] = useState<'INDEX_OPTIONS' | 'EQUITY_CASH'>('INDEX_OPTIONS');
  const [contractType, setContractType] = useState<'OPTIONS' | 'FUTURES' | 'EQUITY_CASH'>('OPTIONS');
  const [productType, setProductType] = useState<'MIS' | 'NRML' | 'CNC'>('MIS');
  const [lots, setLots] = useState(1);

  const { data, error, refetch } = useQuery<{ strategies: StrategyRow[] }>({
    queryKey: ['strategies'],
    queryFn: () => fetchJson<{ strategies: StrategyRow[] }>('/api/strategies', { credentials: 'include' }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      fetchJson('/api/strategies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name,
          underlyingSymbol,
          timeframe,
          executionMode,
          entryStartTime,
          entryEndTime,
          lots,
          riskParams: {
            maxDailyLossPct: 2,
            maxPositions: 3,
            maxPositionsPerStrategy: 1,
            perTradeRiskPct: 1,
            blockedPeriods: ['09:15-09:30', '15:15-15:30'],
            shortOptionStopLossPct: 100,
            strategyTemplate,
            assetClass: contractType === 'EQUITY_CASH' ? 'EQUITY_CASH' : assetClass,
            contractType,
            productType,
          },
        }),
      }),
    onSuccess: () => {
      toast({ title: 'Strategy created', description: `${name} (${underlyingSymbol} · ${timeframe}) saved.`, variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['strategies'] });
    },
  });

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold text-white">Strategy Builder</h2>
      {error && <QueryErrorState error={error} onRetry={() => void refetch()} title="Saved strategies are unavailable" />}

      <Card>
        <CardHeader>
          <CardTitle>New 9/21 EMA Strategy</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          <label className="text-xs text-slate-400">
            Name
            <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1" />
          </label>

          <div className="text-xs text-slate-400">
            <span className="mb-1 block">Underlying / Stock Symbol</span>
            <SymbolSearchInput
              value={underlyingSymbol}
              onChange={(sym) => setUnderlyingSymbol(sym)}
              placeholder="Search NSE stock or index…"
            />
          </div>

          <label className="text-xs text-slate-400">
            Timeframe
            <Select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as '5m' | '15m' | '30m')}
              className="mt-1"
            >
              <option value="5m">5m</option>
              <option value="15m">15m</option>
              <option value="30m">30m</option>
            </Select>
          </label>

          <label className="text-xs text-slate-400">
            Execution Mode
            <Select
              value={executionMode}
              onChange={(e) => setExecutionMode(e.target.value as 'DEEP_ITM_BUY' | 'ATM_BUY' | 'ATM_SELL')}
              className="mt-1"
            >
              <option value="DEEP_ITM_BUY">DEEP_ITM_BUY</option>
              <option value="ATM_BUY">ATM_BUY</option>
              <option value="ATM_SELL">ATM_SELL</option>
            </Select>
          </label>

          <label className="text-xs text-slate-400">
            Entry Start (IST)
            <Input value={entryStartTime} onChange={(e) => setEntryStartTime(e.target.value)} className="mt-1" />
          </label>

          <label className="text-xs text-slate-400">
            Entry End (IST)
            <Input value={entryEndTime} onChange={(e) => setEntryEndTime(e.target.value)} className="mt-1" />
          </label>

          <label className="text-xs text-slate-400">
            Strategy Template
            <Select
              value={strategyTemplate}
              onChange={(e) => setStrategyTemplate(e.target.value as 'EMA_9_21' | 'ORB_BREAKOUT' | 'VWAP_PULLBACK' | 'RSI_MEAN_REVERSION')}
              className="mt-1"
            >
              <option value="EMA_9_21">9/21 EMA Crossover</option>
              <option value="ORB_BREAKOUT">Opening Range Breakout (ORB)</option>
              <option value="VWAP_PULLBACK">VWAP Pullback</option>
              <option value="RSI_MEAN_REVERSION">RSI Mean Reversion</option>
            </Select>
          </label>

          <label className="text-xs text-slate-400">
            Instrument &amp; Segment
            <Select
              value={contractType}
              onChange={(e) => {
                const val = e.target.value as 'OPTIONS' | 'FUTURES' | 'EQUITY_CASH';
                setContractType(val);
                setAssetClass(val === 'EQUITY_CASH' ? 'EQUITY_CASH' : 'INDEX_OPTIONS');
              }}
              className="mt-1"
            >
              <option value="OPTIONS">Options (CE / PE · NFO)</option>
              <option value="FUTURES">Futures (FUT · NFO)</option>
              <option value="EQUITY_CASH">Cash Equity (NSE Stocks)</option>
            </Select>
          </label>

          <label className="text-xs text-slate-400">
            Product / Holding Horizon
            <Select
              value={productType}
              onChange={(e) => setProductType(e.target.value as 'MIS' | 'NRML' | 'CNC')}
              className="mt-1"
            >
              <option value="MIS">MIS — Intraday (15:00 IST Square-Off)</option>
              <option value="NRML">NRML — Positional F&amp;O (Overnight)</option>
              <option value="CNC">CNC — Equity Delivery (Holdings)</option>
            </Select>
          </label>

          <label className="text-xs text-slate-400">
            Lots / Qty Multiplier
            <Input
              type="number"
              min={1}
              value={lots}
              onChange={(e) => setLots(Number(e.target.value))}
              className="mt-1"
            />
          </label>

          <div className="flex items-end">
            <Button
              variant="primary"
              onClick={() => createMutation.mutate()}
              disabled={createMutation.isPending}
            >
              {createMutation.isPending ? 'Saving...' : 'Save Strategy'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="mb-3 font-semibold text-white">Saved Strategies</h3>
        {(data?.strategies ?? []).length === 0 ? (
          <p className="text-sm text-slate-400">No strategies yet (sign in via Settings to create/view).</p>
        ) : (
          <div className="space-y-2">
            {data?.strategies.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 px-4 py-2.5 text-sm"
              >
                <div>
                  <span className="font-medium text-white">{s.name}</span>
                  <span className="ml-2 text-xs text-slate-400">
                    {s.underlyingSymbol} · {s.timeframe} · {s.executionMode} · {s.lots} lot(s)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2 pr-2 border-r border-slate-800">
                    <Switch
                      id={`strategy-switch-${s.id}`}
                      checked={s.isActive}
                      onCheckedChange={async (checked) => {
                        await fetchJson(`/api/strategies/${s.id}`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          credentials: 'include',
                          body: JSON.stringify({ isActive: checked }),
                        });
                        void qc.invalidateQueries({ queryKey: ['strategies'] });
                      }}
                      aria-label="Toggle active strategy"
                    />
                    <span className={cn('text-xs font-semibold', s.isActive ? 'text-emerald-400' : 'text-slate-500')}>
                      {s.isActive ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="border-sky-500/40 text-sky-300 hover:bg-sky-500/10"
                    onClick={async () => {
                      await fetchJson('/api/paper/start', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({ strategyId: s.id }),
                      });
                    }}
                  >
                    Launch Bot
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await fetchJson(`/api/strategies/${s.id}/clone`, {
                        method: 'POST',
                        credentials: 'include',
                      });
                      void qc.invalidateQueries({ queryKey: ['strategies'] });
                    }}
                  >
                    Clone
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    onClick={async () => {
                      await fetchJson(`/api/strategies/${s.id}`, {
                        method: 'DELETE',
                        credentials: 'include',
                      });
                      void qc.invalidateQueries({ queryKey: ['strategies'] });
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
