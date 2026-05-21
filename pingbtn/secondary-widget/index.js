import * as hmUI from "@zos/ui";
import { push } from "@zos/router";

const W = 480;
const FONT = "fonts/JetBrainsMono-Regular.ttf";
const RING_R = 175;
const PRESS_R = 146;
const CYAN = 0x00f0dc;

function go() {
  try {
    push({ url: "page/gt/home/index.page" });
  } catch (e) {}
}

SecondaryWidget({
  build() {
    hmUI.createWidget(hmUI.widget.FILL_RECT, {
      x: 0, y: 0, w: W, h: W, color: 0x000000,
    });
    hmUI.createWidget(hmUI.widget.IMG, {
      x: 0, y: 0, w: W, h: W, src: "button.png",
    });
    hmUI.createWidget(hmUI.widget.TEXT, {
      x: 0,
      y: 206,
      w: W,
      h: 72,
      text: "PING",
      text_size: 64,
      color: CYAN,
      font: FONT,
      align_h: hmUI.align.CENTER_H,
      align_v: hmUI.align.CENTER_V,
    });

    const side = PRESS_R * 2;
    hmUI.createWidget(hmUI.widget.BUTTON, {
      x: (W - side) / 2,
      y: (W - side) / 2,
      w: side,
      h: side,
      radius: PRESS_R,
      normal_color: 0,
      press_color: 0,
      text: "",
      click_func: go,
    });
  },
});
