import * as hmUI from "@zos/ui";
import { push } from "@zos/router";
import { setTimeout, clearTimeout } from "@zos/timer";

// same endpoint as page. widget fetches via app-side → phone
const W2W_URL = "https://mac.tail004a72.ts.net";
const W2W_TOKEN = "xQ42pglUsk8zi26UBzUa4GgrGP2QBm-c";
const CHANNEL = "zabbix";

// carousel widget — poll infrequently to preserve battery
const POLL_MS = 60000;
const FIRST_POLL_DELAY_MS = 400;

const W = 480;
const FONT = "fonts/JetBrainsMono-Regular.ttf";
const FONT_LIGHT = "fonts/JetBrainsMono-Light.ttf";

// Tokyo Night
const COL = {
  bg: 0x000000,
  dim: 0x7982A9,
  dimmer: 0x565F89,
  ok: 0x9ECE6A,
  warn: 0xE0AF68,
  avg: 0xFF9E64,
  high: 0xF7768E,
  disaster: 0xFF5370,
  accent: 0xBB9AF7,
};

function sevColor(sev) {
  const s = (sev || "").toString().toLowerCase();
  if (s.startsWith("dis")) return COL.disaster;
  if (s.startsWith("hi"))  return COL.high;
  if (s.startsWith("av") || s.startsWith("med")) return COL.avg;
  if (s.startsWith("wa"))  return COL.warn;
  return COL.dim;
}

// top severity from payload.rows
function topSev(rows) {
  const order = ["disaster", "high", "average", "warning", "info"];
  const seen = new Set((rows || []).map(r => (r.sev || "").toLowerCase()));
  for (const s of order) for (const v of seen) if (v.startsWith(s.slice(0, 3))) return s;
  return null;
}

function fmtAge(ts) {
  if (!ts) return "";
  const dt = Math.floor(Date.now() / 1000 - ts);
  if (dt < 5)    return "just now";
  if (dt < 60)   return dt + "s ago";
  if (dt < 3600) return Math.floor(dt / 60) + "m ago";
  if (dt < 86400) return Math.floor(dt / 3600) + "h ago";
  return Math.floor(dt / 86400) + "d ago";
}

SecondaryWidget({
  state: {
    count: null,
    sev: null,
    lastAt: null,
    err: null,
    busy: false,
    pollT: null,
  },

  build() {
    hmUI.createWidget(hmUI.widget.FILL_RECT, {
      x: 0, y: 0, w: W, h: W, color: COL.bg,
    });

    this.titleW = hmUI.createWidget(hmUI.widget.TEXT, {
      x: 0, y: 80, w: W, h: 40,
      color: COL.accent, text: "zbx", text_size: 28, font: FONT,
      align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V,
      text_style: hmUI.text_style.NONE,
    });

    // large number in the center of screen
    this.countW = hmUI.createWidget(hmUI.widget.TEXT, {
      x: 0, y: 150, w: W, h: 180,
      color: COL.dim, text: "…", text_size: 160, font: FONT,
      align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V,
      text_style: hmUI.text_style.NONE,
    });

    // label: problems / no problems / err
    this.labelW = hmUI.createWidget(hmUI.widget.TEXT, {
      x: 0, y: 330, w: W, h: 36,
      color: COL.dim, text: "loading…", text_size: 24, font: FONT_LIGHT,
      align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V,
      text_style: hmUI.text_style.NONE,
    });

    // footer: last Xs ago
    this.ageW = hmUI.createWidget(hmUI.widget.TEXT, {
      x: 0, y: 378, w: W, h: 28,
      color: COL.dimmer, text: "", text_size: 20, font: FONT_LIGHT,
      align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V,
      text_style: hmUI.text_style.NONE,
    });

    // whole widget is tappable, opens full page
    hmUI.createWidget(hmUI.widget.BUTTON, {
      x: 0, y: 0, w: W, h: W,
      radius: 0,
      normal_color: 0x000000, press_color: 0x111111,
      text: "",
      click_func: () => {
        try { push({ url: "page/gt/home/index.page" }); } catch (e) {}
      },
    });

    // first fetch — small delay for app and messaging to start
    this.state.pollT = setTimeout(() => this.poll(), FIRST_POLL_DELAY_MS);
  },

  schedule() {
    if (this.state.pollT) clearTimeout(this.state.pollT);
    this.state.pollT = setTimeout(() => this.poll(), POLL_MS);
  },

  poll() {
    if (this.state.busy) { this.schedule(); return; }
    const msg = this.messaging();
    if (!msg) {
      this.render({ err: "no bridge" });
      this.schedule();
      return;
    }
    this.state.busy = true;
    msg.request(
      {
        method: "http.request",
        params: {
          url: W2W_URL + "/screen/" + CHANNEL + "?limit=10",
          method: "GET",
          headers: { Authorization: "Bearer " + W2W_TOKEN },
        },
      },
      { timeout: 12000 },
    )
      .then((res) => {
        this.state.busy = false;
        const status = res && (res.status || res.statusCode);
        let body = res && res.body;
        if (typeof body === "string") {
          const t = body.trim();
          if (t && (t.charAt(0) === "{" || t.charAt(0) === "[")) {
            try { body = JSON.parse(t); } catch (e) {}
          }
        }
        if (status && status >= 400) { this.render({ err: "http " + status }); this.schedule(); return; }
        if (!body || typeof body !== "object") { this.render({ err: "empty" }); this.schedule(); return; }
        const payload = body.payload || body;
        const rows = (payload && payload.rows) || [];
        const count = typeof payload.count === "number" ? payload.count : rows.length;
        this.render({
          count,
          sev: topSev(rows),
          lastAt: body.updated_at || Math.floor(Date.now() / 1000),
        });
        this.schedule();
      })
      .catch((err) => {
        this.state.busy = false;
        let msg = "fetch err";
        try {
          if (err && err.message) msg = String(err.message).slice(0, 18);
          else if (err) msg = String(err).slice(0, 18);
        } catch (e) {}
        this.render({ err: msg });
        this.schedule();
      });
  },

  messaging() {
    try {
      const app = getApp && getApp();
      const gd = app && app._options && app._options.globalData;
      return gd && gd.messaging;
    } catch (e) { return null; }
  },

  render(p) {
    if (p.err !== undefined) this.state.err = p.err;
    if (p.count !== undefined) { this.state.count = p.count; this.state.err = null; }
    if (p.sev !== undefined) this.state.sev = p.sev;
    if (p.lastAt !== undefined) this.state.lastAt = p.lastAt;

    const { count, sev, err, lastAt } = this.state;

    if (err) {
      this.countW.setProperty(hmUI.prop.MORE, { text: "!", color: COL.high });
      this.labelW.setProperty(hmUI.prop.MORE, { text: err, color: COL.high });
    } else if (count == null) {
      this.countW.setProperty(hmUI.prop.MORE, { text: "…", color: COL.dim });
      this.labelW.setProperty(hmUI.prop.MORE, { text: "loading…", color: COL.dim });
    } else if (count === 0) {
      this.countW.setProperty(hmUI.prop.MORE, { text: "0", color: COL.ok });
      this.labelW.setProperty(hmUI.prop.MORE, { text: "no problems", color: COL.ok });
    } else {
      const c = sev ? sevColor(sev) : (count > 10 ? COL.disaster : COL.warn);
      this.countW.setProperty(hmUI.prop.MORE, { text: String(count), color: c });
      this.labelW.setProperty(hmUI.prop.MORE, {
        text: (sev || "problems"),
        color: c,
      });
    }
    this.ageW.setProperty(hmUI.prop.MORE, {
      text: lastAt ? fmtAge(lastAt) : "",
    });
  },

  onDestroy() {
    if (this.state.pollT) clearTimeout(this.state.pollT);
  },
});
