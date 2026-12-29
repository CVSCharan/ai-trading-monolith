import http.client
import json
import math
import ssl
import socket
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

API_HOST = "ai-trader-api.charan-cvs.dev"
API_IP = "129.225.122.202"
WEB_HOST = "ai-trader.charan-cvs.dev"
ITERATIONS = 61
INTERVAL_SEC = 60
OUT_PATH = Path("/Users/cvs/.gemini/antigravity/brain/7197c640-9e85-4679-999b-ceb3ff3e5b8d/scratch/s29e4_soak.jsonl")

ctx = ssl.create_default_context()


class SNIHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, host, port, connect_ip=None, **kwargs):
        super().__init__(host, port, **kwargs)
        self._connect_ip = connect_ip

    def connect(self):
        target = self._connect_ip or self.host
        raw = socket.create_connection((target, self.port), self.timeout)
        self.sock = ctx.wrap_socket(raw, server_hostname=self.host)


def percentile(vals, p):
    if not vals:
        return None
    s = sorted(vals)
    idx = math.ceil((p / 100.0) * len(s)) - 1
    idx = max(0, min(idx, len(s) - 1))
    return round(s[idx], 1)


def parse_mib(mem_usage_str):
    part = mem_usage_str.split("/")[0].strip()
    if part.endswith("GiB"):
        return round(float(part[:-3]) * 1024.0, 2)
    if part.endswith("MiB"):
        return round(float(part[:-3]), 2)
    if part.endswith("KiB"):
        return round(float(part[:-3]) / 1024.0, 2)
    return 0.0


def run_ssh_probe():
    cmd = (
        "free -m | awk '/^Mem:/{print \"MEM|\"$2\"|\"$3\"|\"$4\"|\"$7} /^Swap:/{print \"SWAP|\"$2\"|\"$3}'; "
        "vmstat 1 2 | tail -n 1 | awk '{print \"VMSTAT|\"$7\"|\"$8\"|\"$15}'; "
        "df -h / | tail -n 1 | awk '{print \"DF|\"$5}'; "
        "docker stats --no-stream --format 'STATS|{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.MemPerc}}'; "
        "docker inspect --format 'INSP|{{.Name}}|{{.RestartCount}}|{{.State.OOMKilled}}|{{.State.Status}}' ai-trader-api ai-trader-caddy ai-trader-engine; "
        "echo -n 'READY|'; curl -sS --max-time 5 http://127.0.0.1:3001/ready || echo 'ERR'"
    )
    res = subprocess.run(["ssh", "ai-trader", cmd], capture_output=True, text=True, timeout=25)
    if res.returncode != 0:
        return {"ssh_ok": False, "err": res.stderr.strip()[:200]}

    data = {"ssh_ok": True, "containers": {}}
    for line in res.stdout.splitlines():
        parts = line.strip().split("|")
        if not parts:
            continue
        tag = parts[0]
        if tag == "MEM" and len(parts) >= 5:
            total = int(parts[1])
            avail = int(parts[4])
            data["mem_total_mib"] = total
            data["mem_used_mib"] = int(parts[2])
            data["mem_avail_mib"] = avail
            data["mem_headroom_pct"] = round((avail / total) * 100.0, 1) if total else 0.0
        elif tag == "SWAP" and len(parts) >= 3:
            data["swap_total_mib"] = int(parts[1])
            data["swap_used_mib"] = int(parts[2])
        elif tag == "VMSTAT" and len(parts) >= 4:
            data["si"] = int(parts[1])
            data["so"] = int(parts[2])
            idle = int(parts[3])
            data["cpu_busy_pct"] = round(100.0 - idle, 1)
        elif tag == "DF" and len(parts) >= 2:
            data["disk_pct"] = int(parts[1].rstrip("%"))
        elif tag == "STATS" and len(parts) >= 5:
            name = parts[1].lstrip("/")
            c = data["containers"].setdefault(name, {})
            c["cpu_pct"] = float(parts[2].rstrip("%"))
            c["mem_mib"] = parse_mib(parts[3])
            c["mem_pct"] = float(parts[4].rstrip("%"))
        elif tag == "INSP" and len(parts) >= 5:
            name = parts[1].lstrip("/")
            c = data["containers"].setdefault(name, {})
            c["restarts"] = int(parts[2])
            c["oom_killed"] = parts[3].lower() == "true"
            c["status"] = parts[4]
        elif tag == "READY" and len(parts) >= 2:
            raw_ready = "|".join(parts[1:])
            try:
                rj = json.loads(raw_ready)
                data["engine_ready"] = bool(rj.get("ready"))
                data["engine_leader"] = bool(rj.get("leader"))
            except Exception:
                data["engine_ready"] = False
                data["engine_leader"] = False
    return data


def main():
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text("")
    start_utc = datetime.now(timezone.utc).isoformat()
    start_mono = time.monotonic()
    api_conn = SNIHTTPSConnection(API_HOST, 443, connect_ip=API_IP, context=ctx, timeout=15)
    web_conn = SNIHTTPSConnection(WEB_HOST, 443, context=ctx, timeout=15)

    records = []
    for i in range(1, ITERATIONS + 1):
        loop_t0 = time.monotonic()
        ts = datetime.now(timezone.utc).isoformat()
        rec = {"i": i, "ts_utc": ts}

        for attempt in range(2):
            try:
                t0 = time.perf_counter()
                api_conn.request("GET", "/health", headers={"Host": API_HOST})
                r_h = api_conn.getresponse()
                _ = r_h.read()
                rec["health_ms"] = round((time.perf_counter() - t0) * 1000.0, 1)
                rec["health_status"] = r_h.status

                api_conn.request("GET", "/api/trades/recent", headers={"Host": API_HOST})
                r_u = api_conn.getresponse()
                _ = r_u.read()
                rec["unauth_status"] = r_u.status
                break
            except Exception as e:
                try:
                    api_conn.close()
                except Exception:
                    pass
                api_conn = SNIHTTPSConnection(API_HOST, 443, connect_ip=API_IP, context=ctx, timeout=15)
                if attempt == 1:
                    rec["health_status"] = 0
                    rec["health_err"] = str(e)[:120]

        for attempt in range(2):
            try:
                web_conn.request("GET", "/", headers={"Host": WEB_HOST})
                r_w = web_conn.getresponse()
                _ = r_w.read()
                rec["web_status"] = r_w.status
                break
            except Exception as e:
                try:
                    web_conn.close()
                except Exception:
                    pass
                web_conn = SNIHTTPSConnection(WEB_HOST, 443, context=ctx, timeout=15)
                if attempt == 1:
                    rec["web_status"] = 0

        try:
            rec.update(run_ssh_probe())
        except Exception as e:
            rec["ssh_ok"] = False
            rec["err"] = str(e)[:120]

        records.append(rec)
        with OUT_PATH.open("a") as f:
            f.write(json.dumps(rec) + "\n")

        print(
            f"[{i:02d}/{ITERATIONS}] {ts} web={rec.get('web_status')} health={rec.get('health_status')} ({rec.get('health_ms')}ms) "
            f"unauth={rec.get('unauth_status')} avail={rec.get('mem_avail_mib')}MiB ({rec.get('mem_headroom_pct')}%) "
            f"swap={rec.get('swap_used_mib')}MiB si={rec.get('si')} so={rec.get('so')} "
            f"cpu={rec.get('cpu_busy_pct')}% ready={rec.get('engine_ready')}/leader={rec.get('engine_leader')}",
            flush=True,
        )

        if i < ITERATIONS:
            elapsed = time.monotonic() - loop_t0
            sleep_for = max(1.0, INTERVAL_SEC - elapsed)
            time.sleep(sleep_for)

    api_conn.close()
    web_conn.close()
    end_utc = datetime.now(timezone.utc).isoformat()
    duration_sec = round(time.monotonic() - start_mono, 1)

    latencies = [r["health_ms"] for r in records if r.get("health_status") == 200 and "health_ms" in r]
    http_5xx = sum(1 for r in records if 500 <= (r.get("health_status") or 0) < 600)
    health_ok = sum(1 for r in records if r.get("health_status") == 200)
    web_ok = sum(1 for r in records if r.get("web_status") == 200)
    unauth_ok = sum(1 for r in records if r.get("unauth_status") == 401)
    ssh_records = [r for r in records if r.get("ssh_ok")]
    avails = [r["mem_avail_mib"] for r in ssh_records if "mem_avail_mib" in r]
    headrooms = [r["mem_headroom_pct"] for r in ssh_records if "mem_headroom_pct" in r]
    swaps = [r["swap_used_mib"] for r in ssh_records if "swap_used_mib" in r]
    sis = [r["si"] for r in ssh_records if "si" in r]
    sos = [r["so"] for r in ssh_records if "so" in r]
    cpus = [r["cpu_busy_pct"] for r in ssh_records if "cpu_busy_pct" in r]
    disks = [r["disk_pct"] for r in ssh_records if "disk_pct" in r]

    summary = {
        "start_utc": start_utc,
        "end_utc": end_utc,
        "duration_sec": duration_sec,
        "samples": len(records),
        "web_ok": web_ok,
        "health_ok": health_ok,
        "http_5xx": http_5xx,
        "unauth_401_ok": unauth_ok,
        "latency_ms": {
            "min": round(min(latencies), 1) if latencies else None,
            "p50": percentile(latencies, 50),
            "p95": percentile(latencies, 95),
            "p99": percentile(latencies, 99),
            "max": round(max(latencies), 1) if latencies else None,
        },
        "ram_avail_mib": {"min": min(avails) if avails else None, "avg": round(sum(avails) / len(avails), 1) if avails else None, "max": max(avails) if avails else None},
        "ram_headroom_pct": {"min": min(headrooms) if headrooms else None, "avg": round(sum(headrooms) / len(headrooms), 1) if headrooms else None, "max": max(headrooms) if headrooms else None},
        "swap_used_mib": {"min": min(swaps) if swaps else None, "max": max(swaps) if swaps else None},
        "vmstat_si_max": max(sis) if sis else None,
        "vmstat_so_max": max(sos) if sos else None,
        "host_cpu_pct": {"avg": round(sum(cpus) / len(cpus), 1) if cpus else None, "max": max(cpus) if cpus else None},
        "disk_pct_max": max(disks) if disks else None,
        "engine_ready_ok": sum(1 for r in ssh_records if r.get("engine_ready")),
        "engine_leader_ok": sum(1 for r in ssh_records if r.get("engine_leader")),
        "containers": {},
    }

    for cname in ["ai-trader-api", "ai-trader-caddy", "ai-trader-engine"]:
        cs = [r["containers"][cname] for r in ssh_records if cname in r.get("containers", {})]
        if cs:
            mems = [c["mem_mib"] for c in cs if "mem_mib" in c]
            summary["containers"][cname] = {
                "max_restarts": max(c.get("restarts", 0) for c in cs),
                "any_oom": any(c.get("oom_killed", False) for c in cs),
                "mem_mib_min": min(mems) if mems else None,
                "mem_mib_max": max(mems) if mems else None,
            }

    print("SUMMARY_JSON:" + json.dumps(summary, indent=2), flush=True)


if __name__ == "__main__":
    main()
