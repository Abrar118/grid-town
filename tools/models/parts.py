"""Turns one layout part (see record.ts) into detailed geometry."""
import math
from mathutils import Matrix, Vector as V

from kit import Mesh, trs
from parts_nuclear import OPS as NUCLEAR_OPS

# game palette
CREAM, PEACH, SAND2, WHITE = 0xF6EAD2, 0xF0D0A8, 0xF3DDC0, 0xFAF5EA
ROOF1, ROOF2, ROOF3 = 0xD9663C, 0xC9553A, 0x9D4A45
BRICK, BRICK_L = 0xA8584A, 0xB9695A
STONE, STONE_D = 0xC4BFB0, 0x8F8B80
WOOD, WOOD_D = 0x93603C, 0x6F4529
GLASS, WARM = 0x9FD0E6, 0xFFE0A0
LEAF, LEAF_D, LEAF_L, LAWN = 0x6BB04A, 0x4F9A44, 0x86C95A, 0x9BD36A
PINK, YELLOW, PURPLE, ORANGE, RED = 0xFF8FB1, 0xFFD84D, 0xB99AFF, 0xFF9F5A, 0xD9534F
WATER, SOIL, SLATE, GOLD = 0x7DD7EC, 0x8B6A45, 0x5B6475, 0xF2C14E
THATCH, SAND, HAY, IRON, IRON_D = 0xD8B860, 0xE6D6A2, 0xE2C15E, 0x4A4A52, 0x3B3B42
FLOWERS = {PINK, YELLOW, PURPLE, WHITE, 0xFFC0D4}
PLASTER = {CREAM, PEACH, SAND2, 0xECE4CF, 0xEADFC6, 0xF0E8D2, 0xE3DBC6, 0xD9D3C1, 0xF6EFE0, 0xE8D9BC, 0xE8E4DA}
STONES = {STONE, STONE_D, 0xAAA392, 0xD5D0C2, 0xCFC4A8, 0xC9BFA6, 0xB9B3A4, 0xCFC8B2, 0xCDBF9A, 0xB7AD94, 0xC8BE9F}
WOODS = {WOOD, WOOD_D, 0xB98558, 0xC29A62, 0x7D5A44, 0x6B4A36, 0x8A5A3C, 0x6A4A3A, 0x3A2A22}
METALS = {IRON, IRON_D, 0xB0B4BD, 0x8A8F9A, 0x8A93A0, 0x2A2A30}
LEAFY = {LEAF, LEAF_D, LEAF_L, LAWN, 0x92CF62, 0x9CCF62, 0xA6D474, 0x8FCF5E, 0x9CCF6A, 0x7CC652, 0xC8DE8C, 0xA8D878, 0xB8D880}


def kind_of(color):
    if color in PLASTER:
        return "plaster"
    if color in STONES:
        return "stone"
    if color in (BRICK, BRICK_L, 0xB8503E):
        return "brick"
    if color in WOODS:
        return "wood"
    if color in METALS:
        return "metal"
    if color == GOLD:
        return "gold"
    if color == WATER or color == 0x7FC0D6:
        return "water"
    return "paint"


def mat(color, kind=None):
    return (kind or kind_of(color), color)


def shade(color, f):
    r, g, b = (color >> 16) & 255, (color >> 8) & 255, color & 255
    c = lambda v: max(0, min(255, int(v * f)))
    return (c(r) << 16) | (c(g) << 8) | c(b)


def lin(color):
    f = lambda v: v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(f(((color >> s) & 255) / 255) for s in (16, 8, 0)) + (1.0,)


# ---------------------------------------------------------------- roofs

def tiled_slope(K: Mesh, m, width, slant, color, thatch=False):
    """Shingle rows on a plane: local x across, +y up the slope, +z outward. Origin at the eave centre."""
    rows = max(2, round(slant / (0.075 if thatch else 0.055)))
    rh = slant / rows
    tw = 0.07
    for r in range(rows):
        y0 = r * rh - (0.012 if r == 0 else 0)
        y1 = min(slant, (r + 1) * rh + 0.012)
        lift = 0.02 if thatch else 0.011
        cols = max(1, round(width / (0.035 if thatch else tw)))
        cw = width / cols
        offset = (r % 2) * cw / 2
        x = -width / 2 - offset
        while x < width / 2 - 1e-6:
            a, b = max(x, -width / 2), min(x + cw, width / 2)
            x += cw
            if b - a < 0.008:
                continue
            g = 0.0012 if thatch else 0.0025
            a2, b2 = a + g, b - g
            jit = K.rng.random()
            c = shade(color, 0.88 + jit * 0.24)
            mk = ("thatch" if thatch else "tile", c)
            z0 = lift + K.rng.random() * 0.004
            ylo = y0 - (K.rng.random() * 0.012 if thatch else 0)
            pts = [(a2, ylo, z0), (b2, ylo, z0), (b2, y1, 0.002), (a2, y1, 0.002)]
            K.add(pts + [(a2, ylo, 0.0), (b2, ylo, 0.0)], [(0, 1, 2, 3), (4, 5, 1, 0), (0, 3, 4), (1, 5, 2)], mk, m=m)


def gable(K: Mesh, p):
    span, h, length, color = p["span"], p["h"], p["len"], p["color"]
    thatch = color == THATCH
    M = trs(p["x"], p["y"], p["z"], (0, p["ry"], 0))
    K.push(M)
    hw, hl = span / 2, length / 2
    # solid core; its end walls take the plaster/timber look under the overhang
    core_l = hl - min(0.03, length * 0.07)
    prism = [(-hw * 0.93, 0, -core_l), (hw * 0.93, 0, -core_l), (0, h * 0.93, -core_l),
             (-hw * 0.93, 0, core_l), (hw * 0.93, 0, core_l), (0, h * 0.93, core_l)]
    under = mat(shade(color, 0.6), "wood")
    K.add(prism, [(0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], under)
    end = ("thatch", shade(color, 0.85)) if thatch else ("wood", 0xB98558)
    K.add(prism, [(0, 1, 2), (3, 5, 4)], end)
    slant = math.hypot(hw * 1.06, h)
    ang = math.atan2(h, hw * 1.06)
    for side in (-1, 1):
        ex = V((0, 0, -side))
        ey = V((-side * math.cos(ang), math.sin(ang), 0))
        ez = ex.cross(ey)
        frame = Matrix(((ex.x, ey.x, ez.x, side * hw * 1.06), (ex.y, ey.y, ez.y, 0), (ex.z, ey.z, ez.z, 0), (0, 0, 0, 1)))
        tiled_slope(K, frame, length, slant, color, thatch)
        # bargeboards along both gable edges
        for z in (-hl - 0.004, hl + 0.004):
            K.b(slant, 0.022, 0.014, side * hw * 0.53, h / 2 - 0.004, z, mat(WHITE if color == SLATE else WOOD_D),
                rot=(0, 0, -side * ang))
    # ridge cap
    n = max(2, round(length / 0.085))
    for i in range(n):
        z = -hl + (i + 0.5) * length / n
        K.lathe([(0.02, -length / n * 0.52), (0.022, length / n * 0.52)], 8,
                ("thatch" if thatch else "tile", shade(color, 0.82)), trs(0, h + 0.004, z, (math.pi / 2, 0, 0)), cap_bottom=True)
    K.pop()


def cone_roof(K: Mesh, p):
    r, h, color = p["r"], p["h"], p["color"]
    seg = 4 if p["seg"] == 4 else 20
    M = trs(p["x"], p["y"] + h / 2, p["z"], p["rot"])
    K.push(M)
    rows = max(2, round(math.hypot(r, h) / 0.06))
    for i in range(rows):
        t0, t1 = i / rows, (i + 1) / rows
        ra = r * (1 - t0) * 1.04 + 0.004
        rb = r * (1 - t1) * 0.97
        y0, y1 = -h / 2 + h * t0, -h / 2 + h * t1
        K.lathe([(ra, y0 - 0.006), (max(rb, 0.001), y1)], seg, ("tile", shade(color, 0.9 + 0.2 * K.rng.random())),
                Matrix.Identity(4), smooth=seg > 4, cap_top=False, cap_bottom=True)
    if seg == 4:
        for k in range(4):
            a = k * math.pi / 2
            base = V((math.sin(a) * r, -h / 2, math.cos(a) * r))
            top = V((0, h / 2, 0))
            d = top - base
            rot = V((0, 1, 0)).rotation_difference(d).to_matrix().to_4x4()
            K.box(0.022, d.length, 0.022, mat(shade(color, 0.75), "tile"), Matrix.Translation((base + top) / 2) @ rot)
    K.ball(0.018 if r > 0.12 else 0.012, 0, h / 2 + 0.008, 0, mat(GOLD))
    K.pop()


# ---------------------------------------------------------------- walls, doors, windows

def wall(K: Mesh, p):
    """A big plaster / brick / stone block gets a stone plinth and timber or stone trim."""
    w, h, d, x, y, z, color = (p[k] for k in ("w", "h", "d", "x", "y", "z", "color"))
    ry = p["rot"][1]
    K.push(trs(x, y, z, (0, ry, 0)))
    K.b(w, h, d, 0, h / 2, 0, mat(color))
    kind = kind_of(color)
    if h >= 0.17 and w >= 0.24 and d >= 0.2:
        trim = mat(WOOD_D) if kind == "plaster" else mat(STONE if kind == "brick" else STONE_D)
        t = 0.024
        for sx in (-1, 1):
            for sz in (-1, 1):
                K.b(t, h, t, sx * (w / 2 - t * 0.3), h / 2, sz * (d / 2 - t * 0.3), trim)
        for yy in (h - 0.011, 0.014):
            tm = trim if yy > h / 2 else mat(STONE_D)
            for sz in (-1, 1):
                K.b(w + 0.012, 0.022, 0.012, 0, yy, sz * (d / 2 + 0.001), tm)
            for sx in (-1, 1):
                K.b(0.012, 0.022, d + 0.012, sx * (w / 2 + 0.001), yy, 0, tm)
    K.pop()


def door(K: Mesh, p):
    w, h, d, x, y, z, color = (p[k] for k in ("w", "h", "d", "x", "y", "z", "color"))
    K.push(trs(x, y, z, p["rot"]))
    for i in range(3):
        K.b(w / 3 - 0.004, h, d, -w / 3 + i * w / 3, h / 2, 0, mat(shade(color, 0.92 + 0.12 * (i % 2)), "wood"))
    frame = mat(STONE)
    for sx in (-1, 1):
        K.b(0.02, h + 0.012, d + 0.012, sx * (w / 2 + 0.01), (h + 0.012) / 2, 0.002, frame)
    K.b(w + 0.062, 0.022, d + 0.02, 0, h + 0.015, 0.004, frame)
    K.b(w + 0.05, 0.014, 0.05, 0, 0.006, 0.022, mat(STONE_D))
    for yy in (h * 0.25, h * 0.72):
        K.b(w * 0.86, 0.009, 0.004, -w * 0.04, yy, d / 2 + 0.002, mat(IRON_D))
    K.ball(0.008, w * 0.28, h * 0.48, d / 2 + 0.008, mat(GOLD))
    K.pop()


def window(K: Mesh, p):
    y = p["y"]
    pane = WARM if p["lit"] else GLASS
    frame = mat(WHITE)
    w, h = 0.09, 0.1
    cy = y + h / 2 + 0.012
    K.b(w, h, 0.012, 0, cy, -0.001, ("glass", pane), bucket="win", bevel=0, color=pane)
    for sx in (-1, 1):
        K.b(0.014, h + 0.028, 0.026, sx * (w / 2 + 0.006), cy, 0.001, frame)
    for sy in (-1, 1):
        K.b(w + 0.026, 0.014, 0.026, 0, cy + sy * (h / 2 + 0.006), 0.001, frame)
    K.b(0.006, h, 0.008, 0, cy, 0.008, frame)
    K.b(w, 0.006, 0.008, 0, cy + 0.008, 0.008, frame)
    K.b(w + 0.048, 0.014, 0.038, 0, y - 0.002, 0.008, mat(STONE))
    K.b(w + 0.044, 0.014, 0.03, 0, cy + h / 2 + 0.022, 0.004, mat(WOOD_D))
    shutter = mat(shade(0x3FA7A0 if p["lit"] else 0x6F9A55, 0.9), "wood")
    for sx in (-1, 1):
        K.b(0.03, h + 0.014, 0.012, sx * (w / 2 + 0.029), cy, 0.002, shutter)


def chimney(K: Mesh, p):
    w, h, d, x, y, z, color = (p[k] for k in ("w", "h", "d", "x", "y", "z", "color"))
    K.b(w, h, d, x, y + h / 2, z, mat(color))
    K.b(w + 0.012, 0.014, d + 0.012, x, y + h - 0.02, z, mat(STONE_D))
    for sx in (-1, 1):
        K.cyl(w * 0.15, w * 0.18, 0.045, x + sx * w * 0.22, y + h, z, mat(0xA8584A, "paint"), seg=8)


# ---------------------------------------------------------------- plants and props

def canopy(K: Mesh, r, x, y, z, color, sy=1.0, big=True):
    m = mat(color, "foliage")
    K.ball(r * 0.9, x, y, z, m, sub=2 if r >= 0.15 else 1, sy=sy, jitter=0.34, smooth=True, bucket="leaf")
    n = int(min(48, max(8, r * r * 1100)))
    K.leaves(r * 0.93, x, y, z, mat(shade(color, 1.14), "foliage"), n, min(0.04, r * 0.3), sy=sy)


def flower(K: Mesh, x, y, z, color, r=0.03, stem=True):
    if stem:
        K.cyl(0.004, 0.005, 0.045, x, y - 0.05, z, mat(LEAF_D, "foliage"), seg=5, bevel=False, bucket="leaf")
    turn = K.rng.random() * math.tau
    for i in range(5):
        a = turn + i / 5 * math.tau
        c = (x + math.cos(a) * r * 0.6, y, z + math.sin(a) * r * 0.6)
        K.push(trs(*c, (0, -a, 0.3)))
        K.ball(r * 0.66, 0, 0, 0, mat(color, "petal"), sub=0, sy=0.3, scale=(1, 1, 0.7))
        K.pop()
    K.ball(r * 0.36, x, y + r * 0.2, z, mat(0xFFE27A if color != YELLOW else ORANGE, "petal"), sub=0, sy=0.7)


def rock(K: Mesh, r, x, y, z, color, sy=1.0):
    K.ball(r, x, y, z, ("rock", color), sub=2 if r > 0.06 else 1, sy=sy, jitter=0.55, smooth=False)


def tree(K: Mesh, x, z, s, color):
    bark = mat(WOOD_D, "bark")
    K.cyl(0.028 * s, 0.055 * s, 0.3 * s, x, 0.04, z, bark, seg=9, bevel=False)
    for a in (0.6, 2.7, 4.6):
        K.lathe([(0.016 * s, 0), (0.007 * s, 0.17 * s)], 6, bark,
                trs(x, 0.04 + 0.17 * s, z) @ Matrix.Rotation(a, 4, "Y") @ Matrix.Rotation(0.75, 4, "Z"))
    y = 0.04 + 0.42 * s
    canopy(K, 0.165 * s, x, y, z, color)
    for dx, dy, dz, r, f in ((0.11, 0.09, -0.04, 0.11, 1.12), (-0.12, 0.02, 0.05, 0.1, 0.9), (0.0, 0.13, 0.03, 0.105, 1.05),
                             (0.04, -0.01, -0.12, 0.095, 0.95), (-0.03, 0.0, 0.11, 0.09, 1.0)):
        canopy(K, r * s, x + dx * s, y + dy * s, z + dz * s, shade(color, f))


def sheep(K: Mesh, p):
    wool = mat(WHITE, "wool")
    K.ball(0.043, 0, 0.105, 0, wool, sub=2, sy=0.82, jitter=0.45, scale=(1.25, 1, 1))
    K.ball(0.022, 0.062, 0.125, 0, mat(IRON_D, "paint"), sub=1, scale=(1.15, 1, 0.9))
    K.ball(0.014, 0.055, 0.145, 0, wool, sub=1, jitter=0.4)
    for sz in (-1, 1):
        K.ball(0.008, 0.058, 0.132, sz * 0.024, mat(IRON_D, "paint"), sub=1, sy=0.6, scale=(0.7, 1, 1.5))
    for lx in (-0.028, 0.028):
        for lz in (-0.018, 0.018):
            K.cyl(0.0065, 0.006, 0.055, lx, 0.045, lz, mat(IRON_D, "paint"), seg=6, bevel=False)


def cow(K: Mesh, p):
    hide = mat(0xF4EFE4, "cow")
    K.b(0.13, 0.07, 0.064, 0, 0.125, 0, hide, bevel=0.012)
    K.push(trs(0.092, 0.155, 0))
    K.b(0.048, 0.046, 0.044, 0, 0, 0, mat(0x8A5A3C, "paint"), bevel=0.012)
    K.b(0.022, 0.026, 0.036, 0.03, -0.008, 0, mat(0xE8B8A8, "paint"))
    for sz in (-1, 1):
        K.lathe([(0.005, 0), (0.001, 0.022)], 6, mat(0xEADFC6, "paint"), trs(0, 0.022, sz * 0.016, (sz * 0.5, 0, 0)))
        K.b(0.012, 0.01, 0.018, -0.008, 0.008, sz * 0.03, mat(0x8A5A3C, "paint"))
    K.pop()
    for lx in (-0.048, 0.048):
        for lz in (-0.02, 0.02):
            K.cyl(0.009, 0.008, 0.05, lx, 0.05, lz, hide, seg=7, bevel=False)
            K.cyl(0.0095, 0.0095, 0.012, lx, 0.045, lz, mat(IRON_D, "paint"), seg=7, bevel=False)
    K.ball(0.016, -0.02, 0.088, 0, mat(0xE8B8A8, "paint"), sub=1)
    K.lathe([(0.004, -0.04), (0.003, 0.03)], 5, mat(0x6B4A36, "paint"), trs(-0.07, 0.12, 0, (0, 0, -0.2)))


def barrel(K: Mesh, x, z, color):
    K.cyl(0.001, 0.001, 0.001, x, 0.05, z, mat(color))
    K.lathe([(0.03, 0), (0.039, 0.02), (0.039, 0.055), (0.03, 0.078)], 12, mat(color, "wood"), trs(x, 0.05, z), smooth=True)
    for yy, r in ((0.014, 0.038), (0.06, 0.038)):
        K.lathe([(r, -0.004), (r + 0.001, 0.004)], 12, mat(IRON_D), trs(x, 0.05 + yy, z), cap_top=False)


def crate(K: Mesh, x, y, z, s, ry):
    K.push(trs(x, y + s / 2, z, (0, ry, 0)))
    K.b(s * 0.9, s * 0.9, s * 0.9, 0, 0, 0, mat(0xC29A62, "wood"))
    t = s * 0.13
    for a in (-1, 1):
        for b in (-1, 1):
            K.b(t, s, t, a * (s - t) / 2, 0, b * (s - t) / 2, mat(WOOD_D))
            K.b(s, t, t, 0, a * (s - t) / 2, b * (s - t) / 2, mat(WOOD_D))
            K.b(t, t, s, a * (s - t) / 2, b * (s - t) / 2, 0, mat(WOOD_D))
    K.pop()


def lamp(K: Mesh, x, z, h):
    iron = mat(IRON_D)
    K.cyl(0.018, 0.024, 0.022, x, 0.05, z, iron, seg=8)
    K.cyl(0.007, 0.009, h, x, 0.05, z, iron, seg=7, bevel=False)
    top = 0.05 + h + 0.022
    K.ball(0.024, x, top, z, ("glow", WARM), sub=1, sy=1.15, bucket="win", color=WARM, smooth=False)
    K.lathe([(0.033, 0), (0.004, 0.024)], 8, iron, trs(x, top + 0.022, z), smooth=False, cap_bottom=True)
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        K.b(0.004, 0.052, 0.004, x + math.cos(a) * 0.023, top - 0.002, z + math.sin(a) * 0.023, iron)


def fence(K: Mesh, x1, z1, x2, z2):
    dx, dz = x2 - x1, z2 - z1
    length = math.hypot(dx, dz)
    ry = -math.atan2(dz, dx)
    for yy in (0.078, 0.128):
        K.b(length, 0.018, 0.012, (x1 + x2) / 2, yy, (z1 + z2) / 2, mat(WOOD), rot=(0, ry, 0))
    n = max(1, round(length / 0.14))
    for i in range(n + 1):
        x, z = x1 + dx * i / n, z1 + dz * i / n
        K.b(0.026, 0.12, 0.026, x, 0.11, z, mat(WOOD_D), rot=(0, ry, 0))
        K.lathe([(0.02, 0), (0.001, 0.018)], 4, mat(WOOD_D), trs(x, 0.17, z, (0, ry, 0)), smooth=False, phase=math.pi / 4)


def crop(K: Mesh, x, y, z, color):
    """A little clump of blades with grain heads, in place of a crop cone."""
    ripe = color == 0xD9C24A
    for i in range(7):
        a = i * 2.4
        lean = 0.12 + 0.2 * K.rng.random()
        h = 0.075 + 0.04 * K.rng.random()
        base = V((x + math.cos(a) * 0.012, y, z + math.sin(a) * 0.012))
        tip = base + V((math.cos(a) * lean * h, h, math.sin(a) * lean * h))
        side = V((-math.sin(a), 0, math.cos(a))) * 0.008
        K.add([base - side, base + side, tip], [(0, 1, 2)], mat(color, "foliage"), "leaf")
        K.add([base + side, base - side, tip], [(0, 1, 2)], mat(color, "foliage"), "leaf")
        if ripe and i % 2 == 0:
            K.ball(0.009, tip.x, tip.y, tip.z, mat(0xE8C55A, "foliage"), sub=0, sy=2.0, bucket="leaf")


# ---------------------------------------------------------------- dispatcher

def build_part(K: Mesh, p):
    for x, z, ry in p["at"]:
        K.push(trs(x, 0, z, (0, ry, 0)))
    try:
        _build(K, p)
    finally:
        for _ in p["at"]:
            K.pop()


def _build(K: Mesh, p):
    op = p["op"]
    color = p.get("color")
    bucket = p.get("bucket", "lit")
    if op in ("box", "slab"):
        w, h, d, x, y, z = (p[k] for k in "whdxyz")
        cy = y + h / 2 if op == "box" else y
        if bucket == "glass":
            K.b(w, h, d, x, cy, z, ("glass", GLASS), rot=p["rot"], bucket="glass", bevel=0, color=GLASS)
        elif bucket == "win":
            K.b(w, h, d, x, cy, z, ("glass", color), rot=p["rot"], bucket="win", bevel=0, color=color)
        elif bucket == "leaf" and op == "box":
            # hedges: a rounded core plus leaves
            K.b(w, h * 0.9, d, x, y + h * 0.45, z, mat(color, "foliage"), rot=p["rot"], bucket="leaf", bevel=0.012)
            n = max(2, round(max(w, d) / 0.075))
            for i in range(n):
                t = (i + 0.5) / n - 0.5
                px, pz = (x + t * w, z) if w > d else (x, z + t * d)
                canopy(K, min(w, d) * 0.72, px, y + h * 0.78, pz, color)
        elif op == "box" and color == WOOD_D and d <= 0.03 and h >= 0.11 and w >= 0.07:
            door(K, p)
        elif op == "box" and color in (BRICK, BRICK_L) and w <= 0.13 and d <= 0.13 and h >= 0.15:
            chimney(K, p)
        elif op == "box" and h >= 0.16 and w >= 0.14 and d >= 0.14 and kind_of(color) in ("plaster", "brick", "stone", "wood", "paint"):
            wall(K, p)
        elif color == SOIL:
            K.b(w, h, d, x, cy, z, ("soil", color), rot=p["rot"])
        else:
            K.b(w, h, d, x, cy, z, mat(color), rot=p["rot"])
    elif op == "cyl":
        rt, rb, h, x, y, z, seg = (p[k] for k in ("rt", "rb", "h", "x", "y", "z", "seg"))
        r = max(rt, rb)
        if seg == 6 and r >= 0.55:  # the hex ground pad
            pad = {SOIL: "soil", 0xDCCBA5: "cobble", 0xECD69A: "sand", 0xE6D6A2: "sand", 0xD9B98A: "cobble"}.get(color)
            if pad is None:
                pad = "grass" if color in LEAFY else "cobble"
            K.cyl(rt * 0.985, rb, h, x, y, z, (pad, color), seg=6, bucket=bucket, smooth=False, phase=0.0)
            if pad == "grass":
                for _ in range(46):
                    a, d = K.rng.random() * math.tau, math.sqrt(K.rng.random()) * r * 0.82
                    bx, bz = x + math.cos(a) * d, z + math.sin(a) * d
                    for k in range(3):
                        lean = (k - 1) * 0.012
                        K.add([(bx - 0.006 + lean, y + h, bz), (bx + 0.006 + lean, y + h, bz), (bx + lean * 2.2, y + h + 0.022 + 0.01 * K.rng.random(), bz)],
                              [(0, 1, 2)], mat(shade(color, 0.9), "foliage"), bucket)
            return
        n = 8 if seg <= 6 and r >= 0.07 else max(8, min(24, int(10 + r * 40)))
        if seg == 8 and r >= 0.18:
            n = 8
        kind = kind_of(color)
        if bucket == "win":
            K.cyl(rt, rb, h, x, y, z, ("glass", color), seg=n, bucket="win", color=color)
        elif bucket == "glow":
            K.cyl(rt, rb, h, x, y, z, ("glow", color), seg=n, bucket="glow", color=0xFFD27A)
        else:
            K.cyl(rt, rb, h, x, y, z, mat(color, "foliage" if bucket == "leaf" else kind), seg=n, bucket=bucket, smooth=n > 8)
            if h > 0.25 and r > 0.04 and kind in ("plaster", "stone", "brick", "paint"):
                # collar courses on towers and chimneys
                for yy, rr in ((0.012, rb), (h - 0.02, rt)):
                    K.lathe([(rr + 0.01, -0.012), (rr + 0.01, 0.012)], n, mat(STONE_D), trs(x, y + yy, z), smooth=n > 8)
    elif op == "log":
        r, ln, x, y, z = (p[k] for k in ("r", "len", "x", "y", "z"))
        M = trs(x, y, z, (0, p["ry"], math.pi / 2))
        K.lathe([(r, -ln / 2), (r, ln / 2)], 9, mat(color, "bark"), M, cap_top=False)
        for s in (-1, 1):
            K.lathe([(r * 0.92, -0.003), (r * 0.92, 0.003)], 9, ("endgrain", 0xC79A68), M @ trs(0, s * ln / 2, 0), cap_bottom=True)
    elif op == "cone":
        r, h, x, y, z, seg = (p[k] for k in ("r", "h", "x", "y", "z", "seg"))
        if seg == 3:  # bunting flags
            K.push(trs(x, y + h / 2, z, p["rot"]))
            pts = [(-r, -h / 2, 0), (r, -h / 2, 0), (0, h / 2, 0)]
            K.add(pts, [(0, 1, 2)], mat(color, "cloth"))
            K.add(pts, [(0, 2, 1)], mat(color, "cloth"))
            K.pop()
        elif bucket == "leaf" and seg == 4:
            crop(K, x, y, z, color)
        elif color == WATER:
            K.lathe([(r * 0.5, 0), (r, h * 0.45), (0.001, h)], 10, mat(color), trs(x, y, z))
        elif r >= 0.1 and not all(abs(v) < 1e-6 for v in p["rot"][::2]):
            K.lathe([(r, -h / 2), (0.001, h / 2)], 4, mat(color), trs(x, y + h / 2, z, p["rot"]), smooth=False, cap_bottom=True)
        elif r >= 0.09 and color != HAY:
            cone_roof(K, p)
        elif color in (HAY, THATCH):
            K.lathe([(r * 1.05, -h / 2), (r * 0.6, 0), (0.001, h / 2)], 12, ("thatch", color), trs(x, y + h / 2, z, p["rot"]), cap_bottom=True)
        else:
            K.lathe([(r, -h / 2), (0.001, h / 2)], 4 if seg == 4 else 10, mat(color), trs(x, y + h / 2, z, p["rot"]), smooth=seg != 4, cap_bottom=True)
    elif op == "ico":
        r, x, y, z, sy = (p[k] for k in ("r", "x", "y", "z", "sy"))
        if bucket == "leaf" and r >= 0.05:
            canopy(K, r, x, y, z, color, sy)
        elif color in FLOWERS and r <= 0.035:
            flower(K, x, y, z, color, r * 1.05)
        elif bucket == "leaf":
            canopy(K, r, x, y, z, color, sy)
        elif color in STONES or (color == WHITE and sy < 0.6):
            rock(K, r, x, y, z, color, sy)
        elif color in (CREAM, 0xE9DCC0) and r >= 0.04:  # sacks
            K.ball(r, x, y, z, mat(color, "cloth"), sub=2, sy=sy * 1.1, jitter=0.25)
            K.lathe([(r * 0.35, 0), (r * 0.16, r * 0.3), (r * 0.34, r * 0.55)], 8, mat(color, "cloth"), trs(x, y + r * sy * 0.8, z))
        elif color in (HAY, THATCH):
            K.ball(r, x, y, z, ("thatch", color), sub=2, sy=sy, jitter=0.3)
        else:
            K.ball(r, x, y, z, mat(color), sub=2 if r > 0.04 else 1, sy=sy)
    elif op == "roof":
        gable(K, p)
    elif op == "dome":
        r, x, y, z, sy = (p[k] for k in ("r", "x", "y", "z", "sy"))
        rows = 6
        prof = [(math.cos(i / rows * math.pi / 2) * r + 0.001, math.sin(i / rows * math.pi / 2) * r * sy) for i in range(rows + 1)]
        K.lathe(prof, 20, ("tile", color), trs(x, y, z), cap_top=False)
        for k in range(8):
            a = k * math.pi / 4
            for i in range(rows - 1):
                p0, p1 = V((math.sin(a) * prof[i][0], prof[i][1], math.cos(a) * prof[i][0])), V((math.sin(a) * prof[i + 1][0], prof[i + 1][1], math.cos(a) * prof[i + 1][0]))
                d = p1 - p0
                K.box(0.012, d.length + 0.006, 0.012, mat(GOLD), trs(x, y, z) @ Matrix.Translation((p0 + p1) / 2) @ V((0, 1, 0)).rotation_difference(d).to_matrix().to_4x4())
    elif op == "glassBox":
        w, h, d, x, y, z = (p[k] for k in "whdxyz")
        K.b(w, h, d, x, y + h / 2, z, ("glass", GLASS), bucket="glass", bevel=0, color=GLASS)
        if w > 0.1:
            for i in range(1, 6):
                for sz in (-1, 1):
                    K.b(0.008, h, 0.008, x - w / 2 + i * w / 6, y + h / 2, z + sz * d / 2, mat(WHITE))
            for sz in (-1, 1):
                K.b(w, 0.008, 0.008, x, y + h * 0.55, z + sz * d / 2, mat(WHITE))
    elif op == "glassRoof":
        span, h, ln, x, y, z = (p[k] for k in ("span", "h", "len", "x", "y", "z"))
        hw, hl = span / 2, ln / 2
        K.push(trs(x, y, z, (0, p["ry"], 0)))
        vs = [(-hw, 0, -hl), (hw, 0, -hl), (0, h, -hl), (-hw, 0, hl), (hw, 0, hl), (0, h, hl)]
        K.add(vs, [(1, 4, 5, 2), (2, 5, 3, 0), (0, 1, 2), (3, 5, 4)], ("glass", GLASS), "glass", color=GLASS)
        a = math.atan2(h, hw)
        for i in range(7):
            zz = -hl + i * ln / 6
            for s in (-1, 1):
                K.b(math.hypot(hw, h), 0.01, 0.01, s * hw / 2, h / 2, zz, mat(WHITE), rot=(0, 0, -s * a))
        K.pop()
    elif op == "disc":
        r, x, y, z = (p[k] for k in ("r", "x", "y", "z"))
        M = trs(x, y, z, (math.pi / 2, 0, 0))
        K.lathe([(r, -0.012), (r, 0.012)], 24, mat(color, "paint"), M)
        K.lathe([(r * 1.16, -0.008), (r * 1.16, 0.009), (r, 0.016)], 24, mat(GOLD), M, cap_top=False)
        for i in range(12):
            a = i * math.tau / 12
            K.b(0.006, 0.014, 0.003, x + math.sin(a) * r * 0.82, y + math.cos(a) * r * 0.82, z + 0.014, mat(IRON_D), rot=(0, 0, -a))
    elif op == "glowBox":
        w, h, d, x, y, z = (p[k] for k in "whdxyz")
        K.b(w, h, d, x, y + h / 2, z, ("glass", WARM), bucket="win", bevel=0, color=WARM)
        front = d <= min(w, 0.03)
        if front or w <= 0.03:
            span = w if front else d
            t = 0.01
            for s in (-1, 1):
                K.b(t if front else d + 0.006, h + t * 2, d + 0.006 if front else t, x + (s * (span + t) / 2 if front else 0), y + h / 2, z + (0 if front else s * (span + t) / 2), mat(WOOD_D))
                K.b((span + t * 2) if front else d + 0.006, t, d + 0.006 if front else span + t * 2, x, y + h / 2 + s * (h + t) / 2, z, mat(WOOD_D))
    elif op == "glowIco":
        r, x, y, z = (p[k] for k in ("r", "x", "y", "z"))
        K.ball(r, x, y, z, ("glow", WARM), sub=1, bucket="win", color=WARM, smooth=False)
        K.lathe([(r * 0.8, 0), (r * 0.2, r * 0.6)], 8, mat(IRON_D), trs(x, y + r * 0.82, z), cap_bottom=True)
        K.lathe([(r * 0.45, 0), (r * 0.6, r * 0.35)], 8, mat(IRON_D), trs(x, y - r * 1.15, z), cap_bottom=True)
    elif op == "window":
        window(K, p)
    elif op == "tree":
        tree(K, p["x"], p["z"], p["s"], color)
    elif op == "fence":
        fence(K, p["x1"], p["z1"], p["x2"], p["z2"])
    elif op == "sheep":
        sheep(K, p)
    elif op == "cow":
        cow(K, p)
    elif op == "barrel":
        barrel(K, p["x"], p["z"], color)
    elif op == "crate":
        crate(K, p["x"], p["y"], p["z"], p["s"], p["ry"])
    elif op == "lamp":
        lamp(K, p["x"], p["z"], p["h"])
    elif op in NUCLEAR_OPS:
        NUCLEAR_OPS[op](K, p)
    else:
        raise ValueError(op)


def sails(K: Mesh, p):
    """Windmill sails around the origin, facing +z."""
    for k in range(4):
        K.push(trs(0, 0, 0, (0, 0, k * math.pi / 2)))
        ln, cw, ch, aw = p["len"], p["clothW"], p["clothH"], p["armW"]
        K.b(aw, ln, 0.022, 0, ln / 2 + 0.02, 0, mat(WOOD_D))
        base = ln - ch + 0.02
        K.b(cw - 0.012, ch - 0.01, 0.006, aw / 2 + cw / 2, base + ch / 2, 0.006, mat(0xF3EAD4, "cloth"))
        for i in range(5):
            K.b(cw, 0.008, 0.012, aw / 2 + cw / 2, base + i * ch / 4, 0.012, mat(WOOD))
        K.b(0.008, ch, 0.012, aw / 2 + cw, base + ch / 2, 0.012, mat(WOOD))
        K.pop()
    K.lathe([(0.055, -0.04), (0.05, 0.03), (0.02, 0.055)], 12, mat(WOOD), trs(0, 0, 0, (math.pi / 2, 0, 0)), cap_bottom=True)
    K.ball(0.016, 0, 0, 0.058, mat(IRON_D))
