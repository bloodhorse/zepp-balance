import * as hmUI from "@zos/ui";
import { log as Logger } from "@zos/utils";
import { push } from "@zos/router";
import {
  openSync,
  readSync,
  closeSync,
  statSync,
  O_RDONLY,
} from "@zos/fs";
import {
  TITLE_STYLE,
  SESS_STYLE,
  SESS_RESET_STYLE,
  WEEK_STYLE,
  WEEK_RESET_STYLE,
  AGE_STYLE,
  FULL_TAP_STYLE,
} from "zosLoader:../page/gt/home/index.page.[pf].layout.js";

const logger = Logger.getLogger("ccu-widget");
// read shared file written by page (writeShared in index.page.js).
// LocalStorage in ZeppOS is isolated per process — page and widget cannot see
// each other, so the only channel within one appId is the filesystem.
const SHARED_FILE = "ccu.json";

let widgets = null;
let tickTimer = null;

function readCache() {
  try {
    const st = statSync({ path: SHARED_FILE });
    if (!st || !st.size) return null;
    const len = st.size;
    const fd = openSync({ path: SHARED_FILE, flag: O_RDONLY });
    if (fd < 0) return null;
    const buf = new ArrayBuffer(len);
    readSync({ fd, buffer: buf, options: { offset: 0, length: len } });
    closeSync({ fd });
    const view = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < view.length; i++) s += String.fromCharCode(view[i]);
    return JSON.parse(s);
  } catch (e) {
    return null;
  }
}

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
  if (!at) return "open app to load";
  const dt = Math.floor((Date.now() - at) / 1000);
  if (dt < 5) return "updated just now";
  if (dt < 60) return "updated " + dt + "s ago";
  const m = Math.floor(dt / 60);
  if (m < 60) return "updated " + m + "m ago";
  return "updated " + Math.floor(m / 60) + "h ago";
}

// if data is older than N minutes — mark as stale, to avoid confusing
// "resetting…" (which means reset_at is in the past) with the real
// problem "no successful fetch for a long time".
const STALE_MIN = 30;
function isStale(at) {
  if (!at) return true;
  return (Date.now() - at) / 60000 > STALE_MIN;
}
function safeReset(iso, fetchedAt) {
  const t = humanReset(iso);
  if (t === "resetting…" && isStale(fetchedAt)) return "stale data";
  return t;
}

function render() {
  if (!widgets) return;
  const c = readCache() || {};
  const sess = c.session != null ? c.session : "--";
  const week = c.week != null ? c.week : "--";
  widgets.sess.setProperty(hmUI.prop.MORE, { text: "sess// " + sess + "%" });
  widgets.week.setProperty(hmUI.prop.MORE, { text: "week// " + week + "%" });
  widgets.sessR.setProperty(hmUI.prop.MORE, {
    text: safeReset(c.session_resets_at, c.fetched_at),
  });
  widgets.weekR.setProperty(hmUI.prop.MORE, {
    text: safeReset(c.week_resets_at, c.fetched_at),
  });
  // diagnostic priority: if cache has last_error — show it,
  // otherwise show normal "updated Xm ago". last_error is written by page on any
  // failure (timeout, network, server) — otherwise we can't see why data went stale.
  const ageText = c.last_error
    ? "err: " + c.last_error
    : humanAge(c.fetched_at);
  widgets.age.setProperty(hmUI.prop.MORE, { text: ageText });
}

SecondaryWidget({
  build() {
    logger.debug("ccu widget build");
    hmUI.createWidget(hmUI.widget.TEXT, TITLE_STYLE);
    widgets = {
      sess: hmUI.createWidget(hmUI.widget.TEXT, SESS_STYLE),
      sessR: hmUI.createWidget(hmUI.widget.TEXT, SESS_RESET_STYLE),
      week: hmUI.createWidget(hmUI.widget.TEXT, WEEK_STYLE),
      weekR: hmUI.createWidget(hmUI.widget.TEXT, WEEK_RESET_STYLE),
      age: hmUI.createWidget(hmUI.widget.TEXT, AGE_STYLE),
    };
    // button is created AFTER text widgets — it sits on the top z-order layer
    // and intercepts taps across the whole screen. TEXT widgets are visible through it
    // (normal_color = 0x000000 = transparent on black background).
    hmUI.createWidget(hmUI.widget.CLICK_AREA, {
      ...FULL_TAP_STYLE,
      click_func: () => {
        if (widgets && widgets.age) {
          widgets.age.setProperty(hmUI.prop.MORE, { text: "opening…" });
        }
        try {
          push({ url: "page/gt/home/index.page" });
        } catch (e) {
          logger.debug("ccu widget open push err " + e);
        }
      },
    });
    render();
  },
  onResume() {
    logger.debug("ccu widget onResume");
    render();
    if (!tickTimer) {
      // short tick — widget should pick up fresh cache immediately after
      // the user tapped refresh in the main app and navigated back.
      // onResume on secondary-widget fires inconsistently, so we rely on
      // periodic re-read from LocalStorage.
      tickTimer = setInterval(render, 2000);
    }
  },
  onPause() {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  },
  onDestroy() {
    if (tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    widgets = null;
  },
});
