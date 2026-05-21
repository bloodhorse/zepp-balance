# Troubleshooting: side service silently dies, httpRequest hangs

## TL;DR

CCU mini-app on ZeppOS 3.0 (Amazfit Balance) suddenly stopped receiving data.
`this.httpRequest()` hung forever or failed fast. Three things were broken simultaneously:

1. **VPN profile from SideStore/AltStore** on iPhone was intercepting side service network traffic
2. **ZML 0.0.9** became incompatible with the current Zepp App (10.x)
3. **`import { log as Logger } from "@zos/utils"` in `app-side/index.js`** did not resolve in newer ZML — side service crashed before startup

Fixed after: removing the VPN profile + upgrading ZML to 0.0.43 + removing the unresolvable import from app-side.

---

## Symptoms

Symptoms changed as we tried different things — this was confusing:

| State | `ping` (this.request) | main httpRequest | probes (1.1.1.1, ifconfig) |
|-------|----------------------|------------------|----------------------------|
| Initial, ZML 0.0.9 | fail ~600ms | hangs forever | fail ~600ms |
| After re-pairing watch | fail ~600ms | hangs | **to** (became hang, not fast-fail) |
| ZML 0.0.43 | hangs forever | hangs | to |
| Removed VPN, reinstalled Zepp | fail ~5000ms | tg=to | pub=to eg=to |
| Removed `@zos/utils` from app-side | **OK** | **OK** | OK |

**Key interpretation of timings:**
- fast-fail ~600ms = ZML rejects immediately, bridge is dead or side service not starting
- hang 5000ms = built-in ZML 0.0.43 timeout on `this.request()`, message reached side service but no reply came
- hang forever (>15s) = ZML queue deadlocked, or no timeout

---

## Architecture for context

```
watch (Balance, ZeppOS 3.0)
  └── page.js → this.httpRequest({url: ...})
                       │ via ZML BasePage
                       ▼
  iPhone Zepp App
       └── side service (app-side/index.js)
               │ receives request from watch via BLE bridge
               │ makes actual fetch() to internet
               │ returns response back via same path
               ▼
   Tailscale Funnel → MacBook → Python serve.py
```

`httpRequest` on the watch is not a direct network call. It is an RPC wrapper:
**watch → BLE bridge → side service on iPhone → fetch → server**.
Any break in this chain looks the same from outside: "not working".

---

## Root causes

### 1. VPN profile from SideStore

SideStore (like AltStore) sets up a local WireGuard VPN profile on iOS for sideloading apps. This profile intercepts traffic at the system level. Even when SideStore is visually disabled in Control Center, the profile remains active in routing.

**Effect on Zepp mini-apps:** the side service inside the Zepp App on iPhone calls `fetch()`, but packets go into the WireGuard tunnel which leads nowhere (SideStore does not route them to the internet — it uses the tunnel only for JIT-debugging its own apps).

**Symptom:** side service is alive, `onRequest` is called, but `fetch()` inside side service hangs or fails. From the watch this looks like "httpRequest not working".

**Why it is hard to notice:** the main Zepp app keeps working (step sync, mini-app downloads via QR) because it uses different network mechanisms and privileges.

### 2. ZML 0.0.9 was outdated

ZML is Zepp's wrapper over the messaging API between watch and side service. Version 0.0.9 was in `package.json` from project start. Current version is 0.0.43.

A gap of 34 versions means:
- Internal message queue mechanism changed
- Built-in timeout on `this.request()` was added
- Error handling semantics in side service changed
- Possibly payload serialization changed

With the new Zepp App (10.x) on iPhone, old ZML 0.0.9 stopped routing responses back correctly. Symptom before upgrade: `this.httpRequest()` hangs forever without resolve/reject.

### 3. `@zos/utils` does not resolve in app-side with ZML 0.0.43

The most insidious of the three. After upgrading ZML, during zeus build there was a warning:

```
"@zos/utils" is imported by "app-side/index.js",
but could not be resolved – treating it as an external dependency.
```

This means: rollup could not find `@zos/utils` in the side service context and left the import "as-is" in the final bundle. On iPhone when side service tried to load, JavaScriptCore threw an error at import time — and the entire script crashed BEFORE the first line of code ran.

**Symptom:** no `onInit`, no `onRequest`, no logs in Developer Mode. Complete silence. From outside this looks like "bridge is dead".

`@zos/utils` is available in device app (on watch), but not in side service context with ZML 0.0.43. Instead, use plain `console.log` or `this.log()` from ZML in side service.

---

## How we figured it out (chronology)

1. **Initially thought the bridge was dead** because of fast-fail at 600ms
2. Re-paired the watch → symptoms changed (probes hang) → so bridge is not completely dead
3. Suspected VPN from SideStore (remembered it was installed recently) → removed profile → fast-fail went away, but still not working
4. Updated ZML 0.0.9 → 0.0.43 → ping started hanging instead of fast-fail (meaning message started getting through, but no reply)
5. Ran a multi-round consultation with GPT and Gemini → they pointed at methodology: "you have no observability, add logs to side service and use Developer Mode"
6. **Enabled Developer Mode in Zepp App** — this turned out to be critical
7. Rewrote app-side with maximum logging and **removed `@zos/utils` import** (replaced with `console.log`)
8. After installing 1.0.23 — worked immediately

Key diagnostic moment: the transition from fast-fail to hang on ZML upgrade showed that **the bridge works, but something on the iPhone side is not responding**. This shifted focus from "BLE is broken" to "side service is crashing or hanging".

---

## Diagnostic playbook for the future

### Step 1: check zeus build warnings

```bash
cd ~/zepp/cclock && zeus build 2>&1 | grep -i "could not be resolved\|warn\|error"
```

If there is anything about unresolved imports in `app-side/` — **this is critical**, do not ignore it.
Side service crashes silently, with no visible symptoms other than "not working".

### Step 2: enable Developer Mode and watch Console

Zepp App → Profile → your watch → tap the name **7 times** → Developer Mode → Console.

If the logs show no `onInit` from your side service after opening the mini-app —
**side service is not starting**. Most likely unresolved import or syntax error.

### Step 3: add startup beacon to side service

```javascript
// app-side/index.js
AppSideService(BaseSideService({
  onInit() {
    console.log("[APP-SIDE] onInit");
    fetch("https://your-server/ping")
      .then(r => console.log("[APP-SIDE] beacon ok " + r.status))
      .catch(e => console.log("[APP-SIDE] beacon FAIL " + e));
  },
  // ...
}))
```

In Developer Console you will immediately see:
- `onInit` — side service started
- `beacon ok` — network works
- `beacon FAIL` — network blocked (VPN, ATS, permissions)
- nothing — script crashed on load (unresolved import / syntax error)

### Step 4: check server logs

Server should log incoming requests with timestamp and User-Agent.
If no hits from watch in logs — problem is in side service or bridge.
If hits exist but watch gets no data — problem is in reply path.

### Step 5: VPN profiles

Settings → General → VPN & Device Management. If SideStore/AltStore is there —
**disable VPN** (do not delete the profile, just toggle off). Can re-enable after testing.

### Step 6: hard timeout on every layer

```javascript
// page.js
const timeout = setTimeout(() => {
  // show diagnostics to user
  // never leave a Promise open
}, 15000);

this.httpRequest({...})
  .then(res => { clearTimeout(timeout); ... })
  .catch(err => { clearTimeout(timeout); ... });
```

Without a timeout any system failure looks like "eternal silence" — impossible to
distinguish "hanging" from "failed without error".

---

## How to avoid in the future (while keeping SideStore)

SideStore is needed for sideloading IPA on iPhone. Removing it entirely is not an option.

### Strategy 1: VPN only when needed

SideStore VPN can be kept off when not sideloading apps:

- Settings → VPN → toggle off when not needed
- Or Settings → General → VPN & Device Management → SideStore Profile → "Status: Not Connected"
- Enable only before refreshing apps (every 7 days for free Apple ID)

With SideStore VPN off, the Zepp mini-app works normally.

### Strategy 2: configure Background App Refresh for Zepp

Settings → General → Background App Refresh → Zepp = ON. Without this, side service may not wake in background.

### Strategy 3: pin ZML version + check warnings

```json
"@zeppos/zml": "0.0.43"
```

No `^` to prevent silent upgrades. And check zeus warnings on every build — especially about unresolved imports in app-side.

### Strategy 4: postinstall check

Add a script to `package.json`:

```json
"scripts": {
  "build": "zeus build 2>&1 | tee build.log && ! grep -q 'could not be resolved' build.log"
}
```

Then `npm run build` will fail if there are unresolved imports — the problem won't slip silently into production.

### Strategy 5: always beacon in side service

Described above. It is a cheap log in `onInit` that immediately shows whether the side service is alive. Do this in every project.

### Strategy 6: separate logging on each layer

- On watch: console.log with `[WATCH]` prefix
- In side service: console.log with `[SIDE]` prefix
- On server: log by User-Agent (`ZeppOS/...`) with timestamp

Any break is then visible in one of three log streams and it is clear where to dig.

---

## What we should NOT have done

- **Re-pairing the watch** — didn't help, and breaks other watchfaces that took a while to find. Re-pairing is a last resort.
- **Reinstalling Zepp App** — also didn't help much on its own, but resets permissions that need to be granted again (Bluetooth, Local Network).
- **Guessing without logs** — could have enabled Developer Mode first and saved hours. Enable logging BEFORE starting to hypothesize.

---

## Versions at time of fix

- ZeppOS on Balance: 3.0
- Zepp App on iPhone: 10.2.0
- @zeppos/zml: 0.0.43 (was 0.0.9)
- API_LEVEL: compatible 3.0
- iOS: 17.x (not recorded)

Fix date: 2026-04-19.
