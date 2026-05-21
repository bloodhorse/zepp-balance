import * as hmUI from "@zos/ui";
import { getDeviceInfo } from "@zos/device";
import { px } from "@zos/utils";

export const { width: DEVICE_WIDTH, height: DEVICE_HEIGHT } = getDeviceInfo();

const FONT_LIGHT = "fonts/JetBrainsMono-Light.ttf";
const FONT_REGULAR = "fonts/JetBrainsMono-Regular.ttf";

// Tokyo Night palette (neon on dark AMOLED)
export const COLORS = {
  default:  0xC0CAF5,  // fg
  dim:      0x7982A9,
  dimmer:   0x565F89,  // comment
  info:     0x7AA2F7,  // blue
  warning:  0xE0AF68,  // yellow
  average:  0xFF9E64,  // orange
  high:     0x7DCFFF,  // azure (was red/pink — changed to azure)
  disaster: 0xFF5370,  // bright red
  ok:       0x9ECE6A,  // green
  accent:   0xBB9AF7,  // magenta
  pink:     0xFF9EB5,  // soft pink — for problem count
};

export const MAX_ROWS = 7;
export const ROW_HEIGHT = 44;
export const ROW_FONT_SIZE = 24;

const center = {
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  text_style: hmUI.text_style.NONE,
};

export const TITLE_STYLE = {
  text: "w2w",
  x: px(0), y: px(28), w: DEVICE_WIDTH, h: px(40),
  color: COLORS.accent,
  text_size: px(24),
  font: FONT_REGULAR,
  ...center,
};

export const COUNT_STYLE = {
  text: "",
  x: px(0), y: px(64), w: DEVICE_WIDTH, h: px(30),
  color: COLORS.dim,
  text_size: px(20),
  font: FONT_LIGHT,
  ...center,
};

const ROWS_Y_START = 108;

// table — centered block, rows inside left-aligned
// so monospace columns stay aligned
const ROWS_BLOCK_W = px(440);
const ROWS_BLOCK_X = (DEVICE_WIDTH - ROWS_BLOCK_W) / 2;

export function rowStyle(i) {
  return {
    text: "",
    x: ROWS_BLOCK_X,
    y: px(ROWS_Y_START + i * ROW_HEIGHT),
    w: ROWS_BLOCK_W,
    h: px(ROW_HEIGHT),
    color: COLORS.default,
    text_size: px(ROW_FONT_SIZE),
    font: FONT_REGULAR,
    align_h: hmUI.align.LEFT,
    align_v: hmUI.align.CENTER_V,
    text_style: hmUI.text_style.NONE,
  };
}

export const FOOTER_STYLE = {
  text: "",
  x: px(0),
  y: DEVICE_HEIGHT - px(44),
  w: DEVICE_WIDTH,
  h: px(36),
  color: COLORS.default,
  text_size: px(24),
  font: FONT_REGULAR,
  ...center,
};

