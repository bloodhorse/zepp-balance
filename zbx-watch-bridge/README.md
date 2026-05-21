# w2w — terminal-to-watch

Pipeline "terminal → mac → Tailscale Funnel → Amazfit Balance watch". Heavy server on mac does all the work (HTTP to external APIs, formatting), watch is a thin client — display only.

## Structure

```
.
├── server/            # HTTP server, stdlib-only Python
│   └── server.py      # GET/POST/DELETE /screen/<channel>, bearer auth
├── cli/
│   └── w2w            # bash client: pipe/argv → POST /screen
├── zabbix/
│   └── zabbix2w2w.py  # adapter: pulls active problems from Zabbix, pushes to channel
├── watch/             # ZeppOS app `w2w` — zabbix table
│   ├── app.json       # appId 20005
│   └── page/gt/home/  # polling + render (zabbix rows only)
└── pager/             # ZeppOS app `pager` — plain text
    ├── app.json       # appId 20006
    └── page/gt/home/  # polling + render WRAP text
```

## How it works

1. `zabbix2w2w.py --loop -i 30` pulls problems from Zabbix and POSTs to `/screen/zabbix`.
2. `server/server.py` holds channel state in memory.
3. Tailscale Funnel exposes `https://<host>.ts.net/` → `127.0.0.1:7843`.
4. Watch GETs `/screen/zabbix` every 5s with a Bearer token and renders.

## Setup

### Server + CLI + Zabbix adapter

```bash
# .env next to server.py (see .env.example)
cp .env.example .env
# edit: W2W_TOKEN, W2W_PORT, W2W_PUBLIC_URL

python3 server/server.py &
ln -s "$PWD/cli/w2w" ~/bin/w2w   # add to PATH

# zabbix needs its own config — path in ZBX_CONFIG (default ~/path/to/config.env)
python3 zabbix/zabbix2w2w.py --loop -i 30 &
```

### Tailscale Funnel

```bash
tailscale funnel --bg 7843
```

### Watch

```bash
cd watch
npm install
echo "Amazfit Balance" | zeus preview
# scan QR in Zepp app
```

## CLI

```bash
echo "hello" | w2w              # → default channel
w2w -c notes "pay rent"         # text to channel "notes"
w2w --list                      # list channels
w2w --get zabbix                # get state
```

## Auth

All `/screen*` endpoints require bearer auth. `/healthz` has no auth. The public Funnel URL attracts scanner traffic; the token cuts everything else.
