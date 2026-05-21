#!/usr/bin/env python3
# RALT button: solid ring without seam and a wrench icon in the center.
from PIL import Image, ImageDraw, ImageFilter
import math
import os

W = 480
SCALE = 4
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
WRENCH = (250, 252, 255, 255)
WRENCH_GLOW = (0, 240, 220, 180)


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


def draw_wrench(draw, cx, cy):
    stroke = 18
    jaw_r = 42
    jaw_x = cx + 52
    handle_y = cy + 4
    handle_start = cx - 112
    handle_end = jaw_x - 14

    draw.line(
        [(handle_start, handle_y), (handle_end, handle_y)],
        fill=WRENCH,
        width=stroke,
    )
    draw.arc(
        [jaw_x - jaw_r, cy - jaw_r, jaw_x + jaw_r, cy + jaw_r],
        start=52,
        end=308,
        fill=WRENCH,
        width=stroke,
    )
    draw.line(
        [(jaw_x - 8, cy - 14), (jaw_x - 32, cy - 40)],
        fill=WRENCH,
        width=stroke,
    )
    draw.line(
        [(jaw_x - 8, cy + 14), (jaw_x - 32, cy + 40)],
        fill=WRENCH,
        width=stroke,
    )
    draw.ellipse(
        [handle_start - 12, handle_y - 12, handle_start + 12, handle_y + 12],
        outline=WRENCH,
        width=8,
    )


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

wrench = Image.new("RGBA", (W, W), (0, 0, 0, 0))
wrench_glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
draw_wrench(ImageDraw.Draw(wrench_glow), cx, cy)
wrench_glow = wrench_glow.filter(ImageFilter.GaussianBlur(radius=18))
wrench_glow = Image.blend(Image.new("RGBA", (W, W), (0, 0, 0, 0)), wrench_glow, 0.55)
glow_tint = Image.new("RGBA", (W, W), WRENCH_GLOW)
wrench_glow = Image.composite(glow_tint, Image.new("RGBA", (W, W), (0, 0, 0, 0)), wrench_glow.split()[3])
draw_wrench(ImageDraw.Draw(wrench), cx, cy)

glow = ring.filter(ImageFilter.GaussianBlur(radius=GLOW_RADIUS))
canvas.alpha_composite(glow)
canvas.alpha_composite(ring)
canvas.alpha_composite(wrench_glow)
canvas.alpha_composite(wrench)
pressed = canvas.copy()
pressed.alpha_composite(make_press_disk())
canvas = canvas.convert("RGB")
pressed = pressed.convert("RGB")
canvas.save(OUT_R)
canvas.save(OUT_S)
pressed.save(OUT_PRESSED_R)
pressed.save(OUT_PRESSED_S)
print("ok", canvas.size, "thickness=", THICKNESS)
