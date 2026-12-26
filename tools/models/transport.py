"""Nuclear Age transport: bridges, pier, roads, rails, maglev parts, hot ground and vehicles.
Usage: python transport.py out_dir [name ...]

Length runs along x, vehicles face +x. Road tops, rail tops and the maglev beam top are at y = 0
(bridge5 has its rail tops at 0.42), so vehicles stand with their wheels on that height."""
import math
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import bake as B  # first: importing bpy makes mathutils available
from mathutils import Matrix, Vector as V

from build import finish
from kit import Mesh, trs
from nature import plain, vmat
from parts import WOOD_D, lamp, mat
from parts_nuclear import arch, pane, tube

CER, SAND, SANDD, GRAPH, STEEL, GOLD = 0xF4EFE4, 0xDCC29A, 0xA98A62, 0x3B424D, 0x9AA5AE, 0xF2C14E
TEAL, WARN, ASPH, DARK, CONC, RED, CREAM = 0x5FE0D2, 0xF5C12E, 0x4A4D52, 0x252A33, 0xC9C4B8, 0xD9534F, 0xF6EAD2
WHITE, GLASS_D, WARM = 0xFFFFFF, 0x2C4258, 0xFFE0A0


# ---------------------------------------------------------------- textured pieces

def box(K, x0, x1, y0, y1, z0, z1, color, kind="paint", bevel=0, bucket="lit"):
    K.b(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (kind, color), bevel=bevel, bucket=bucket)


def glow(K, x0, x1, y0, y1, z0, z1, color=TEAL):
    K.b(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, ("pane", color), bevel=0, bucket="glow", color=color)


def rod(K, pts, r, color, kind="metal", seg=4):
    tube(K, dict(pts=pts, r=r, seg=seg, color=color, kind=kind))


def beam(K, p0, p1, w, d, color, kind="metal"):
    """Square bar from p0 to p1 in an x-y plane (z constant)."""
    a, b = V(p0), V(p1)
    v, c = b - a, (a + b) / 2
    K.b(v.length, w, d, c.x, c.y, c.z, (kind, color), rot=(0, 0, math.atan2(v.y, v.x)), bevel=0)


def road_deck(K, y=0.0):
    box(K, -0.4, 0.4, y - 0.045, y, -0.255, 0.255, ASPH, "concrete")
    for x in (-0.2, 0.2):
        box(K, x - 0.09, x + 0.09, y, y + 0.0025, -0.009, 0.009, CREAM)
    for s in (-1, 1):
        box(K, -0.4, 0.4, y - 0.05, y + 0.02, s * 0.27 - 0.018, s * 0.27 + 0.018, CER, "ceramic")
        box(K, -0.4, 0.4, y - 0.1, y - 0.03, s * 0.295 - 0.012, s * 0.295 + 0.012, 0x7C8791, "metal")
        glow(K, -0.4, 0.4, y - 0.07, y - 0.058, s * 0.309 - 0.003, s * 0.309 + 0.003)
        for x in (-0.3, -0.1, 0.1, 0.3):
            box(K, x - 0.012, x + 0.012, y - 0.096, y - 0.034, s * 0.307 - 0.003, s * 0.307 + 0.003, GRAPH, "metal")
    for x in (-0.3, -0.1, 0.1, 0.3):
        box(K, x - 0.018, x + 0.018, y - 0.085, y - 0.045, -0.29, 0.29, GRAPH, "metal")


def handrail(K, z, y=0.02, h=0.085):
    box(K, -0.4, 0.4, y + h - 0.012, y + h, z - 0.008, z + 0.008, STEEL, "metal")
    for x in (-0.3, -0.1, 0.1, 0.3):
        box(K, x - 0.009, x + 0.009, y, y + h + 0.004, z - 0.009, z + 0.009, STEEL, "metal")


def bridge3(K):
    road_deck(K)
    handrail(K, -0.285)
    handrail(K, 0.285)
    # one lamp
    rod(K, [(0, 0.0, -0.298), (0, 0.27, -0.298), (0, 0.31, -0.27), (0, 0.31, -0.2)], 0.01, GRAPH, seg=6)
    box(K, -0.026, 0.026, 0.29, 0.312, -0.225, -0.17, CER, "ceramic", bevel=0.006)
    K.b(0.038, 0.008, 0.042, 0, 0.286, -0.197, ("glass", WARM), bevel=0, bucket="win", color=WARM)


def rails(K, y, z=0.065, x0=-0.4, x1=0.4):
    """Two rails with their tops at y."""
    for s in (-1, 1):
        box(K, x0, x1, y - 0.007, y, s * z - 0.0075, s * z + 0.0075, 0xC7CED4, "metal")
        box(K, x0, x1, y - 0.019, y - 0.007, s * z - 0.004, s * z + 0.004, 0x6F5A4C, "metal")


def sleepers(K, y, xs, half=0.12):
    """Sleepers with their tops at y."""
    for x in xs:
        box(K, x - 0.022, x + 0.022, y - 0.018, y, -half, half, 0x6F4529, "wood")


def bridge4(K):
    rails(K, 0.0)
    sleepers(K, -0.019, [-0.35 + i * 0.1 for i in range(8)], 0.14)
    for x in (-0.3, -0.1, 0.1, 0.3):
        box(K, x - 0.02, x + 0.02, -0.062, -0.037, -0.19, 0.19, GRAPH, "metal")
    for s in (-1, 1):
        z = s * 0.18
        box(K, -0.4, 0.4, -0.07, -0.032, z - 0.018, z + 0.018, 0x7C8791, "metal")
        box(K, -0.4, 0.4, -0.225, -0.192, z - 0.016, z + 0.016, 0x7C8791, "metal")
        zz = [(-0.4, -0.205), (-0.2, -0.055), (0.0, -0.205), (0.2, -0.055), (0.4, -0.205)]
        for a, b in zip(zz, zz[1:]):
            beam(K, (*a, z), (*b, z), 0.022, 0.018, 0x5F6A74)
        for x in (-0.2, 0.2):
            box(K, x - 0.01, x + 0.01, -0.21, -0.05, z - 0.01, z + 0.01, 0x5F6A74, "metal")
        glow(K, -0.4, 0.4, -0.057, -0.047, s * 0.199 - 0.003, s * 0.199 + 0.003)
        handrail(K, s * 0.2, -0.035, 0.07)


def bridge5(K):
    road_deck(K)
    for s in (-1, 1):
        z = s * 0.292
        zz = [(-0.4, 0.03), (-0.2, 0.37), (0.0, 0.03), (0.2, 0.37), (0.4, 0.03)]
        for a, b in zip(zz, zz[1:]):
            beam(K, (*a, z), (*b, z), 0.022, 0.016, STEEL)
        box(K, -0.4, 0.4, 0.36, 0.395, z - 0.016, z + 0.016, 0x7C8791, "metal")
        for x in (-0.2, 0.2):
            box(K, x - 0.018, x + 0.018, 0.0, 0.375, z - 0.015, z + 0.015, CER, "ceramic")
        glow(K, -0.4, 0.4, 0.372, 0.382, s * 0.31 - 0.003, s * 0.31 + 0.003)
        box(K, -0.4, 0.4, 0.352, 0.384, s * 0.09 - 0.016, s * 0.09 + 0.016, GRAPH, "metal")
        handrail(K, s * 0.285, 0.018, 0.06)
    for x in (-0.2, 0.2):
        box(K, x - 0.022, x + 0.022, 0.335, 0.365, -0.29, 0.29, GRAPH, "metal")
    rails(K, 0.42)
    sleepers(K, 0.401, [-0.35 + i * 0.1 for i in range(8)], 0.13)


def prism_x(K, x0, x1, section, m):
    """Bar along x with a cross section [(z, y), ...] running from the +z side over the top."""
    n = len(section)
    vs = [(x, y, z) for x in (x0, x1) for z, y in section]
    fs = [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    K.add(vs, fs, m)
    K.add(vs[:n], [tuple(range(n))], m)
    K.add(vs[n:], [tuple(range(n))[::-1]], m)


def pier0(K):
    m = ("concrete", CONC)
    box(K, -0.15, 0.15, -0.075, 0.0, -0.25, 0.25, CER, "ceramic", bevel=0.012)
    box(K, -0.125, 0.125, -0.13, -0.075, -0.22, 0.22, CONC, "concrete", bevel=0.01)

    def frustum(y0, y1, a0, b0, a1, b1, material):
        vs = [(-a0, y0, -b0), (a0, y0, -b0), (a0, y0, b0), (-a0, y0, b0), (-a1, y1, -b1), (a1, y1, -b1), (a1, y1, b1), (-a1, y1, b1)]
        K.add(vs, [(0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0), (4, 7, 6, 5), (0, 1, 2, 3)], material)

    frustum(-1.6, -0.13, 0.13, 0.23, 0.095, 0.18, m)
    for s in (-1, 1):  # buttress ribs
        for x in (-0.06, 0.06):
            vs = [(x - 0.016, -1.6, s * 0.245), (x + 0.016, -1.6, s * 0.245), (x + 0.012, -0.13, s * 0.19), (x - 0.012, -0.13, s * 0.19),
                  (x - 0.016, -1.6, s * 0.2), (x + 0.016, -1.6, s * 0.2), (x + 0.012, -0.13, s * 0.15), (x - 0.012, -0.13, s * 0.15)]
            fs = [(0, 1, 2, 3), (1, 5, 6, 2), (4, 0, 3, 7), (3, 2, 6, 7)]
            K.add(vs, fs if s > 0 else [f[::-1] for f in fs], ("concrete", SAND))
    for y in (-0.62, -1.12):
        k = (y + 1.6) / 1.47
        a, b = 0.13 - 0.035 * k + 0.006, 0.23 - 0.05 * k + 0.006
        box(K, -a, a, y, y + 0.03, -b, b, SANDD, "ashlar")


def tilted(K, x0, x1, y0, y1, half, color, kind):
    """A strip whose top falls 2 mm across its width: rotated copies then cross instead of sharing a plane."""
    prism_x(K, x0, x1, [(half, y1), (-half, y1 - 0.002), (-half, y0), (half, y0)], (kind, color))


def roadstub0(K):
    tilted(K, 0.0, 0.866, -0.03, 0.0, 0.19, ASPH, "concrete")
    for s in (-1, 1):
        box(K, 0.34, 0.866, -0.03, 0.013, s * 0.205 - 0.015, s * 0.205 + 0.015, CER, "ceramic")
    for x in (0.37, 0.56, 0.75):
        box(K, x - 0.055, x + 0.055, 0.0, 0.0025, -0.008, 0.008, CREAM)
    K.push(trs(0, -0.08, 0))
    lamp(K, 0.55, 0.245, 0.2)
    K.pop()


def disc(K, r0, r1, y0, y1, m, seg=24, cap=True):
    K.lathe([(r0, y0), (r1, y1)], seg, m, Matrix.Identity(4), smooth=False, cap_top=cap)


def roadhub0(K):
    disc(K, 0.262, 0.26, -0.03, 0.0015, ("concrete", ASPH), 28)
    disc(K, 0.075, 0.072, 0.0015, 0.0042, ("paint", CREAM), 16, cap=False)
    disc(K, 0.072, 0.056, 0.0042, 0.0042, ("paint", CREAM), 16, cap=False)


def railstub0(K):
    prism_x(K, 0.0, 0.866, [(0.11, -0.03), (-0.11, -0.032), (-0.15, -0.058), (0.15, -0.058)], ("soil", 0x8D877C))
    for i in range(10):
        x = 0.04 + i * 0.089
        prism_x(K, x - 0.022, x + 0.022, [(0.11, -0.019), (-0.11, -0.021), (-0.11, -0.036), (0.11, -0.036)], ("wood", 0x6F4529))
    rails(K, 0.0, x0=0.0, x1=0.866)


def railhub0(K):
    disc(K, 0.175, 0.13, -0.058, -0.0285, ("soil", 0x8D877C), 24)
    disc(K, 0.108, 0.108, -0.0285, -0.0215, ("metal", GRAPH), 24, cap=False)
    disc(K, 0.108, 0.092, -0.0215, -0.0215, ("metal", GRAPH), 24, cap=False)


def maglevtrack0(K):
    prism_x(K, -0.4, 0.4, [(0.08, -0.012), (0.066, 0.0), (-0.066, 0.0), (-0.08, -0.012), (-0.05, -0.07), (0.05, -0.07)],
            ("paint", CER))
    box(K, -0.4, 0.4, 0.0, 0.0022, -0.028, 0.028, GRAPH, "metal")
    for s in (-1, 1):
        glow(K, -0.4, 0.4, -0.026, -0.012, s * 0.079 - 0.003, s * 0.079 + 0.003)
    for x in (-0.2, 0.2):
        box(K, x - 0.02, x + 0.02, -0.078, -0.055, -0.052, 0.052, STEEL, "metal")


def maglevpylon0(K):
    cer = ("paint", CER)
    box(K, -0.09, 0.09, -1.35, -1.3, -0.12, 0.12, CONC, "concrete", bevel=0.012)
    box(K, -0.065, 0.065, -1.3, -1.25, -0.085, 0.085, SAND, "ashlar", bevel=0.01)

    def frustum(y0, y1, a0, b0, a1, b1):
        vs = [(-a0, y0, -b0), (a0, y0, -b0), (a0, y0, b0), (-a0, y0, b0), (-a1, y1, -b1), (a1, y1, -b1), (a1, y1, b1), (-a1, y1, b1)]
        K.add(vs, [(0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0), (4, 7, 6, 5)], cer)

    frustum(-1.25, -0.27, 0.045, 0.058, 0.028, 0.036)
    box(K, -0.036, 0.036, -0.29, -0.255, -0.046, 0.046, GOLD, "gold", bevel=0.006)
    for s in (-1, 1):  # the two arms of the Y hold the beam from its sides
        # starts at the inner corner, so the fan that fills the end caps stays inside
        outer = [(s * 0.097, -0.095), (s * 0.004, -0.255), (s * 0.042, -0.255), (s * 0.127, -0.115), (s * 0.127, 0.0), (s * 0.097, 0.0)]
        n = len(outer)
        vs = [(x, y, z) for x in (-0.03, 0.03) for z, y in outer]
        side = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        caps = [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
        K.add(vs, [f[::-1] if s > 0 else f for f in side + caps], cer)
        glow(K, -0.031, -0.027, -0.09, -0.02, s * 0.112 - 0.004, s * 0.112 + 0.004)
        glow(K, 0.027, 0.031, -0.09, -0.02, s * 0.112 - 0.004, s * 0.112 + 0.004)
    box(K, -0.034, 0.034, -0.098, -0.072, -0.1, 0.1, STEEL, "metal")


def maglevstop0(K):
    z0, z1 = 0.115, 0.325
    box(K, -0.36, 0.36, -0.045, 0.0, z0, z1, CER, "ceramic", bevel=0.01)
    box(K, -0.33, 0.33, -0.085, -0.045, z0 + 0.025, z1 - 0.025, SANDD, "ashlar")
    box(K, -0.34, 0.34, 0.0, 0.0025, z0 + 0.008, z0 + 0.024, WARN)
    glow(K, -0.36, 0.36, -0.03, -0.018, z1 - 0.001, z1 + 0.004)
    # canopy
    for x in (-0.26, 0.26):
        rod(K, [(x, 0.0, 0.3), (x, 0.2, 0.3), (x, 0.248, 0.25), (x, 0.25, 0.15)], 0.011, STEEL, seg=6)
    prism_x(K, -0.33, 0.33, [(0.23, 0.262), (0.335, 0.232), (0.335, 0.252), (0.23, 0.278), (0.105, 0.262), (0.105, 0.25)], ("paint", CER))
    glow(K, -0.33, 0.33, 0.247, 0.257, 0.101, 0.106)
    box(K, -0.335, 0.335, 0.243, 0.256, 0.332, 0.342, GOLD, "gold")
    for x in (-0.22, -0.11, 0.0, 0.11, 0.22):  # skylights in the canopy
        K.add([(x - 0.035, 0.2815, 0.228), (x + 0.035, 0.2815, 0.228), (x + 0.035, 0.256, 0.33), (x - 0.035, 0.256, 0.33)], [(3, 2, 1, 0)], ("pane", GLASS_D), "win", color=GLASS_D)
        K.add([(x - 0.035, 0.2655, 0.107), (x + 0.035, 0.2655, 0.107), (x + 0.035, 0.2815, 0.228), (x - 0.035, 0.2815, 0.228)], [(3, 2, 1, 0)], ("pane", GLASS_D), "win", color=GLASS_D)
    # lift shaft down to the ground
    for x in (-0.245, -0.155):
        for z in (0.2, 0.29):
            box(K, x - 0.007, x + 0.007, -1.35, 0.16, z - 0.007, z + 0.007, STEEL, "metal")
    for y in (-1.1, -0.82, -0.54, -0.26, 0.0):
        box(K, -0.252, -0.148, y - 0.008, y + 0.008, 0.193, 0.297, STEEL, "metal")
    box(K, -0.262, -0.138, 0.16, 0.19, 0.183, 0.307, SANDD, "ashlar", bevel=0.008)
    box(K, -0.235, -0.165, -0.7, -0.59, 0.21, 0.28, CER, "ceramic")
    pane(K, -0.2, -0.675, 0.284, 0.045, 0.055, WARM)
    box(K, -0.265, -0.135, -1.35, -1.3, 0.175, 0.315, CONC, "concrete")
    # pylon under the other end
    vs = [(0.15, -1.35, 0.185), (0.25, -1.35, 0.185), (0.25, -1.35, 0.275), (0.15, -1.35, 0.275),
          (0.175, -0.085, 0.2), (0.225, -0.085, 0.2), (0.225, -0.085, 0.25), (0.175, -0.085, 0.25)]
    K.add(vs, [(0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], ("paint", CER))
    beam(K, (-0.155, -0.4, 0.23), (0.19, -0.1, 0.23), 0.02, 0.02, STEEL)
    # bench, lamp, rail
    box(K, -0.03, 0.1, 0.03, 0.042, 0.255, 0.29, WOOD_D, "wood")
    box(K, -0.03, 0.1, 0.042, 0.08, 0.285, 0.295, WOOD_D, "wood")
    for x in (-0.015, 0.085):
        box(K, x - 0.006, x + 0.006, 0.0, 0.03, 0.262, 0.285, DARK, "metal")
    rod(K, [(0.33, 0.0, 0.3), (0.33, 0.14, 0.3)], 0.007, DARK, seg=6)
    K.b(0.03, 0.032, 0.03, 0.33, 0.156, 0.3, ("glass", WARM), bevel=0, bucket="win", color=WARM)
    box(K, 0.312, 0.348, 0.172, 0.182, 0.282, 0.318, DARK, "metal")
    for a, b in ((-0.36, -0.27), (0.12, 0.36)):
        box(K, a, b, 0.052, 0.062, 0.312, 0.322, STEEL, "metal")
        for x in (a + 0.008, (a + b) / 2, b - 0.008):
            box(K, x - 0.005, x + 0.005, 0.0, 0.055, 0.312, 0.322, STEEL, "metal")


def hotground0(K):
    n = 22
    ring = [(0.6 - 0.07 * K.rng.random()) for _ in range(n)]
    def outline(k, y):
        return [(math.sin(i / n * math.tau) * ring[i] * k, y, math.cos(i / n * math.tau) * ring[i] * k) for i in range(n)]
    soil = ("soil", 0x8A7452)
    outer, inner = outline(1.0, 0.002), outline(0.9, 0.014)
    for i in range(n):
        j = (i + 1) % n
        K.add([outer[i], outer[j], inner[j], inner[i]], [(0, 1, 2, 3)], soil)
    K.add(inner, [tuple(range(n))], soil)
    for x, z, r, c in ((-0.12, 0.1, 0.17, 0x6E5C40), (0.2, -0.16, 0.13, 0x75613F), (0.14, 0.24, 0.09, 0x5F6B38)):
        K.push(trs(x, 0, z))
        disc(K, r, r * 0.85, 0.014, 0.0158 + r * 0.01, ("soil", c), 11)
        K.pop()
    # broken fence
    posts = 16
    for i in range(posts):
        if i in (3, 9):
            continue
        a = i / posts * math.tau
        x, z = math.sin(a) * 0.52, math.cos(a) * 0.52
        lean = 0.5 if i in (4, 8, 12) else (K.rng.random() - 0.5) * 0.18
        K.push(trs(x, 0.01, z, (0, a, lean)))
        box(K, -0.011, 0.011, 0.0, 0.11, -0.011, 0.011, WOOD_D, "wood")
        K.pop()
        if i not in (2, 3, 4, 8, 9, 11, 12):
            b = (i + 1) / posts * math.tau
            p, q = V((x, 0, z)), V((math.sin(b) * 0.52, 0, math.cos(b) * 0.52))
            d, c = q - p, (p + q) / 2
            for y in (0.055, 0.098):
                K.b(d.length, 0.014, 0.008, c.x, y, c.z, ("wood", 0x93603C), rot=(0, math.atan2(-d.z, d.x), 0), bevel=0)
    # four yellow warning signs: a diamond plate with a dark centre
    for a in (0.3, 1.9, 3.5, 5.1):
        K.push(trs(math.sin(a) * 0.54, 0.0, math.cos(a) * 0.54, (0, a, 0)))
        box(K, -0.008, 0.008, 0.0, 0.15, -0.008, 0.008, STEEL, "metal")
        K.b(0.092, 0.092, 0.012, 0, 0.17, 0.006, ("paint", DARK), rot=(0, 0, math.pi / 4), bevel=0)
        K.b(0.076, 0.076, 0.016, 0, 0.17, 0.006, ("paint", WARN), rot=(0, 0, math.pi / 4), bevel=0)
        K.b(0.011, 0.038, 0.02, 0, 0.18, 0.006, ("paint", DARK), bevel=0)
        K.b(0.012, 0.012, 0.02, 0, 0.147, 0.006, ("paint", DARK), bevel=0)
        K.pop()
    # three drums, one tipped over and leaking
    def drum(m, color):
        K.lathe([(0.052, 0), (0.052, 0.125)], 10, ("metal", color), m, cap_bottom=True)
        for y in (0.03, 0.098):
            K.lathe([(0.056, y - 0.007), (0.056, y + 0.007)], 10, ("metal", DARK), m, cap_top=False)
    drum(trs(-0.19, 0.012, -0.1), WARN)
    drum(trs(-0.07, 0.012, -0.19), 0xB5773A)
    drum(trs(0.14, 0.066, 0.08, (0, 0.7, math.pi / 2)), WARN)
    K.push(trs(0.1, 0, 0.16))  # what leaks out of the tipped drum
    disc(K, 0.085, 0.07, 0.016, 0.0195, ("paint", 0x9BC53D), 10)
    K.pop()
    for x, z, r in ((0.3, 0.1, 0.035), (-0.32, 0.14, 0.045), (-0.1, 0.33, 0.028), (0.02, -0.36, 0.033), (0.34, -0.08, 0.022)):
        K.ball(r, x, r * 0.4 + 0.008, z, ("rock", 0x8F8579), sub=0, sy=0.65, jitter=0.5, smooth=False)
    for x, z in ((-0.3, -0.24), (0.27, 0.28), (-0.22, 0.3), (0.36, -0.24), (0.04, 0.02)):
        for i in range(3):  # dead grass
            a = i * 2.4
            h = 0.035 + 0.025 * K.rng.random()
            p = V((x + math.cos(a) * 0.015, 0.012, z + math.sin(a) * 0.015))
            tip = p + V((math.cos(a) * h * 0.5, h, math.sin(a) * h * 0.5))
            side = V((-math.sin(a), 0, math.cos(a))) * 0.006
            K.add([p - side, p + side, tip], [(0, 1, 2)], ("paint", 0xB7A25C))
            K.add([p + side, p - side, tip], [(0, 1, 2)], ("paint", 0x9C8A4E))


# ---------------------------------------------------------------- vehicles (vertex colours only)

class Vehicle:
    """body = paint the game tints, lit = the rest, win = glass that lights up, glow = lamps and lines."""

    def __init__(self):
        self.meshes = {}

    def __getitem__(self, name):
        return self.meshes.setdefault(name, Mesh())

    def box(self, x0, x1, y0, y1, z0, z1, color, part="lit", bevel=0, rot=(0, 0, 0)):
        self[part].b(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, rot=rot, bevel=bevel, **vmat(color))

    def wheel(self, x, y, z, r, w, hub=STEEL, seg=10):
        m = trs(x, y, z, (math.pi / 2, 0, 0))
        self["lit"].lathe([(r, -w / 2), (r, w / 2)], seg, m=m, smooth=False, cap_bottom=True, **vmat(0x2A2A30))
        self["lit"].lathe([(r * 0.52, -w / 2 - 0.002), (r * 0.52, w / 2 + 0.002)], 8, m=m, smooth=False, cap_bottom=True, **vmat(hub))

    def loft(self, rings, paint, ends=("body", WHITE)):
        """rings: lists of (x, y, z) with the same length; paint(i, k) -> (part, colour) of a strip."""
        for i, (a, b) in enumerate(zip(rings, rings[1:])):
            n = len(a)
            for k in range(n):
                j = (k + 1) % n
                part, color = paint(i, k)
                self[part].add([a[k], b[k], b[j], a[j]], [(0, 1, 2, 3)], smooth=part in ("lit", "body"), **vmat(color))
        n = len(rings[0])
        part, color = ends
        self[part].add(rings[0], [tuple(range(n))], **vmat(color))
        self[part].add(rings[-1], [tuple(range(n))[::-1]], **vmat(color))


def section(x, hw, y0, y1, half):
    """Closed cross section at x from a half profile [(width 0..1, height 0..1)] running bottom to top."""
    right = [(x, y0 + v * (y1 - y0), u * hw) for u, v in half]
    left = [(x, y0 + v * (y1 - y0), -u * hw) for u, v in half[-2:0:-1]]
    return right + left


MAGLEV = [(0, 0), (0.55, 0), (0.86, 0.07), (0.97, 0.19), (1.0, 0.31), (1.0, 0.39), (0.99, 0.5), (0.91, 0.74), (0.72, 0.9), (0.42, 0.98), (0, 1)]


def maglev_paint(stripe, i, k):
    n = 2 * len(MAGLEV) - 2
    s = min(k, n - 1 - k)  # strip index on the half profile
    if s == 4:
        return "glow", TEAL
    if s == 6:
        return "win", GLASS_D
    if s <= 1:
        return "lit", GRAPH
    return "lit", 0xF7F4EC


def maglevnose0(T):
    st = [(-0.31, 0.092, 0.008, 0.19), (-0.29, 0.1, 0.0, 0.2), (-0.02, 0.1, 0.0, 0.2), (0.09, 0.096, 0.0, 0.186),
          (0.18, 0.082, 0.004, 0.152), (0.25, 0.06, 0.012, 0.108), (0.29, 0.036, 0.022, 0.074), (0.31, 0.012, 0.034, 0.054)]
    rings = [section(x, w, y0, y1, MAGLEV) for x, w, y0, y1 in st]
    T.loft(rings, lambda i, k: maglev_paint(True, i, k), ends=("lit", 0xD9D5CB))
    # cockpit screen and head lamps
    T["win"].add([(0.092, 0.191, 0.038), (0.092, 0.191, -0.038), (0.178, 0.1575, -0.028), (0.178, 0.1575, 0.028)], [(3, 2, 1, 0)], **vmat(GLASS_D))
    for s in (-1, 1):
        T.box(0.272, 0.292, 0.058, 0.07, s * 0.034 - 0.008, s * 0.034 + 0.008, 0xFFF2C8, "glow")
    T.box(-0.19, -0.07, 0.197, 0.206, -0.03, 0.03, STEEL)


def maglevcar0(T):
    st = [(-0.25, 0.092, 0.008, 0.19), (-0.23, 0.1, 0.0, 0.2), (0.23, 0.1, 0.0, 0.2), (0.25, 0.092, 0.008, 0.19)]
    rings = [section(x, w, y0, y1, MAGLEV) for x, w, y0, y1 in st]
    T.loft(rings, lambda i, k: maglev_paint(True, i, k), ends=("lit", GRAPH))
    for x in (-0.14, -0.05, 0.05, 0.14):
        for s in (-1, 1):
            T.box(x - 0.004, x + 0.004, 0.1, 0.152, s * 0.0962 - 0.003, s * 0.0962 + 0.003, 0xF7F4EC, rot=(-s * 0.3, 0, 0))
    T.box(-0.12, 0.12, 0.197, 0.207, -0.035, 0.035, STEEL, bevel=0.004)


def bogie(T, x, r=0.028, z=0.065):
    T.box(x - 0.058, x + 0.058, r - 0.006, r + 0.022, -0.05, 0.05, DARK)
    for dx in (-0.033, 0.033):
        for s in (-1, 1):
            T.wheel(x + dx, r, s * z, r, 0.016)


def couplers(T, half, y=0.052):
    for s in (-1, 1):
        T.box(min(s * (half - 0.03), s * half), max(s * (half - 0.03), s * half), y, y + 0.016, -0.012, 0.012, DARK)


def train0(T):
    """Red diesel engine, cab at the back."""
    bogie(T, -0.135)
    bogie(T, 0.135)
    T.box(-0.235, 0.235, 0.05, 0.072, -0.096, 0.096, GRAPH, bevel=0.006)
    couplers(T, 0.25)
    T.box(-0.075, 0.225, 0.072, 0.158, -0.068, 0.068, RED, bevel=0.012)
    T.box(0.225, 0.234, 0.08, 0.145, -0.05, 0.05, GRAPH)
    for i in range(4):
        T.box(0.233, 0.236, 0.088 + i * 0.015, 0.095 + i * 0.015, -0.042, 0.042, STEEL)
    for s in (-1, 1):
        T.box(-0.06, 0.2, 0.105, 0.112, s * 0.0685 - 0.002, s * 0.0685 + 0.002, CREAM)
        for x in (-0.03, 0.02, 0.07, 0.12):
            T.box(x, x + 0.03, 0.12, 0.14, s * 0.0685 - 0.002, s * 0.0685 + 0.002, 0x8E2F2C)
        T.box(-0.07, 0.228, 0.098, 0.103, s * 0.092 - 0.003, s * 0.092 + 0.003, CREAM)
        for x in (-0.065, 0.04, 0.14, 0.224):
            T.box(x - 0.003, x + 0.003, 0.072, 0.1, s * 0.092 - 0.003, s * 0.092 + 0.003, CREAM)
        T.box(0.233, 0.24, 0.146, 0.156, s * 0.042 - 0.009, s * 0.042 + 0.009, 0xFFF2C8, "glow")
    T.box(-0.228, -0.075, 0.072, 0.2, -0.092, 0.092, RED, bevel=0.012)
    T.box(-0.236, -0.064, 0.2, 0.22, -0.1, 0.1, CREAM, bevel=0.01)
    for s in (-1, 1):
        for x in (-0.205, -0.142):
            T.box(x, x + 0.046, 0.135, 0.18, s * 0.0925 - 0.002, s * 0.0925 + 0.002, GLASS_D, "win")
        T.box(-0.228, -0.075, 0.108, 0.118, s * 0.0925 - 0.002, s * 0.0925 + 0.002, CREAM)
    for z in (-0.042, 0.042):
        T.box(-0.076, -0.072, 0.165, 0.188, z - 0.028, z + 0.028, GLASS_D, "win")
    for x in (0.03, 0.11):
        T["lit"].cyl(0.022, 0.022, 0.014, x, 0.156, 0, ("paint", GRAPH), seg=10, bevel=False, color=GRAPH)
    T["lit"].cyl(0.013, 0.016, 0.042, 0.175, 0.154, 0, ("paint", GRAPH), seg=8, bevel=False, color=GRAPH)


def traincar0(T):
    bogie(T, -0.13)
    bogie(T, 0.13)
    couplers(T, 0.23)
    T.box(-0.215, 0.215, 0.05, 0.07, -0.085, 0.085, GRAPH)
    T.box(-0.212, 0.212, 0.07, 0.188, -0.095, 0.095, CREAM, bevel=0.012)
    half = [(1.0, 0), (0.93, 0.6), (0.62, 0.92), (0, 1)]
    ring = [[(x, 0.186 + v * 0.034, u * 0.098) for u, v in half] + [(x, 0.186 + v * 0.034, -u * 0.098) for u, v in half[-2::-1]] for x in (-0.218, 0.218)]
    T.loft(ring, lambda i, k: ("lit", 0xB0453F), ends=("lit", 0xB0453F))
    for s in (-1, 1):
        for k in range(6):
            x = -0.185 + k * 0.063
            T.box(x, x + 0.043, 0.12, 0.166, s * 0.0955 - 0.002, s * 0.0955 + 0.002, WARM, "win")
        T.box(-0.212, 0.212, 0.09, 0.102, s * 0.0955 - 0.002, s * 0.0955 + 0.002, RED)
    for s in (-1, 1):
        T.box(s * 0.213 - 0.002, s * 0.213 + 0.002, 0.07, 0.16, -0.03, 0.03, 0x8E6A42)


def trainwagon0(T):
    bogie(T, -0.13)
    bogie(T, 0.13)
    couplers(T, 0.23)
    T.box(-0.215, 0.215, 0.05, 0.074, -0.092, 0.092, GRAPH, bevel=0.005)
    for s in (-1, 1):
        T.box(-0.212, 0.212, 0.074, 0.122, s * 0.089 - 0.008, s * 0.089 + 0.008, 0x93603C)
        T.box(-0.213, 0.213, 0.118, 0.13, s * 0.089 - 0.01, s * 0.089 + 0.01, 0x6F4529)
        T.box(s * 0.204 - 0.008, s * 0.204 + 0.008, 0.074, 0.122, -0.082, 0.082, 0x93603C)
        for x in (-0.206, -0.07, 0.07, 0.206):
            T.box(x - 0.007, x + 0.007, 0.064, 0.135, s * 0.098 - 0.004, s * 0.098 + 0.004, DARK)
    for x, z, s, a, c in ((-0.13, -0.02, 0.1, 0.15, 0xC29A62), (-0.01, 0.022, 0.092, -0.2, 0xB98558), (0.11, -0.012, 0.105, 0.3, 0xC29A62),
                          (-0.07, -0.01, 0.062, 0.6, 0xD8B07A)):
        y = 0.074 if s > 0.08 else 0.166
        T.box(x - s / 2, x + s / 2, y, y + s, z - s / 2, z + s / 2, c, rot=(0, a, 0), bevel=0.008)
        T.box(x - s / 2 - 0.002, x + s / 2 + 0.002, y + s * 0.42, y + s * 0.58, z - s / 2 - 0.002, z + s / 2 + 0.002, 0x6F4529, rot=(0, a, 0))


def car_shell(T, lower, cabin):
    """Rounded body and a glazed cabin with a painted roof."""
    half = [(0.72, 0), (0.97, 0.18), (1.0, 0.62), (0.86, 0.93), (0, 1.0)]
    T.loft([section(x, w, y0, y1, half) for x, w, y0, y1 in lower], lambda i, k: ("body", WHITE))
    top = [(1.0, 0), (0.8, 0.82), (0.66, 0.98), (0, 1.0)]
    rings = [section(x, w, y0, y1, top) for x, w, y0, y1 in cabin]
    last = len(cabin) - 2

    def paint(i, k):
        s = min(k, 2 * len(top) - 3 - k)
        if s == 0 or ((i == 0 or i == last) and s < 3):
            return "win", GLASS_D
        return "body", WHITE

    T.loft(rings, paint, ends=("body", WHITE))


def car_fittings(T, half_len, axle, r=0.019):
    for x in (-axle, axle):
        for s in (-1, 1):
            T.wheel(x, r, s * 0.043, r, 0.014)
    for s in (-1, 1):
        T.box(half_len - 0.003, half_len + 0.001, 0.034, 0.044, s * 0.025 - 0.007, s * 0.025 + 0.007, 0xFFF2C8, "glow")
        T.box(-half_len - 0.001, -half_len + 0.003, 0.038, 0.048, s * 0.027 - 0.006, s * 0.027 + 0.006, 0xD9534F, "glow")
    T.box(half_len - 0.006, half_len + 0.002, 0.018, 0.028, -0.032, 0.032, DARK)
    T.box(-half_len - 0.002, -half_len + 0.006, 0.018, 0.028, -0.032, 0.032, DARK)


def car0(T):
    car_shell(T,
              [(-0.098, 0.037, 0.022, 0.05), (-0.083, 0.048, 0.015, 0.058), (-0.03, 0.05, 0.013, 0.058), (0.048, 0.05, 0.013, 0.054),
               (0.084, 0.047, 0.015, 0.049), (0.098, 0.035, 0.022, 0.04)],
              [(-0.072, 0.043, 0.055, 0.061), (-0.046, 0.044, 0.055, 0.09), (-0.008, 0.044, 0.055, 0.096), (0.024, 0.043, 0.053, 0.089),
               (0.054, 0.042, 0.052, 0.057)])
    car_fittings(T, 0.098, 0.06)


def car1(T):
    car_shell(T,
              [(-0.108, 0.041, 0.022, 0.054), (-0.096, 0.049, 0.015, 0.058), (-0.03, 0.05, 0.013, 0.056), (0.05, 0.05, 0.013, 0.056),
               (0.097, 0.048, 0.015, 0.05), (0.108, 0.04, 0.022, 0.044)],
              [(-0.082, 0.043, 0.055, 0.059), (-0.062, 0.044, 0.055, 0.088), (-0.02, 0.044, 0.055, 0.091), (0.022, 0.043, 0.055, 0.088),
               (0.052, 0.042, 0.053, 0.059)])
    car_fittings(T, 0.108, 0.066)
    T.box(-0.038, -0.004, 0.09, 0.108, -0.026, 0.026, WARN, bevel=0.004)
    T.box(-0.032, -0.01, 0.095, 0.103, -0.027, 0.027, WARM, "glow")
    for s in (-1, 1):
        for k in range(8):
            T.box(-0.056 + k * 0.014, -0.049 + k * 0.014, 0.034 + (k % 2) * 0.007, 0.041 + (k % 2) * 0.007, s * 0.0505 - 0.0015, s * 0.0505 + 0.0015, DARK)


def truck0(T):
    T.box(-0.14, 0.138, 0.028, 0.044, -0.032, 0.032, DARK)
    for x in (-0.092, -0.05, 0.1):
        for s in (-1, 1):
            T.wheel(x, 0.02, s * 0.043, 0.02, 0.016)
    # load box with ribs and rear doors
    T.box(-0.15, 0.052, 0.044, 0.148, -0.05, 0.05, WHITE, "body", bevel=0.008)
    for s in (-1, 1):
        for x in (-0.11, -0.05, 0.01):
            T.box(x - 0.004, x + 0.004, 0.052, 0.14, s * 0.0505 - 0.0015, s * 0.0505 + 0.0015, 0xC9CED3)
        T.box(-0.151, -0.147, 0.056, 0.136, s * 0.022 - 0.002, s * 0.022 + 0.002, GRAPH)
    T.box(-0.152, 0.054, 0.044, 0.052, -0.051, 0.051, STEEL)
    # cab
    half = [(0.9, 0), (1.0, 0.12), (1.0, 0.55), (0.9, 0.95), (0, 1.0)]
    st = [(0.064, 0.048, 0.03, 0.128), (0.11, 0.049, 0.03, 0.13), (0.13, 0.048, 0.03, 0.104), (0.149, 0.043, 0.032, 0.078)]
    T.loft([section(x, w, y0, y1, half) for x, w, y0, y1 in st], lambda i, k: ("body", WHITE))
    T["win"].add([(0.1112, 0.1292, 0.039), (0.1112, 0.1292, -0.039), (0.1295, 0.1055, -0.038), (0.1295, 0.1055, 0.038)], [(3, 2, 1, 0)], **vmat(GLASS_D))
    for s in (-1, 1):
        T.box(0.072, 0.108, 0.088, 0.114, s * 0.0492 - 0.002, s * 0.0492 + 0.002, GLASS_D, "win")
        T.box(0.147, 0.152, 0.046, 0.056, s * 0.026 - 0.008, s * 0.026 + 0.008, 0xFFF2C8, "glow")
        T.box(-0.153, -0.15, 0.048, 0.058, s * 0.038 - 0.006, s * 0.038 + 0.006, 0xD9534F, "glow")
    T.box(0.144, 0.153, 0.028, 0.042, -0.042, 0.042, DARK)


# ---------------------------------------------------------------- catalogue

def maps(color, light, normal, ground=False):
    return dict(color_size=color, light_size=light, normal_size=normal, shadow=False, ground=ground)


TEXTURED = {
    "bridge3": (bridge3, maps(384, 256, 256)),
    "bridge4": (bridge4, maps(384, 256, 256)),
    "bridge5": (bridge5, maps(512, 256, 256)),
    "pier0": (pier0, maps(256, 192, 128)),
    "roadstub0": (roadstub0, maps(384, 192, 192)),
    "roadhub0": (roadhub0, maps(256, 128, 128)),
    "railstub0": (railstub0, maps(384, 192, 256)),
    "railhub0": (railhub0, maps(256, 128, 128)),
    "maglevtrack0": (maglevtrack0, maps(256, 192, 128)),
    "maglevpylon0": (maglevpylon0, maps(256, 192, 128)),
    "maglevstop0": (maglevstop0, maps(384, 256, 256)),
    "hotground0": (hotground0, maps(512, 256, 256, ground=True)),
}
VEHICLES = {f.__name__: f for f in (maglevnose0, maglevcar0, train0, traincar0, trainwagon0, car0, car1, truck0)}


def build(name, out):
    if name in VEHICLES:
        T = Vehicle()
        VEHICLES[name](T)
        return plain(f"{out}/{name}.glb", T.meshes)
    fn, opts = TEXTURED[name]
    K = Mesh(seed=sum(map(ord, name)))
    fn(K)
    return finish(K, out, name, **opts)


if __name__ == "__main__":
    out = sys.argv[1]
    Path(out).mkdir(parents=True, exist_ok=True)
    for name in sys.argv[2:] or [*TEXTURED, *VEHICLES]:
        t = time.time()
        print(f"BUILT {name}: {build(name, out)} tris, {time.time() - t:.0f}s", flush=True)
