import { BasePage } from "@zeppos/zml/base-page";
import * as hmUI from "@zos/ui";
import * as fs from "@zos/fs";
import * as router from "@zos/router";

// single page: tap refresh → request to side → side GETs / on mac →
// returns text → write to /data/word.txt → watchface (different appId) reads
// it cross-app via hmFS.open(..., {appid: 20013}).
const W = 480;
const FONT = "fonts/JetBrainsMono-Regular.ttf";
const CYAN = 0x66A4B8;
const RED = 0xff5577;
const DIM = 0x7a7a7a;
const REQUEST_TIMEOUT_MS = 5500;
const WORD_FILE = "word.txt";

// utf-8 encode without TextEncoder (not available / unstable in ZeppOS).
// surrogate pairs (emoji) not supported — latin/cyrillic/kanji ok.
function strToUtf8Buf(s) {
  const arr = new Uint8Array(s.length * 3);
  let p = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) arr[p++] = c;
    else if (c < 0x800) {
      arr[p++] = 0xc0 | (c >> 6);
      arr[p++] = 0x80 | (c & 0x3f);
    } else {
      arr[p++] = 0xe0 | (c >> 12);
      arr[p++] = 0x80 | ((c >> 6) & 0x3f);
      arr[p++] = 0x80 | (c & 0x3f);
    }
  }
  return arr.buffer.slice(0, p);
}

function writeWordToData(text) {
  // O_TRUNC to avoid leftover bytes from longer previous words.
  const buf = strToUtf8Buf(text);
  const fh = fs.openSync({
    path: WORD_FILE,
    flag: fs.O_WRONLY | fs.O_CREAT | fs.O_TRUNC,
  });
  if (!fh || fh < 0) throw new Error("openSync failed");
  fs.writeSync({ fd: fh, buffer: buf });
  fs.closeSync(fh);
}

Page(
  BasePage({
    state: { busy: false },
    build() {
      hmUI.createWidget(hmUI.widget.FILL_RECT, {
        x: 0, y: 0, w: W, h: W, color: 0x000000,
      });

      hmUI.createWidget(hmUI.widget.TEXT, {
        x: 0, y: 80, w: W, h: 40,
        text: "tickerword",
        text_size: 28, color: DIM, font: FONT,
        align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V,
      });

      this.label = hmUI.createWidget(hmUI.widget.TEXT, {
        x: 0, y: 200, w: W, h: 80,
        text: "[refresh]",
        text_size: 48, color: CYAN, font: FONT,
        align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V,
      });

      this.status = hmUI.createWidget(hmUI.widget.TEXT, {
        x: 36, y: 360, w: W - 72, h: 80,
        text: "tap to fetch",
        text_size: 22, color: DIM, font: FONT,
        align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V,
        text_style: hmUI.text_style.WRAP,
      });

      // large invisible button covering the center, easy to tap
      hmUI.createWidget(hmUI.widget.BUTTON, {
        x: 40, y: 160, w: 400, h: 200,
        radius: 100,
        normal_color: 0, press_color: 0, text: "",
        click_func: () => this.fire(),
      });
    },
    setLabel(text, color) {
      this.label.setProperty(hmUI.prop.MORE, { text, color });
    },
    setStatus(text, color) {
      this.status.setProperty(hmUI.prop.MORE, { text, color });
    },
    fire() {
      if (this.state.busy) return;
      this.state.busy = true;
      this.setLabel("...", CYAN);
      this.setStatus("fetching...", DIM);

      const t0 = Date.now();
      let settled = false;
      const finish = (fn) => (arg) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutHandle);
        fn(arg);
      };
      const timeoutHandle = setTimeout(finish(() => {
        this.done({ ok: false, label: "TIME", detail: "timeout " + REQUEST_TIMEOUT_MS + "ms" });
      }), REQUEST_TIMEOUT_MS);

      this.request({ method: "fetchWord" }, { timeout: 5000 })
        .then(finish((r) => {
          const dt = Date.now() - t0;
          if (!r || !r.ok) {
            const err = (r && r.error) || "no response";
            this.done({ ok: false, label: "FAIL", detail: String(err).slice(0, 40) });
            return;
          }
          const word = String(r.word || "").trim();
          try {
            writeWordToData(word);
          } catch (e) {
            this.done({ ok: false, label: "FAIL", detail: "write: " + String(e).slice(0, 30) });
            return;
          }
          // show what was saved so the user immediately sees what arrived
          const preview = word.length > 30 ? word.slice(0, 30) + "..." : word;
          this.done({ ok: true, label: "OK", detail: "saved: " + preview + " (" + dt + "ms)" });
        }))
        .catch(finish((err) => {
          const dt = Date.now() - t0;
          this.done({ ok: false, label: "FAIL", detail: String(err).slice(0, 40) + " " + dt + "ms" });
        }));
    },
    done(result) {
      this.setLabel(result.label, result.ok ? CYAN : RED);
      this.setStatus(result.detail, result.ok ? CYAN : RED);
      if (result.ok) {
        // Success — let user see "saved", then go back to watch face.
        // Watchface on resume re-reads word.txt and updates the TEXT widget.
        // This is the only signal to the watchface that the file changed (no polling).
        setTimeout(() => {
          try { router.home(); } catch (e) {}
        }, 1200);
      } else {
        // FAIL — stay in the mini-app so user can see the reason.
        setTimeout(() => {
          this.setLabel("[refresh]", CYAN);
          this.state.busy = false;
        }, 2500);
      }
    },
    onDestroy() {},
  }),
);
