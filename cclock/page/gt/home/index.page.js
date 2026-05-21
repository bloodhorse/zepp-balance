import * as hmUI from "@zos/ui";
import { LocalStorage } from "@zos/storage";
import { back } from "@zos/router";
import { onDigitalCrown, offDigitalCrown } from "@zos/interaction";
import {
  openSync,
  writeSync,
  closeSync,
  O_WRONLY,
  O_CREAT,
  O_TRUNC,
} from "@zos/fs";

// cache mirror file for watchface (lainface, appId 33333) — it reads
// this file via openSync({path, options:{appId: 20004}}).
// LocalStorage is isolated per appId; hmFS cross-app is the only channel.
const SHARED_FILE = "ccu.json";

function writeShared(payload) {
  try {
    const json = JSON.stringify(payload);
    const len = json.length;
    const buf = new ArrayBuffer(len);
    const view = new Uint8Array(buf);
    for (let i = 0; i < len; i++) view[i] = json.charCodeAt(i);
    const fd = openSync({
      path: SHARED_FILE,
      flag: O_WRONLY | O_CREAT | O_TRUNC,
    });
    if (fd < 0) return;
    writeSync({ fd, buffer: buf, options: { offset: 0, length: len } });
    closeSync({ fd });
  } catch (e) {}
}
import { BasePage } from "@zeppos/zml/base-page";
import { log as Logger } from "@zos/utils";
import {
  TITLE_STYLE,
  SESS_STYLE,
  SESS_RESET_STYLE,
  WEEK_STYLE,
  WEEK_RESET_STYLE,
  AGE_STYLE,
  REFRESH_DOT_STYLE,
} from "zosLoader:./index.page.[pf].layout.js";

const logger = Logger.getLogger("ccu");
const ENDPOINT = "https://mac.tail004a72.ts.net/";
const CACHE_KEY = "ccu_cache";
const ls = new LocalStorage();

function humanReset(iso) {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (!t) return "";
  const dt = Math.floor((t - Date.now()) / 1000);
  if (dt <= 0) return "resetting…";
  const h = Math.floor(dt / 3600);
  const m = Math.floor((dt % 3600) / 60);
  if (h >= 24) return "in " + Math.floor(h / 24) + "d " + (h % 24) + "h";
  return "in " + h + "h " + m + "m";
}

function humanAge(at) {
  if (!at) return "";
  const dt = Math.floor((Date.now() - at) / 1000);
  if (dt < 5) return "updated just now";
  if (dt < 60) return "updated " + dt + "s ago";
  const m = Math.floor(dt / 60);
  if (m < 60) return "updated " + m + "m ago";
  return "updated " + Math.floor(m / 60) + "h ago";
}

// classify the failure reason to indicate where the break is:
// watch↔phone, phone↔tailscale, or timeout.
// httpRequest error codes are not strictly documented — match by string.
function classifyErr(err) {
  let s = "";
  try { s = (err && (err.message || err.msg)) || JSON.stringify(err || {}); } catch (e) { s = String(err); }
  s = String(s).toLowerCase();
  // watch can't see phone / BLE dropped / bridge unreachable
  if (s.includes("offline") || s.includes("disconnect") || s.includes("unreach") ||
      s.includes("bluetooth") || s.includes("not paired") || s.includes("-601") || s.includes("-602"))
    return "no phone link";
  // timeout — usually means tailscale is off on phone: IP 100.x unreachable
  if (s.includes("timeout") || s.includes("timed out") || s.includes("etimedout"))
    return "timeout — vpn off?";
  // DNS / phone has no network
  if (s.includes("dns") || s.includes("enotfound") || s.includes("resolve"))
    return "dns / no net";
  // server returned an error
  if (s.includes("econnrefused") || s.includes("refused"))
    return "server down";
  if (s.includes("ssl") || s.includes("tls") || s.includes("cert"))
    return "tls err";
  if (s.includes("network")) return "network err";
  return "err: " + (s.slice(0, 28) || "unknown");
}

Page(
  BasePage({
    state: { autoClose: false, busy: false },
    onInit(p) {
      try {
        const opts = p ? JSON.parse(p) : {};
        this.state.autoClose = !!opts.auto_close;
      } catch (e) {}
      logger.debug("ccu page onInit autoClose=" + this.state.autoClose);
      // register BEFORE build: if handler is set late, early crown ticks
      // go to the system handler and scroll the watchface carousel.
      onDigitalCrown({ callback: () => {} });
    },
    build() {
      // v1.0.21 — tap on title = ping test without network (isolates bridge from fetch)
      hmUI.createWidget(hmUI.widget.BUTTON, {
        ...TITLE_STYLE,
        text: "CCU 1.0.25 [ping]",
        normal_color: 0x000000,
        press_color: 0x111111,
        click_func: () => { this.pingTest(); },
      });
      this.sessW = hmUI.createWidget(hmUI.widget.TEXT, SESS_STYLE);
      this.sessRW = hmUI.createWidget(hmUI.widget.TEXT, SESS_RESET_STYLE);
      this.weekW = hmUI.createWidget(hmUI.widget.TEXT, WEEK_STYLE);
      this.weekRW = hmUI.createWidget(hmUI.widget.TEXT, WEEK_RESET_STYLE);
      this.ageW = hmUI.createWidget(hmUI.widget.TEXT, AGE_STYLE);
      // small orange dot at the bottom — tap for force refresh.
      // no border: normal_color matches black background, dot is drawn via text
      this.dotW = hmUI.createWidget(hmUI.widget.BUTTON, {
        ...REFRESH_DOT_STYLE,
        click_func: () => { this.manualRefresh(); },
      });
      this.renderFromCache();
      this.fetchUsage();
    },
    manualRefresh() {
      if (this.state.busy) return;
      this.state.busy = true;
      this._startCountdown(15);
      this.fetchUsage();
    },
    _startCountdown(sec) {
      const self = this;
      let n = sec;
      self.ageW.setProperty(hmUI.prop.MORE, { text: "refreshing " + n + "s…" });
      if (self._cdTimer) clearInterval(self._cdTimer);
      self._cdTimer = setInterval(function () {
        n -= 1;
        if (n <= 0) {
          clearInterval(self._cdTimer);
          self._cdTimer = null;
          return;
        }
        self.ageW.setProperty(hmUI.prop.MORE, { text: "refreshing " + n + "s…" });
      }, 1000);
    },
    pingTest() {
      const t0 = Date.now();
      this.ageW.setProperty(hmUI.prop.MORE, { text: "pinging…" });
      this.request({ method: "ping" })
        .then((res) => {
          const dt = Date.now() - t0;
          this.ageW.setProperty(hmUI.prop.MORE, { text: "ping ok " + dt + "ms" });
        })
        .catch((err) => {
          const dt = Date.now() - t0;
          this.ageW.setProperty(hmUI.prop.MORE, { text: "ping fail " + dt + "ms" });
        });
    },
    _stopCountdown() {
      if (this._cdTimer) {
        clearInterval(this._cdTimer);
        this._cdTimer = null;
      }
    },
    renderFromCache() {
      let c = null;
      try {
        const raw = ls.getItem(CACHE_KEY);
        if (raw) c = JSON.parse(raw);
      } catch (e) {}
      if (c) this.applyData(c, c.fetched_at);
    },
    applyData(body, fetchedAt) {
      const sess = body && body.session != null ? body.session : "?";
      const week = body && body.week != null ? body.week : "?";
      this.sessW.setProperty(hmUI.prop.MORE, { text: "sess// " + sess + "%" });
      this.weekW.setProperty(hmUI.prop.MORE, { text: "week// " + week + "%" });
      this.sessRW.setProperty(hmUI.prop.MORE, {
        text: humanReset(body && body.session_resets_at),
      });
      this.weekRW.setProperty(hmUI.prop.MORE, {
        text: humanReset(body && body.week_resets_at),
      });
      this.ageW.setProperty(hmUI.prop.MORE, { text: humanAge(fetchedAt) });
    },
    saveCache(body) {
      try {
        const prev = (() => {
          try { return JSON.parse(ls.getItem(CACHE_KEY) || "{}"); } catch (e) { return {}; }
        })();
        const payload = {
          session: body.session,
          week: body.week,
          session_resets_at: body.session_resets_at,
          week_resets_at: body.week_resets_at,
          fetched_at: Date.now(),
          last_attempt_at: Date.now(),
          last_error: null,
          last_ok_at: Date.now(),
          // keep last successful timestamp for diagnostics even if
          // subsequent requests all fail — shows "when was the last good fetch"
          _prev_ok: prev._prev_ok || prev.last_ok_at || null,
        };
        ls.setItem(CACHE_KEY, JSON.stringify(payload));
        writeShared(payload);
        return payload.fetched_at;
      } catch (e) {
        return Date.now();
      }
    },
    saveError(reason) {
      // even on error update cache: write last_error and last_attempt_at,
      // but leave data fields (session/week/resets_at/last_ok_at) untouched —
      // widget keeps showing "last good values" + why things are broken now.
      try {
        const raw = ls.getItem(CACHE_KEY);
        const c = raw ? JSON.parse(raw) : {};
        c.last_attempt_at = Date.now();
        c.last_error = reason;
        ls.setItem(CACHE_KEY, JSON.stringify(c));
        writeShared(c);
      } catch (e) {}
    },
    fetchUsage() {
      // manual timeout: httpRequest on ZeppOS can hang forever
      // (no resolve, no reject) — without this the UI sticks on "refreshing…"
      // and widget/watchface never get a signal that something went wrong.
      let settled = false;
      const TIMEOUT_MS = 15000;
      const onDone = (fn) => (arg) => {
        if (settled) return;
        settled = true;
        clearTimeout(toHandle);
        this._stopCountdown();
        fn(arg);
      };
      const toHandle = setTimeout(() => {
        if (settled) return;
        settled = true;
        this._stopCountdown();
        this.state.busy = false;
        this.ageW.setProperty(hmUI.prop.MORE, { text: "probing…" });
        // main request hung — run dual probe to find where the break is:
        // 1) public IP — does the phone have any network at all
        // 2) ifconfig.me — what IP the world sees (tailscale-IP or real = vpn dead)
        let pubDone = false, egDone = false;
        let pubRes = "?", egRes = "?";
        const tryFinish = () => {
          if (!pubDone || !egDone) return;
          // tg=to means main request (tailscale endpoint) hung
          const reason = "tg=to pub=" + pubRes + " eg=" + egRes;
          this.saveError(reason);
          this.sessW.setProperty(hmUI.prop.MORE, { text: "sess// --" });
          this.weekW.setProperty(hmUI.prop.MORE, { text: "week// --" });
          this.ageW.setProperty(hmUI.prop.MORE, { text: reason });
          this.maybeClose();
        };
        // probe 1: public endpoint — check if phone has any network at all
        this.httpRequest({ method: "GET", url: "http://1.1.1.1/" })
          .then(() => { pubRes = "ok"; pubDone = true; tryFinish(); })
          .catch(() => { pubRes = "fail"; pubDone = true; tryFinish(); });
        // probe 2: egress IP — if not a tailscale address (100.x), vpn route is inactive
        this.httpRequest({ method: "GET", url: "http://ifconfig.me/ip" })
          .then((r) => {
            const ip = (typeof r.body === "string" ? r.body : "").trim().slice(0, 15);
            egRes = ip || "empty";
            egDone = true; tryFinish();
          })
          .catch(() => { egRes = "fail"; egDone = true; tryFinish(); });
        // if probes also hang — force-finish after 8s
        setTimeout(() => {
          pubDone = egDone = true;
          if (pubRes === "?") pubRes = "to";
          if (egRes === "?") egRes = "to";
          tryFinish();
        }, 8000);
      }, TIMEOUT_MS);

      this.httpRequest({
        method: "GET",
        url: ENDPOINT,
        headers: { "Content-Type": "application/json" },
      })
        .then(onDone((res) => {
          this.state.busy = false;
          let body = res.body;
          if (typeof body === "string") {
            try { body = JSON.parse(body); } catch (e) { body = {}; }
          }
          const at = this.saveCache(body || {});
          this.applyData(body || {}, at);
          this.maybeClose();
        }))
        .catch(onDone((err) => {
          this.state.busy = false;
          logger.debug("ccu fetch err " + JSON.stringify(err));
          const reason = classifyErr(err);
          // on timeout — run probe to find where the break is:
          // pub=ok/fail (any network at all), eg=IP (what IP world sees — tailscale or real)
          if (reason.indexOf("timeout") !== -1 || reason.indexOf("vpn") !== -1) {
            this.ageW.setProperty(hmUI.prop.MORE, { text: "probing…" });
            let pubDone = false, egDone = false;
            let pubRes = "?", egRes = "?";
            const tryFinish = () => {
              if (!pubDone || !egDone) return;
              const diag = "tg=to pub=" + pubRes + " eg=" + egRes;
              this.saveError(diag);
              this.sessW.setProperty(hmUI.prop.MORE, { text: "sess// --" });
              this.weekW.setProperty(hmUI.prop.MORE, { text: "week// --" });
              this.ageW.setProperty(hmUI.prop.MORE, { text: diag });
              this.maybeClose();
            };
            this.httpRequest({ method: "GET", url: "https://1.1.1.1/" })
              .then(() => { pubRes = "ok"; pubDone = true; tryFinish(); })
              .catch(() => { pubRes = "fail"; pubDone = true; tryFinish(); });
            this.httpRequest({ method: "GET", url: "https://ifconfig.me/ip" })
              .then((r) => {
                const ip = (typeof r.body === "string" ? r.body : "").trim().slice(0, 15);
                egRes = ip || "empty"; egDone = true; tryFinish();
              })
              .catch(() => { egRes = "fail"; egDone = true; tryFinish(); });
            setTimeout(() => {
              pubDone = egDone = true;
              if (pubRes === "?") pubRes = "to";
              if (egRes === "?") egRes = "to";
              tryFinish();
            }, 8000);
          } else {
            this.saveError(reason);
            this.sessW.setProperty(hmUI.prop.MORE, { text: "sess// --" });
            this.weekW.setProperty(hmUI.prop.MORE, { text: "week// --" });
            this.ageW.setProperty(hmUI.prop.MORE, { text: "err: " + reason });
            this.maybeClose();
          }
        }));
    },
    maybeClose() {
      if (!this.state.autoClose) return;
      setTimeout(() => back(), 250);
    },
    onDestroy() {
      offDigitalCrown();
    },
  }),
);
