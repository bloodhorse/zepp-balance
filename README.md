# zepp-balance

personal ZeppOS apps and watchfaces for Amazfit Balance. made by a dba who tinkers.

## what's here

| dir | type | what it does |
|-----|------|--------------|
| `lainface` | watchface | generated watchface — IBM Plex Mono, muted teal palette, katakana labels |
| `cclock` | app | Claude API usage tracker with secondary widget |
| `zbx` | app | Zabbix active problems viewer — polls a remote channel, renders a table |
| `lamps` | app | four toggleable signal lamps synced via ntfy |
| `pingbtn` | app | one-tap ntfy ping button with secondary widget |
| `ralt` | app | watch button that fires a right-alt keypress on the paired machine |
| `tickerword` | app | fetches a word from your mac, writes it to /data for a watchface to read |
| `frame` | app | photo frame — displays an image from local storage |
| `zbx-watch-bridge` | server | Python relay: Zabbix → HTTP channels → watch |
| `attic` | — | old experiments, not actively used |

## how it works

ZeppOS apps have two sides: **watch** (JS on-device) and **app-side** (JS running on the phone via Bluetooth). the phone side can hit the internet; the watch side can only talk to the phone side.

for anything that needs real network access (ntfy pings, Zabbix polls, Claude API), the flow is:

```
watch ←bluetooth→ phone (app-side) ←internet→ external service
```

`zbx-watch-bridge` adds another hop for heavier work:

```
Zabbix API → zabbix2w2w.py → w2w server (local) → Tailscale Funnel → watch polls HTTPS
```

the watch just GETs a JSON channel every few seconds. the mac does all the heavy lifting.

## dev

uses [zeus CLI](https://docs.zepp.com/docs/watchface/guides/zeus-advance/) from Zepp:

```bash
npm install          # inside any app dir
zeus preview         # builds + shows QR, scan in Zepp app
zeus build           # produces .zab
zeus publish         # upload to store (not used here)
```

no CI, no tests. edit, preview, wear.

## platform notes

[NOTES.md](NOTES.md) — accumulated ZeppOS quirks.

## license

do whatever you want with this.
