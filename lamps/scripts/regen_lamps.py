#!/usr/bin/env python3
# draws 4 pairs of PNG lamps for Lamps: on (bright + glow) and off (dim outline).
# symbols are made chunky and thick so they survive TGA conversion.
from PIL import Image, ImageDraw, ImageFilter
import os, math

TILE = 150
CIRCLE_R = 64         # bulb radius
STROKE = 5            # outline thickness in off state
GLOW = 12             # blur radius for on state

LAMPS = [
    ("heart", (0xff, 0x66, 0xaa)),
    ("moon",  (0x55, 0x88, 0xff)),
    ("bolt",  (0x00, 0xe0, 0xcc)),
    ("cross", (0xff, 0x44, 0x44)),
]

OUT_DIRS = [
    os.path.join(os.path.dirname(__file__), "../assets/gt.r"),
    os.path.join(os.path.dirname(__file__), "../assets/gt.s"),
]
for d in OUT_DIRS:
    os.makedirs(d, exist_ok=True)


def dim(c, k=0.45):
    return tuple(int(x * k) for x in c)


def draw_symbol(draw, name, cx, cy, color, size=54):
    """draws symbol inside the lamp bulb. keep size large and simple."""
    s = size
    if name == "heart":
        # heart from two large circles and wide bottom, no thin top
        r = max(14, s // 3)
        draw.ellipse([cx - 2 * r, cy - r, cx, cy + r], fill=color)
        draw.ellipse([cx, cy - r, cx + 2 * r, cy + r], fill=color)
        draw.polygon([
            (cx - 2 * r - 4, cy + 2),
            (cx + 2 * r + 4, cy + 2),
            (cx, cy + 2 * r + 10),
        ], fill=color)
    elif name == "moon":
        # crescent via two fills, very chunky
        outer = s // 2 + 10
        inner = s // 2 - 4
        draw.ellipse([cx - outer, cy - outer, cx + outer, cy + outer], fill=color)
        draw.ellipse([cx - inner + 14, cy - inner - 4, cx + inner + 14, cy + inner - 4], fill=(0, 0, 0, 255))
    elif name == "bolt":
        # lightning bolt as wide polyline, no thin protrusions
        pts = [
            (cx + 14, cy - s + 2),
            (cx - 4,  cy - 6),
            (cx + 14, cy - 6),
            (cx - 8,  cy + s - 2),
            (cx + 8,  cy + 8),
            (cx - 14, cy + 8),
        ]
        draw.polygon(pts, fill=color)
    elif name == "cross":
        # cross as two wide diagonal strokes
        t = max(14, s // 2)
        half = int(s * 0.7)
        draw.line([(cx - half, cy - half), (cx + half, cy + half)], fill=color, width=t)
        draw.line([(cx - half, cy + half), (cx + half, cy - half)], fill=color, width=t)


def make_tile(name, color, state):
    img = Image.new("RGBA", (TILE, TILE), (0, 0, 0, 0))
    cx = cy = TILE // 2
    if state == "on":
        # glow: blurred fill
        glow_layer = Image.new("RGBA", (TILE, TILE), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow_layer)
        gd.ellipse([cx - CIRCLE_R, cy - CIRCLE_R, cx + CIRCLE_R, cy + CIRCLE_R],
                   fill=color + (180,))
        glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(GLOW))
        img.alpha_composite(glow_layer)
        # bulb itself — dark with colored outline
        d = ImageDraw.Draw(img)
        d.ellipse([cx - CIRCLE_R, cy - CIRCLE_R, cx + CIRCLE_R, cy + CIRCLE_R],
                  fill=(18, 18, 18, 255), outline=color + (255,), width=STROKE)
        # symbol in bright color
        draw_symbol(d, name, cx, cy, color + (255,), size=58)
    else:
        # off: dim outline + dim symbol only
        d = ImageDraw.Draw(img)
        col = dim(color)
        d.ellipse([cx - CIRCLE_R, cy - CIRCLE_R, cx + CIRCLE_R, cy + CIRCLE_R],
                  fill=(8, 8, 8, 255), outline=col + (255,), width=STROKE)
        draw_symbol(d, name, cx, cy, col + (255,), size=58)
    return img


def main():
    for name, color in LAMPS:
        for state in ("on", "off"):
            tile = make_tile(name, color, state)
            fn = f"lamp_{name}_{state}.png"
            for d in OUT_DIRS:
                tile.save(os.path.join(d, fn))
            print("wrote", fn)


if __name__ == "__main__":
    main()
