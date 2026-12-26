"""The Nuclear Age part types (ops 'n_*', see the Builder methods at the end of record.ts)."""
import math

from mathutils import Matrix, Vector as V

from kit import Mesh, trs

WARM, COOL, DIM = 0xFFE0A0, 0xA9D6EA, 0x6F93AD


def shade(color, f):
    return sum(max(0, min(255, int(((color >> s) & 255) * f))) << s for s in (16, 8, 0))


def _mat(p):
    return (p["kind"], p["color"])


def _color_kw(p):
    """Vertex colour is only kept for the untextured buckets."""
    bucket = p.get("bucket", "lit")
    return dict(bucket=bucket) if bucket in ("lit", "leaf") else dict(bucket=bucket, color=p["color"])


def quad(K: Mesh, pts, color, bucket="win"):
    """An unbaked pane: it lies just proud of a wall and must not shade it (kind 'pane')."""
    K.add(pts, [(0, 1, 2, 3)], ("pane", color), bucket, False, color)


def pane(K: Mesh, x, y, z, w, h, color, bucket="win"):
    """Quad facing +z, bottom centre at x, y."""
    quad(K, [(x - w / 2, y, z), (x + w / 2, y, z), (x + w / 2, y + h, z), (x - w / 2, y + h, z)], color, bucket)


def pick(K: Mesh, color):
    if color is not None:
        return color
    r = K.rng.random()
    return WARM if r < 0.58 else (COOL if r < 0.8 else DIM)


def block(K: Mesh, p):
    w, h, d = p["w"], p["h"], p["d"]
    M = trs(p["x"], p["y"] + h / 2, p["z"], p["rot"])
    bevel = p["bevel"] if min(w, h, d) > 0.06 else 0  # a chamfer costs four times the vertices
    K.box(w, h, d, _mat(p), M, bevel=bevel, **_color_kw(p))


def prism(K: Mesh, p):
    """Extruded polygon [[x, z], ...]; the top is scaled by `taper` about the centre of the points."""
    pts = p["pts"]
    area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))
    if area > 0:  # walls must face outwards
        pts = pts[::-1]
    cx = sum(q[0] for q in pts) / len(pts)
    cz = sum(q[1] for q in pts) / len(pts)
    y0, y1, t = p["y"], p["y"] + p["h"], p["taper"]
    n = len(pts)
    low = [(x, y0, z) for x, z in pts]
    top = [(cx + (x - cx) * t, y1, cz + (z - cz) * t) for x, z in pts]
    K.push(trs(p["x"], 0, p["z"], (0, p["ry"], 0)))
    m, kw = _mat(p), _color_kw(p)
    for i in range(n):
        j = (i + 1) % n
        K.add([low[i], low[j], top[j], top[i]], [(0, 1, 2, 3)], m, smooth=False, **kw)
    if p["cap"]:
        K.add(top, [tuple(range(n))], m, smooth=False, **kw)
    K.pop()


def wedge(K: Mesh, p):
    """Buttress: flush back at local z=0, depth d0 at the foot and d1 at the head."""
    w0, d0, w1, d1, h = p["w0"], p["d0"], p["w1"], p["d1"], p["h"]
    a, b = w0 / 2, w1 / 2
    vs = [(-a, 0, 0), (a, 0, 0), (a, 0, d0), (-a, 0, d0), (-b, h, 0), (b, h, 0), (b, h, d1), (-b, h, d1)]
    fs = [(3, 2, 6, 7), (2, 1, 5, 6), (0, 3, 7, 4), (7, 6, 5, 4), (1, 0, 4, 5)]
    K.push(trs(p["x"], p["y"], p["z"], (0, p["ry"], 0)))
    K.add(vs, fs, _mat(p), smooth=False, **_color_kw(p))
    K.pop()


def radius_at(prof, y):
    for (r0, y0), (r1, y1) in zip(prof, prof[1:]):
        if y0 <= y <= y1 and y1 > y0:
            return r0 + (r1 - r0) * (y - y0) / (y1 - y0)
    return prof[0][0] if y < prof[0][1] else prof[-1][0]


def spin(K: Mesh, p):
    """Lathe of [[r, y], ...], optionally squashed to an ellipse (sx, sz), with optional window rows on it."""
    prof = [(r, y) for r, y in p["prof"]]
    seg, phase, sx, sz = p["seg"], p["phase"], p["sx"], p["sz"]
    M = trs(p["x"], p["y"], p["z"], (0, p["ry"], 0)) @ Matrix.Diagonal((sx, 1, sz, 1))
    kw = _color_kw(p)
    bucket = kw.pop("bucket")
    if p["inside"]:  # seen from within: reverse every face
        for k in range(len(prof) - 1):
            (r0, y0), (r1, y1) = prof[k], prof[k + 1]
            for i in range(seg):
                a, b = phase + i / seg * math.tau, phase + (i + 1) / seg * math.tau
                q = [(math.sin(a) * r0, y0, math.cos(a) * r0), (math.sin(a) * r1, y1, math.cos(a) * r1),
                     (math.sin(b) * r1, y1, math.cos(b) * r1), (math.sin(b) * r0, y0, math.cos(b) * r0)]
                K.add(q, [(0, 1, 2, 3)], _mat(p), bucket, False, kw.get("color"), M)
    else:
        K.lathe(prof, seg, _mat(p), M, bucket=bucket, smooth=p["smooth"], cap_top=p["cap"], phase=phase, **kw)
    win = p.get("win")
    if not win:
        return
    wh, ww = win["h"], win["w"]
    y = win["y0"]
    while y <= win["y1"] + 1e-6:
        r0, r1 = radius_at(prof, y), radius_at(prof, y + wh)
        for i in range(0, seg, win.get("every", 1)):
            a = phase + (i + 0.5) / seg * math.tau
            half = math.pi / seg
            ends = []
            for r, yy in ((r0, y), (r1, y + wh)):
                p0 = V((math.sin(a - half) * r * sx, yy, math.cos(a - half) * r * sz))
                p1 = V((math.sin(a + half) * r * sx, yy, math.cos(a + half) * r * sz))
                mid, along = (p0 + p1) / 2, p1 - p0
                out = V((mid.x, 0, mid.z)).normalized() * 0.004
                per = win.get("per", 1)
                ends.append((mid, along, out, per))
            (m0, a0, o0, per), (m1, a1, o1, _) = ends
            for k in range(per):
                t = (k + 0.5) / per - 0.5
                f0 = min(1.0, ww / max(a0.length / per, 1e-4)) / per / 2
                f1 = min(1.0, ww / max(a1.length / per, 1e-4)) / per / 2
                col = pick(K, win.get("color"))
                K.push(trs(p["x"], p["y"], p["z"], (0, p["ry"], 0)))
                quad(K, [m0 + a0 * (t - f0) + o0, m0 + a0 * (t + f0) + o0,
                         m1 + a1 * (t + f1) + o1, m1 + a1 * (t - f1) + o1], col)
                K.pop()
        y += win["dy"]


def tube(K: Mesh, p):
    """A round rod along a polyline [[x, y, z], ...]."""
    pts = [V(q) for q in p["pts"]]
    r, seg = p["r"], p["seg"]
    m, kw = _mat(p), _color_kw(p)
    rings = []
    for i, c in enumerate(pts):
        d = V((0, 0, 0))
        if i > 0:
            d += (c - pts[i - 1]).normalized()
        if i < len(pts) - 1:
            d += (pts[i + 1] - c).normalized()
        d.normalize()
        side = d.orthogonal().normalized()
        if rings:  # keep the frame from twisting
            prev = rings[-1][0] - pts[i - 1]
            side = (prev - d * prev.dot(d)).normalized()
        other = d.cross(side)
        rings.append([c + (side * math.cos(k / seg * math.tau) + other * math.sin(k / seg * math.tau)) * r for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            j = (k + 1) % seg
            K.add([a[k], a[j], b[j], b[k]], [(0, 1, 2, 3)], m, smooth=seg > 4, **kw)
    K.add(rings[0], [tuple(range(seg))[::-1]], m, smooth=False, **kw)
    K.add(rings[-1], [tuple(range(seg))], m, smooth=False, **kw)


def arch_points(w, h, n):
    """Inner outline of an arched opening, left foot to right foot."""
    r = w / 2
    spring = max(0.0, h - r)
    return [(-r, 0)] + [(-math.cos(i / n * math.pi) * r, spring + math.sin(i / n * math.pi) * r) for i in range(n + 1)] + [(r, 0)]


def arch(K: Mesh, p):
    """Arched frame standing out of a wall (local +z), with an optional fill pane."""
    w, h, d, t, n = p["w"], p["h"], p["d"], p["t"], p["n"]
    inner = arch_points(w, h, n)
    outer = arch_points(w + 2 * t, h + t, n)
    m, kw = _mat(p), _color_kw(p)
    K.push(trs(p["x"], p["y"], p["z"], (0, p["ry"], 0)))
    for i in range(len(inner) - 1):
        a, b, A, B = inner[i], inner[i + 1], outer[i], outer[i + 1]
        K.add([(a[0], a[1], d), (b[0], b[1], d), (B[0], B[1], d), (A[0], A[1], d)], [(0, 1, 2, 3)], m, smooth=False, **kw)
        K.add([(A[0], A[1], d), (B[0], B[1], d), (B[0], B[1], 0), (A[0], A[1], 0)], [(0, 1, 2, 3)], m, smooth=False, **kw)
        K.add([(a[0], a[1], 0), (b[0], b[1], 0), (b[0], b[1], d), (a[0], a[1], d)], [(0, 1, 2, 3)], m, smooth=False, **kw)
    fill = p.get("fill")
    if fill is not None:
        z = d * 0.3
        pts = [(x, y, z) for x, y in inner]
        K.add(pts, [tuple(range(len(pts)))[::-1]], (p["fillKind"], fill),
              *(("win", False, fill) if p["fillKind"] == "pane" else ("lit", False, None)))
    K.pop()


def vault(K: Mesh, p):
    """Barrel roof along local z, springing at y."""
    hw, rise, ln, n = p["span"] / 2, p["rise"], p["len"], p["n"]
    pts = [(-math.cos(i / n * math.pi) * hw, math.sin(i / n * math.pi) * rise) for i in range(n + 1)]
    m, kw = _mat(p), _color_kw(p)
    K.push(trs(p["x"], p["y"], p["z"], (0, p["ry"], 0)))
    for a, b in zip(pts, pts[1:]):
        K.add([(a[0], a[1], -ln / 2), (a[0], a[1], ln / 2), (b[0], b[1], ln / 2), (b[0], b[1], -ln / 2)], [(0, 1, 2, 3)], m, smooth=True, **kw)
    if p["ends"]:
        front = [(x, y, ln / 2) for x, y in pts]
        K.add(front, [tuple(range(len(front)))[::-1]], m, smooth=False, **kw)
        back = [(x, y, -ln / 2) for x, y in pts]
        K.add(back, [tuple(range(len(back)))], m, smooth=False, **kw)
    K.pop()


def panes(K: Mesh, p):
    """Rows of tiny windows on a wall face that looks along local +z."""
    w, cols, rows, dy, ww, wh = p["w"], p["cols"], p["rows"], p["dy"], p["ww"], p["wh"]
    K.push(trs(p["x"], p["y"], p["z"], (0, p["ry"], 0)))
    for r in range(rows):
        for c in range(cols):
            x = -w / 2 + (c + 0.5) * w / cols
            pane(K, x, r * dy, 0.003, ww, wh, pick(K, p.get("color")), p["bucket"])
    K.pop()


def garden(K: Mesh, p):
    """A planter strip along local x with shrubs, and vines hanging over its front."""
    w, d, hang = p["w"], p["d"], p["hang"]
    K.push(trs(p["x"], p["y"], p["z"], (0, p["ry"], 0)))
    K.b(w, 0.022, d, 0, 0.011, 0, ("ceramic", 0xF4EFE4), bevel=0)
    n = max(1, round(w / (d * 1.3)))
    greens = (0x6BB04A, 0x86C95A, 0x4F9A44)
    for i in range(n):
        x = -w / 2 + (i + 0.5) * w / n + (K.rng.random() - 0.5) * 0.012
        r = d * (0.5 + 0.24 * K.rng.random())
        col = greens[int(K.rng.random() * 3)]
        K.ball(r, x, 0.022 + r * 0.55, 0, ("foliage", col), sub=0, sy=0.85, jitter=0.45, bucket="leaf")
        K.leaves(r, x, 0.022 + r * 0.55, 0, ("foliage", greens[1]), 3, r * 0.75, sy=0.85)
    if hang > 0:
        m = max(2, round(w / 0.062))
        z = d / 2 + 0.006
        for i in range(m):  # trailing vines: a string of leaves, smaller towards the tip
            x = -w / 2 + (i + 0.5) * w / m + (K.rng.random() - 0.5) * 0.02
            drop = hang * (0.3 + 0.7 * K.rng.random())
            col = greens[int(K.rng.random() * 3)]
            n_leaf = max(1, min(4, round(drop / 0.04)))
            for j in range(n_leaf):
                s = 0.021 * (1 - 0.5 * j / n_leaf)
                cx, cy = x + (K.rng.random() - 0.5) * 0.016, 0.022 - (j + 0.35) * drop / n_leaf
                K.add([(cx - s * 0.8, cy, z), (cx, cy - s, z + 0.004), (cx + s * 0.8, cy, z), (cx, cy + s, z)], [(0, 1, 2, 3)], ("foliage", col), "leaf")
    K.pop()


def rail(K: Mesh, p):
    """Posts and a top bar along a polyline [[x, z], ...] at height y."""
    y, h, t = p["y"], p["h"], p["t"]
    m = _mat(p)
    for (ax, az), (bx, bz) in zip(p["pts"], p["pts"][1:]):
        dx, dz = bx - ax, bz - az
        ln = math.hypot(dx, dz)
        ry = -math.atan2(dz, dx)
        for yy in ([h] if not p["two"] else [h, h * 0.55]):
            K.b(ln, t, t, (ax + bx) / 2, y + yy, (az + bz) / 2, m, rot=(0, ry, 0), bevel=0)
        n = max(1, round(ln / p["gap"]))
        for i in range(n + 1):
            K.b(t * 1.4, h + t, t * 1.4, ax + dx * i / n, y + (h + t) / 2, az + dz * i / n, m, rot=(0, ry, 0), bevel=0)


def rockpile(K: Mesh, p):
    K.ball(p["r"], p["x"], p["y"], p["z"], _mat(p), sub=p["sub"], sy=p["sy"], jitter=p["jitter"], smooth=p["kind"] != "rock", **_color_kw(p))


def crops(K: Mesh, p):
    """A tuft of blades, lighter than the farm's crop."""
    x, y, z, h = p["x"], p["y"], p["z"], p["h"]
    m = ("foliage", p["color"])
    turn = K.rng.random() * math.tau
    for i in range(4):
        a = turn + i * 1.7
        base = V((x + math.cos(a) * 0.01, y, z + math.sin(a) * 0.01))
        tip = base + V((math.cos(a) * h * 0.3, h * (0.75 + 0.35 * K.rng.random()), math.sin(a) * h * 0.3))
        side = V((-math.sin(a), 0, math.cos(a))) * 0.014
        K.add([base - side, base + side, tip], [(0, 1, 2)], m, "leaf")
        K.add([base + side, base - side, tip], [(0, 1, 2)], m, "leaf")


def lamp(K: Mesh, p):
    """A lamp post with a quarter of the vertices of the village one."""
    x, z, h = p["x"], p["z"], p["h"]
    iron = ("metal", 0x3B3B42)
    K.cyl(0.007, 0.012, h, x, 0.05, z, iron, seg=6, bevel=False)
    K.b(0.032, 0.036, 0.032, x, 0.05 + h + 0.018, z, ("glow", WARM), bucket="win", color=WARM, bevel=0)
    K.lathe([(0.034, 0), (0.002, 0.024)], 4, iron, trs(x, 0.05 + h + 0.036, z), smooth=False, cap_bottom=True, phase=math.pi / 4)


def sapling(K: Mesh, p):
    """A small round tree: trunk and three crowns."""
    x, z, s, color = p["x"], p["z"], p["s"], p["color"]
    K.cyl(0.026 * s, 0.045 * s, 0.34 * s, x, 0.04, z, ("bark", 0x6F4529), seg=6, bevel=False)
    for dx, dy, dz, r, f in ((0, 0.44, 0, 0.17, 1.0), (0.11, 0.52, -0.03, 0.11, 1.12), (-0.1, 0.4, 0.06, 0.11, 0.9)):
        m = ("foliage", shade(color, f))
        cx, cy, cz = x + dx * s, 0.04 + dy * s, z + dz * s
        K.ball(r * s * 0.93, cx, cy, cz, m, sub=1, jitter=0.34, bucket="leaf")
        K.leaves(r * s * 0.95, cx, cy, cz, ("foliage", shade(color, f * 1.14)), 10, r * s * 0.3)


OPS = dict(n_block=block, n_prism=prism, n_wedge=wedge, n_spin=spin, n_tube=tube, n_arch=arch, n_vault=vault,
           n_panes=panes, n_garden=garden, n_rail=rail, n_rock=rockpile, n_crops=crops,
           n_lamp=lamp, n_tree=sapling)
