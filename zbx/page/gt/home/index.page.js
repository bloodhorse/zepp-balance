import * as hmUI from "@zos/ui";
import { BasePage } from "@zeppos/zml/base-page";
import { log as Logger } from "@zos/utils";
import { onDigitalCrown, offDigitalCrown } from "@zos/interaction";
import {
  TITLE_STYLE,
  COUNT_STYLE,
  FOOTER_STYLE,
  COLORS,
  MAX_ROWS,
  rowStyle,
} from "zosLoader:./index.page.[pf].layout.js";

const logger = Logger.getLogger("w2w");

// hardcoded for now. token is only public within your own network;
// can be moved to a settings page later
const W2W_URL = "https://mac.tail004a72.ts.net";
const W2W_TOKEN = "xQ42pglUsk8zi26UBzUa4GgrGP2QBm-c";
const DEFAULT_CHANNEL = "zabbix";
const POLL_INTERVAL_MS = 5000;
// first request — after a small delay to let app-side messaging start.
// without this ZML inside httpRequest gets undefined → "undefined is not an object".
const FIRST_FETCH_DELAY_MS = 1500;
// before first success — fast retries so we don't wait the full POLL_INTERVAL_MS
const RETRY_BEFORE_FIRST_OK_MS = 1500;

// sev → color. accepts various spelling variants
function sevColor(sev) {
  const s = (sev || "").toString().toLowerCase();
  if (s.startsWith("dis")) return COLORS.disaster;
  if (s.startsWith("hi"))  return COLORS.high;
  if (s.startsWith("av") || s.startsWith("med")) return COLORS.average;
  if (s.startsWith("wa"))  return COLORS.warning;
  if (s.startsWith("in"))  return COLORS.info;
  if (s.startsWith("ok"))  return COLORS.ok;
  return COLORS.default;
}

// relative time: largest unit only. 2h40m → 2h, 59m → 59m.
// reason: table space is limited; minutes after the hour carry no useful precision
function dur(since) {
  if (!since) return "--";
  const dt = Math.floor(Date.now() / 1000 - since);
  if (dt < 60)    return dt + "s";
  if (dt < 3600)  return Math.floor(dt / 60) + "m";
  if (dt < 86400) return Math.floor(dt / 3600) + "h";
  return Math.floor(dt / 86400) + "d";
}

function ageText(ts) {
  if (!ts) return "";
  const dt = Math.floor(Date.now() / 1000 - ts);
  if (dt < 5)    return "just now";
  if (dt < 60)   return dt + "s ago";
  if (dt < 3600) return Math.floor(dt / 60) + "m ago";
  if (dt < 86400) return Math.floor(dt / 3600) + "h ago";
  return Math.floor(dt / 86400) + "d ago";
}

function truncate(s, n) {
  if (!s) return "";
  s = "" + s;
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "…";
}

function padRight(s, n) {
  s = "" + (s || "");
  if (s.length >= n) return s;
  return s + " ".repeat(n - s.length);
}

// table row format: "2h  vr-db-4-1     cpu load"
// columns: dur(3) + host(13) + name(remainder). severity conveyed by row color.
function formatZabbixRow(row, totalChars) {
  const d = dur(row.started_at);
  const host = row.host || "";
  const name = row.name || "";
  const prefix = padRight(d, 3) + " " + padRight(truncate(host, 13), 13) + " ";
  const room = Math.max(4, totalChars - prefix.length);
  return prefix + truncate(name, room);
}

Page(
  BasePage({
    state: {
      channel: DEFAULT_CHANNEL,
      pollTimer: null,
      pollBusy: false,
      lastSeq: null,
      lastUpdatedAt: null,
      // per-row scrolling: store full list, render MAX_ROWS window
      allRows: [],
      rowOffset: 0,
      crownAccum: 0,
      gotFirstOk: false,
      bootT: null,
      retryT: null,
    },

    onInit(p) {
      try {
        const opts = p ? JSON.parse(p) : {};
        if (opts.channel) this.state.channel = String(opts.channel);
      } catch (e) {}
      logger.debug("w2w onInit ch=" + this.state.channel);
    },

    build() {
      this.titleW = hmUI.createWidget(hmUI.widget.TEXT, TITLE_STYLE);
      this.countW = hmUI.createWidget(hmUI.widget.TEXT, COUNT_STYLE);
      this.rowWs = [];
      for (let i = 0; i < MAX_ROWS; i++) {
        this.rowWs.push(hmUI.createWidget(hmUI.widget.TEXT, rowStyle(i)));
      }
      this.footerW = hmUI.createWidget(hmUI.widget.TEXT, FOOTER_STYLE);

      this.titleW.setProperty(hmUI.prop.MORE, { text: this.state.channel });
      this.countW.setProperty(hmUI.prop.MORE, { text: "loading…" });

      // crown: row scrolling with very low sensitivity.
      // 360° accumulated = one step per row. direction: CW = down.
      onDigitalCrown({
        callback: (key, degree) => {
          this.state.crownAccum += degree;
          const THRESHOLD = 720;
          if (Math.abs(this.state.crownAccum) < THRESHOLD) return;
          const dir = this.state.crownAccum > 0 ? 1 : -1;
          this.state.crownAccum = 0;
          const max = Math.max(0, this.state.allRows.length - MAX_ROWS);
          const next = Math.max(0, Math.min(max, this.state.rowOffset + dir));
          if (next === this.state.rowOffset) return;
          this.state.rowOffset = next;
          this.renderVisibleRows();
        },
      });

      this.startPolling();
    },

    onResume() {
      this.startPolling();
    },
    onPause() {
      this.stopPolling();
    },
    onDestroy() {
      this.stopPolling();
      offDigitalCrown();
    },

    startPolling() {
      if (this.state.pollTimer || this.state.bootT) return;
      // first fetch — delayed, app-side messaging needs time to start
      this.state.bootT = setTimeout(() => {
        this.state.bootT = null;
        this.fetchOnce();
        // main interval only starts after the delay; fast retries
        // until first success are scheduled manually from catch
        this.state.pollTimer = setInterval(() => {
          this.fetchOnce();
          this.tickFooter();
        }, POLL_INTERVAL_MS);
      }, FIRST_FETCH_DELAY_MS);
    },
    stopPolling() {
      if (this.state.pollTimer) {
        clearInterval(this.state.pollTimer);
        this.state.pollTimer = null;
      }
      if (this.state.bootT) {
        clearTimeout(this.state.bootT);
        this.state.bootT = null;
      }
      if (this.state.retryT) {
        clearTimeout(this.state.retryT);
        this.state.retryT = null;
      }
    },

    fetchOnce() {
      if (this.state.pollBusy) return;
      this.state.pollBusy = true;
      const ch = this.state.channel;
      this.httpRequest({
        method: "GET",
        url: W2W_URL + "/screen/" + ch + "?limit=10",
        headers: {
          Authorization: "Bearer " + W2W_TOKEN,
        },
      })
        .then((res) => {
          this.state.pollBusy = false;
          // status from zml: status or statusCode
          const status = res && (res.status || res.statusCode);
          let body = res ? res.body : null;

          // res.body can be string, object, Uint8Array, etc. —
          // normalize to object
          if (body && typeof body === "object" && body.length != null && typeof body[0] === "number") {
            // byte array → string
            let s = "";
            for (let i = 0; i < body.length; i++) s += String.fromCharCode(body[i]);
            body = s;
          }
          if (typeof body === "string") {
            const trimmed = body.trim();
            if (trimmed && (trimmed.charAt(0) === "{" || trimmed.charAt(0) === "[")) {
              try { body = JSON.parse(trimmed); } catch (e) {
                // leave as string — display as text
              }
            }
          }

          if (status && status >= 400) {
            this.showError("http " + status);
            return;
          }

          if (typeof body === "string") {
            // w2w expects tabular JSON; string here is unexpected → signal in count line
            this.state.lastUpdatedAt = Math.floor(Date.now() / 1000);
            this.showError("text-only: use pager");
            return;
          }

          if (!body || typeof body !== "object") {
            this.showError("empty body " + (typeof body));
            return;
          }
          if (body.seq != null && body.seq === this.state.lastSeq) {
            this.tickFooter();
            return;
          }
          if (body.seq != null) this.state.lastSeq = body.seq;
          if (body.updated_at) this.state.lastUpdatedAt = body.updated_at;
          this.state.gotFirstOk = true;
          this.applyData(body);
        })
        .catch((err) => {
          this.state.pollBusy = false;
          let msg = "fetch err";
          try {
            if (err && err.message) msg = "err " + String(err.message).slice(0, 24);
            else if (err) msg = "err " + JSON.stringify(err).slice(0, 24);
          } catch (e) {}
          logger.debug("w2w fetch err " + JSON.stringify(err));
          this.showError(msg);
          // before first success — retry fast, don't wait for the 5s interval.
          // typical case: page started before app-side, ZML gave
          // "undefined is not an object" — ready after one second.
          if (!this.state.gotFirstOk && !this.state.retryT) {
            this.state.retryT = setTimeout(() => {
              this.state.retryT = null;
              if (!this.state.gotFirstOk) this.fetchOnce();
            }, RETRY_BEFORE_FIRST_OK_MS);
          }
        });
    },

    applyData(body) {
      const payload = body.payload;
      if (payload && typeof payload === "object" && Array.isArray(payload.rows)) {
        this.renderRows(payload);
      } else {
        // non-table payload in zabbix channel — signal in count line, no bigW
        this.showError("unsupported payload");
      }
      this.tickFooter();
    },

    clearRows() {
      for (let i = 0; i < MAX_ROWS; i++) {
        this.rowWs[i].setProperty(hmUI.prop.MORE, { text: "", color: COLORS.default });
      }
    },

    renderRows(p) {
      const title = p.title || this.state.channel;
      this.titleW.setProperty(hmUI.prop.MORE, { text: title });
      const rows = p.rows || [];
      const total = typeof p.count === "number" ? p.count : rows.length;
      const color = total === 0 ? COLORS.ok : COLORS.pink;
      this.countW.setProperty(hmUI.prop.MORE, {
        text: total === 0 ? "no problems" : total + " problems",
        color,
      });
      // on new data reset offset and crown accumulator
      this.state.allRows = rows;
      this.state.rowOffset = 0;
      this.state.crownAccum = 0;
      this.renderVisibleRows();
    },

    renderVisibleRows() {
      const rows = this.state.allRows;
      const off = this.state.rowOffset;
      this.clearRows();
      const vis = Math.min(Math.max(0, rows.length - off), MAX_ROWS);
      for (let i = 0; i < vis; i++) {
        const r = rows[off + i];
        const line = formatZabbixRow(r, 30);
        this.rowWs[i].setProperty(hmUI.prop.MORE, {
          text: line,
          color: sevColor(r.sev),
        });
      }
      // if window doesn't cover the tail — write a count in the last visible row
      const remaining = rows.length - off - MAX_ROWS;
      if (remaining > 0) {
        this.rowWs[MAX_ROWS - 1].setProperty(hmUI.prop.MORE, {
          text: "… +" + (remaining + 1) + " more",
          color: COLORS.dim,
        });
      }
    },

    showError(msg) {
      this.countW.setProperty(hmUI.prop.MORE, {
        text: msg,
        color: COLORS.high,
      });
      this.tickFooter();
    },

    tickFooter() {
      const age = this.state.lastUpdatedAt
        ? "last " + ageText(this.state.lastUpdatedAt)
        : "waiting…";
      this.footerW.setProperty(hmUI.prop.MORE, { text: age });
    },
  }),
);
