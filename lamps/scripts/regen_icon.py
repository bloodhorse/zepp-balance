#!/usr/bin/env python3
# Lamps icon — 2x2 lit lamps on a black square.
# Size 256x256 (zeus will resize to 248 or whatever it needs).
from PIL import Image, ImageDraw, ImageFilter
import os

W = 256
PADDING = 16
LAMPS = [
    ("heart", (0xff, 0x66, 0xaa), (0,          0)),
    ("moon",  (0x55, 0x88, 0xff), (W // 2,     0)),
    ("bolt",  (0x00, 0xe0, 0xcc), (0,          W // 2)),
    ("cross", (0xff, 0x44, 0x44), (W // 2,     W // 2)),
]
CELL = W // 2
R = CELL // 2 - PADDING

OUT_DIRS = [
    os.path.join(os.path.dirname(__file__), "../assets/gt.r"),
    os.path.join(os.path.dirname(__file__), "../assets/gt.s"),
]


def draw_symbol(draw, name, cx, cy, color, s):
    rgb = color[:3]
    if name == "heart":
        r = s // 3
        lx, ly = cx - r, cy - r // 2
        rx, ry = cx + r, cy - r // 2
        draw.ellipse([lx - r, ly - r, lx + r, ly + r], fill=color)
        draw.ellipse([rx - r, ry - r, rx + r, ry + r], fill=color)
        draw.polygon([
            (cx - 2 * r, cy - r // 2),
            (cx + 2 * r, cy - r // 2),
            (cx, cy + s // 2),
        ], fill=color)
    elif name == "moon":
        mask = Image.new("L", (s * 2, s * 2), 0)
        md = ImageDraw.Draw(mask)
        md.ellipse([0, 0, s * 2, s * 2], fill=255)
        md.ellipse([s // 2, -s // 8, s * 2 + s // 2, s * 2 - s // 8], fill=0)
        layer = Image.new("RGBA", (s * 2, s * 2), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        ld.ellipse([0, 0, s * 2, s * 2], fill=rgb + (255,))
        layer.putalpha(mask)
        draw._image.paste(layer, (cx - s, cy - s), layer)
    elif name == "bolt":
        pts = [
            (cx + 4,      cy - s),
            (cx - s // 2, cy + 4),
            (cx - 4,      cy + 4),
            (cx - 4,      cy + s),
            (cx + s // 2, cy - 4),
            (cx + 4,      cy - 4),
        ]
        draw.polygon(pts, fill=color)
    elif name == "cross":
        t = max(6, s // 5)
        half = int(s * 0.65)
        draw.line([(cx - half, cy - half), (cx + half, cy + half)],
                  fill=color, width=t)
        draw.line([(cx - half, cy + half), (cx + half, cy - half)],
                  fill=color, width=t)


def draw_lamp(canvas, name, color, origin):
    ox, oy = origin
    cx = ox + CELL // 2
    cy = oy + CELL // 2
    # glow
    glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([cx - R, cy - R, cx + R, cy + R], fill=color + (180,))
    glow = glow.filter(ImageFilter.GaussianBlur(12))
    canvas.alpha_composite(glow)
    # bulb: dark with colored outline
    d = ImageDraw.Draw(canvas)
    d.ellipse([cx - R, cy - R, cx + R, cy + R],
              fill=(18, 18, 18, 255), outline=color + (255,), width=6)
    draw_symbol(d, name, cx, cy, color + (255,), s=R // 2)


def main():
    canvas = Image.new("RGBA", (W, W), (0, 0, 0, 255))
    for name, color, origin in LAMPS:
        draw_lamp(canvas, name, color, origin)
    for d in OUT_DIRS:
        canvas.save(os.path.join(d, "icon.png"))
        canvas.save(os.path.join(d, "icon_en-US.png"))
    print("wrote icon.png x2 in", len(OUT_DIRS), "dirs")


if __name__ == "__main__":
    main()
