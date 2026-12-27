"""Trees, mountains, rocks, bridges, boats, people, grass, flowers and clouds.
Usage: python nature.py out_dir [name ...]"""
import math
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import bake as B  # first: importing bpy makes mathutils available
from mathutils import Matrix, Vector as V, noise

from build import finish
from kit import Mesh, icosphere, trs
from parts import LEAF_D, WOOD_D, lin, mat, shade


# ---------------------------------------------------------------- textured (baked)

def pine(K: Mesh, v):
    bark = mat(0x6F4A2E, "bark")
    K.cyl(0.03, 0.062, 0.3, 0, 0, 0, bark, seg=9, bevel=False, bucket="leaf")
    greens = [(0x3B8443, 0x52A65B), (0x357A45, 0x4C9A58), (0x46904A, 0x62B05E)][v]
    tiers = [5, 6, 4][v]
    top = [0.92, 0.98, 0.84][v]
    for i in range(tiers):
        t = i / (tiers - 1)
        r = 0.34 - t * 0.2
        y = 0.16 + t * (top - 0.4)
        h = 0.3 - t * 0.08
        col = greens[1] if i % 2 else greens[0]
        # a skirt of drooping boughs
        n = max(7, round(r * 36))
        turn = K.rng.random() * math.tau
        apex = V((0, y + h, 0))
        for k in range(n):
            a = turn + k / n * math.tau
            da = math.pi / n * 1.35
            rr = r * (0.9 + 0.22 * K.rng.random())
            droop = y - 0.02 * K.rng.random()
            tip = V((math.sin(a) * rr, droop, math.cos(a) * rr))
            left = V((math.sin(a - da) * rr * 0.7, droop + 0.05, math.cos(a - da) * rr * 0.7))
            right = V((math.sin(a + da) * rr * 0.7, droop + 0.05, math.cos(a + da) * rr * 0.7))
            mid = V((math.sin(a) * rr * 0.58, y + h * 0.42, math.cos(a) * rr * 0.58))
            m = mat(shade(col, 0.9 + 0.2 * K.rng.random()), "foliage")
            K.add([apex, left, mid], [(0, 1, 2)], m, "leaf")
            K.add([apex, mid, right], [(0, 1, 2)], m, "leaf")
            K.add([mid, left, tip], [(0, 1, 2)], m, "leaf")
            K.add([mid, tip, right], [(0, 1, 2)], m, "leaf")
            K.add([tip, left, V((0, droop + 0.04, 0))], [(0, 1, 2)], mat(shade(col, 0.6), "foliage"), "leaf")
            K.add([right, tip, V((0, droop + 0.04, 0))], [(0, 1, 2)], mat(shade(col, 0.6), "foliage"), "leaf")
    K.lathe([(0.075, top - 0.2), (0.001, top)], 9, mat(greens[1], "foliage"), Matrix.Identity(4), bucket="leaf")


def broadleaf(K: Mesh, v):
    bark = mat(0x7A5132, "bark")
    K.cyl(0.033, 0.062, 0.34, 0, 0, 0, bark, seg=9, bevel=False, bucket="leaf")
    for a in (0.3, 2.4, 4.5):
        K.lathe([(0.02, 0), (0.008, 0.2)], 6, bark, trs(0, 0.2, 0) @ Matrix.Rotation(a, 4, "Y") @ Matrix.Rotation(0.8, 4, "Z"), bucket="leaf")
    col = [0x5EAB4C, 0x6DB646, 0x4E9A52][v]
    blobs = [
        [(0, 0.46, 0, 0.2), (0.14, 0.56, 0.03, 0.13), (-0.14, 0.5, -0.06, 0.13), (-0.02, 0.62, 0.06, 0.12), (0.05, 0.45, -0.14, 0.11), (-0.06, 0.43, 0.13, 0.11)],
        [(0, 0.44, 0, 0.19), (0.01, 0.6, 0.0, 0.16), (0.0, 0.73, 0.01, 0.1), (0.13, 0.46, 0.06, 0.11), (-0.13, 0.48, -0.04, 0.11)],
        [(0, 0.45, 0, 0.18), (0.17, 0.46, -0.04, 0.14), (-0.17, 0.45, 0.04, 0.14), (0.03, 0.55, 0.12, 0.13), (-0.04, 0.57, -0.11, 0.13)],
    ][v]
    for i, (x, y, z, r) in enumerate(blobs):
        c = shade(col, (1.0, 1.14, 0.9, 1.08, 0.95, 1.02)[i % 6])
        K.ball(r * 0.9, x, y, z, mat(c, "foliage"), sub=2 if i == 0 else 1, sy=0.92, jitter=0.36, bucket="leaf")
        K.leaves(r * 0.93, x, y, z, mat(shade(c, 1.15), "foliage"), int(r * 220), 0.045, sy=0.92)


def mountain(K: Mesh, v):
    """A rocky peak: radius 0.8, height 1.4, snow above two thirds."""
    peaks = [
        [(0, 0, 0.8, 1.4), (0.42, 0.18, 0.4, 0.72), (-0.36, -0.3, 0.36, 0.6)],
        [(0.05, -0.05, 0.78, 1.4), (-0.34, 0.24, 0.46, 0.98), (0.3, 0.36, 0.3, 0.5)],
        [(-0.04, 0.04, 0.8, 1.4), (0.36, -0.24, 0.44, 0.9), (-0.45, 0.2, 0.3, 0.45), (0.1, 0.45, 0.3, 0.42)],
    ][v]
    seg, rings = 30, 16
    for p, (cx, cz, rad, h) in enumerate(peaks):
        off = V((v * 7.1 + p * 3.3, p * 1.7, v * 2.9))
        vs = []
        for j in range(rings):
            t = j / rings
            for i in range(seg):
                a = i / seg * math.tau
                d = V((math.cos(a), t * 2.2, math.sin(a)))
                ridge = 1 - abs(noise.noise(d * 1.6 + off))
                fine = noise.noise(d * 5.0 + off)
                r = rad * (1 - t) ** 1.08 * (0.62 + 0.55 * ridge ** 2 + 0.16 * fine)
                y = t * h + noise.noise(d * 3.3 - off) * 0.07 * h * min(1, t * 4)
                vs.append((cx + math.cos(a) * r, max(0, y), cz + math.sin(a) * r))
        vs.append((cx, h, cz))
        faces = []
        for j in range(rings - 1):
            for i in range(seg):
                k = (i + 1) % seg
                a0, b0 = j * seg + i, j * seg + k
                a1, b1 = a0 + seg, b0 + seg
                faces += [(a0, a1, b0), (b0, a1, b1)]
        for i in range(seg):
            faces.append(((rings - 1) * seg + i, rings * seg, (rings - 1) * seg + (i + 1) % seg))
        for f in faces:
            pts = [V(vs[i]) for i in f]
            c = sum(pts, V()) / 3
            line = 0.92 + noise.noise(c * 7) * 0.2
            steep = (pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized().y
            if c.y > line or (c.y > line - 0.2 and steep > 0.62):
                m = ("cloth", 0xF4F8FC)
            elif c.y < 0.14 + noise.noise(c * 5) * 0.1 and steep > 0.45:
                m = ("grass", 0x6FA04A)
            else:
                m = ("rock", 0x8F8579 if noise.noise(c * 3 + off) > -0.05 else 0x7A7264)
            K.add(pts, [(0, 1, 2)], m, "lit")
    for _ in range(22):
        a, d = K.rng.random() * math.tau, 0.55 + 0.25 * K.rng.random()
        r = 0.03 + 0.05 * K.rng.random()
        K.ball(r, math.cos(a) * d, r * 0.4, math.sin(a) * d, ("rock", 0x8F8579), sub=1, sy=0.75, jitter=0.6, smooth=False)


def rock(K: Mesh, v):
    """Pond rim stone, unit radius 0.1."""
    K.ball(0.1, 0, 0.02, 0, ("rock", 0xB7AA92), sub=2, sy=0.55, jitter=0.6, smooth=False, scale=(1.2, 1, 0.9))


def bridge(K: Mesh, v):
    """One deck section 0.8 long along x, deck top at y = 0. 0 timber, 1 stone, 2 steel."""
    plank, frame, post, pile = [(0xB98A56, 0x7D5A38, 0x8E6A42, 0x5F4630), (0xBDB7AA, 0x8D887D, 0xA39E92, 0x77736A),
                                (0x7F8C96, 0x56626B, 0x94A2AD, 0x48535B)][v]
    kind = ["wood", "stone", "metal"][v]
    seg, h = 0.8, 0.4
    n = [9, 5, 2][v]
    for i in range(n):
        w = seg / n
        K.b(w - (0.008 if v < 2 else 0.003), 0.06, 0.56, -h + (i + 0.5) * w, -0.032, 0, mat(shade(plank, 0.9 + 0.2 * K.rng.random()), kind))
    for sz in (-1, 1):
        K.b(seg, 0.06, 0.07, 0, -0.09, 0.2 * sz, mat(frame, kind))
        K.b(seg, 0.04, 0.045, 0, 0.26, 0.3 * sz, mat(frame, kind))
        for sx in (-1, 0, 1):
            K.b(0.055, 0.3, 0.055, h * sx * 0.98, 0.12, 0.3 * sz, mat(post, kind))
            if sx:
                K.lathe([(0.042, 0), (0.001, 0.035)], 4, mat(frame, kind), trs(h * sx * 0.98, 0.29, 0.3 * sz), smooth=False, phase=math.pi / 4)
        if v == 1:
            for i in range(8):
                a0, a1 = i / 8 * math.pi, (i + 1) / 8 * math.pi
                p0, p1 = V((-math.cos(a0) * h, -0.45 + math.sin(a0) * 0.32, 0)), V((-math.cos(a1) * h, -0.45 + math.sin(a1) * 0.32, 0))
                d, c = p1 - p0, (p0 + p1) / 2
                K.b(d.length + 0.01, 0.08, 0.09, c.x, c.y, 0.22 * sz, mat(shade(pile, 1.0 + 0.2 * (i % 2)), "stone"), rot=(0, 0, math.atan2(d.y, d.x)))
            K.b(0.1, 0.9, 0.12, -h, -0.52, 0.22 * sz, mat(pile, "stone"))
        else:
            K.cyl(0.04, 0.048, 0.9, -h, -0.97, 0.22 * sz, mat(pile, "bark" if v == 0 else "metal"), seg=9)
            K.b(0.74, 0.03, 0.03, 0, -0.27, 0.22 * sz, mat(pile, kind), rot=(0, 0, 0.32))


def hull(K: Mesh, stations, color, deck):
    """Plank hull lofted from (x, half beam, keel y, gunwale y) cross sections."""
    rows = []
    for x, b, y0, y1 in stations:
        rows.append([(x, y1, -b), (x, (y0 + y1) / 2, -b * 0.82), (x, y0, -b * 0.3), (x, y0, b * 0.3), (x, (y0 + y1) / 2, b * 0.82), (x, y1, b)])
    for a, b2 in zip(rows, rows[1:]):
        for i in range(5):
            K.add([a[i], b2[i], b2[i + 1], a[i + 1]], [(0, 1, 2, 3)], mat(shade(color, 1.0 if i % 2 else 0.86), "wood"))
        K.add([a[0], a[5], b2[5], b2[0]], [(0, 1, 2, 3)], mat(deck, "wood"))
        for j in (0, 5):
            p0, p1 = V(a[j]), V(b2[j])
            d = p1 - p0
            K.box(d.length + 0.008, 0.022, 0.026, mat(WOOD_D), Matrix.Translation((p0 + p1) / 2) @ V((1, 0, 0)).rotation_difference(d).to_matrix().to_4x4())
    K.add(rows[0], [(0, 1, 2, 3, 4, 5)], mat(color, "wood"))


def tradeboat(K: Mesh, v):
    hull(K, [(-0.36, 0.11, 0.0, 0.14), (-0.2, 0.17, -0.04, 0.11), (0.14, 0.17, -0.04, 0.11), (0.34, 0.1, -0.01, 0.13), (0.52, 0.004, 0.06, 0.17)],
         0x8A5A36, 0xC9A06A)
    K.cyl(0.014, 0.02, 0.66, 0.02, 0.1, 0, mat(0x6B4A2C, "wood"), seg=8)
    K.b(0.4, 0.014, 0.014, 0.2, 0.14, 0, mat(0x6B4A2C, "wood"))
    cloth = mat(0xF4ECD8, "cloth")
    for i in range(6):
        t0, t1 = i / 6, (i + 1) / 6
        def pt(t, u):
            x = 0.04 + u * 0.38 * (1 - t)
            return (x, 0.15 + t * 0.58, math.sin(u * math.pi) * (1 - t * 0.6) * 0.07)
        for j in range(4):
            u0, u1 = j / 4, (j + 1) / 4
            q = [pt(t0, u0), pt(t0, u1), pt(t1, u1), pt(t1, u0)]
            K.add(q, [(0, 1, 2, 3)], cloth)
            K.add(q, [(3, 2, 1, 0)], cloth)
    for x, z, s in ((-0.2, 0.05, 0.09), (-0.19, -0.07, 0.075)):
        K.b(s, s, s, x, 0.11 + s / 2, z, mat(0xC29A62, "wood"))
    K.b(0.08, 0.02, 0.012, 0.07, 0.75, 0, mat(0xD9534F, "cloth"))


def sailboat(K: Mesh, v):
    hull(K, [(-0.5, 0.15, 0.04, 0.2), (-0.25, 0.21, -0.02, 0.17), (0.15, 0.21, -0.02, 0.17), (0.45, 0.13, 0.01, 0.19), (0.7, 0.004, 0.1, 0.24)],
         0x9A5F36, 0xC9A06A)
    K.cyl(0.016, 0.026, 1.15, 0.08, 0.14, 0, mat(0x8E6A42, "wood"), seg=8)
    K.b(0.66, 0.018, 0.018, -0.24, 0.33, 0, mat(0x8E6A42, "wood"), rot=(0, 0.13, 0))
    K.b(0.22, 0.1, 0.2, -0.24, 0.22, 0, mat(0xF6EAD2, "plaster"))
    K.b(0.26, 0.025, 0.24, -0.24, 0.285, 0, mat(0xC9553A, "tile"))


# ---------------------------------------------------------------- vertex colours only

def plain(path, meshes):
    """meshes: {node name: Mesh}. No textures, no bake."""
    out = {}
    for name, K in meshes.items():
        K._normals = B.vertex_normals(K.verts, K.faces, [a[2] for a in K.attr])
        out[name] = B.pack_mesh(K, range(len(K.faces)))
    B.write_glb(path, out)
    return sum(len(m["index"]) // 3 for m in out.values())


def vmat(color):
    return dict(mat=("paint", color), color=color)


def villager(out, name):
    """Body and head are instanced with a per-person shirt / skin tint, so the main colour is white."""
    body, head = Mesh(), Mesh()
    body.lathe([(0.047, 0.018), (0.04, 0.045), (0.027, 0.08), (0.03, 0.1), (0.016, 0.115)], 10, m=Matrix.Identity(4), **vmat(0xFFFFFF))
    body.lathe([(0.0425, 0.044), (0.033, 0.058)], 10, m=Matrix.Identity(4), cap_top=False, **vmat(0x6A5444))
    for sx in (-1, 1):
        body.lathe([(0.011, 0), (0.008, 0.052)], 7, m=trs(sx * 0.037, 0.052, 0, (0, 0, sx * 0.35)), **vmat(0xDDDDDD))
        body.ball(0.0085, sx * 0.047, 0.047, 0, sub=1, **vmat(0xF2C9A0))
        body.lathe([(0.011, 0), (0.01, 0.022)], 7, m=trs(sx * 0.017, 0, 0), **vmat(0x55463C))
        body.b(0.017, 0.012, 0.028, sx * 0.017, 0.006, 0.006, **vmat(0x3A2E28))
    head.ball(0.031, 0, 0, 0, sub=2, **vmat(0xFFFFFF))
    head.ball(0.033, 0, 0.007, -0.006, sub=2, sy=0.92, **vmat(0x6B4330))
    for sx in (-1, 1):
        head.ball(0.0042, sx * 0.011, 0.0, 0.0298, sub=1, **vmat(0x2A2020))
    head.ball(0.005, 0, -0.007, 0.031, sub=1, **vmat(0xF0C0A0))
    return plain(f"{out}/{name}.glb", {"body": body, "head": head})


def tuft(out, name):
    K = Mesh(3)
    for i in range(11):
        a = i * 2.39996
        d = 0.008 + 0.03 * K.rng.random()
        h = 0.07 + 0.075 * K.rng.random()
        lean = 0.3 + 0.35 * K.rng.random()
        base = V((math.cos(a) * d, 0, math.sin(a) * d))
        out_ = V((math.cos(a), 0, math.sin(a)))
        side = V((-math.sin(a), 0, math.cos(a))) * 0.009
        mid = base + out_ * lean * h * 0.35 + V((0, h * 0.65, 0))
        tip = base + out_ * lean * h + V((0, h, 0))
        for pts, col in (([base - side, base + side, mid + side * 0.6, mid - side * 0.6], 0x4E9A3A), ([mid - side * 0.6, mid + side * 0.6, tip], 0x7CC455)):
            K.add(pts, [tuple(range(len(pts)))], ("paint", col), color=col)
            K.add(pts, [tuple(range(len(pts)))[::-1]], ("paint", col), color=col)
    return plain(f"{out}/{name}.glb", {"tuft": K})


def flower(out, name):
    stem, head = Mesh(), Mesh()
    stem.lathe([(0.006, 0), (0.004, 0.1)], 5, m=Matrix.Identity(4), **vmat(0x4F9A44))
    for s in (-1, 1):
        q = [(0, 0.03, 0), (s * 0.02, 0.05, 0.008), (s * 0.036, 0.047, 0), (s * 0.02, 0.043, -0.008)]
        stem.add(q, [(0, 1, 2, 3)], ("paint", 0x63B04A), color=0x63B04A)
        stem.add(q, [(3, 2, 1, 0)], ("paint", 0x63B04A), color=0x63B04A)
    for i in range(6):
        a = i / 6 * math.tau
        c, s = math.cos(a), math.sin(a)
        def p(r, w, y):
            return (c * r - s * w, y, s * r + c * w)
        q = [p(0.006, 0, 0.104), p(0.028, -0.013, 0.114), p(0.045, 0, 0.116), p(0.028, 0.013, 0.114)]
        head.add(q, [(3, 2, 1, 0)], ("paint", 0xFFFFFF), color=0xFFFFFF)
        head.add(q, [(0, 1, 2, 3)], ("paint", 0xDDDDDD), color=0xDDDDDD)
    head.ball(0.014, 0, 0.11, 0, sub=1, sy=0.6, **vmat(0xFFE27A))
    return plain(f"{out}/{name}.glb", {"stem": stem, "head": head})


def _cloud_sdf(x, y, z, body, bumps, blend_body, blend_bump, base_y, base_k, noise_amp, seed):
    import numpy as np

    def smin(a, b, k):
        h = np.maximum(k - np.abs(a - b), 0.0) / k
        return np.minimum(a, b) - h * h * k * 0.25

    def vnoise(nx, ny, nz, s):
        ix, iy, iz = np.floor(nx).astype(np.int64), np.floor(ny).astype(np.int64), np.floor(nz).astype(np.int64)
        fx, fy, fz = nx - ix, ny - iy, nz - iz
        ux, uy, uz = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy), fz * fz * (3 - 2 * fz)
        def h(a, b, c):
            n = (a * 374761393 + b * 668265263 + c * 2147483647 + s * 1442695041) & 0xFFFFFFFF
            n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
            return ((n ^ (n >> 16)) & 0xFFFFFF).astype(np.float64) / 0xFFFFFF * 2 - 1
        c00 = h(ix, iy, iz) * (1 - ux) + h(ix + 1, iy, iz) * ux
        c10 = h(ix, iy + 1, iz) * (1 - ux) + h(ix + 1, iy + 1, iz) * ux
        c01 = h(ix, iy, iz + 1) * (1 - ux) + h(ix + 1, iy, iz + 1) * ux
        c11 = h(ix, iy + 1, iz + 1) * (1 - ux) + h(ix + 1, iy + 1, iz + 1) * ux
        return (c00 * (1 - uy) + c10 * uy) * (1 - uz) + (c01 * (1 - uy) + c11 * uy) * uz

    d = np.full_like(x, 1e6, dtype=np.float64)
    for px, py, pz, pr in body:
        d = smin(d, np.sqrt((x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2) - pr, blend_body)
    if bumps:
        db = np.full_like(x, 1e6, dtype=np.float64)
        for px, py, pz, pr in bumps:
            db = smin(db, np.sqrt((x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2) - pr, 0.14)
        d = smin(d, db, blend_bump)
    n1 = vnoise(x * 1.15 + 3.1, y * 1.15 + 1.7, z * 1.15 - 2.3, seed)
    if noise_amp:
        d = d - n1 * noise_amp
    base = -(y - (base_y + n1 * 0.012))
    return -smin(-d, -base, base_k)


def cloud(out, name, v):
    """Smooth cumulus cloud from two-level metaball SDF + marching cubes: 0 long bank, 1 tall pile, 2 small plump."""
    import random
    import numpy as np
    from skimage.measure import marching_cubes

    # (level-1 big spheres, blend_body, blend_bump, base_y, base_k, target bumps, seed)
    specs = [
        # 0: long low bank with 4 readable domes and steep rounded ends
        (
            [(-2.48, 0.08, 0.06, 0.78), (-1.40, 0.22, -0.16, 0.98), (-0.18, 0.28, 0.14, 1.18), (1.06, 0.22, -0.14, 0.98),
             (2.18, 0.12, 0.08, 0.84), (-0.78, 0.12, 0.44, 0.72), (0.38, 0.12, -0.44, 0.76)],
            0.18, 0.14, -0.38, 0.18, 30, 11,
        ),
        # 1: tall pile with broad double-dome crown (not a cone)
        (
            [(-1.82, 0.30, 0.08, 0.90), (-0.88, 0.68, -0.12, 1.08), (0.28, 0.90, 0.06, 1.24), (1.22, 0.56, -0.14, 1.00),
             (1.90, 0.30, 0.08, 0.90), (-0.14, 0.38, 0.46, 0.90), (-0.08, 0.44, -0.46, 0.92)],
            0.18, 0.14, -0.46, 0.18, 30, 29,
        ),
        # 2: small plump cloud with three rounded domes
        (
            [(-1.08, 0.24, 0.08, 0.84), (0.14, 0.36, -0.06, 1.14), (1.18, 0.20, 0.10, 0.80),
             (-0.22, 0.18, -0.40, 0.78), (0.04, 0.16, 0.40, 0.76)],
            0.17, 0.14, -0.40, 0.18, 25, 47,
        ),
    ]
    body, blend_body, blend_bump, base_y, base_k, target_bumps, seed = specs[v]
    rng = random.Random(seed)
    # Seeded Fibonacci points on the exposed upper/outer skin of each big sphere, sunk ~half way in.
    cands = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i, (bx, by, bz, br) in enumerate(body):
        n_pts = 26
        rot = rng.random() * math.tau
        for k in range(n_pts):
            yy = 1.0 - (k + 0.5) / n_pts * 0.95  # upper hemisphere / high shoulder only (keeps base crisp)
            if yy < 0.08:
                continue
            rr = math.sqrt(max(0.0, 1.0 - yy * yy))
            ang = k * golden + rot
            nx, ny, nz = math.cos(ang) * rr, yy, math.sin(ang) * rr
            sx, sy, sz = bx + nx * br, by + ny * br, bz + nz * br
            if sy < base_y + 0.42:
                continue
            # Keep only exposed outer skin (not buried inside another big sphere)
            inside = min(math.sqrt((sx - ox) ** 2 + (sy - oy) ** 2 + (sz - oz) ** 2) - obr for j, (ox, oy, oz, obr) in enumerate(body) if j != i)
            if inside < -0.04:
                continue
            r = br * rng.uniform(0.36, 0.45)
            sink = br - r * 0.56  # sunk slightly deeper so puffs read as soft billowing arcs
            cands.append((bx + nx * sink, by + ny * sink, bz + nz * sink, r))
    rng.shuffle(cands)
    bumps = []
    for px, py, pz, pr in cands:
        if len(bumps) >= target_bumps:
            break
        if all(math.sqrt((px - ex) ** 2 + (py - ey) ** 2 + (pz - ez) ** 2) >= 0.80 * (pr + er) for ex, ey, ez, er in bumps):
            bumps.append((px, py, pz, pr))

    noise_amp, step, pad = 0.004, 0.10, 0.45
    all_p = body + bumps
    x0 = min(p[0] - p[3] for p in all_p) - pad
    x1 = max(p[0] + p[3] for p in all_p) + pad
    y0 = base_y - pad
    y1 = max(p[1] + p[3] for p in all_p) + pad
    z0 = min(p[2] - p[3] for p in all_p) - pad
    z1 = max(p[2] + p[3] for p in all_p) + pad
    X, Y, Z = np.meshgrid(np.arange(x0, x1 + step, step), np.arange(y0, y1 + step, step), np.arange(z0, z1 + step, step), indexing="ij")
    args = (body, bumps, blend_body, blend_bump, base_y, base_k, noise_amp, seed)
    field = _cloud_sdf(X, Y, Z, *args)
    verts, faces, _, _ = marching_cubes(field, level=0.0, spacing=(step, step, step))
    verts = verts + np.array([x0, y0, z0])

    # two Taubin passes remove grid ripple without shrinking the puffs
    def smooth(vs, fs, passes=2):
        adj = [set() for _ in range(len(vs))]
        for a, b, c in fs:
            adj[a].update((b, c)); adj[b].update((a, c)); adj[c].update((a, b))
        nbrs = [np.fromiter(s, dtype=np.int32) for s in adj]
        for _ in range(passes):
            for w in (0.38, -0.40):
                nv = vs.copy()
                for i, nb in enumerate(nbrs):
                    if len(nb):
                        nv[i] = vs[i] + w * (vs[nb].mean(axis=0) - vs[i])
                vs = nv
        return vs

    verts = smooth(verts, faces, 2)

    # Decimate by vertex clustering only when above 9000 triangles
    if len(faces) > 9000:
        origin = verts.min(axis=0)
        def cluster(cell):
            keys = np.floor((verts - origin) / cell).astype(np.int64)
            _, inv, counts = np.unique(keys, axis=0, return_inverse=True, return_counts=True)
            nv = np.zeros((len(counts), 3), dtype=np.float64)
            np.add.at(nv, inv, verts)
            nv /= counts[:, None]
            nf = inv[faces]
            keep = (nf[:, 0] != nf[:, 1]) & (nf[:, 1] != nf[:, 2]) & (nf[:, 2] != nf[:, 0])
            return nv, nf[keep]
        lo, hi = step * 1.02, step * 3.0
        best = None
        for _ in range(14):
            mid = 0.5 * (lo + hi)
            nv, nf = cluster(mid)
            if len(nf) <= 9000:
                best = (nv, nf)
                hi = mid
            else:
                lo = mid
        verts, faces = best if best is not None else cluster(hi)
        # Snap decimated vertices back onto the SDF surface
        for _ in range(2):
            px, py, pz = verts[:, 0], verts[:, 1], verts[:, 2]
            d0 = _cloud_sdf(px, py, pz, *args)
            eps = 0.025
            g = np.stack([
                _cloud_sdf(px + eps, py, pz, *args) - _cloud_sdf(px - eps, py, pz, *args),
                _cloud_sdf(px, py + eps, pz, *args) - _cloud_sdf(px, py - eps, pz, *args),
                _cloud_sdf(px, py, pz + eps, *args) - _cloud_sdf(px, py, pz - eps, *args),
            ], axis=1)
            g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
            verts -= g * d0[:, None]

    eps = 0.03
    px, py, pz = verts[:, 0], verts[:, 1], verts[:, 2]
    normals = np.stack([
        _cloud_sdf(px + eps, py, pz, *args) - _cloud_sdf(px - eps, py, pz, *args),
        _cloud_sdf(px, py + eps, pz, *args) - _cloud_sdf(px, py - eps, pz, *args),
        _cloud_sdf(px, py, pz + eps, *args) - _cloud_sdf(px, py, pz - eps, *args),
    ], axis=1)
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    # Keep triangle winding outward after any clustering
    fn = np.cross(verts[faces[:, 1]] - verts[faces[:, 0]], verts[faces[:, 2]] - verts[faces[:, 0]])
    flip = (fn * normals[faces].mean(axis=1)).sum(axis=1) < 0
    if flip.any():
        faces = faces.copy()
        faces[flip] = faces[flip][:, [0, 2, 1]]

    # Subtle SDF ambient occlusion along the normal to softly shade broad dome valleys
    ao = np.ones(len(verts), dtype=np.float64)
    for dist, weight in ((0.28, 0.34), (0.56, 0.28)):
        da = _cloud_sdf(px + normals[:, 0] * dist, py + normals[:, 1] * dist, pz + normals[:, 2] * dist, *args)
        ao -= weight * np.clip((dist - da) / dist, 0.0, 1.0)
    ao = np.clip(ao, 0.55, 1.0)

    verts[:, 0] -= 0.5 * (verts[:, 0].min() + verts[:, 0].max())
    verts[:, 2] -= 0.5 * (verts[:, 2].min() + verts[:, 2].max())
    ymin, ymax = verts[:, 1].min(), verts[:, 1].max()
    ht = np.clip((verts[:, 1] - ymin) / max(ymax - ymin, 1e-5) / 0.55, 0.0, 1.0)
    up = np.clip((normals[:, 1] + 0.65) / 1.35, 0.0, 1.0)
    t = np.clip(ht * 0.55 + up * 0.45, 0.0, 1.0)
    t = t * t * (3.0 - 2.0 * t)
    low, high = np.array([0.82, 0.87, 0.95]), np.array([1.0, 1.0, 1.0])
    ao_tint = np.array([0.78, 0.84, 0.94])
    colors = (low + (high - low) * t[:, None]) * (ao_tint + (1.0 - ao_tint) * ao[:, None])
    mesh = {"position": verts.astype(np.float32), "normal": normals.astype(np.float32), "color": colors.astype(np.float32), "index": faces.reshape(-1)}
    B.write_glb(f"{out}/{name}.glb", {"cloud": mesh})
    return len(mesh["index"]) // 3


# ---------------------------------------------------------------- catalogue

TEXTURED = {
    **{f"pine{v}": (pine, v, dict(color_size=512, light_size=256, normal_size=256)) for v in range(3)},
    **{f"tree{v}": (broadleaf, v, dict(color_size=512, light_size=256, normal_size=256)) for v in range(3)},
    **{f"mountain{v}": (mountain, v, dict(color_size=1024, light_size=384, normal_size=512, shadow=False)) for v in range(3)},
    "rock0": (rock, 0, dict(color_size=128, light_size=96, normal_size=128, shadow=False)),
    **{f"bridge{v}": (bridge, v, dict(color_size=384, light_size=256, normal_size=256, shadow=False, ground=False)) for v in range(3)},
    "tradeboat0": (tradeboat, 0, dict(color_size=384, light_size=256, normal_size=256, shadow=False, ground=False)),
    "sailboat0": (sailboat, 0, dict(color_size=384, light_size=256, normal_size=256, shadow=False, ground=False)),
}

PLAIN = {"villager0": villager, "tuft0": tuft, "flower0": flower, **{f"cloud{v}": (lambda o, n, v=v: cloud(o, n, v)) for v in range(3)}}

if __name__ == "__main__":
    out = sys.argv[1]
    Path(out).mkdir(parents=True, exist_ok=True)
    for name in sys.argv[2:] or [*TEXTURED, *PLAIN]:
        t = time.time()
        if name in TEXTURED:
            fn, v, opts = TEXTURED[name]
            K = Mesh(seed=sum(map(ord, name)))
            fn(K, v)
            tris = finish(K, out, name, **opts)
        else:
            tris = PLAIN[name](out, name)
        print(f"BUILT {name}: {tris} tris, {time.time() - t:.0f}s", flush=True)
