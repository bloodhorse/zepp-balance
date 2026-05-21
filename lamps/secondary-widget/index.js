import * as hmUI from "@zos/ui";
import { push } from "@zos/router";

const W = 480;
const TILE = 150;
const GRID = 320;
const ORIGIN = (W - GRID) / 2;
const STEP = GRID - TILE;
const LAMPS = [
  { key: "heart", cx: ORIGIN + TILE / 2, cy: ORIGIN + TILE / 2 },
  { key: "moon",  cx: ORIGIN + TILE / 2 + STEP, cy: ORIGIN + TILE / 2 },
  { key: "bolt",  cx: ORIGIN + TILE / 2, cy: ORIGIN + TILE / 2 + STEP },
  { key: "cross", cx: ORIGIN + TILE / 2 + STEP, cy: ORIGIN + TILE / 2 + STEP },
];

function go() {
  try {
    push({ url: "page/gt/home/index.page" });
  } catch (_) {}
}

SecondaryWidget({
  build() {
    hmUI.createWidget(hmUI.widget.FILL_RECT, {
      x: 0, y: 0, w: W, h: W, color: 0x000000,
    });
    LAMPS.forEach((lamp) => {
      hmUI.createWidget(hmUI.widget.IMG, {
        x: lamp.cx - TILE / 2,
        y: lamp.cy - TILE / 2,
        w: TILE, h: TILE,
        src: `lamp_${lamp.key}_off.png`,
      });
    });
    hmUI.createWidget(hmUI.widget.CLICK_AREA, {
      x: 0, y: 0, w: W, h: W,
      click_func: go,
    });
  },
});
