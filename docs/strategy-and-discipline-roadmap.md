# Strategy Builder, Accuracy & Rule-Discipline Roadmap

> **Purpose:** Context retrieval & progress tracker for evolving AI Trader from a fixed `9/21 EMA` template runner into a **composable quantitative setup builder** governed by **expectancy, setup accuracy, and server-enforced EOD profit & mindset discipline**.

---

## Core Design Principles

1. **Composable Setups Over Blind Templates:**
   Strategies must be built from modular, inspectable rules:
   - **Regime Filter** (when *not* to trade — e.g., `ADX`, `ATR%`, `MarketPulse` regime)
   - **Confluence Entry Blocks** (`ALL` / `ANY` + `Min Score` across `EMA`, `VWAP`, `RSI`, `SuperTrend`, `ORB`, `PCR/OI`)
   - **Structured Exits** (`ATR` Stop Loss, `1R` Breakeven move, Trailing SL, Time-Stop, `15:00 IST` EOD square-off)
2. **Expectancy & Accuracy Over Raw Win Rate:**
   - Optimize for `Expectancy = (Win% × AvgWin) − (Loss% × AvgLoss)`, `Profit Factor >= 1.4`, `Payoff Ratio`, and `MFE / MAE` (Max Favorable vs Max Adverse Excursion) rather than win rate alone.
   - Require out-of-sample Walk-Forward validation before promoting a strategy from Backtest → Paper → Live.
3. **Rule Adherence & EOD Profit Lock (Mindset Engine):**
   - Protect green days with an EOD Profit Target & Trailing Profit Floor.
   - Prevent revenge trading and overtrading with consecutive-loss cooldowns and daily trade caps.
   - Separate **Process Discipline %** (`Rule Followed?`) from trade P&L in the Trade Auditor.

---

## Implementation Progress Tracker

| Phase | Scope | Status | Key Deliverables |
| --- | --- | --- | --- |
| **Phase 1** | **Mindset & EOD Profit Lock Guardrails** | `COMPLETED` | `dailyProfitTargetPct`, `profitLockFloorPct`, `maxTradesPerDay`, `consecutiveLossCooldownMins` across `shared`, `api`, `engine`, and `SettingsPage` |
| **Phase 2** | **Indicator Library & Custom Rule Builder** | `COMPLETED` | `VWAP`, `RSI(14)`, `ADX(14)`, `SuperTrend` in `packages/strategy-core`; `RuleSpec` Regime & 3-Stage Runner Evaluator + builder UI in `StrategyBuilderPage` |
| **Phase 3** | **Accuracy, Risk & Rule-Adherence** | `COMPLETED` | Pre-Trade Risk & Size Calculator (`PaperTradingPage`), Portfolio Exposure (`DashboardPage`), `RuleSpec` Backtest wiring, `R-Multiple` & Rule Adherence % (`TradeAuditorPage` / `TradeJournalCard`), and Live Market Regime Widget (`/api/market/regime`) |
| **Phase 4** | **Paper Engine 3-Stage Runner & Aggregate Analytics** | `COMPLETED` | Live `evaluateRunnerExit()` + `MFE`/`MAE` tracking in `PaperTradingEngine.updateMarkToMarket`, plus `payoffRatio`, `avgRMultiple`, and `disciplineScorePct` in `/api/trades/analytics` & `DashboardPage` |

---

## Risk Management & Portfolio Heat Specification

1. **Pre-Trade Risk Strip (`PaperTradingPage` & `LiveTradingPage`):**
   - Uses `calculatePositionSize()` (`packages/strategy-core`) with user `perTradeRiskPct` (default `1%`) and Stop-Loss distance to compute **Suggested Qty**, **Max ₹ Risk at SL**, **% Capital Allocated**, **Risk:Reward Ratio**, and **Est. Round-Trip Charges** (`cost-calculator.ts`).
2. **Portfolio Heat & Exposure Gauge (`DashboardPage` & Engine):**
   - Tracks total open exposure / risk across active positions vs available capital (`maxPortfolioHeatPct` target `<= 5%`).
3. **Post-Trade R-Multiple & Rule Adherence (`TradeAuditorPage`):**
   - Evaluates each closed trade in `R` multiples (`Net P&L / Initial Risk`) alongside `MFE`/`MAE` and rule compliance.

---

## Phase 1 Technical Specification (EOD Profit Lock & Discipline Guardrails)

### Guardrail Parameters (`RiskLimits`)
- `dailyProfitTargetPct` (optional `number | null`, `0.5% – 50%`): When daily realized + MTM P&L reaches `+dailyProfitTargetPct%` of day-start capital, **new entries are blocked** for the remainder of the IST session to lock EOD profit.
- `profitLockFloorPct` (optional `number | null`, `0.1% – 25%`): Trailing EOD profit floor. Once intraday peak P&L reaches `dailyProfitTargetPct * 0.75` (or `profitLockFloorPct * 1.5`), if P&L retraces down to `+profitLockFloorPct%`, new entries are locked.
- `maxTradesPerDay` (optional `number | null`, `1 – 50`): Hard cap on closed + open trades per IST trading day to prevent overtrading in choppy regimes.
- `consecutiveLossCooldownMins` (optional `number | null`, `0 – 240`): Cooldown window (in minutes) enforced after `2+` consecutive losing trades to prevent revenge trading.

### Enforcement Points
1. **`packages/shared`**: `RiskLimits` interface (`types.ts`), `DEFAULT_RISK_LIMITS` (`constants.ts`), and pure `evaluateDisciplineGuardrails(...)` helper so both `engine` and `api` share identical, unit-tested logic.
2. **`apps/api`**: `PATCH /api/user/risk-limits` Zod schema (`routes/user.ts`) persists all discipline guardrails in `users.risk_limits` and writes an `AUDIT_LOG` entry.
3. **`apps/engine`**: `PaperTradingService.checkRiskLimits` & `LiveTradingService.checkRiskLimits` evaluate `evaluateDisciplineGuardrails(...)` before opening any new position.
4. **`apps/web`**: `SettingsPage` → **Risk Guardrails** tab exposes inputs for `Daily Profit Target %`, `Trailing Profit Lock %`, `Max Trades / Day`, and `Loss Cooldown (mins)`.

---

## Phase 2 Technical Specification (Market Regime & 3-Stage Runner Capture)

### 1. Bullish vs. Bearish vs. Chop Determination (`evaluateRuleSetup`)
- **Trending Bullish (`CE` / Long):** `ADX(14) >= minAdx` (default `18`) + `Price > Session VWAP` + `9 EMA > 21 EMA` + `SuperTrend(10,3) === BULLISH` + `RSI(14) >= 55` (meeting `minConfluence`).
- **Trending Bearish (`PE` / Short):** `ADX(14) >= minAdx` + `Price < Session VWAP` + `9 EMA < 21 EMA` + `SuperTrend(10,3) === BEARISH` + `RSI(14) <= 45` (meeting `minConfluence`).
- **Chop / No-Trade (`CHOP_NO_TRADE`):** `ADX(14) < minAdx` or confluence below threshold → stay flat to avoid theta decay and whipsaws.

### 2. Options System Risk Rules
- **Asymmetric Expectancy:** Target minimum `1:2` to `1:3` Risk-Reward (`>= 1.5` minimum in Pre-Trade Risk Strip).
- **Delta & Expiry Discipline:** Prefer ATM or 1-step ITM (`Delta ~0.50–0.65`) for directional momentum; avoid fresh long-option entries late on expiry day without ATR expansion.
- **Portfolio Heat & Concentration:** Keep total open risk `<= 3%–5%` of capital and avoid stacking correlated single-direction index positions.

### 3. 3-Stage Big-Move Capture (`evaluateRunnerExit`)
1. **Stage 1 — Hard Protection (`0 → +1R`):** Initial ATR-based Stop Loss (`1.5× ATR`).
2. **Stage 2 — De-Risk to Breakeven (`+1R` to `+1.5R`):** Move SL to breakeven at `+1.0R`; scale out `50%` at `+1.5R` to lock profit and remove emotional pressure.
3. **Stage 3 — Structure Trail (`+1.5R → Big Move`):** Trail remaining `50%` runner on `21 EMA`, `SuperTrend(10,3)`, or `ATR Chandelier (2.5×)` until structure breaks or `15:00 IST` square-off.
