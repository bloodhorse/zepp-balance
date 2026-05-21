import { BasePage } from "@zeppos/zml/base-page";
import { LocalStorage } from "@zos/storage";
import * as hmUI from "@zos/ui";
import { Vibrator, VIBRATOR_SCENE_SHORT_LIGHT } from "@zos/sensor";

const W = 480;
const TILE = 150;
const GRID = 320;
const ORIGIN = (W - GRID) / 2;
const STEP = GRID - TILE;
const HIT = 64;
const STORAGE_KEY = "lamps.bits.v1";
const LS = new LocalStorage();
const LAMPS = [
  { key: "heart", cx: ORIGIN + TILE / 2, cy: ORIGIN + TILE / 2 },
  { key: "moon",  cx: ORIGIN + TILE / 2 + STEP, cy: ORIGIN + TILE / 2 },
  { key: "bolt",  cx: ORIGIN + TILE / 2, cy: ORIGIN + TILE / 2 + STEP },
  { key: "cross", cx: ORIGIN + TILE / 2 + STEP, cy: ORIGIN + TILE / 2 + STEP },
];

function srcFor(i, on) {
  return "lamp_" + LAMPS[i].key + "_" + (on ? "on" : "off") + ".png";
}

function bitsFromLamps(lamps) {
  return lamps.map((on) => (on ? "1" : "0")).join("");
}

function lampsFromBits(bits) {
  const text = String(bits || "");
  if (!/^[01]{4}$/.test(text)) {
    return [false, false, false, false];
  }
  return text.split("").map((ch) => ch === "1");
}

function log(msg) {
  console.log("[LAMPS-PAGE " + Date.now() + "] " + msg);
}

Page(
  BasePage({
    loadLamps() {
      try {
        const bits = LS.getItem(STORAGE_KEY, "0000");
        const lamps = lampsFromBits(bits);
        log("load bits=" + bitsFromLamps(lamps));
        return lamps;
      } catch (e) {
        log("load FAIL " + String(e));
        return [false, false, false, false];
      }
    },
    saveLamps() {
      try {
        const bits = bitsFromLamps(this.lamps || [false, false, false, false]);
        LS.setItem(STORAGE_KEY, bits);
        log("save bits=" + bits);
      } catch (e) {
        log("save FAIL " + String(e));
      }
    },
    paintLamp(i) {
      this.imgs[i].setProperty(hmUI.prop.MORE, {
        src: srcFor(i, this.lamps[i]),
      });
    },
    onInit() {
      this.lamps = this.loadLamps();
      this.imgs = [];
      this.seq = 0;
      this.vibrator = new Vibrator();
    },
    build() {
      try {
        log("build start");
        hmUI.createWidget(hmUI.widget.FILL_RECT, {
          x: 0, y: 0, w: W, h: W, color: 0x000000,
        });
        for (let i = 0; i < LAMPS.length; i++) {
          const lamp = LAMPS[i];
          const img = hmUI.createWidget(hmUI.widget.IMG, {
            x: lamp.cx - TILE / 2,
            y: lamp.cy - TILE / 2,
            w: TILE, h: TILE,
            src: srcFor(i, this.lamps[i]),
          });
          this.imgs.push(img);
          const idx = i;
          hmUI.createWidget(hmUI.widget.BUTTON, {
            x: lamp.cx - HIT / 2,
            y: lamp.cy - HIT / 2,
            w: HIT, h: HIT,
            radius: HIT / 2,
            normal_color: 0x00000000,
            press_color: 0x22222222,
            vibrate: 0,
            text: "",
            click_func: () => this.toggle(idx),
          });
        }
        log("build done");
      } catch (e) {
        log("build FAIL " + String(e));
      }
    },
    toggle(i) {
      try {
        const lamp = LAMPS[i];
        const next = !this.lamps[i];
        const seq = ++this.seq;
        const prevBits = bitsFromLamps(this.lamps);
        log("toggle seq=" + seq + " lamp=" + lamp.key + " next=" + (next ? "on" : "off"));
        this.lamps[i] = next;
        this.saveLamps();
        this.paintLamp(i);
        this.vibrator.start(VIBRATOR_SCENE_SHORT_LIGHT);
        log("vibrate seq=" + seq + " short_light");
        const bits = bitsFromLamps(this.lamps);
        this.request(
          { method: "set", lamp: lamp.key, state: next ? "on" : "off", bits },
          { timeout: 1500 },
        ).then((r) => {
          log(
            "request ok seq=" + seq +
            " queued=" + String(r && r.queued) +
            " lamp=" + String(r && r.lamp) +
            " state=" + String(r && r.state) +
            " bits=" + String(r && r.bits || bits),
          );
        }).catch((e) => {
          log("request FAIL seq=" + seq + " " + String(e));
          this.lamps = lampsFromBits(prevBits);
          this.saveLamps();
          for (let j = 0; j < this.imgs.length; j++) {
            this.paintLamp(j);
          }
          log("revert seq=" + seq + " lamp=" + lamp.key + " bits=" + prevBits);
        });
      } catch (e) {
        log("toggle FAIL " + String(e));
      }
    },
  }),
);
