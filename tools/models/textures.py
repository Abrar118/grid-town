"""Tiling ground textures, generated from noise. Writes ground_c.webp / ground_n.webp, one square layer per
ground type stacked top to bottom: grass, sand, forest floor, rock, soil.
The colour map is a multiplier around mid grey: the game tints it with the tile colour."""
import sys

import numpy as np
from PIL import Image

N = 512
rng = np.random.default_rng(7)


def fnoise(beta, lo=1.0, hi=N / 2):
    """Seamless noise with a 1/f^beta spectrum between two frequencies (cycles per tile), scaled to mean 0, sd 1."""
    f = np.fft.fftfreq(N) * N
    r = np.hypot(*np.meshgrid(f, f))
    amp = np.where((r >= lo) & (r <= hi), np.maximum(r, 1.0) ** -beta, 0)
    a = np.fft.ifft2(amp * np.exp(2j * np.pi * rng.random((N, N)))).real
    return (a - a.mean()) / a.std()


def stamp(canvas, height, x, y, mask, value, h):
    """Draws a small patch with wrap-around."""
    ys, xs = np.nonzero(mask > 0)
    yy, xx = (ys + y) % N, (xs + x) % N
    k = mask[ys, xs]
    canvas[yy, xx] = canvas[yy, xx] * (1 - k[:, None]) + value * k[:, None]
    height[yy, xx] = np.maximum(height[yy, xx], h * k)


def ellipse(length, width, angle):
    r = int(length) + 2
    y, x = np.mgrid[-r:r + 1, -r:r + 1].astype(np.float32)
    u = x * np.cos(angle) + y * np.sin(angle)
    v = -x * np.sin(angle) + y * np.cos(angle)
    d = (u / length) ** 2 + (v / width) ** 2
    return np.clip((1.25 - d) * 2.2, 0, 1)


def scatter(canvas, height, count, length, width, colors, h=(0.4, 1.0)):
    shapes = [ellipse(length * f, width * f, a) for a in np.linspace(0, np.pi, 24, endpoint=False) for f in (0.8, 1.15)]
    for _ in range(count):
        m = shapes[rng.integers(len(shapes))]
        c = np.array(colors[rng.integers(len(colors))], dtype=np.float32) * rng.uniform(0.9, 1.1)
        stamp(canvas, height, rng.integers(N), rng.integers(N), m, c, rng.uniform(*h))


def base(beta, amp, tint=(1, 1, 1)):
    n = fnoise(beta, 2)
    return (1 + n[..., None] * amp) * np.array(tint, dtype=np.float32), np.zeros((N, N), dtype=np.float32)


def grass():
    c, h = base(1.4, 0.07)
    scatter(c, h, 5200, 8, 1.7, [(0.86, 0.94, 0.8), (1.0, 1.06, 0.92), (1.16, 1.2, 0.95), (1.28, 1.22, 0.85), (0.76, 0.86, 0.74)])
    c *= (1 + fnoise(1.8, 2, 14)[..., None] * 0.06)
    return c, h, 2.4


def sand():
    c, h = base(1.0, 0.035)
    y, x = np.mgrid[0:N, 0:N] / N
    ripple = np.sin(2 * np.pi * (x * 3 + y * 9) + fnoise(2.0, 1, 8) * 1.6)
    grain = fnoise(0.0, 60)
    c *= (1 + ripple * 0.045 + grain * 0.045)[..., None]
    h += 0.5 + 0.35 * ripple + 0.08 * grain
    scatter(c, h, 260, 3.2, 2.4, [(1.2, 1.18, 1.12), (0.72, 0.68, 0.62), (1.05, 0.9, 0.82)], (0.8, 1.0))
    return c, h, 1.6


def forest():
    c, h = base(1.5, 0.12, (0.93, 0.93, 0.9))
    scatter(c, h, 1500, 10, 4.5, [(1.25, 0.98, 0.6), (0.9, 0.78, 0.55), (0.8, 1.0, 0.7), (1.15, 1.12, 0.75), (0.7, 0.86, 0.66)])
    scatter(c, h, 380, 13, 1.4, [(0.75, 0.62, 0.5)])
    return c, h, 2.0


def rock():
    n = fnoise(1.9, 2)
    ridge = 1 - np.abs(fnoise(2.0, 3, 40))
    crack = np.clip((ridge - ridge.mean() - 1.9 * ridge.std()) * 6, 0, 1)
    ridge = np.clip((ridge + 1) / 2.6, 0, 1)
    c = np.ones((N, N, 3), dtype=np.float32) * (1 + n * 0.1 + fnoise(0.6, 30) * 0.05)[..., None] * (1 - crack * 0.3)[..., None]
    h = (0.5 + n * 0.22 + ridge * 0.15 - crack * 0.4).astype(np.float32)
    return c, h, 5.0


def soil():
    c, h = base(1.3, 0.1)
    scatter(c, h, 900, 7, 5.5, [(1.18, 1.1, 1.0), (0.78, 0.74, 0.7), (1.0, 0.96, 0.9), (1.35, 1.25, 1.1)])
    scatter(c, h, 2200, 2.6, 2.2, [(0.7, 0.66, 0.6), (1.2, 1.1, 1.0)])
    return c, h, 3.5


def normal_from(h, strength):
    """OpenGL-style map (green up = towards the top of the image)."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * strength
    n = np.dstack([-dx, -dy, np.ones_like(h)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5


if __name__ == "__main__":
    out = sys.argv[1]
    colors, normals = [], []
    for fn in (grass, sand, forest, rock, soil):
        c, h, s = fn()
        c = c / c.mean(axis=(0, 1)) * np.clip(c.mean(axis=(0, 1)) / c.mean(), 0.93, 1.07)  # average 1
        colors.append(c * 0.5)
        normals.append(normal_from(h, s))
    for name, layers, q in (("ground_c", colors, 86), ("ground_n", normals, 86)):
        a = np.concatenate(layers, axis=0)
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f"{out}/{name}.webp", quality=q, method=6)
    print("ground textures written")
