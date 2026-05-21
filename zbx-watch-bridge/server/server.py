#!/usr/bin/env python3
"""
w2w server — terminal-to-watch
zero deps, stdlib only.

endpoints:
  POST /screen/<channel>   body = JSON or plain text. stores channel state
  GET  /screen/<channel>   returns current state
  GET  /screen             list channels
  GET  /healthz            ping

auth: Authorization: Bearer $W2W_TOKEN on all /screen* (healthz has no auth)
"""

import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# .env next to the script or one level up
def load_env():
    for p in [Path(__file__).parent / ".env", Path(__file__).parent.parent / ".env"]:
        if p.exists():
            for line in p.read_text().splitlines():
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip("'\""))
            return

load_env()

TOKEN = os.environ.get("W2W_TOKEN", "")
PORT = int(os.environ.get("W2W_PORT", "7843"))
MAX_BODY = 64 * 1024  # 64kb is enough for a message

if not TOKEN:
    print("[!] W2W_TOKEN is not set — server will not start", file=sys.stderr)
    sys.exit(1)

# channel state: { payload: <dict|str>, updated_at: int, seq: int, kind: "json"|"text" }
channels = {}
seq_counter = 0


def now_ts():
    return int(time.time())


class Handler(BaseHTTPRequestHandler):
    server_version = "w2w/0.1"

    def log_message(self, fmt, *args):
        sys.stderr.write(f"[{time.strftime('%H:%M:%S')}] {self.address_string()} {fmt % args}\n")

    def _check_auth(self):
        h = self.headers.get("Authorization", "")
        if h != f"Bearer {TOKEN}":
            self._send_json(401, {"error": "unauthorized"})
            return False
        return True

    def _send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _parse_channel(self):
        # /screen/<name> or /screen
        parts = [p for p in self.path.split("?")[0].split("/") if p]
        if len(parts) == 1 and parts[0] == "screen":
            return None  # list channels
        if len(parts) == 2 and parts[0] == "screen":
            name = parts[1]
            if not name.replace("-", "").replace("_", "").isalnum() or len(name) > 32:
                return False
            return name
        return False  # invalid path

    def do_GET(self):
        if self.path == "/healthz":
            return self._send_json(200, {"ok": True, "ts": now_ts()})

        if not self._check_auth():
            return

        ch = self._parse_channel()
        if ch is False:
            return self._send_json(404, {"error": "not found"})
        if ch is None:
            # list channels
            return self._send_json(200, {
                "channels": [
                    {"name": k, "updated_at": v["updated_at"], "seq": v["seq"], "kind": v["kind"]}
                    for k, v in channels.items()
                ]
            })
        if ch not in channels:
            return self._send_json(404, {"error": "channel not found", "channel": ch})
        c = channels[ch]
        return self._send_json(200, {
            "channel": ch,
            "kind": c["kind"],
            "payload": c["payload"],
            "updated_at": c["updated_at"],
            "seq": c["seq"],
        })

    def do_POST(self):
        if not self._check_auth():
            return
        ch = self._parse_channel()
        if ch is False or ch is None:
            return self._send_json(400, {"error": "specify /screen/<channel>"})

        length = int(self.headers.get("Content-Length", "0"))
        if length > MAX_BODY:
            return self._send_json(413, {"error": "too large"})
        raw = self.rfile.read(length).decode("utf-8", errors="replace") if length else ""

        ctype = (self.headers.get("Content-Type") or "").lower()
        kind = "json" if "json" in ctype else "text"
        if kind == "json":
            try:
                payload = json.loads(raw)
            except Exception as e:
                return self._send_json(400, {"error": f"bad json: {e}"})
        else:
            payload = raw

        global seq_counter
        seq_counter += 1
        channels[ch] = {
            "payload": payload,
            "updated_at": now_ts(),
            "seq": seq_counter,
            "kind": kind,
        }
        return self._send_json(200, {"ok": True, "channel": ch, "seq": seq_counter})

    def do_DELETE(self):
        if not self._check_auth():
            return
        ch = self._parse_channel()
        if ch is False or ch is None:
            return self._send_json(400, {"error": "specify /screen/<channel>"})
        if ch in channels:
            del channels[ch]
        return self._send_json(200, {"ok": True})


def main():
    addr = ("127.0.0.1", PORT)
    httpd = ThreadingHTTPServer(addr, Handler)
    print(f"[*] w2w server listening on http://{addr[0]}:{addr[1]}", file=sys.stderr)
    print(f"[*] token len={len(TOKEN)}, ready", file=sys.stderr)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[*] bye", file=sys.stderr)


if __name__ == "__main__":
    main()
