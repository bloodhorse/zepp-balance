#!/usr/bin/env python3
"""
zabbix2w2w — pulls active problems from Zabbix and pushes to w2w server.
one iteration = one POST to /screen/<channel>. loop mode = every --interval sec.

usage:
    zabbix2w2w.py                    # run once, default channel "zabbix"
    zabbix2w2w.py --loop -i 30       # every 30 sec
    zabbix2w2w.py -c zbx -s 3        # channel zbx, severity >= 3 (average)

config:
    ZBX_CONFIG or ~/path/to/config.env  — zabbix creds
    W2W_ENV    or ~/wrk/w2w/.env        — w2w url + token
"""

import argparse
import json
import os
import ssl
import sys
import time
import urllib.request
import urllib.error
from pathlib import Path

SEVERITY_NAME = {0: "?", 1: "INF", 2: "WAR", 3: "AVG", 4: "HI", 5: "DIS"}
PROBLEM_LIMIT = 100


def parse_env(p: Path):
    env = {}
    if not p.exists():
        return env
    for line in p.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip("'\"")
    return env


def load_configs():
    zbx_path = Path(os.environ.get("ZBX_CONFIG", str(Path.home() / "path/to/config.env")))
    w2w_path = Path(os.environ.get("W2W_ENV", str(Path.home() / "wrk/w2w/.env")))
    zbx = parse_env(zbx_path)
    w2w = parse_env(w2w_path)

    url = zbx.get("ZABBIX_URL", "")
    if url and not url.endswith("/api_jsonrpc.php"):
        url += "/api_jsonrpc.php"
    token = zbx.get("ZABBIX_API_TOKEN", "")
    verify_ssl = zbx.get("VERIFY_SSL", "false").lower() in ("true", "1", "yes")
    if not url or not token:
        sys.exit(f"[!] ZABBIX_URL/ZABBIX_API_TOKEN not found in {zbx_path}")

    w2w_url = w2w.get("W2W_URL") or f"http://127.0.0.1:{w2w.get('W2W_PORT', '7843')}"
    w2w_token = w2w.get("W2W_TOKEN", "")
    if not w2w_token:
        sys.exit(f"[!] W2W_TOKEN not found in {w2w_path}")

    return {
        "zbx_url": url, "zbx_token": token, "verify_ssl": verify_ssl,
        "w2w_url": w2w_url, "w2w_token": w2w_token,
    }


def zabbix_api(method, params, url, token, verify_ssl=False):
    req = urllib.request.Request(
        url,
        data=json.dumps({"jsonrpc": "2.0", "method": method, "params": params, "id": 1}).encode(),
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
    )
    ctx = ssl.create_default_context()
    if not verify_ssl:
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
    with urllib.request.urlopen(req, timeout=10, context=ctx) as r:
        data = json.loads(r.read())
        if "error" in data:
            raise RuntimeError(f"zabbix: {data['error']}")
        return data.get("result")


def fetch_problems(url, token, verify_ssl, min_severity=0, max_days=60):
    params = {
        "output": ["eventid", "objectid", "clock", "name", "severity"],
        "source": 0, "object": 0,
        "suppressed": False, "acknowledged": False, "recent": False,
        "limit": PROBLEM_LIMIT,
        "sortfield": ["eventid"], "sortorder": "DESC",
    }
    if min_severity > 0:
        params["severities"] = list(range(min_severity, 6))
    if max_days > 0:
        params["time_from"] = int(time.time()) - max_days * 86400

    problems = zabbix_api("problem.get", params, url, token, verify_ssl) or []
    if not problems:
        return []

    trigger_ids = list({p["objectid"] for p in problems})
    triggers = zabbix_api("trigger.get", {
        "triggerids": trigger_ids,
        "output": ["triggerid"],
        "selectHosts": ["host"],
        "monitored": True, "skipDependent": True,
    }, url, token, verify_ssl) or []

    host_map = {}
    for t in triggers:
        hs = t.get("hosts") or []
        if hs:
            host_map[t["triggerid"]] = hs[0].get("host", "?")

    rows = []
    for p in problems:
        tid = p["objectid"]
        if tid not in host_map:
            continue
        rows.append({
            "sev": SEVERITY_NAME.get(int(p.get("severity", 0)), "?"),
            "sev_num": int(p.get("severity", 0)),
            "host": host_map[tid],
            "name": p.get("name", "?"),
            "started_at": int(p.get("clock", "0")),
            "eventid": p["eventid"],
        })
    rows.sort(key=lambda r: (-r["sev_num"], -r["started_at"]))
    return rows


def push_w2w(w2w_url, w2w_token, channel, payload):
    body = json.dumps(payload).encode()
    req = urllib.request.Request(
        f"{w2w_url}/screen/{channel}", data=body, method="POST",
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {w2w_token}"},
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read()


def tick(cfg, channel, min_severity, max_days):
    rows = fetch_problems(cfg["zbx_url"], cfg["zbx_token"], cfg["verify_ssl"], min_severity, max_days)
    payload = {
        "title": "ZBX",
        "count": len(rows),
        "updated_at": int(time.time()),
        "rows": rows,
    }
    push_w2w(cfg["w2w_url"], cfg["w2w_token"], channel, payload)
    return len(rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("-c", "--channel", default="zabbix")
    ap.add_argument("-s", "--severity", type=int, default=0, help="min severity 0..5")
    ap.add_argument("-m", "--max-days", type=int, default=60)
    ap.add_argument("--loop", action="store_true", help="keep running in a loop")
    ap.add_argument("-i", "--interval", type=int, default=30, help="seconds between ticks in --loop")
    args = ap.parse_args()

    cfg = load_configs()
    print(f"[*] zbx={cfg['zbx_url']} -> w2w={cfg['w2w_url']}/screen/{args.channel}", flush=True)

    while True:
        try:
            n = tick(cfg, args.channel, args.severity, args.max_days)
            print(f"[{time.strftime('%H:%M:%S')}] pushed {n} problems", flush=True)
        except Exception as e:
            print(f"[{time.strftime('%H:%M:%S')}] err: {e}", file=sys.stderr, flush=True)
        if not args.loop:
            return
        time.sleep(args.interval)


if __name__ == "__main__":
    main()
