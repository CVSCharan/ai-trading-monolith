# Kronos AI + Indian NSE ML Production Pipeline

> **Status:** Authoritative Specification (2026-11-29)  
> **Companion Repo:** [`CVSCharan/Kronos`](https://github.com/CVSCharan/Kronos.git) (MIT License, forked from `shiyu-coder/Kronos`)  
> **Execution Host:** `ai-trading-monolith` (`apps/engine` on Static-IP VPS, SEBI/NSE INSP77559)

---

## 1. Core Architectural Principle: Deterministic Execution + AI Alpha Filtering

`ai-trading-monolith` (`packages/strategy-core` + `apps/engine`) executes **deterministic, auditable trading rules** (`EMA 9/21`, `ORB`, `VWAP`, `RSI`) protected by hardcoded risk guardrails (`ENABLE_LIVE_TRADING=false` fail-closed default, 1% limit buffers, per-trade option SL, `15:00 IST` MIS square-off, operator TOTP 2FA).

**Kronos** is a **pre-trained deep learning foundation model** (decoder-only Transformer, 4.1M–499M parameters) trained on 12B+ historical OHLCV candlesticks. It outputs **probabilistic Monte Carlo future candle paths**, **not** trading orders.

To handle **real cash safely**:
- **Never** run PyTorch/Kronos inside the Bun runtime or synchronously inside `onBarClose()` order placement.
- **Never** let an ML model bypass `strategy-core` stop-losses, idempotency keys, or risk gates.
- Run AI as an **isolated Python FastAPI sidecar** (`KRONOS_API_URL`) that fails open: if offline or slow, `apps/engine` continues executing deterministic `strategy-core` rules safely.

---

## 2. Free Cloud GPU Strategy (Why Kaggle `T4 × 2`)

| Platform | Hardware | Quota | Fit for Kronos |
|---|---|---|---|
| **Kaggle Free Tier (Primary)** | **`2× NVIDIA T4` (32 GB total VRAM)** | **~30 hrs/week guaranteed** (12h max/session) | **Ideal.** `shiyu-coder/Kronos` fine-tuning scripts (`train_tokenizer.py`, `train_predictor.py`) use `torchrun` DDP (`--nproc_per_node=2`), matching Kaggle's dual-T4 setup natively. |
| **Google Colab Free Tier** | `1× NVIDIA T4` (16 GB VRAM) | Dynamic / opaque cutoffs | Good for quick zero-shot experiments; risky for multi-hour training. |
| **Mac Mini (Local Inference)** | Apple Silicon CPU / MPS | Unlimited local | **Zero-shot inference only** (`Kronos-mini` 4.1M or `Kronos-small` 24.7M) + **LightGBM CPU training** (<30s). Do *not* run Kronos DDP fine-tuning locally. |

---

## 3. Five-Stage Pipeline (Raw NSE Data → Real Cash)

### Stage 1: Multi-Tier Indian NSE/BSE Data Lake *(F&O + Penny Stocks + New IPOs)*
Fine-tuning a 25M+ parameter Transformer on only `NIFTY` (~12k `15m` bars/year) causes severe overfitting. At the same time, different Indian market segments require tailored models and execution rules:

- **Data Source:** Upstox Historical Candles API (minute-level history available from **January 2022** onward; paginated in **1-month chunks** per API request; expired F&O contracts require **Upstox Plus**) + full NSE/BSE Instrument Master (`NSE.json.gz` / `BSE.json.gz`).
- **3-Tier Market Universe (`scripts/backfill-nse-candles.ts`):**
  1. **Tier 1 — Index & Top F&O (`NIFTY`, `BANKNIFTY`, `FINNIFTY`, `INDIA VIX`, Top 150–200 F&O):** Full `Kronos` + `LightGBM` + `EMA 9/21` (`5m`/`15m` IST-aligned OHLCV).
  2. **Tier 2 — Smallcaps & Penny Stocks (`NSE_EQ` / `BSE_EQ`, e.g., `₹5–₹150`):** Traded strictly via **`CNC` (Equity Delivery)** to avoid `MIS`/T2T shorting bans, gated by a **liquidity & turnover floor** (`>= ₹1 Cr` daily turnover, `< 1%` spread) and `0.5%–1%` max capital cap to guard against lower-circuit traps.
  3. **Tier 3 — Newly Listed IPOs & Day-1 Movers:** Auto-detected from daily Upstox NSE/BSE Instrument Master additions. Because new IPOs lack 512-bar history for `Kronos`, they are traded via **`ORB_BREAKOUT` + `VWAP_PULLBACK` + Volume Surge (`> 3×` avg) + Market Pulse News** (`CNC`).
- **Strict Chronological Split (Zero Look-Ahead Leakage):**
  - **Train:** `2022-01` $\rightarrow$ `2025-03`
  - **Validation:** `2025-04` $\rightarrow$ `2025-12`
  - **Blind Out-of-Sample Test:** `2026-01` $\rightarrow$ `present` *(untouched until final promotion gate)*

### Stage 2: Fine-Tune `Kronos-small` on Kaggle `T4 × 2`
1. Convert NSE Parquet OHLCV data into **Qlib binary format (`.bin`)** (`open`, `high`, `low`, `close`, `volume`, `amount`).
2. Run `train_tokenizer.py` and `train_predictor.py` (`Kronos-small`, 24.7M params) via `torchrun --nproc_per_node=2` on Kaggle.
3. Benchmark **Fine-Tuned NSE Kronos** vs **Zero-Shot Kronos** on the validation split (directional accuracy + P10–P90 volatility cone calibration).
4. Push versioned model weights to private Hugging Face / object storage.

### Stage 3: Custom Indian F&O Meta-Model (`LightGBM` + Calibration)
Kronos only sees OHLCV — it does **not** see Option Chains, VIX, or expiry decay. Train a fast tabular **LightGBM** meta-model combining:
- **Kronos Forecast Features:** `kronos_expected_return`, `kronos_p10_p90_width`, `kronos_bull_prob`
- **Quantitative Technicals (`strategy-core`):** `EMA 9/21` spread, `ATR(14)`, `VWAP` distance, `RSI(14)`
- **Indian F&O Regime Features:** `India VIX` level & change, `Option Chain PCR`, `IST time-of-day`, `Days to weekly expiry`
- **Calibration:** Apply Isotonic / Platt calibration with purged walk-forward CV so predicted `confidence` (`0.00–1.00`) reflects true empirical win probability.

### Stage 4: Mandatory Real-Cash Promotion Gates
A model version **cannot** be promoted to live execution unless it beats the raw baseline on the **Blind Out-of-Sample Split (`2026-01`+)** net of full Indian statutory costs (brokerage, 0.1% sell STT, stamp duty, GST, SEBI fees, realistic bid-ask slippage):
1. **Walk-Forward Efficiency (WFE)** $\ge 0.50$ (`packages/strategy-core/src/backtest/walk-forward.ts`)
2. **Profit Factor** $\ge 1.35$
3. **Max Drawdown** $< 8\%$
4. **Net Alpha Uplift:** Measurably higher Sharpe/Expectancy than baseline `EMA 9/21` / `ORB` without AI filtering.

### Stage 5: Production Deployment & 3-Phase Live Capital Ramp
- **Inference Sidecar (`services/kronos-api`):** FastAPI server returning `/predict` (`<150ms` cached per 15m bar close) with model version tag and `/health`.
- **Mandatory Live Rollout (Never Start at Full Size):**
  1. **Shadow Mode (2 weeks):** Log AI filter decisions during live `09:15–15:30 IST` sessions alongside paper trades; zero live capital at risk.
  2. **Micro-Live (`1 Lot`):** Enable `ENABLE_LIVE_TRADING=true` with `lots = 1` and `maxDailyLossPct = 1%`. Audit real broker fill slippage vs backtest assumptions.
  3. **Scaled Production:** Enable dynamic ATR sizing (`packages/strategy-core/src/execution/position-sizer.ts`) only after 30+ live trades match expected slippage and win rate.
