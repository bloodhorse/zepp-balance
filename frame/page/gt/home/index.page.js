import * as hmUI from "@zos/ui";
import { setPageBrightTime } from "@zos/display";
import { LocalStorage } from "@zos/storage";

// 5 photos switched by tap left/right. index stored in LS
// so returning opens the same photo.
const COUNT = 5;
const LS = new LocalStorage();
const KEY = "frame_idx";

let imgWidget = null;
let label = null;
let labelTimer = null;
let idx = 0;

function clamp(n) {
  return ((n % COUNT) + COUNT) % COUNT;
}

function show(i) {
  idx = clamp(i);
  LS.setItem(KEY, idx);
  if (imgWidget) {
    imgWidget.setProperty(hmUI.prop.MORE, { src: "photo" + (idx + 1) + ".png" });
  }
  if (label) {
    label.setProperty(hmUI.prop.MORE, { text: idx + 1 + " / " + COUNT });
    if (labelTimer) clearTimeout(labelTimer);
    labelTimer = setTimeout(() => {
      if (label) label.setProperty(hmUI.prop.MORE, { text: "" });
    }, 1200);
  }
}

Page({
  onInit() {
    try { setPageBrightTime({ brightTime: 600000 }); } catch (e) {}
    const stored = LS.getItem(KEY);
    idx = typeof stored === "number" ? clamp(stored) : 0;
  },
  build() {
    hmUI.createWidget(hmUI.widget.FILL_RECT, {
      x: 0, y: 0, w: 480, h: 480, color: 0x000000,
    });
    imgWidget = hmUI.createWidget(hmUI.widget.IMG, {
      x: 0, y: 0, w: 480, h: 480,
      src: "photo" + (idx + 1) + ".png",
    });
    label = hmUI.createWidget(hmUI.widget.TEXT, {
      x: 0, y: 30, w: 480, h: 36,
      text: idx + 1 + " / " + COUNT,
      text_size: 24,
      color: 0xcccccc,
      align_h: hmUI.align.CENTER_H,
    });
    if (labelTimer) clearTimeout(labelTimer);
    labelTimer = setTimeout(() => {
      if (label) label.setProperty(hmUI.prop.MORE, { text: "" });
    }, 1500);

    // transparent screen halves: left = prev, right = next.
    // ZeppOS 3 gesture API is unreliable; tap zones are simpler and more predictable.
    hmUI.createWidget(hmUI.widget.CLICK_AREA, {
      x: 0, y: 0, w: 240, h: 480,
      click_func: () => show(idx - 1),
    });
    hmUI.createWidget(hmUI.widget.CLICK_AREA, {
      x: 240, y: 0, w: 240, h: 480,
      click_func: () => show(idx + 1),
    });
  },
  onDestroy() {
    if (labelTimer) { clearTimeout(labelTimer); labelTimer = null; }
    imgWidget = null; label = null;
  },
});
