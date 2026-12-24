import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '../components/ui/button';
import { Switch } from '../components/ui/switch';
import { SymbolSearchInput } from '../components/SymbolSearchInput';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Select } from '../components/ui/select';
import { QueryErrorState } from '../components/ui/query-feedback';
import { PageGuide } from '../components/ui/PageGuide';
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
  const [minAdx, setMinAdx] = useState(18);
  const [requireVwapAlignment, setRequireVwapAlignment] = useState(true);
  const [minConfluence, setMinConfluence] = useState(3);
  const [breakevenAtR, setBreakevenAtR] = useState(1.0);
  const [partialScaleOutAtR, setPartialScaleOutAtR] = useState(1.5);
  const [runnerTrailMode, setRunnerTrailMode] = useState<'EMA_21' | 'SUPERTREND' | 'ATR_CHANDELIER'>('EMA_21');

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
            ruleSpec: {
              regime: {
                minAdx,
                requireVwapAlignment,
              },
              entry: {
                useEmaCrossover: true,
                useSuperTrend: true,
                useRsiFilter: true,
                rsiBullMin: 55,
                rsiBearMax: 45,
                minConfluence,
              },
              exit: {
                atrStopMultiplier: 1.5,
                breakevenAtR,
                partialScaleOutAtR,
                partialScaleOutPct: 50,
                runnerTrailMode,
              },
            },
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
      <PageGuide
        pageId="strategy-builder"
        summary="Create, save, and launch automated 9/21 EMA rules without writing code."
        steps={[
          'Give your strategy a name, pick NIFTY/BANKNIFTY or a stock, and choose timeframe (5m default).',
          'Save the strategy, then test it in Backtest Runner before running it live.',
          'Click Start Paper Bot on any saved strategy to watch it trade virtually.',
        ]}
      />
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
              <option value="DEEP_ITM_BUY">DEEP_ITM_BUY — Buy deep in-the-money options</option>
              <option value="ATM_BUY">ATM_BUY — Buy at-the-money options</option>
              <option value="ATM_SELL">ATM_SELL — Sell at-the-money options</option>
            </Select>
            <span className="mt-1 block text-[11px] text-slate-500">
              How the trade is placed: buying pays premium for limited risk; selling collects premium with higher risk.
            </span>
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

          <div className="md:col-span-3 rounded-xl border border-slate-800/80 bg-slate-950/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                  Regime Filter &amp; 3-Stage Runner Rules
                </div>
                <p className="text-[11px] text-slate-400">
                  Skip sideways chop, require multi-indicator confluence, and trail big trends after locking 1R breakeven
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <Switch
                  checked={requireVwapAlignment}
                  onCheckedChange={setRequireVwapAlignment}
                  aria-label="Require VWAP alignment"
                />
                <span>Require VWAP Alignment</span>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className="text-xs text-slate-400">
                Min ADX (Chop Gate)
                <Input
                  type="number"
                  min={0}
                  max={50}
                  value={minAdx}
                  onChange={(e) => setMinAdx(Number(e.target.value))}
                  className="mt-1 font-mono"
                />
                <span className="mt-1 block text-[11px] text-slate-500">
                  Trend strength needed to trade. Higher skips more sideways, choppy markets.
                </span>
              </label>
              <label className="text-xs text-slate-400">
                Min Confluence (1–4)
                <Input
                  type="number"
                  min={1}
                  max={4}
                  value={minConfluence}
                  onChange={(e) => setMinConfluence(Number(e.target.value))}
                  className="mt-1 font-mono"
                />
                <span className="mt-1 block text-[11px] text-slate-500">
                  How many indicators must agree before entry. Higher means fewer, higher-quality signals.
                </span>
              </label>
              <label className="text-xs text-slate-400">
                Breakeven Lock (R)
                <Input
                  type="number"
                  step="0.1"
                  min={0.5}
                  max={3}
                  value={breakevenAtR}
                  onChange={(e) => setBreakevenAtR(Number(e.target.value))}
                  className="mt-1 font-mono"
                />
                <span className="mt-1 block text-[11px] text-slate-500">
                  Once profit reaches this multiple of the risk taken, stop-loss moves to entry (no loss).
                </span>
              </label>
              <label className="text-xs text-slate-400">
                Partial Scale-Out (R)
                <Input
                  type="number"
                  step="0.1"
                  min={1}
                  max={5}
                  value={partialScaleOutAtR}
                  onChange={(e) => setPartialScaleOutAtR(Number(e.target.value))}
                  className="mt-1 font-mono"
                />
                <span className="mt-1 block text-[11px] text-slate-500">
                  Profit multiple at which part of the position is sold to bank gains.
                </span>
              </label>
              <label className="text-xs text-slate-400">
                Runner Trail Mode
                <Select
                  value={runnerTrailMode}
                  onChange={(e) => setRunnerTrailMode(e.target.value as 'EMA_21' | 'SUPERTREND' | 'ATR_CHANDELIER')}
                  className="mt-1"
                >
                  <option value="EMA_21">21 EMA Structure — trail below 21 EMA</option>
                  <option value="SUPERTREND">SuperTrend (10,3) — trail on trend flip</option>
                  <option value="ATR_CHANDELIER">ATR Chandelier (2.5x) — trail by volatility</option>
                </Select>
                <span className="mt-1 block text-[11px] text-slate-500">
                  How the remaining &quot;runner&quot; position is trailed to capture a larger move.
                </span>
              </label>
            </div>
          </div>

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
