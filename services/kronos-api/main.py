"""
Kronos AI Forecast Sidecar (FastAPI)
Runs isolated from Bun/TypeScript so PyTorch inference never blocks order execution.
Usage:
  uvicorn main:app --host 127.0.0.1 --port 8002
"""

import os
import time
from contextlib import asynccontextmanager
from typing import Dict, List, Tuple
import numpy as np
import pandas as pd
from fastapi import FastAPI
from pydantic import BaseModel, Field

MODEL_ID = os.getenv("KRONOS_MODEL_ID", "NeoQuasar/Kronos-mini")
CACHE_TTL_SEC = int(os.getenv("KRONOS_CACHE_TTL_SEC", "60"))
predictor = None
_prediction_cache: Dict[Tuple[str, str, int, str], Tuple[float, dict]] = {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global predictor
    try:
        import torch  # type: ignore[import-not-found]
        from kronos import KronosPredictor  # type: ignore[import-not-found]

        device = "mps" if torch.backends.mps.is_available() else ("cuda" if torch.cuda.is_available() else "cpu")
        predictor = KronosPredictor.from_pretrained(MODEL_ID, device=device)
    except Exception as exc:
        print(f"[kronos-api] Running in statistical fallback mode (Kronos package not loaded: {exc})")
        predictor = None
    yield


app = FastAPI(title="Kronos NSE AI Sidecar", version="1.0.0", lifespan=lifespan)


class CandleInput(BaseModel):
    timestamp: str
    open: float
    high: float
    low: float
    close: float = Field(gt=0)
    volume: float = Field(default=0.0, ge=0.0)


class PredictRequest(BaseModel):
    symbol: str = Field(default="NIFTY", min_length=1, max_length=50)
    timeframe: str = Field(default="15m", min_length=2, max_length=10)
    horizon: int = Field(default=12, ge=1, le=64)
    candles: List[CandleInput] = Field(min_length=2, max_length=1024)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "modelId": MODEL_ID,
        "kronosLoaded": predictor is not None,
        "cacheEntries": len(_prediction_cache),
    }


@app.post("/predict")
def predict(req: PredictRequest):
    last_ts = req.candles[-1].timestamp
    cache_key = (req.symbol.upper(), req.timeframe, req.horizon, last_ts)
    now = time.monotonic()
    cached = _prediction_cache.get(cache_key)
    if cached and (now - cached[0]) < CACHE_TTL_SEC:
        return cached[1]

    last_close = float(req.candles[-1].close)

    if predictor is not None:
        df = pd.DataFrame([c.model_dump() for c in req.candles])
        forecast_df = predictor.predict(
            df=df[["open", "high", "low", "close", "volume"]],
            pred_len=req.horizon,
        )
        closes = np.asarray(forecast_df["close"], dtype=float)
        p50 = float(closes[-1])
        std_est = float(np.std(closes)) if len(closes) > 1 else last_close * 0.005
        p10 = p50 - 1.28 * std_est
        p90 = p50 + 1.28 * std_est
        engine = f"kronos:{MODEL_ID}"
    else:
        close_arr = np.asarray([c.close for c in req.candles], dtype=float)
        returns = np.diff(close_arr) / np.where(close_arr[:-1] > 0, close_arr[:-1], 1.0)
        vol = float(np.std(returns)) if len(returns) > 5 else 0.003
        drift = float(np.mean(returns[-16:])) if len(returns) > 16 else 0.0
        horizon_vol = vol * float(np.sqrt(req.horizon))
        p50 = last_close * (1.0 + drift * req.horizon)
        p10 = last_close * (1.0 + drift * req.horizon - 1.28 * horizon_vol)
        p90 = last_close * (1.0 + drift * req.horizon + 1.28 * horizon_vol)
        engine = "calibrated-volatility-baseline"

    expected_return_pct = ((p50 - last_close) / last_close) * 100.0
    cone_width_pct = ((p90 - p10) / last_close) * 100.0
    bias = "BULLISH" if expected_return_pct > 0.15 else ("BEARISH" if expected_return_pct < -0.15 else "NEUTRAL")

    result = {
        "engine": engine,
        "lastClose": round(last_close, 2),
        "p10": round(p10, 2),
        "p50": round(p50, 2),
        "p90": round(p90, 2),
        "expectedReturnPct": round(expected_return_pct, 3),
        "coneWidthPct": round(cone_width_pct, 3),
        "bias": bias,
    }

    if len(_prediction_cache) > 256:
        _prediction_cache.clear()
    _prediction_cache[cache_key] = (now, result)
    return result


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("KRONOS_HOST", "127.0.0.1")
    port = int(os.getenv("KRONOS_PORT", "8002"))
    uvicorn.run(app, host=host, port=port)
