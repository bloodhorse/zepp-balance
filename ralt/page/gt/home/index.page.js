import { BasePage } from "@zeppos/zml/base-page";
import * as hmUI from "@zos/ui";
import { Vibrator, VIBRATOR_SCENE_NOTIFICATION } from "@zos/sensor";

// single page: used both from app menu and secondary-widget (push here).
// button tap sends right-alt tap via side service, status updates in place.
const W = 480;
const FONT = "fonts/JetBrainsMono-Regular.ttf";
const RING_R = 175;
const PRESS_R = 146;
const CYAN = 0x00f0dc;
const RED = 0xff5577;
const DIM = 0x7a7a7a;
const REQUEST_TIMEOUT_MS = 1400;

function classifyErr(err) {
  let s = "";
  try {
    s = (err && (err.message || err.msg)) || JSON.stringify(err || {});
  } catch (e) {
    s = String(err);
  }
  s = String(s).toLowerCase();
  if (s.includes("timeout") || s.includes("timed out") || s.includes("etimedout")) return "timeout";
  if (s.includes("offline") || s.includes("disconnect") || s.includes("unreach") ||
      s.includes("bluetooth") || s.includes("not paired") || s.includes("-601") || s.includes("-602"))
    return "no phone link";
  if (s.includes("unknown method")) return "bad method";
  if (s.includes("network")) return "network err";
  return s.slice(0, 28) || "unknown err";
}

Page(
  BasePage({
    state: { busy: false, resetTimer: null },
    build() {
      hmUI.createWidget(hmUI.widget.FILL_RECT, {
        x: 0, y: 0, w: W, h: W, color: 0x000000,
      });
      this.frameW = hmUI.createWidget(hmUI.widget.IMG, {
        x: 0, y: 0, w: W, h: W, src: "button.png",
      });

      this.vibrator = new Vibrator();

      this.label = hmUI.createWidget(hmUI.widget.TEXT, {
        x: 0,
        y: 302,
        w: W,
        h: 44,
        text: "RALT",
        text_size: 34,
        color: CYAN,
        font: FONT,
        align_h: hmUI.align.CENTER_H,
        align_v: hmUI.align.CENTER_V,
      });

      this.status = hmUI.createWidget(hmUI.widget.TEXT, {
        x: 36,
        y: 405,
        w: W - 72,
        h: 52,
        text: "ready",
        text_size: 24,
        color: DIM,
        align_h: hmUI.align.CENTER_H,
        align_v: hmUI.align.CENTER_V,
        text_style: hmUI.text_style.WRAP,
      });

      const side = PRESS_R * 2;
      this.tapW = hmUI.createWidget(hmUI.widget.BUTTON, {
        x: (W - side) / 2,
        y: (W - side) / 2,
        w: side,
        h: side,
        radius: PRESS_R,
        normal_color: 0,
        press_color: 0,
        text: "",
        click_func: () => this.fire(),
      });
    },
    setLabel(text, color) {
      this.label.setProperty(hmUI.prop.MORE, { text, color });
    },
    setStatus(text, color) {
      this.status.setProperty(hmUI.prop.MORE, { text, color });
    },
    setPressed(on) {
      try {
        this.frameW.setProperty(hmUI.prop.MORE, {
          src: on ? "button_pressed.png" : "button.png",
        });
      } catch (e) {}
    },
    clearResetTimer() {
      if (this.state.resetTimer) {
        clearTimeout(this.state.resetTimer);
        this.state.resetTimer = null;
      }
    },
    buzz() {
      try {
        if (!this.vibrator) return;
        this.vibrator.setMode(VIBRATOR_SCENE_NOTIFICATION);
        this.vibrator.start();
      } catch (e) {}
    },
    fire() {
      if (this.state.busy) return;
      this.clearResetTimer();
      this.buzz();
      this.state.busy = true;
      this.setPressed(true);
      this.setLabel("...", CYAN);
      this.setStatus("sending...", DIM);
      const t0 = Date.now();
      let settled = false;
      const finish = (fn) => (arg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutHandle);
        fn(arg);
      };
      const timeoutHandle = setTimeout(finish((_) => {
        this.done({
          ok: false,
          label: "TIME",
          detail: "timeout after " + REQUEST_TIMEOUT_MS + "ms",
          color: RED,
          sticky: true,
        });
      }), REQUEST_TIMEOUT_MS);

      this.request({ method: "tap" }, { timeout: 1200 })
        .then(finish((r) => {
          const dt = Date.now() - t0;
          if (r && r.ok) {
            this.done({
              ok: true,
              label: "OK",
              detail: r.queued ? "queued" : "ack in " + dt + "ms",
              color: CYAN,
              resetAfter: 320,
            });
            return;
          }
          const detail = (r && (r.error || r.detail || r.statusText)) || "send failed";
          const status = r && r.status ? " http " + r.status : "";
          this.done({
            ok: false,
            label: "FAIL",
            detail: (detail + status).slice(0, 36),
            color: RED,
            sticky: true,
          });
        }))
        .catch(finish((err) => {
          const dt = Date.now() - t0;
          const reason = classifyErr(err);
          this.done({
            ok: false,
            label: "FAIL",
            detail: reason + " " + dt + "ms",
            color: RED,
            sticky: true,
          });
        }));
    },
    done(result) {
      this.buzz();
      this.setLabel(result.label, result.color);
      this.setStatus(result.detail, result.color);
      const resetAfter = result.resetAfter || (result.sticky ? 4500 : 1600);
      this.state.resetTimer = setTimeout(() => {
        this.setPressed(false);
        this.setLabel("RALT", CYAN);
        this.setStatus("ready", DIM);
        this.state.busy = false;
        this.state.resetTimer = null;
      }, resetAfter);
    },
    onDestroy() {
      this.clearResetTimer();
    },
  }),
);
