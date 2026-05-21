#!/usr/bin/env python3
# generates N 480x480 photos for frame.
# default: 5 placeholders with Claude logo in different palettes.
# custom photos — place as assets/gt.r/photoN.png and assets/gt.s/photoN.png,
# indices 1..N in order. NEON=True adds a neon ring around the logo.
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import os

NEON = False
COUNT = 5  # number of photoN.png files to generate
SRC = os.path.expanduser("~/Downloads/Claude_AI_symbol.svg.png")
ROOT = os.path.dirname(__file__)

W = 480
INNER = 380
RING_R_OUT = 230
RING_THICKNESS = 6

# background palettes for each slot
PALETTE = [
    (0, 0, 0),         # black
    (10, 25, 35),      # deep blue
    (28, 12, 40),      # purple
    (35, 18, 12),      # dark amber
    (10, 30, 22),      # pine
]

def neon_ring(canvas):
    ring = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    cx = cy = W // 2
    N = 720
    C1 = (0, 240, 220); C2 = (255, 60, 200)
    def lerp(a, b, t): return int(a + (b - a) * t)
    for i in range(N):
        t = abs((i / N) * 2 - 1)
        col = (lerp(C1[0], C2[0], t), lerp(C1[1], C2[1], t),
               lerp(C1[2], C2[2], t), 255)
        a = (i * 360 / N) - 90
        rd.pieslice(
            [cx - RING_R_OUT, cy - RING_R_OUT, cx + RING_R_OUT, cy + RING_R_OUT],
            start=a, end=a + (360 / N) + 0.5, fill=col,
        )
    hole = Image.new("L", (W, W), 0)
    ImageDraw.Draw(hole).ellipse(
        [cx - (RING_R_OUT - RING_THICKNESS), cy - (RING_R_OUT - RING_THICKNESS),
         cx + (RING_R_OUT - RING_THICKNESS), cy + (RING_R_OUT - RING_THICKNESS)],
        fill=255,
    )
    ring.putalpha(ImageChops.subtract(ring.split()[3], hole))
    glow = ring.filter(ImageFilter.GaussianBlur(radius=10))
    canvas.paste(glow, (0, 0), glow)
    canvas.paste(ring, (0, 0), ring)

logo = Image.open(SRC).convert("RGBA")
lw, lh = logo.size
scale = INNER / max(lw, lh)
logo = logo.resize((int(lw * scale), int(lh * scale)), Image.LANCZOS)

for i in range(COUNT):
    bg = PALETTE[i % len(PALETTE)]
    canvas = Image.new("RGB", (W, W), bg)
    canvas.paste(logo, ((W - logo.width) // 2, (W - logo.height) // 2), logo)
    if NEON:
        neon_ring(canvas)
    for sub in ("gt.r", "gt.s"):
        out = os.path.join(ROOT, "..", "assets", sub, f"photo{i+1}.png")
        os.makedirs(os.path.dirname(out), exist_ok=True)
        canvas.save(out)
print(f"saved {COUNT} photos (NEON={NEON})")
