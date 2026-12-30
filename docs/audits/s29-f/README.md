# S29-F — Persistent VPS Monitoring Evidence (717 Samples / ~12 Hours)

> **Status:** `IN_PROGRESS` (717/717 uninterrupted samples collected over ~11h56m; 24-hour window and 5 live exchange market sessions continuing)
> **Monitor Service:** `ai-trader-monitor.service` (`systemd`, `User=ubuntu`, `MemoryMax=48M`, bounded 2,000 lines, zero secrets)
> **Window (UTC):** `2026-12-29T15:55:30.904588+00:00` → `2026-12-30T03:51:31.111782+00:00` (`0` missed samples)

## Artifacts
- [s29f_monitor.jsonl](file:///Volumes/CVS%20Sandisk%201TB%20SkyBlue/AI%20Trading/groww-ai-trading-monolith/docs/audits/s29-f/s29f_monitor.jsonl) — Raw 717-sample sanitized telemetry export

## Summary Metrics (717 Uninterrupted Samples)
- **Public Frontend (`https://ai-trader.charan-cvs.dev/`):** `717/717` HTTP `200` (`p50=79.2 ms`, `p95=297.7 ms`, `max=566.2 ms`)
- **VPS-Local Caddy→API `/health`:** `717/717` HTTP `200` (`p50=279.9 ms`, **`p95=296.1 ms`**, `p99=411.3 ms`, `max=2527.0 ms`)
- **Unauthenticated & Internal Isolation:** `unauth_status=401` (`717/717`), `metrics_status=403` (`717/717`), `ready_ext_status=403` (`717/717`)
- **Engine Readiness & Leadership:** `engine_ready=True` (`717/717`), `engine_leader=True` (`717/717`)
- **Host RAM Headroom (`952 MiB`):** `min=32.7%`, `avg=41.4%`, `max=45.4%`
- **Container Restarts / OOM Kills:** `0` restarts and `false` OOMs across `ai-trader-api`, `ai-trader-caddy`, and `ai-trader-engine`
