#!/usr/bin/env python3
# Draws a ring pixel by pixel: no segment seam and no vertical banding.
from PIL import Image, ImageFilter
import math
import os

W = 480
RING_R_OUT = 175
THICKNESS = 16
GLOW_RADIUS = 16
EDGE_SOFTNESS = 2.2
PRESS_R = 146

OUT_R = os.path.join(os.path.dirname(__file__), "../assets/gt.r/button.png")
OUT_S = os.path.join(os.path.dirname(__file__), "../assets/gt.s/button.png")
OUT_PRESSED_R = os.path.join(os.path.dirname(__file__), "../assets/gt.r/button_pressed.png")
OUT_PRESSED_S = os.path.join(os.path.dirname(__file__), "../assets/gt.s/button_pressed.png")

C1 = (0, 240, 220)
C2 = (255, 60, 200)


def lerp(a, b, t):
    return int(a + (b - a) * t)


def grad(t):
    return (
        lerp(C1[0], C2[0], t),
        lerp(C1[1], C2[1], t),
        lerp(C1[2], C2[2], t),
        255,
    )


def alpha_for_dist(dist):
    delta = abs(dist - RING_R_OUT)
    half = THICKNESS / 2
    if delta >= half + EDGE_SOFTNESS:
        return 0
    if delta <= half - EDGE_SOFTNESS:
        return 255
    span = (half + EDGE_SOFTNESS) - (half - EDGE_SOFTNESS)
    t = ((half + EDGE_SOFTNESS) - delta) / span
    return int(max(0.0, min(1.0, t)) * 255)


def make_press_disk():
    disk = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    pix = disk.load()
    cx = cy = W / 2
    for y in range(W):
        dy = y + 0.5 - cy
        for x in range(W):
            dx = x + 0.5 - cx
            dist = math.hypot(dx, dy)
            if dist > PRESS_R:
                continue
            alpha = 92 if dist < PRESS_R - 2 else 42
            pix[x, y] = (24, 24, 24, alpha)
    return disk


canvas = Image.new("RGBA", (W, W), (0, 0, 0, 255))
ring = Image.new("RGBA", (W, W), (0, 0, 0, 0))
pix = ring.load()
cx = cy = W / 2

for y in range(W):
    dy = y + 0.5 - cy
    for x in range(W):
        dx = x + 0.5 - cx
        dist = math.hypot(dx, dy)
        alpha = alpha_for_dist(dist)
        if not alpha:
            continue
        angle = (math.degrees(math.atan2(dy, dx)) + 90.0) % 360.0
        t = abs((angle / 360.0) * 2.0 - 1.0)
        r, g, b, _ = grad(t)
        pix[x, y] = (r, g, b, alpha)

glow = ring.filter(ImageFilter.GaussianBlur(radius=GLOW_RADIUS))
canvas.alpha_composite(glow)
canvas.alpha_composite(ring)
pressed = canvas.copy()
pressed.alpha_composite(make_press_disk())
canvas = canvas.convert("RGB")
pressed = pressed.convert("RGB")
canvas.save(OUT_R)
canvas.save(OUT_S)
pressed.save(OUT_PRESSED_R)
pressed.save(OUT_PRESSED_S)
print("ok", canvas.size, "thickness=", THICKNESS)
