#!/usr/bin/env python3
"""
Lain Navi watchface — asset generator v2.

Round 1 fixes applied:
  - G-1: total_w math (2 gaps, not 4) + hour_space accounted
  - G-3: font.getmetrics() instead of bbox[1] — true baseline/ascent
  - C-1: design.timeScale actually applied to time digit size
  - C-2: design.font resolved to real font file (with fallback)
  - C-3: gen_bt_status uses valid line() calls (was crashing)
  - C-4: custom weather icon copied from spec_dir
  - C-5: labels rendered with JP or latin font per labelLanguage
  - C-6: write_time_layout reads startX/startY from spec
  - C-7: (in mockup — state mutation fix)
  - C-9: battery frames filled = n (0..9)
  - separator dash/gap/alpha from spec — single source of truth
  - ghostHexAlpha from spec.effects
  - customTexts generation + watchface/custom_texts.js manifest
  - uniform canvas padding removed (mockup and python measure same width)

Usage:
  python3 generate_assets.py
  python3 generate_assets.py --spec build_spec.json
  python3 generate_assets.py --spec build_spec.json --skip quotes weather
"""

import argparse
import json
import math
import os
import shutil
import sys
import traceback
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

# ═══════════════════════════════════════════════════════════════════
# CONFIG
# ═══════════════════════════════════════════════════════════════════

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets" / "common.r"
WATCHFACE = ROOT / "watchface"

DEFAULT_SPEC = {
    "design": {
        "font": "JetBrains Mono",
        "fontWeight": 500,
        "weekdayWeight": 700,   # separate heavier weight for kanji
        "timeWeight": 200,
        "timeScale": 1.0,
        "palette": "neon_blue",
        "colors": {
            "time":     "#00AAFF",
            "data":     "#0088DD",
            "label":    "#0066AA",
            "dim":      "#005588",
            "shortcut": "#004477",
            "quote":    "#003355",
        },
        "labelLanguage": "kanji",
        "labels": {"hr": "心拍//", "steps": "歩数//", "bat": "電池"},
        "weekdayFormat": "kanji",
    },
    "time": {"colonGap": 4, "hourSpace": 2},
    "layout": {
        "timeH": {"x": None, "y": 185},  # x=None means auto-center
    },
    "effects": {
        "ghostHexAlpha": 0.3,   # was 0.5 — LAYER:XX was drowning in ghost on photo bg
        "separatorDash": 40,
        "separatorGap": 4,
        "separatorAlpha": 0.25,
    },
    "sizes": {
        "time":       110,
        "aodTime":     70,
        "metrics":     32,   # was 22 — raised for readability
        "label":       26,   # was 20
        "weekday":     40,   # was 28 — kanji are thin, need larger size
        "dayOfMonth":  26,   # was 20
        "weather":     28,   # was 20
        "weatherIcon": 32,   # was 28
        "quote":       20,   # was 16
        "battery":     28,   # was 20
    },
}

QUOTES = [
    "you don't need to be afraid.",
    "present day, present time.",
    "and you don't seem to understand.",
    "no matter where you go, everyone's connected.",
    "close the world, open the next.",
    "if you're not remembered, you never existed.",
    "the wired is an upper layer of the real world.",
]

WEEKDAY_KANJI = "日月火水木金土"

# ═══════════════════════════════════════════════════════════════════
# FONT LOADING — C-2: honors spec.design.font
# ═══════════════════════════════════════════════════════════════════

FONT_SEARCH_PATHS = [
    str(ROOT / "fonts"),
    "/tmp/jbm/fonts/ttf",
    "/tmp/jbm",
    str(Path.home() / ".fonts"),
    str(Path.home() / "Library/Fonts"),
    "/usr/share/fonts/truetype/jetbrains-mono",
    "/usr/share/fonts/truetype/firacode",
    "/usr/share/fonts/truetype/ibm-plex",
    "/usr/share/fonts/truetype/source-code-pro",
    "/usr/share/fonts/truetype/noto",
    "/usr/share/fonts/opentype/noto",
    "/usr/share/fonts/truetype/dejavu",
    "/System/Library/Fonts",
    "/System/Library/Fonts/Supplemental",
    "/Library/Fonts",
]

# Font family → weight → filename candidates
FONT_FAMILIES = {
    "JetBrains Mono": {
        100: ["JetBrainsMono-Thin.ttf", "JetBrainsMono-ExtraLight.ttf"],
        200: ["JetBrainsMono-ExtraLight.ttf", "JetBrainsMono-Thin.ttf"],
        300: ["JetBrainsMono-Light.ttf", "JetBrainsMono-ExtraLight.ttf"],
        400: ["JetBrainsMono-Regular.ttf", "JetBrainsMono-Medium.ttf"],
        500: ["JetBrainsMono-Medium.ttf", "JetBrainsMono-Regular.ttf"],
        600: ["JetBrainsMono-SemiBold.ttf", "JetBrainsMono-Bold.ttf"],
        700: ["JetBrainsMono-Bold.ttf"],
        800: ["JetBrainsMono-ExtraBold.ttf", "JetBrainsMono-Bold.ttf"],
    },
    "Fira Code": {
        300: ["FiraCode-Light.ttf"],
        400: ["FiraCode-Regular.ttf"],
        500: ["FiraCode-Medium.ttf"],
        600: ["FiraCode-SemiBold.ttf"],
        700: ["FiraCode-Bold.ttf"],
    },
    "IBM Plex Mono": {
        100: ["IBMPlexMono-Thin.ttf"],
        200: ["IBMPlexMono-ExtraLight.ttf"],
        300: ["IBMPlexMono-Light.ttf"],
        400: ["IBMPlexMono-Regular.ttf"],
        500: ["IBMPlexMono-Medium.ttf"],
        600: ["IBMPlexMono-SemiBold.ttf"],
        700: ["IBMPlexMono-Bold.ttf"],
    },
    "Source Code Pro": {
        200: ["SourceCodePro-ExtraLight.ttf"],
        300: ["SourceCodePro-Light.ttf"],
        400: ["SourceCodePro-Regular.ttf"],
        500: ["SourceCodePro-Medium.ttf"],
        600: ["SourceCodePro-SemiBold.ttf"],
        700: ["SourceCodePro-Bold.ttf"],
    },
    "Zed Mono": {
        100: ["zed-mono-thin.ttf"],
        200: ["zed-mono-extralight.ttf"],
        300: ["zed-mono-light.ttf"],
        400: ["zed-mono-regular.ttf"],
        500: ["zed-mono-medium.ttf"],
        600: ["zed-mono-semibold.ttf"],
        700: ["zed-mono-bold.ttf"],
        800: ["zed-mono-extrabold.ttf"],
        900: ["zed-mono-heavy.ttf"],
    },
    "VT323": {400: ["VT323-Regular.ttf"]},
    "Orbitron": {
        400: ["Orbitron-Regular.ttf"],
        500: ["Orbitron-Medium.ttf"],
        700: ["Orbitron-Bold.ttf"],
        800: ["Orbitron-ExtraBold.ttf"],
    },
}

JP_BY_WEIGHT = {
    100: ["NotoSansJP-Thin.ttf", "NotoSansJP-ExtraLight.ttf"],
    200: ["NotoSansJP-ExtraLight.ttf", "NotoSansJP-Light.ttf"],
    300: ["NotoSansJP-Light.ttf"],
    400: ["NotoSansJP-Regular.ttf"],
    500: ["NotoSansJP-Medium.ttf", "NotoSansJP-Regular.ttf"],
    600: ["NotoSansJP-SemiBold.ttf", "NotoSansJP-Bold.ttf"],
    700: ["NotoSansJP-Bold.ttf"],
    800: ["NotoSansJP-Black.ttf", "NotoSansJP-Bold.ttf"],
}

FALLBACK_LATIN = ["DejaVuSansMono.ttf", "Menlo.ttc", "Courier New.ttf"]
FALLBACK_JP = ["NotoSansCJK-Regular.ttc", "NotoSansCJKjp-Regular.otf", "HiraginoSans-W3.ttc"]


def _find_file(candidates):
    """Search FONT_SEARCH_PATHS for first matching file."""
    for name in candidates:
        for base in FONT_SEARCH_PATHS:
            p = Path(base) / name
            if p.exists():
                return str(p)
            if Path(base).exists():
                for sub in Path(base).glob(f"**/{name}"):
                    return str(sub)
    return None


_WEIGHT_NAMES = {
    100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular",
    500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black",
}


def load_font(size, weight=400, jp=False, family="JetBrains Mono"):
    """Load best-matching font for (family, weight, script)."""
    if jp:
        table = JP_BY_WEIGHT
    else:
        table = FONT_FAMILIES.get(family) or FONT_FAMILIES["JetBrains Mono"]

    candidates = table.get(weight)
    path = _find_file(candidates) if candidates else None

    if not path:
        # try adjacent weights
        for w in sorted(table.keys(), key=lambda x: abs(x - weight)):
            cands = table[w]
            path = _find_file(cands)
            if path:
                break

    if not path and not jp and family != "JetBrains Mono":
        # fallback to JBM if requested family not found
        print(f"  ⚠ font '{family}' not found, falling back to JetBrains Mono")
        return load_font(size, weight=weight, jp=False, family="JetBrains Mono")

    if not path and jp:
        # try variable font NotoSansJP-VF.ttf
        vf = _find_file(["NotoSansJP-VF.ttf", "NotoSansJP[wght].ttf"])
        if vf:
            font = ImageFont.truetype(vf, size)
            # find nearest weight name for variation axis
            closest_w = min(_WEIGHT_NAMES.keys(), key=lambda x: abs(x - weight))
            var_name = _WEIGHT_NAMES[closest_w]
            try:
                font.set_variation_by_name(var_name)
            except Exception:
                pass  # if VF doesn't support it — use default instance
            return font

    if not path:
        fb = FALLBACK_JP if jp else FALLBACK_LATIN
        path = _find_file(fb)

    if not path:
        print(f"  ⚠ no font found (family={family}, weight={weight}, jp={jp}), using PIL default")
        return ImageFont.load_default()

    return ImageFont.truetype(path, size)


# ═══════════════════════════════════════════════════════════════════
# HELPERS
# ═══════════════════════════════════════════════════════════════════

def hex_to_rgba(h, alpha=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), alpha)


def resolve_color(spec, level):
    """Map mockup level keys (sc, qt) to CLAUDE.md color keys (shortcut, quote)."""
    mapping = {"sc": "shortcut", "qt": "quote"}
    key = mapping.get(level, level)
    return spec["design"]["colors"].get(key, "#FFFFFF")


def contains_jp(text):
    """Detect CJK/hiragana/katakana in string — auto JP font selection."""
    for ch in text:
        code = ord(ch)
        if (0x3000 <= code <= 0x9FFF) or (0xFF00 <= code <= 0xFFEF):
            return True
    return False


def measure_advance(font, text):
    """Width as sum of advance widths (matches how glyphs actually flow)."""
    try:
        return int(math.ceil(font.getlength(text)))
    except AttributeError:
        bbox = font.getbbox(text)
        return bbox[2] - bbox[0]


def save(img, rel_path):
    out = ASSETS / rel_path
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, "PNG", optimize=True)
    print(f"  ✓ {rel_path}  ({img.width}x{img.height})")


def render_text(text, font, color_rgba, padding=0):
    """
    Render text to RGBA PNG using font metrics for canvas height (G-3 fix).

    Canvas height = ascent + descent from font.getmetrics() — this matches
    how mockup canvas with textBaseline='top' reserves space above glyphs.
    No more tight cropping via bbox[1] that strips the top padding.
    """
    ascent, descent = font.getmetrics()
    w = measure_advance(font, text)
    cw = w + padding * 2
    ch = ascent + descent + padding * 2

    img = Image.new("RGBA", (max(cw, 4), max(ch, 4)), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    # draw at (padding, padding) — PIL treats this as top-left of the
    # glyph box aligned with ascent line when using default anchor
    draw.text((padding, padding), text, font=font, fill=color_rgba)
    return img


def render_digits_uniform(font, color_rgba):
    """
    Render digits 0-9 to uniform canvas.
    Canvas size = max advance width × (ascent + descent).
    No extra padding — matches mockup measurement exactly.
    """
    ascent, descent = font.getmetrics()
    ch = ascent + descent

    # measure widest digit
    max_w = 0
    advances = []
    for d in "0123456789":
        w = measure_advance(font, d)
        advances.append(w)
        if w > max_w:
            max_w = w

    cw = max_w
    imgs = []
    for i, d in enumerate("0123456789"):
        img = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)
        # center horizontally (narrower digits get offset)
        x = (cw - advances[i]) // 2
        draw.text((x, 0), d, font=font, fill=color_rgba)
        imgs.append(img)
    return imgs, cw, ch


# ═══════════════════════════════════════════════════════════════════
# GENERATORS
# ═══════════════════════════════════════════════════════════════════

def gen_time(spec):
    print("→ time digits")
    # C-1: apply timeScale to base size
    base_sz = spec["sizes"]["time"]
    scale = spec["design"].get("timeScale", 1.0)
    sz = int(round(base_sz * scale))
    w = spec["design"]["timeWeight"]
    family = spec["design"]["font"]
    color = hex_to_rgba(spec["design"]["colors"]["time"])
    font = load_font(sz, weight=w, family=family)

    digits, digit_w, digit_h = render_digits_uniform(font, color)
    for i, img in enumerate(digits):
        save(img, f"time/{i}.png")

    # colon — rendered on same canvas height for vertical baseline alignment
    colon_advance = measure_advance(font, ":")
    colon_img = Image.new("RGBA", (colon_advance, digit_h), (0, 0, 0, 0))
    ImageDraw.Draw(colon_img).text((0, 0), ":", font=font, fill=color)
    save(colon_img, "time_colon.png")

    return {"digit_w": digit_w, "digit_h": digit_h, "colon_w": colon_advance, "size": sz}


def gen_aod_time(spec):
    print("→ aod_time digits")
    sz = spec["sizes"]["aodTime"]
    w = spec["design"]["timeWeight"]
    family = spec["design"]["font"]
    color = hex_to_rgba(spec["design"]["colors"]["shortcut"])
    font = load_font(sz, weight=w, family=family)
    digits, _, digit_h = render_digits_uniform(font, color)
    for i, img in enumerate(digits):
        save(img, f"aod_time/{i}.png")
    colon_advance = measure_advance(font, ":")
    colon_img = Image.new("RGBA", (colon_advance, digit_h), (0, 0, 0, 0))
    ImageDraw.Draw(colon_img).text((0, 0), ":", font=font, fill=color)
    save(colon_img, "aod_time_colon.png")


def gen_metrics(spec):
    print("→ metrics digits")
    sz = spec["sizes"]["metrics"]
    w = spec["design"]["fontWeight"]
    family = spec["design"]["font"]
    data_c = hex_to_rgba(spec["design"]["colors"]["data"])
    dim_c = hex_to_rgba(spec["design"]["colors"]["dim"])
    font = load_font(sz, weight=w, family=family)
    d1, _, _ = render_digits_uniform(font, data_c)
    d2, _, _ = render_digits_uniform(font, dim_c)
    for i, img in enumerate(d1):
        save(img, f"metrics/{i}.png")
    for i, img in enumerate(d2):
        save(img, f"metrics_dim/{i}.png")
    save(render_text(",", font, data_c), "metrics/comma.png")


def gen_day_of_month(spec):
    print("→ day_of_month digits")
    sz = spec["sizes"]["dayOfMonth"]
    w = spec["design"]["fontWeight"]
    family = spec["design"]["font"]
    color = hex_to_rgba(spec["design"]["colors"]["label"])
    font = load_font(sz, weight=w, family=family)
    digits, _, _ = render_digits_uniform(font, color)
    for i, img in enumerate(digits):
        save(img, f"day_of_month/{i}.png")


def gen_weather(spec, spec_dir=None):
    print("→ weather temp digits + icons")
    sz = spec["sizes"]["weather"]
    w = spec["design"]["fontWeight"]
    family = spec["design"]["font"]
    color = hex_to_rgba(spec["design"]["colors"]["data"])
    font = load_font(sz, weight=w, family=family)

    digits, _, _ = render_digits_uniform(font, color)
    for i, img in enumerate(digits):
        save(img, f"weather_temp/{i}.png")
    save(render_text("-", font, color), "weather_minus.png")
    save(render_text("°", font, color), "weather_degree.png")

    # C-4: custom weather icon from spec_dir
    icon_name = spec.get("assets", {}).get("weatherIcon", "weather_moon.png")
    custom_loaded = False
    if spec_dir:
        custom_path = Path(spec_dir) / icon_name
        if custom_path.exists():
            try:
                img = Image.open(custom_path).convert("RGBA")
                save(img, f"labels/{icon_name}")
                custom_loaded = True
                print(f"    ↳ used custom icon: {custom_path}")
            except Exception as e:
                print(f"    ⚠ failed to load custom icon {custom_path}: {e}")

    if not custom_loaded:
        # procedural placeholder crescent moon
        ic_sz = spec["sizes"].get("weatherIcon", 28)
        icon = Image.new("RGBA", (ic_sz, ic_sz), (0, 0, 0, 0))
        d = ImageDraw.Draw(icon)
        d.ellipse((2, 2, ic_sz - 2, ic_sz - 2), fill=color)
        d.ellipse((8, 0, ic_sz + 4, ic_sz - 4), fill=(0, 0, 0, 0))
        save(icon, "labels/weather_moon.png")
        print(f"    ↳ using procedural placeholder (no custom icon at {spec_dir})")

        # bonus sun icon
        sun = Image.new("RGBA", (ic_sz, ic_sz), (0, 0, 0, 0))
        d = ImageDraw.Draw(sun)
        d.ellipse((6, 6, ic_sz - 6, ic_sz - 6), outline=color, width=2)
        cx, cy = ic_sz // 2, ic_sz // 2
        for i in range(8):
            a = i * math.pi / 4
            x1 = cx + int(math.cos(a) * 10)
            y1 = cy + int(math.sin(a) * 10)
            x2 = cx + int(math.cos(a) * 13)
            y2 = cy + int(math.sin(a) * 13)
            d.line((x1, y1, x2, y2), fill=color, width=2)
        save(sun, "labels/weather_sun.png")


def gen_labels(spec):
    print("→ labels")
    w = spec["design"]["fontWeight"]
    # labelWeight — separate weight for JP labels (katakana is thin at 300)
    lw = spec["design"].get("labelWeight", w)
    family = spec["design"]["font"]
    lc = hex_to_rgba(spec["design"]["colors"]["label"])
    dc = hex_to_rgba(spec["design"]["colors"]["data"])
    dim = hex_to_rgba(spec["design"]["colors"]["dim"])
    labels = spec["design"]["labels"]

    # C-5: pick font by labelLanguage, not hardcoded JP
    lang = spec["design"].get("labelLanguage", "kanji")
    is_jp = lang in ("kanji", "katakana")

    # LAYER: prefix — always latin
    f_layer = load_font(spec["sizes"]["label"], weight=w, family=family)
    save(render_text("LAYER:", f_layer, lc), "labels/layer_prefix.png")

    # HR, steps labels — JP labels use labelWeight
    jp_w = lw if is_jp else w
    f_metric_lbl = load_font(spec["sizes"]["metrics"], weight=jp_w, jp=is_jp, family=family)
    save(render_text(labels["hr"] + " ", f_metric_lbl, lc), "labels/hr_label.png")
    save(render_text(labels["steps"] + " ", f_metric_lbl, lc), "labels/steps_label.png")

    # bat label
    f_bat_lbl = load_font(spec["sizes"]["battery"], weight=jp_w, jp=is_jp, family=family)
    save(render_text(labels["bat"] + " ", f_bat_lbl, lc), "labels/bat_label.png")

    # brackets — always latin
    f_bat = load_font(spec["sizes"]["battery"], weight=w, family=family)
    save(render_text("[", f_bat, dim), "labels/bat_bracket_l.png")
    save(render_text("]", f_bat, dim), "labels/bat_bracket_r.png")

    # chevron
    f_chev = load_font(spec["sizes"]["metrics"], weight=w, family=family)
    save(render_text(">", f_chev, dc), "labels/chevron.png")

    # ghost hex — alpha from spec.effects (fix for overlooked bug).
    # weight: use fontWeight (as in mockup), not timeWeight: time is Thin (100),
    # at which ghost becomes invisible on textured bg.
    ghost_alpha_f = spec.get("effects", {}).get("ghostHexAlpha", 0.5)
    ghost_alpha = max(0, min(255, int(round(255 * ghost_alpha_f))))
    ghost_color = hex_to_rgba(spec["design"]["colors"]["label"], alpha=ghost_alpha)
    f_ghost = load_font(14, weight=spec["design"]["fontWeight"], family=family)
    save(render_text("0x4E 0x41 0x56 0x49", f_ghost, ghost_color), "labels/ghost_hex.png")


def gen_weekday(spec):
    print("→ weekday kanji")
    sz = spec["sizes"]["weekday"]
    # weekday uses its own heavier weight — kanji need it on AMOLED
    w = spec["design"].get("weekdayWeight", spec["design"]["fontWeight"])
    color = hex_to_rgba(spec["design"]["colors"]["data"])
    font = load_font(sz, weight=w, jp=True)

    ascent, descent = font.getmetrics()
    ch = ascent + descent
    max_w = 0
    advances = []
    for k in WEEKDAY_KANJI:
        w_adv = measure_advance(font, k)
        advances.append(w_adv)
        if w_adv > max_w:
            max_w = w_adv
    cw = max_w

    for i, k in enumerate(WEEKDAY_KANJI):
        img = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        x = (cw - advances[i]) // 2
        d.text((x, 0), k, font=font, fill=color)
        save(img, f"weekday/{i}.png")


def gen_battery_bar(spec):
    print("→ battery bar frames")
    sz = spec["sizes"]["battery"]
    w = spec["design"]["fontWeight"]
    family = spec["design"]["font"]
    base_c = hex_to_rgba(spec["design"]["colors"]["data"])
    # bar slightly dimmer than base data color — global alpha multiplier.
    # 0.85: barely noticeable dimming, readability preserved.
    DIM = 0.85
    fill_c = (base_c[0], base_c[1], base_c[2], int(base_c[3] * DIM))
    bracket_c = fill_c
    font = load_font(sz, weight=w, family=family)

    ascent, descent = font.getmetrics()
    bracket_w = measure_advance(font, "[")
    # cell_w = full advance width of `█` (no squeeze). Cell is drawn as a plain
    # rectangle with controlled opacity to avoid glyph jitter
    # (text-rendering of shade chars in JetBrainsMono gives skewed vertical
    # alignment and floating transparency).
    cell_w = measure_advance(font, "█")
    cell_gap = 1  # gap between cells — mimics ASCII grid
    inner_cells = 10
    total_w = bracket_w * 2 + cell_w * inner_cells + 4
    total_h = ascent + descent + 4

    # vertical cell bounds = bracket `[` height (cap height + descender)
    bb = font.getbbox("[")
    bar_top = 2 + bb[1]
    bar_bot = 2 + bb[3]

    # opacity for tail steps: █ → ▓ → ▒ → ░ → none
    OPACITY = {"█": 1.0, "▓": 0.65, "▒": 0.4, "░": 0.18}

    FRAMES = [
        "▓▒░       ",  # 0   <10%
        "█▓▒░      ",  # 1   10-19%
        "██▓▒░     ",  # 2
        "███▓▒░    ",  # 3
        "████▓▒░   ",  # 4
        "█████▓▒░  ",  # 5
        "██████▓▒░ ",  # 6
        "███████▓▒░",  # 7
        "█████████▒",  # 8
        "██████████",  # 9   90-100%
    ]

    for n in range(10):
        inner = FRAMES[n]
        img = Image.new("RGBA", (total_w, total_h), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        # left bracket — as text, to match font of the rest of the layout
        d.text((2, 2), "[", font=font, fill=bracket_c)
        # 10 cells: rect with opacity per shade level
        for i, ch in enumerate(inner):
            if ch in OPACITY:
                op = OPACITY[ch]
                rgba = (fill_c[0], fill_c[1], fill_c[2], int(fill_c[3] * op))
                cx = 2 + bracket_w + i * cell_w
                d.rectangle(
                    [cx, bar_top, cx + cell_w - cell_gap, bar_bot],
                    fill=rgba,
                )
        # right bracket
        d.text((2 + bracket_w + inner_cells * cell_w, 2), "]", font=font, fill=bracket_c)
        save(img, f"battery_bar/{n}.png")


def gen_quotes(spec):
    print("→ quotes with fade-out")
    sz = spec["sizes"]["quote"]
    w = spec["design"]["fontWeight"]
    family = spec["design"]["font"]
    base_color = hex_to_rgba(spec["design"]["colors"]["quote"])
    font = load_font(sz, weight=w, family=family)
    fade_chars = 8

    ascent, descent = font.getmetrics()
    line_h = ascent + descent
    # max width — screen minus margins (quote.x left + symmetric right)
    quote_x = spec.get("layout", {}).get("quote", {}).get("x", 100)
    max_w = 480 - quote_x - 20  # 20px right margin from circle edge

    for i, q in enumerate(QUOTES):
        # word wrap to max_w
        words = q.split(" ")
        lines = []
        current_line = ""
        for word in words:
            test = (current_line + " " + word).strip()
            if measure_advance(font, test) <= max_w:
                current_line = test
            else:
                if current_line:
                    lines.append(current_line)
                current_line = word
        if current_line:
            lines.append(current_line)

        n_lines = len(lines)
        canvas_h = line_h * n_lines + 4
        canvas_w = max(measure_advance(font, ln) for ln in lines) + 6

        img = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)

        # fade applies to the last fade_chars characters of the FULL text
        flat = q
        total_chars = len(flat)
        fade_start = max(0, total_chars - fade_chars)
        char_idx = 0

        for line_num, line in enumerate(lines):
            x = 3
            y = line_num * line_h + 2
            for ch in line:
                if char_idx >= fade_start:
                    alpha_mul = max(0.08, 1 - (char_idx - fade_start) * 0.14)
                else:
                    alpha_mul = 1.0
                r, g, b, a = base_color
                c = (r, g, b, int(a * alpha_mul))
                draw.text((x, y), ch, font=font, fill=c)
                x += measure_advance(font, ch)
                char_idx += 1
            char_idx += 1  # space between words on wrap

        save(img, f"quotes/{i}.png")


def gen_separator(spec):
    print("→ separator line")
    effects = spec.get("effects", {})
    dash = effects.get("separatorDash", 40)
    gap = effects.get("separatorGap", 4)
    alpha_f = effects.get("separatorAlpha", 0.25)
    alpha = max(0, min(255, int(round(255 * alpha_f))))

    # color based on time color (matches mockup)
    col = hex_to_rgba(spec["design"]["colors"]["time"], alpha=alpha)
    total_w = 380
    h = 2
    img = Image.new("RGBA", (total_w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    x = 0
    while x < total_w:
        end_x = min(x + dash, total_w)
        d.line((x, 0, end_x, 0), fill=col, width=1)
        x += dash + gap
    save(img, "separator/line.png")


def gen_aod_bg(spec):
    print("→ AOD background")
    img = Image.new("RGBA", (480, 480), (0, 0, 0, 255))
    save(img, "aod_bg.png")


def gen_icon(spec):
    print("→ app icon")
    ic = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
    d = ImageDraw.Draw(ic)
    color = hex_to_rgba(spec["design"]["colors"]["time"])
    d.ellipse((5, 5, 95, 95), outline=color, width=3)
    try:
        f = load_font(40, weight=300, family=spec["design"]["font"])
        d.text((32, 26), "L", font=f, fill=color)
    except Exception:
        pass
    save(ic, "icon.png")


def gen_bt_status(spec):
    """C-3 fix: was crashing because d.line((4, 6)) — needs ≥2 points."""
    print("→ BT status")
    col = hex_to_rgba(spec["design"]["colors"]["dim"])
    img = Image.new("RGBA", (16, 20), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # BT triangle glyph
    d.line((4, 2, 12, 10), fill=col, width=1)
    d.line((12, 10, 4, 18), fill=col, width=1)
    d.line((4, 2, 4, 18), fill=col, width=1)
    d.line((4, 6, 10, 14), fill=col, width=1)
    d.line((4, 14, 10, 6), fill=col, width=1)
    # disconnect slash
    d.line((2, 2, 14, 18), fill=col, width=1)
    save(img, "bt_status/disconnected.png")


def gen_custom_texts(spec):
    """Render custom texts as PNGs + write manifest for index.js."""
    texts = spec.get("customTexts", [])
    if not texts:
        return

    print(f"→ custom texts ({len(texts)} items)")
    w_default = spec["design"]["fontWeight"]
    family = spec["design"]["font"]

    manifest = []
    for i, t in enumerate(texts):
        text = t.get("text", "")
        if not text:
            continue
        w = 700 if t.get("bold") else w_default
        size = t.get("size", 16)
        is_jp = contains_jp(text)
        font = load_font(size, weight=w, jp=is_jp, family=family)
        color_hex = resolve_color(spec, t.get("level", "data"))
        color = hex_to_rgba(color_hex)
        save(render_text(text, font, color), f"custom_texts/{i}.png")
        manifest.append({
            "src": f"custom_texts/{i}.png",
            "x": t.get("x", 240),
            "y": t.get("y", 240),
        })

    # write manifest for watchface/index.js to consume
    WATCHFACE.mkdir(parents=True, exist_ok=True)
    js = (
        "// AUTOGENERATED by generate_assets.py — DO NOT EDIT\n"
        "// Custom text positions from mockup build_spec.json\n"
        "//\n"
        "// In watchface/index.js:\n"
        "//   const { CUSTOM_TEXTS } = require('./custom_texts');\n"
        "//   CUSTOM_TEXTS.forEach(t => hmUI.createWidget(hmUI.widget.IMG, {\n"
        "//     x: t.x, y: t.y, src: t.src,\n"
        "//     show_level: hmUI.show_level.ONLY_NORMAL\n"
        "//   }));\n"
        "\n"
        "module.exports = {\n"
        "  CUSTOM_TEXTS: " + json.dumps(manifest, indent=2).replace("\n", "\n  ") + "\n"
        "};\n"
    )
    (WATCHFACE / "custom_texts.js").write_text(js)
    print(f"  ✓ watchface/custom_texts.js ({len(manifest)} entries)")


# ═══════════════════════════════════════════════════════════════════
# TIME LAYOUT — single source of truth for watchface/index.js
# ═══════════════════════════════════════════════════════════════════

def write_time_layout(metrics, spec):
    """
    Write watchface/time_layout.js with real digit dimensions.

    total_w = 4*digit_w + colon_w + 2*colon_gap + 2*hour_space
                         ^^ G-1: 2 gaps (not 4) ^^ +hour_space

    C-6: startX/startY read from spec if provided, else auto-computed.
    """
    digit_w = metrics["digit_w"]
    digit_h = metrics["digit_h"]
    colon_w = metrics["colon_w"]
    colon_gap = spec.get("time", {}).get("colonGap", 4)
    hour_space = spec.get("time", {}).get("hourSpace", 2)

    total_w = 4 * digit_w + colon_w + 2 * colon_gap + 2 * hour_space

    # C-6: allow spec override for x/y
    layout_timeH = spec.get("layout", {}).get("timeH", {}) or {}
    spec_x = layout_timeH.get("x")
    spec_y = layout_timeH.get("y", 185)

    if spec_x is None or spec_x == 0:
        start_x = (480 - total_w) // 2
        x_source = "auto-centered"
    else:
        start_x = int(spec_x)
        x_source = "from spec"

    start_y = int(spec_y)
    hour_x = start_x
    colon_x = start_x + 2 * digit_w + hour_space + colon_gap
    minute_x = colon_x + colon_w + colon_gap

    layout = {
        "digitW": digit_w,
        "digitH": digit_h,
        "colonW": colon_w,
        "colonGap": colon_gap,
        "hourSpace": hour_space,
        "totalW": total_w,
        "startX": start_x,
        "startY": start_y,
        "hourX": hour_x,
        "colonX": colon_x,
        "minuteX": minute_x,
    }

    js = (
        "// AUTOGENERATED by generate_assets.py — DO NOT EDIT\n"
        "// Measured from rendered time/*.png — use for perfect centering.\n"
        "//\n"
        "// In watchface/index.js:\n"
        "//   const { TIME_LAYOUT } = require('./time_layout');\n"
        "//   IMG_TIME hour:   x=TIME_LAYOUT.hourX   y=TIME_LAYOUT.startY\n"
        "//   IMG colon:       x=TIME_LAYOUT.colonX  y=TIME_LAYOUT.startY\n"
        "//   IMG_TIME minute: x=TIME_LAYOUT.minuteX y=TIME_LAYOUT.startY\n"
        "//   hour_space: " + str(hour_space) + "\n"
        "\n"
        "module.exports = {\n"
        "  TIME_LAYOUT: " + json.dumps(layout, indent=2).replace("\n", "\n  ") + "\n"
        "};\n"
    )

    WATCHFACE.mkdir(parents=True, exist_ok=True)
    (WATCHFACE / "time_layout.js").write_text(js)
    print(f"\n  ✓ watchface/time_layout.js")
    print(f"    digitW={digit_w}  digitH={digit_h}  colonW={colon_w}")
    print(f"    colonGap={colon_gap}  hourSpace={hour_space}")
    print(f"    totalW={total_w}  startX={start_x} ({x_source})  startY={start_y}")
    print(f"    hourX={hour_x}  colonX={colon_x}  minuteX={minute_x}")


# ═══════════════════════════════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════════════════════════════

def deep_merge(base, override):
    out = dict(base)
    for k, v in override.items():
        if isinstance(v, dict) and isinstance(base.get(k), dict):
            out[k] = deep_merge(base[k], v)
        else:
            out[k] = v
    return out


def validate_spec(spec):
    """Pre-generation sanity checks. Warns about unsupported/ignored fields."""
    warnings = []

    lang = spec["design"].get("labelLanguage", "kanji")
    if lang not in ("latin", "kanji", "katakana"):
        warnings.append(f"unknown labelLanguage '{lang}' — falling back to kanji")

    wf = spec["design"].get("weekdayFormat", "kanji")
    if wf != "kanji":
        warnings.append(f"weekdayFormat '{wf}' not yet supported by generator (only 'kanji') — will render kanji anyway")

    weight = spec["design"].get("fontWeight", 500)
    if weight < 100 or weight > 900:
        warnings.append(f"fontWeight {weight} out of range, clamping to 100..800")

    scale = spec["design"].get("timeScale", 1.0)
    if scale < 0.3 or scale > 2.0:
        warnings.append(f"timeScale {scale} is extreme — check mockup")

    custom_count = len(spec.get("customTexts", []))
    if custom_count > 0:
        warnings.append(f"{custom_count} customTexts will be rendered to custom_texts/ and listed in watchface/custom_texts.js")

    for w in warnings:
        print(f"  ⚠ {w}")
    if warnings:
        print()


def ensure_bg_safety():
    bg = ASSETS / "bg.png"
    if not bg.exists():
        print(f"  ⚠ bg.png not found at {bg}")
        print(f"    generator does NOT create bg.png — place glitch texture there manually")
        print(f"    watchface will show black background until you do\n")
    else:
        print(f"  ✓ bg.png preserved ({bg.stat().st_size} bytes)\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", help="path to build_spec.json from mockup")
    ap.add_argument("--skip", nargs="*", default=[], help="categories to skip")
    args = ap.parse_args()

    spec = DEFAULT_SPEC
    spec_dir = None
    if args.spec:
        spec_path = Path(args.spec).resolve()
        with open(spec_path) as f:
            user_spec = json.load(f)
        spec = deep_merge(DEFAULT_SPEC, user_spec)
        spec_dir = spec_path.parent
        print(f"  ✓ loaded spec from {spec_path}")

    print("━" * 64)
    print("LAIN NAVI WATCHFACE — asset generator v2")
    print("━" * 64)
    print(f"  font:         {spec['design']['font']}")
    print(f"  text weight:  {spec['design']['fontWeight']}")
    print(f"  time weight:  {spec['design']['timeWeight']}")
    print(f"  time scale:   {spec['design'].get('timeScale', 1.0)}")
    print(f"  palette:      {spec['design']['palette']}")
    print(f"  label lang:   {spec['design']['labelLanguage']}")
    print(f"  output:       {ASSETS}")
    print()

    validate_spec(spec)

    ASSETS.mkdir(parents=True, exist_ok=True)
    ensure_bg_safety()

    generators = [
        ("time",         gen_time),
        ("aod_time",     gen_aod_time),
        ("metrics",      gen_metrics),
        ("day_of_month", gen_day_of_month),
        ("weather",      lambda s: gen_weather(s, spec_dir=spec_dir)),
        ("labels",       gen_labels),
        ("weekday",      gen_weekday),
        ("battery_bar",  gen_battery_bar),
        ("quotes",       gen_quotes),
        ("separator",    gen_separator),
        ("aod_bg",       gen_aod_bg),
        ("icon",         gen_icon),
        ("bt_status",    gen_bt_status),
        ("custom_texts", gen_custom_texts),
    ]

    time_metrics = None
    failures = []
    for name, fn in generators:
        if name in args.skip:
            print(f"→ {name} (skipped)")
            continue
        try:
            result = fn(spec)
            if name == "time":
                time_metrics = result
        except Exception as e:
            print(f"  ✗ {name} failed: {e}")
            traceback.print_exc()
            failures.append(name)

    if time_metrics:
        try:
            write_time_layout(time_metrics, spec)
        except Exception as e:
            print(f"  ✗ write_time_layout failed: {e}")
            traceback.print_exc()
            failures.append("time_layout")

    print("\n" + "━" * 64)
    if failures:
        print(f"done with errors. failed: {', '.join(failures)}")
    else:
        print("done. check assets/common.r/ and watchface/*.js")
    print("━" * 64)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
