"""Geometry kit. All coordinates are the game's (x right, y up, z toward the camera)."""
import math
import random
from mathutils import Vector, Matrix, noise

V = Vector


class Mesh:
    """Collects faces. Every face carries (material key, bucket, smooth, vertex colour)."""

    def __init__(self, seed=1):
        self.verts = []
        self.faces = []
        self.attr = []
        self.stack = [Matrix.Identity(4)]
        self.rng = random.Random(seed)

    # -- transforms
    def push(self, m):
        self.stack.append(self.stack[-1] @ m)

    def pop(self):
        self.stack.pop()

    def add(self, verts, faces, mat, bucket="lit", smooth=False, color=None, m=None):
        t = self.stack[-1] if m is None else self.stack[-1] @ m
        base = len(self.verts)
        self.verts.extend(t @ V(v) for v in verts)
        for f in faces:
            self.faces.append([base + i for i in f])
            self.attr.append((mat, bucket, smooth, color))

    # -- primitives (centred unless noted)
    def box(self, w, h, d, mat, m, bucket="lit", bevel=None, color=None):
        """Chamfered box centred on the origin of `m`."""
        hw, hh, hd = w / 2, h / 2, d / 2
        b = min(w, h, d) * 0.14 if bevel is None else bevel
        b = min(b, 0.012)
        if b < 0.0015:
            vs = [(x, y, z) for x in (-hw, hw) for y in (-hh, hh) for z in (-hd, hd)]
            fs = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
            self.add(vs, fs, mat, bucket, False, color, m)
            return
        # 24 corners: three per box corner, one on each adjacent face
        vs, idx = [], {}
        half = (hw, hh, hd)
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    s = (sx, sy, sz)
                    for axis in range(3):
                        p = [s[i] * (half[i] - (0 if i == axis else b)) for i in range(3)]
                        idx[(s, axis)] = len(vs)
                        vs.append(tuple(p))
        fs = []

        def quad(keys):
            pts = [V(vs[idx[k]]) for k in keys]
            n = (pts[1] - pts[0]).cross(pts[2] - pts[0])
            c = sum(pts, V()) / len(pts)
            order = [idx[k] for k in keys]
            fs.append(order if n.dot(c) > 0 else order[::-1])

        for axis in range(3):
            o = [i for i in range(3) if i != axis]
            for s in (-1, 1):
                def mk(a, bb):
                    k = [0, 0, 0]
                    k[axis], k[o[0]], k[o[1]] = s, a, bb
                    return (tuple(k), axis)
                quad([mk(-1, -1), mk(1, -1), mk(1, 1), mk(-1, 1)])
        for axis in range(3):  # edges running along `axis`
            o = [i for i in range(3) if i != axis]
            for a in (-1, 1):
                for bb in (-1, 1):
                    def mk(t, face):
                        k = [0, 0, 0]
                        k[axis], k[o[0]], k[o[1]] = t, a, bb
                        return (tuple(k), face)
                    quad([mk(-1, o[0]), mk(1, o[0]), mk(1, o[1]), mk(-1, o[1])])
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    quad([((sx, sy, sz), 0), ((sx, sy, sz), 1), ((sx, sy, sz), 2)])
        self.add(vs, fs, mat, bucket, False, color, m)

    def b(self, w, h, d, x, y, z, mat, rot=(0, 0, 0), **kw):
        """Box centred at x,y,z."""
        self.box(w, h, d, mat, trs(x, y, z, rot), **kw)

    def lathe(self, profile, seg, mat, m, bucket="lit", smooth=True, color=None, cap_bottom=False, cap_top=True, phase=0.0):
        """Surface of revolution about y. profile = [(radius, y), ...] bottom to top."""
        vs, fs = [], []
        for r, y in profile:
            for i in range(seg):
                a = phase + i / seg * math.tau
                vs.append((math.sin(a) * r, y, math.cos(a) * r))
        for k in range(len(profile) - 1):
            for i in range(seg):
                j = (i + 1) % seg
                a, bb = k * seg, (k + 1) * seg
                fs.append((a + i, a + j, bb + j, bb + i))
        self.add(vs, fs, mat, bucket, smooth, color, m)
        if cap_top and profile[-1][0] > 1e-4:
            r, y = profile[-1]
            self.add([(math.sin(phase + i / seg * math.tau) * r, y, math.cos(phase + i / seg * math.tau) * r) for i in range(seg)],
                     [tuple(range(seg))], mat, bucket, False, color, m)
        if cap_bottom and profile[0][0] > 1e-4:
            r, y = profile[0]
            self.add([(math.sin(phase + i / seg * math.tau) * r, y, math.cos(phase + i / seg * math.tau) * r) for i in range(seg)],
                     [tuple(range(seg))[::-1]], mat, bucket, False, color, m)

    def cyl(self, rt, rb, h, x, y, z, mat, seg=14, bevel=True, m=None, **kw):
        """Upright cylinder with its base at y."""
        e = min(0.008, h * 0.2, max(rt, rb) * 0.15) if bevel else 0
        prof = [(rb, 0), (rt, h - e), (max(rt - e, 0.001), h)] if e > 0.0015 else [(rb, 0), (rt, h)]
        self.lathe(prof, seg, mat, (m or Matrix.Identity(4)) @ Matrix.Translation((x, y, z)), **kw)

    def ball(self, r, x, y, z, mat, sub=1, sy=1.0, jitter=0.0, smooth=True, scale=(1, 1, 1), **kw):
        vs, fs = icosphere(sub)
        off = V((self.rng.random() * 9, self.rng.random() * 9, self.rng.random() * 9))
        out = []
        for v in vs:
            k = 1.0 + (noise.noise(V(v) * 2.3 + off) * jitter if jitter else 0)
            out.append((v[0] * r * k * scale[0], v[1] * r * k * sy * scale[1], v[2] * r * k * scale[2]))
        self.add(out, fs, mat, smooth=smooth, m=Matrix.Translation((x, y, z)), **kw)

    def poly(self, pts, mat, **kw):
        self.add(pts, [tuple(range(len(pts)))], mat, **kw)

    def leaves(self, r, x, y, z, mat, n, size, sy=1.0, bucket="leaf", color=None):
        """Small leaf triangles standing just proud of a canopy of radius r."""
        ga = math.pi * (3 - math.sqrt(5))
        for i in range(n):
            u = 1 - 2 * (i + 0.5) / n
            a = i * ga + self.rng.random() * 0.6
            rr = math.sqrt(max(0.0, 1 - u * u))
            d = V((math.cos(a) * rr, u, math.sin(a) * rr))
            c = V((x, y, z)) + V((d.x, d.y * sy, d.z)) * r * (0.97 + self.rng.random() * 0.1)
            t = d.orthogonal().normalized()
            t = Matrix.Rotation(self.rng.random() * math.tau, 3, d) @ t
            s = d.cross(t)
            tip = c + t * size + d * size * 0.55
            self.add([c - s * size * 0.5, c + s * size * 0.5, tip], [(0, 1, 2)], mat, bucket, False, color)


def trs(x=0, y=0, z=0, rot=(0, 0, 0)):
    """Same order as three.js Euler 'XYZ'."""
    return (Matrix.Translation((x, y, z)) @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Rotation(rot[1], 4, "Y")
            @ Matrix.Rotation(rot[2], 4, "Z"))


_ICO = {}


def icosphere(sub):
    if sub in _ICO:
        return _ICO[sub]
    t = (1 + 5 ** 0.5) / 2
    vs = [V(v).normalized() for v in [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
                                      (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]]
    fs = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
          (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10),
          (8, 6, 7), (9, 8, 1)]
    for _ in range(sub):
        mid, nf = {}, []

        def m(a, b):
            k = (min(a, b), max(a, b))
            if k not in mid:
                mid[k] = len(vs)
                vs.append((vs[a] + vs[b]).normalized())
            return mid[k]

        for a, b, c in fs:
            ab, bc, ca = m(a, b), m(b, c), m(c, a)
            nf += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        fs = nf
    _ICO[sub] = ([tuple(v) for v in vs], fs)
    return _ICO[sub]
