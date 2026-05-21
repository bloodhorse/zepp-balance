import * as hmUI from "@zos/ui";
import { getDeviceInfo } from "@zos/device";
import { px } from "@zos/utils";

export const { width: DEVICE_WIDTH, height: DEVICE_HEIGHT } = getDeviceInfo();

const FONT_THIN = "fonts/JetBrainsMono-Thin.ttf";
const FONT_LIGHT = "fonts/JetBrainsMono-Light.ttf";
const FONT_REGULAR = "fonts/JetBrainsMono-Regular.ttf";
const CLAUDE_ORANGE = 0xD97757;
const CLAUDE_DIM = 0x6E3B26;
const CLAUDE_DIM_HI = 0xB56246;
const CLAUDE_DIMMER = 0x6E3B26;

const center = {
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  text_style: hmUI.text_style.NONE,
};
const row = (y, h) => ({ x: px(0), y: px(y), w: DEVICE_WIDTH, h: px(h) });

export const TITLE_STYLE = {
  text: "CCU",
  ...row(40, 40),
  color: CLAUDE_DIM,
  text_size: px(24),
  font: FONT_REGULAR,
  ...center,
};

export const SESS_STYLE = {
  text: "sess// --",
  ...row(100, 70),
  color: CLAUDE_ORANGE,
  text_size: px(58),
  font: FONT_LIGHT,
  ...center,
};

export const SESS_RESET_STYLE = {
  text: "",
  ...row(168, 44),
  color: CLAUDE_DIM_HI,
  text_size: px(30),
  font: FONT_REGULAR,
  ...center,
};

export const WEEK_STYLE = {
  text: "week// --",
  ...row(225, 70),
  color: CLAUDE_ORANGE,
  text_size: px(58),
  font: FONT_LIGHT,
  ...center,
};

export const WEEK_RESET_STYLE = {
  text: "",
  ...row(293, 44),
  color: CLAUDE_DIM_HI,
  text_size: px(30),
  font: FONT_REGULAR,
  ...center,
};

export const AGE_STYLE = {
  text: "",
  ...row(380, 36),
  color: CLAUDE_DIMMER,
  text_size: px(26),
  font: FONT_REGULAR,
  ...center,
};

// CLICK_AREA — transparent touch widget with no background, does not visually cover text.
// created last (on top of texts) — this is how ZeppOS correctly routes taps.
export const FULL_TAP_STYLE = {
  x: 0,
  y: 0,
  w: DEVICE_WIDTH,
  h: DEVICE_HEIGHT,
};

// small orange refresh dot below all data.
// no border: normal_color = screen background, press_color slightly lighter — tap highlight.
// the dot itself is drawn via text: "●", button is used only as hitbox.
const DOT_SIZE = px(60);
export const REFRESH_DOT_STYLE = {
  text: "●",
  x: (DEVICE_WIDTH - DOT_SIZE) / 2,
  y: px(425),
  w: DOT_SIZE,
  h: DOT_SIZE,
  color: CLAUDE_ORANGE,
  text_size: px(18),
  font: FONT_REGULAR,
  normal_color: 0x000000,
  press_color: 0x1a1a1a,
  radius: px(30),
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
};
