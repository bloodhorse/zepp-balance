import * as hmUI from "@zos/ui";
import { BasePage } from "@zeppos/zml/base-page";
import { log as Logger } from "@zos/utils";
import { Vibrator, VIBRATOR_SCENE_NOTIFICATION } from "@zos/sensor";
import { onDigitalCrown, offDigitalCrown } from "@zos/interaction";
import {
  TITLE_STYLE,
  BODY_X,
  BODY_TEXT_SIZE,
  BODY_INNER_STYLE,
  FOOTER_STYLE,
  COLORS,
  DEVICE_WIDTH,
  FRAME_X,
  FRAME_Y,
  FRAME_W,
  FRAME_H,
} from "zosLoader:./index.page.[pf].layout.js";

const logger = Logger.getLogger("pager");

// hardcoded for now; can be moved to settings page later
const W2W_URL = "https://mac.tail004a72.ts.net";
const W2W_TOKEN = "xQ42pglUsk8zi26UBzUa4GgrGP2QBm-c";
const DEFAULT_CHANNEL = "pager";
const POLL_INTERVAL_MS = 5000;

// classify httpRequest errors by substring in err.
// so footer immediately shows the reason: phone/vpn/server/etc.
function classifyErr(err) {
  let s = "";
  try { s = (err && (err.message || err.msg)) || JSON.stringify(err || {}); } catch (e) { s = String(err); }
  s = String(s).toLowerCase();
  if (s.includes("offline") || s.includes("disconnect") || s.includes("unreach") ||
      s.includes("bluetooth") || s.includes("not paired") || s.includes("-601") || s.includes("-602"))
    return "no phone link";
  if (s.includes("timeout") || s.includes("timed out") || s.includes("etimedout"))
    return "timeout — vpn off?";
  if (s.includes("dns") || s.includes("enotfound") || s.includes("resolve"))
    return "dns / no net";
  if (s.includes("econnrefused") || s.includes("refused"))
    return "server down";
  if (s.includes("ssl") || s.includes("tls") || s.includes("cert"))
    return "tls err";
  if (s.includes("network")) return "network err";
  return "err: " + (s.slice(0, 24) || "unknown");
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

Page(
  BasePage({
    state: {
      channel: DEFAULT_CHANNEL,
      pollTimer: null,
      pollBusy: false,
      lastSeq: null,
      lastUpdatedAt: null,
      lastError: null,
      lastText: "",
      scrollPos: 0,
      maxScroll: 0,
      crownAccum: 0,
      // throttle: prevents firing more than once per N ms.
      // without this one crown click on Balance fires a burst of callbacks
      // with large degree values → content scrolls by entire screens.
      lastStepAt: 0,
    },

    onInit(p) {
      try {
        const opts = p ? JSON.parse(p) : {};
        if (opts.channel) this.state.channel = String(opts.channel);
      } catch (e) {}
      logger.debug("pager onInit ch=" + this.state.channel);
    },

    build() {
      // frame container: VIEW_CONTAINER natively clips its content.
      // text is created INSIDE it and physically cannot go beyond frame bounds.
      // title and footer are outside and stay fixed during scroll.
      this.frameW = hmUI.createWidget(hmUI.widget.VIEW_CONTAINER, {
        x: FRAME_X, y: FRAME_Y, w: FRAME_W, h: FRAME_H,
        scroll_enable: 0,
        pos_y: 0,
      });
      this.bodyW = this.frameW.createWidget(hmUI.widget.TEXT, BODY_INNER_STYLE);

      this.titleW = hmUI.createWidget(hmUI.widget.TEXT, TITLE_STYLE);
      this.footerW = hmUI.createWidget(hmUI.widget.TEXT, FOOTER_STYLE);

      this.titleW.setProperty(hmUI.prop.MORE, { text: this.state.channel });
      this.bodyW.setProperty(hmUI.prop.MORE, { text: "loading…", color: COLORS.dim });

      this.vibrator = new Vibrator();
      this.vibrator.setMode(VIBRATOR_SCENE_NOTIFICATION);

      onDigitalCrown({
        callback: (key, degree) => {
          this.state.crownAccum += degree;
          const THRESHOLD = 180;
          if (Math.abs(this.state.crownAccum) < THRESHOLD) return;
          const now = Date.now();
          if (now - this.state.lastStepAt < 100) return;
          const dir = this.state.crownAccum > 0 ? -1 : 1;
          this.state.crownAccum = 0;
          this.state.lastStepAt = now;
          const STEP = 40;
          const next = Math.max(0, Math.min(this.state.maxScroll, this.state.scrollPos + dir * STEP));
          if (next === this.state.scrollPos) return;
          this.state.scrollPos = next;
          // move y of the text widget itself inside the container — this works
          // reliably. container clips overflowing content on its own.
          this.bodyW.setProperty(hmUI.prop.MORE, { y: -next });
          this.tickFooter();
        },
      });

      this.startPolling();
    },

    onResume() { this.startPolling(); },
    onPause()  { this.stopPolling(); },
    onDestroy(){
      this.stopPolling();
      offDigitalCrown();
    },

    startPolling() {
      if (this.state.pollTimer) return;
      this.fetchOnce();
      this.state.pollTimer = setInterval(() => {
        this.fetchOnce();
        this.tickFooter();
      }, POLL_INTERVAL_MS);
    },
    stopPolling() {
      if (this.state.pollTimer) {
        clearInterval(this.state.pollTimer);
        this.state.pollTimer = null;
      }
    },

    fetchOnce() {
      if (this.state.pollBusy) return;
      this.state.pollBusy = true;
      const ch = this.state.channel;
      this.httpRequest({
        method: "GET",
        url: W2W_URL + "/screen/" + ch,
        headers: { Authorization: "Bearer " + W2W_TOKEN },
      })
        .then((res) => {
          this.state.pollBusy = false;
          const status = res && (res.status || res.statusCode);
          let body = res ? res.body : null;

          // normalize body to string/object
          if (body && typeof body === "object" && body.length != null && typeof body[0] === "number") {
            let s = "";
            for (let i = 0; i < body.length; i++) s += String.fromCharCode(body[i]);
            body = s;
          }
          if (typeof body === "string") {
            const trimmed = body.trim();
            if (trimmed && (trimmed.charAt(0) === "{" || trimmed.charAt(0) === "[")) {
              try { body = JSON.parse(trimmed); } catch (e) {}
            }
          }

          if (status && status >= 400) {
            this.showError("http " + status);
            return;
          }
          if (typeof body === "string") {
            this.state.lastUpdatedAt = Math.floor(Date.now() / 1000);
            this.state.lastError = null;
            this.renderText(body);
            this.tickFooter();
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
          this.state.lastError = null;

          // extract text from payload
          const kind = body.kind;
          const payload = body.payload;
          let text;
          if (kind === "text") {
            text = String(payload || "");
          } else if (payload && typeof payload === "object" && typeof payload.text === "string") {
            text = payload.text;
          } else if (typeof payload === "string") {
            text = payload;
          } else {
            text = JSON.stringify(payload);
          }
          this.renderText(text, body.title || (payload && payload.title));
          this.tickFooter();
        })
        .catch((err) => {
          this.state.pollBusy = false;
          const reason = classifyErr(err);
          this.state.lastError = reason;
          logger.debug("pager fetch err " + JSON.stringify(err));
          this.showError(reason);
        });
    },

    renderText(text, title) {
      const isNew = text !== this.state.lastText;
      const isInitial = this.state.lastText === "";
      this.state.lastText = text;
      this.state.scrollPos = 0;
      this.state.crownAccum = 0;

      // measure actual wrapped text height to know how far we can scroll.
      // if text fits — maxScroll=0, scrolling is disabled entirely.
      let textH = 0;
      try {
        const layout = hmUI.getTextLayout(text || "", {
          text_size: BODY_TEXT_SIZE,
          text_width: FRAME_W - BODY_X * 2,
          wrapped: 1,
        });
        textH = (layout && layout.height) || 0;
      } catch (e) {
        const lines = Math.ceil((text || "").length / 14);
        textH = lines * 36;
      }
      this.state.maxScroll = Math.max(0, textH - FRAME_H);

      this.titleW.setProperty(hmUI.prop.MORE, {
        text: title || this.state.channel,
        color: COLORS.accent,
      });
      this.bodyW.setProperty(hmUI.prop.MORE, {
        text: text,
        color: COLORS.default,
      });
      this.frameW.setProperty(hmUI.prop.MORE, { pos_y: 0 });

      if (isNew && !isInitial && this.vibrator) {
        try { this.vibrator.start(); } catch (e) {}
      }
    },

    showError(msg) {
      this.bodyW.setProperty(hmUI.prop.MORE, {
        text: msg,
        color: COLORS.high,
      });
      this.tickFooter();
    },

    tickFooter() {
      // priority: last error (if it just happened) > age
      let main;
      if (this.state.lastError && (!this.state.lastUpdatedAt
            || (Date.now() / 1000 - this.state.lastUpdatedAt) > 10)) {
        main = this.state.lastError;
      } else {
        main = this.state.lastUpdatedAt
          ? "last " + ageText(this.state.lastUpdatedAt)
          : "waiting…";
      }
      const dbg = " | " + this.state.scrollPos + "/" + this.state.maxScroll;
      this.footerW.setProperty(hmUI.prop.MORE, { text: main + dbg });
    },
  }),
);
