import * as hmUI from "@zos/ui";
import { getDeviceInfo } from "@zos/device";
import { px } from "@zos/utils";

export const { width: DEVICE_WIDTH, height: DEVICE_HEIGHT } = getDeviceInfo();

const FONT_REGULAR = "fonts/JetBrainsMono-Regular.ttf";

// Tokyo Night palette
export const COLORS = {
  default:  0xC0CAF5,
  dim:      0x7982A9,
  dimmer:   0x565F89,
  accent:   0xBB9AF7,
  high:     0xF7768E,
  ok:       0x9ECE6A,
};

export const TITLE_STYLE = {
  text: "",
  x: px(0), y: px(28), w: DEVICE_WIDTH, h: px(36),
  color: COLORS.accent,
  text_size: px(22),
  font: FONT_REGULAR,
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  text_style: hmUI.text_style.NONE,
};

export const BODY_X = px(36);
export const BODY_Y = px(80);
export const BODY_H = px(1800);
export const BODY_TEXT_SIZE = px(30);

// title and footer zone heights — define the frame container boundaries.
export const TOP_MASK_H = px(72);
export const BOTTOM_MASK_H = px(56);

// text frame: VIEW_CONTAINER natively clips content, nothing escapes its bounds.
// text coordinates INSIDE are relative.
export const FRAME_X = 0;
export const FRAME_Y = TOP_MASK_H;
export const FRAME_W = DEVICE_WIDTH;
export const FRAME_H = DEVICE_HEIGHT - TOP_MASK_H - BOTTOM_MASK_H;

// text style INSIDE the container: coordinates are relative.
export const BODY_INNER_STYLE = {
  text: "",
  x: BODY_X,
  y: 0,
  w: FRAME_W - BODY_X * 2,
  h: BODY_H,
  color: 0xC0CAF5,
  text_size: BODY_TEXT_SIZE,
  font: FONT_REGULAR,
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.TOP,
  text_style: hmUI.text_style.WRAP,
};
export const BODY_STYLE = {
  text: "",
  x: BODY_X,
  y: BODY_Y,
  w: DEVICE_WIDTH - BODY_X * 2,
  h: BODY_H,
  color: COLORS.default,
  text_size: px(30),
  font: FONT_REGULAR,
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.TOP,
  text_style: hmUI.text_style.WRAP,
};

export const FOOTER_STYLE = {
  text: "",
  x: px(0),
  y: DEVICE_HEIGHT - px(44),
  w: DEVICE_WIDTH,
  h: px(36),
  color: COLORS.default,
  text_size: px(22),
  font: FONT_REGULAR,
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  text_style: hmUI.text_style.NONE,
};
