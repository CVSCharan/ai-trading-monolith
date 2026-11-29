import { useMemo, useState } from 'react';
import { BookMarked, Search } from 'lucide-react';
import { Badge } from './ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Select } from './ui/select';

type GlossaryCategory = 'ALL' | 'MARKET_OPTIONS' | 'INDICATORS_REGIME' | 'RISK_DISCIPLINE' | 'PLATFORM_IDS';

interface GlossaryTerm {
  term: string;
  code: string;
  category: Exclude<GlossaryCategory, 'ALL'>;
  meaning: string;
  whereUsed: string;
}

const GLOSSARY: GlossaryTerm[] = [
  {
    term: 'Call / Put Option',
    code: 'CE / PE',
    category: 'MARKET_OPTIONS',
    meaning: 'CE (Call European) profits when the underlying rises; PE (Put European) profits when the underlying falls.',
    whereUsed: 'Option Chain, Strategy Builder, Paper & Live Desk',
  },
  {
    term: 'Moneyness (ATM / ITM / OTM)',
    code: 'ATM · ITM · OTM',
    category: 'MARKET_OPTIONS',
    meaning: 'ATM is nearest to spot price; ITM has intrinsic value (higher Delta, lower theta bleed); OTM has zero intrinsic value.',
    whereUsed: 'Strategy Builder (DEEP_ITM_BUY / ATM_BUY)',
  },
  {
    term: 'Put-Call Ratio',
    code: 'PCR',
    category: 'MARKET_OPTIONS',
    meaning: 'Total Put Open Interest divided by Total Call Open Interest. PCR > 1.2 suggests strong put-writing support; < 0.7 suggests overhead call resistance.',
    whereUsed: 'Option Chain',
  },
  {
    term: 'Implied Volatility',
    code: 'IV',
    category: 'MARKET_OPTIONS',
    meaning: 'Market-priced expected annualized volatility embedded in option premiums. High IV inflates option prices and risks IV crush after events.',
    whereUsed: 'Option Chain, Trade Context Panel',
  },
  {
    term: 'Option Delta & Theta',
    code: 'Δ / Θ',
    category: 'MARKET_OPTIONS',
    meaning: 'Delta (Δ) is the option price change per ₹1 spot move (0.50–0.65 ideal for momentum). Theta (Θ) is daily time decay lost by option buyers.',
    whereUsed: 'Option Chain, Greeks Snapshot',
  },
  {
    term: 'Product Types (MIS / NRML / CNC)',
    code: 'MIS · NRML · CNC',
    category: 'MARKET_OPTIONS',
    meaning: 'MIS is intraday margin (auto-squared off at 15:00 IST); NRML is positional F&O; CNC is Cash-and-Carry equity delivery.',
    whereUsed: 'Strategy Builder, Market Scanner',
  },
  {
    term: 'Exponential Moving Average (9 / 21)',
    code: 'EMA 9/21',
    category: 'INDICATORS_REGIME',
    meaning: 'Trend-following averages weighting recent candles. EMA 9 > EMA 21 signals bullish momentum; EMA 9 < EMA 21 signals bearish momentum.',
    whereUsed: 'Strategy Core, Backtests, Live Engine',
  },
  {
    term: 'Session VWAP',
    code: 'VWAP',
    category: 'INDICATORS_REGIME',
    meaning: 'Volume-Weighted Average Price resetting daily at 09:15 IST. Institutional benchmark: price above VWAP favors longs; below favors shorts.',
    whereUsed: 'Live Regime Gate, RuleSpec',
  },
  {
    term: 'Average Directional Index',
    code: 'ADX(14)',
    category: 'INDICATORS_REGIME',
    meaning: 'Measures trend strength (0–100) regardless of direction. ADX < 18–20 indicates sideways chop (CHOP_NO_TRADE) where trend buyers get whipsawed.',
    whereUsed: 'Dashboard Regime Card, Strategy Builder',
  },
  {
    term: 'SuperTrend (10, 3)',
    code: 'SUPERTREND',
    category: 'INDICATORS_REGIME',
    meaning: 'ATR-based trend-following band that flips BULLISH/BEARISH on volatility breakouts and serves as a clean trailing stop level for runners.',
    whereUsed: 'RuleSpec Runner Trail, Regime Gate',
  },
  {
    term: 'Relative Strength Index',
    code: 'RSI(14)',
    category: 'INDICATORS_REGIME',
    meaning: 'Momentum oscillator (0–100). Readings >= 55 confirm bullish impulse; <= 45 confirm bearish pressure without chasing exhausted extremes.',
    whereUsed: 'RuleSpec Confluence Filter, Regime Card',
  },
  {
    term: 'Average True Range',
    code: 'ATR(14)',
    category: 'INDICATORS_REGIME',
    meaning: 'Average candle range including gaps. Used to scale dynamic Stop Losses (1.5× ATR) and Chandelier Trailing Stops (2.5× ATR).',
    whereUsed: 'Position Sizer, Runner Exit Engine',
  },
  {
    term: 'Expectancy per Trade',
    code: 'EXPECTANCY',
    category: 'RISK_DISCIPLINE',
    meaning: '(Win% × Avg Win) − (Loss% × Avg Loss). Positive expectancy—not raw win rate—is what grows capital over 100+ trades.',
    whereUsed: 'Dashboard Analytics, Backtests',
  },
  {
    term: 'Payoff Ratio & Profit Factor',
    code: 'PAYOFF · PF',
    category: 'RISK_DISCIPLINE',
    meaning: 'Payoff Ratio = Avg Win / Avg Loss (aim >= 1.5x–2.5x). Profit Factor = Gross Wins / Gross Losses (aim >= 1.4).',
    whereUsed: 'Dashboard Portfolio Analytics',
  },
  {
    term: 'R-Multiple',
    code: 'R',
    category: 'RISK_DISCIPLINE',
    meaning: 'Trade P&L normalized by initial risk (1R = 1% capital risk). Keeps losses capped at -1.0R while targeting +2.0R to +3.0R+ winners.',
    whereUsed: 'Trade Auditor, Paper Risk Strip',
  },
  {
    term: 'MFE & MAE',
    code: 'MFE / MAE',
    category: 'RISK_DISCIPLINE',
    meaning: 'Max Favorable Excursion (highest unrealized profit) & Max Adverse Excursion (worst drawdown) during a trade. Measures entry accuracy.',
    whereUsed: 'Paper Engine Runner State',
  },
  {
    term: 'EOD Profit Lock & Trailing Floor',
    code: 'PROFIT_LOCK',
    category: 'RISK_DISCIPLINE',
    meaning: 'Stops new entries once daily P&L hits +Daily Profit Target %, or if P&L retraces from peak to the Trailing Profit Floor %—protecting green days.',
    whereUsed: 'Settings → Risk Guardrails, Engine Risk Gate',
  },
  {
    term: 'Consecutive-Loss Cooldown & Max Trades',
    code: 'COOLDOWN · CAP',
    category: 'RISK_DISCIPLINE',
    meaning: 'Automatically pauses entries for N minutes after 2+ consecutive losses and caps total trades/day to prevent revenge trading and overtrading.',
    whereUsed: 'Settings → Risk Guardrails',
  },
  {
    term: '3-Stage Runner Exit (1R BE + 1.5R Scale)',
    code: 'RUNNER_EXIT',
    category: 'RISK_DISCIPLINE',
    meaning: 'Moves SL to breakeven at +1.0R, locks partial profit at +1.5R, and trails the remainder on 21 EMA / SuperTrend to sit through big trends.',
    whereUsed: 'Strategy Builder, Paper Engine, Backtest',
  },
  {
    term: 'Process Discipline Score %',
    code: 'DISCIPLINE %',
    category: 'RISK_DISCIPLINE',
    meaning: 'Percentage of journaled trades that obeyed Entry Window, Stop-Loss, and Regime rules—separating good-process trades from lucky wins.',
    whereUsed: 'Trade Journal, Dashboard Analytics',
  },
  {
    term: 'Instrument Key',
    code: 'NSE_EQ|... · NSE_FO|...',
    category: 'PLATFORM_IDS',
    meaning: 'Canonical Upstox/exchange identifier (e.g. NSE_INDEX|Nifty 50, NSE_EQ|INE002A01018) used to fetch live quotes, candles, and option chains.',
    whereUsed: 'Symbol Search, Watchlist, Market Data API',
  },
  {
    term: 'Idempotency Key',
    code: 'UUID / KEY',
    category: 'PLATFORM_IDS',
    meaning: 'Deterministic hash attached to every live order so network retries or duplicate signals never place double broker orders.',
    whereUsed: 'Live Trading Engine, live_fills table',
  },
  {
    term: 'TOTP / 2FA Secret',
    code: 'RFC 6238',
    category: 'PLATFORM_IDS',
    meaning: 'Time-based 6-digit one-time password required both for Groww broker login automation and step-up verification before enabling Live Trading.',
    whereUsed: 'Settings → Security & 2FA / Brokers',
  },
  {
    term: 'Walk-Forward Validation',
    code: 'OOS GATE',
    category: 'PLATFORM_IDS',
    meaning: 'Splits historical data into rolling in-sample & out-of-sample windows to verify a strategy is not overfit before live promotion.',
    whereUsed: 'Backtests, Live Trading Gate',
  },
  {
    term: 'Kronos AI Forecast Cone',
    code: 'P10 · P50 · P90',
    category: 'PLATFORM_IDS',
    meaning: 'Probabilistic price range (10th, 50th median, 90th percentile) from the isolated Python sidecar. Fails open safely when sidecar is offline.',
    whereUsed: 'Market Pulse & AI',
  },
];

const CATEGORY_LABEL: Record<GlossaryCategory, string> = {
  ALL: 'All Categories',
  MARKET_OPTIONS: 'Market & Options',
  INDICATORS_REGIME: 'Indicators & Regime',
  RISK_DISCIPLINE: 'Risk & Discipline',
  PLATFORM_IDS: 'Platform & IDs',
};

export function NomenclatureGlossary() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<GlossaryCategory>('ALL');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GLOSSARY.filter((item) => {
      if (category !== 'ALL' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.term.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q) ||
        item.whereUsed.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b border-slate-800/70 pb-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-white">
            <BookMarked className="h-4 w-4 text-sky-400" />
            Trading Nomenclature, Metrics &amp; Platform IDs
          </CardTitle>
          <CardDescription>
            Every symbol, indicator, risk metric, and system identifier used across AI Trader ({filtered.length} of {GLOSSARY.length})
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search term or ID…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <Select
            aria-label="Filter glossary category"
            value={category}
            onChange={(e) => setCategory(e.target.value as GlossaryCategory)}
            className="h-8 w-full sm:w-44 text-xs"
          >
            {Object.entries(CATEGORY_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </div>
      </CardHeader>
      <CardContent className="pt-4">
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">No matching nomenclature found.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((item) => (
              <div
                key={item.term}
                className="rounded-xl border border-slate-800 bg-slate-950/65 p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{item.term}</span>
                    <Badge variant="info" className="font-mono text-[10px]">
                      {item.code}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300">{item.meaning}</p>
                </div>
                <div className="pt-2 border-t border-slate-800/70 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                  <span className="truncate">{item.whereUsed}</span>
                  <span className="shrink-0 uppercase tracking-wider text-slate-500">
                    {CATEGORY_LABEL[item.category]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
