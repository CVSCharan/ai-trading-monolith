"""
Kronos AI Forecast Sidecar (FastAPI)
Runs isolated from Bun/TypeScript so PyTorch inference never blocks order execution.
Usage:
  uvicorn main:app --host 127.0.0.1 --port 8002
"""

import os
from contextlib import asynccontextmanager
from typing import List
import numpy as np
import pandas as pd
from fastapi import FastAPI
from pydantic import BaseModel

MODEL_ID = os.getenv("KRONOS_MODEL_ID", "NeoQuasar/Kronos-mini")
predictor = None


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
    close: float
    volume: float = 0.0


class PredictRequest(BaseModel):
    symbol: str = "NIFTY"
    timeframe: str = "15m"
    horizon: int = 12
    candles: List[CandleInput]


@app.get("/health")
def health():
    return {"status": "ok", "modelId": MODEL_ID, "kronosLoaded": predictor is not None}


@app.post("/predict")
def predict(req: PredictRequest):
    last_close = float(req.candles[-1].close)

    if predictor is not None:
        df = pd.DataFrame([c.model_dump() for c in req.candles])
        # Monte Carlo sampling with KronosPredictor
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
        # Volatility-calibrated drift fallback when kronos weights are not yet downloaded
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

    return {
        "engine": engine,
        "lastClose": round(last_close, 2),
        "p10": round(p10, 2),
        "p50": round(p50, 2),
        "p90": round(p90, 2),
        "expectedReturnPct": round(expected_return_pct, 3),
        "coneWidthPct": round(cone_width_pct, 3),
        "bias": bias,
    }


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("KRONOS_HOST", "127.0.0.1")
    port = int(os.getenv("KRONOS_PORT", "8002"))
    uvicorn.run(app, host=host, port=port)
