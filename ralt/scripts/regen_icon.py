#!/usr/bin/env python3
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import os

W = 256
BG = (10, 18, 18, 255)
TEAL = (10, 220, 200, 255)
LIME = (170, 255, 90, 255)
WHITE = (250, 252, 255, 255)

ROOT = os.path.dirname(__file__)
OUTS = [
    os.path.join(ROOT, "../assets/gt.s/icon.png"),
    os.path.join(ROOT, "../assets/gt.s/icon_en-US.png"),
    os.path.join(ROOT, "../assets/gt.r/icon.png"),
    os.path.join(ROOT, "../assets/gt.r/icon_en-US.png"),
]


def load_font(size):
    candidates = [
        "/System/Library/Fonts/SFNSRounded.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


img = Image.new("RGBA", (W, W), BG)
glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.rounded_rectangle([24, 24, W - 24, W - 24], radius=64, outline=TEAL, width=18)
gd.arc([64, 60, 176, 172], start=40, end=320, fill=LIME, width=18)
gd.line([(156, 116), (208, 116)], fill=LIME, width=18)
gd.line([(182, 116), (170, 146)], fill=LIME, width=18)
gd.line([(182, 116), (170, 86)], fill=LIME, width=18)
glow = glow.filter(ImageFilter.GaussianBlur(radius=14))
img.alpha_composite(glow)

d = ImageDraw.Draw(img)
d.rounded_rectangle([24, 24, W - 24, W - 24], radius=64, outline=TEAL, width=12)
d.arc([64, 60, 176, 172], start=40, end=320, fill=LIME, width=14)
d.line([(156, 116), (208, 116)], fill=LIME, width=14)
d.line([(182, 116), (170, 146)], fill=LIME, width=14)
d.line([(182, 116), (170, 86)], fill=LIME, width=14)

font = load_font(42)
d.text((54, 182), "RALT", font=font, fill=WHITE)

img = img.convert("RGB")
for out in OUTS:
    img.save(out)
print("ok", W)
