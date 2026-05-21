# zepp — platform notes

Empirical findings from building mini-apps and watchfaces for ZeppOS 3.x (Balance, gt). Saves hours of debugging.

## app.json — mandatory gotchas

- `minVersion`, `defaultLanguage`, `"st": "r"` in `platforms` — required, otherwise zeus builds silently but the watch refuses the app.
- Each QR preview requires a `version.code` bump. Without it the Zepp phone app silently ignores the new APK and installs the old one. `version.name` can stay the same, `code` must change.
- `appName` and icon labels — **always lowercase** (`pgr`, `zbx`, `ccu`, `frm`, `ping`). Zepp auto-capitalizes where it wants.
- Built-in system app icons cannot be changed without jailbreak.

## Process model — what is isolated from what

ZeppOS splits code across several processes with almost no shared state:

- **watchface** — clock face, separate process. Only **globals** available: `hmUI`, `hmFS`, `timer`. Importing `@zos/*` causes a silent black screen on load.
- **page** — full-screen app. Has access to everything: `@zos/*`, ZML `BasePage`, crown, timers.
- **app-side** — script running on the phone (iOS/Android), starts when the watch opens a messaging channel. Network access via `fetch`. **`@zos/utils` cannot be imported** — causes a silent JSCore crash on load (ZML 0.0.43).
- **secondary-widget** — JS code in the shortcut carousel. Separate lightweight context.

`LocalStorage` (`@zos/storage`) is isolated per process: **page and widget cannot see each other**. Share data only via a file in `hmFS` (see cross-app-data).

## Cross-app data — hmFS shared files

Two different mini-apps (or watchface + mini-app) share data via `hmFS.open(path, mode, { appid: N })`:

```js
// writer (in CCU app, appid 20004):
const fd = hmFS.open('ccu.json', hmFS.O_RDWR | hmFS.O_CREAT);
hmFS.write(fd, buf, 0, buf.byteLength);

// reader (in lainface watchface):
const fd = hmFS.open('ccu.json', hmFS.O_RDONLY, { appid: 20004 });
hmFS.read(fd, buf, 0, size);
```

Key point — the `{appid}` option in read mode; without it only the app's own files are accessible.

## Secondary-widget — what it is and what it can do

- A card in the **shortcut carousel** (sideswipe right from the clock face), **not** the system notification shade. Getting into the shade requires jailbreak.
- Users can add a limited number of widgets (usually 6-8), configured in the Zepp phone app.
- Registered in `app.json` via `secondary-widget.widgets[]` with `path`, `icon`, `preview`, `name`, `i18n`.
- Lifecycle — `SecondaryWidget({ build, onDestroy })`. No `state` from BasePage — handle everything manually.
- `push({ url: 'page/.../index.page' })` from a widget — **works**, opens the full page.
- `hmApp.startApp({ appid: N })` from a widget — works, can launch other mini-apps (if installed on the watch). Foundation for a launcher.
- `BUTTON` catches taps more reliably than `CLICK_AREA` in widget context. If `CLICK_AREA` is dead — switch to `BUTTON` with `radius`, `normal_color`, `press_color`, `click_func`.

## Messaging and HTTP from the watch

The only path to the network — **watch → BLE → app-side on phone → HTTP**. The watch has no own WiFi at runtime (gt series). Therefore:

- `BasePage` + `this.httpRequest({url, method, headers})` from ZML — the standard. Under the hood sends `messaging.request({method: "http.request", params})` to app-side, where `BaseSideService` intercepts it with a built-in handler and calls `fetch`.
- From secondary-widget there is no `BasePage` wrapper. Can call messaging manually:
  ```js
  const msg = getApp()._options.globalData.messaging;
  msg.request({ method: "http.request", params: {...} }, { timeout: 12000 });
  ```
  **Not verified as stable** — in pingbtn with a custom method it silently did nothing; with the built-in `http.request` chances are better (BaseSideService handles it itself).
- If app-side needs a custom method — register via `onRequest(req, res)` in BaseSideService, and call from watch via `this.request({method: "your-method", ...})`. Do NOT use `@zos/utils` there — side dies before onRequest.

## PNG → TGA — thin lines turn to noise

zeus converts PNG to TGA for the watch. Thin lines (≤7px) become noisy, dotted, flickering on real hardware (simulator looks fine). Rules:

- `THICKNESS ≥ 12px` for rings and outlines.
- Glow / soft-edge via `GaussianBlur` after fill — survives fine.
- Symmetric gradient (`t = abs((i/N)*2 - 1)`) removes visible seam where ring ends meet.

## ntfy as a push channel

Topic `your-ntfy-topic` (example), ntfy.sh — public. Minimal app-side:

```js
fetch("https://ntfy.sh/your-ntfy-topic", { method: "POST", body: "text" });
```

Headers `Title`, `Priority`, `Tags`, `Click` — optional. **`Click: zpkd1://...` does not work on iOS** — custom schemes are not registered, deeplink into the Zepp app is dead (confirmed AASA-404 on all `zepp.com`/`mifit` subdomains). "Tap notification → app installs" scenario — does not work. Only QR from screen.

## Lainface / watchface — general gotchas

- Put fonts in `assets/common.r/fonts/` — single source. Variable fonts (VF) — first `fontTools.varLib.instancer.instantiateVariableFont` to a static weight, then `pyftsubset` with the needed character set. `pyftsubset --variations` is not accepted.
- Black screen after edits — 9 out of 10 cases: `@zos/*` import where not allowed, or forgot to bump `version.code`, or `st: "r"` got dropped.

## Platform — read before editing

- Each new mini-app: start from a copy of a working one (pingbtn / cclock) — all the minimal gotchas are already handled there.
- Always test on real hardware — the simulator lies about fonts, thin lines, AMOLED colors, and BLE behavior.
- If something "silently doesn't work" — 90% of the time either version wasn't bumped, or `@zos/*` imported in the wrong context.
