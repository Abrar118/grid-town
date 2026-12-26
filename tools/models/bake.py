"""Blender side: materials, UV unwrap, Cycles bakes, and writing the .glb + .webp files."""
import json
import math
import struct

import bpy
import numpy as np
from PIL import Image

from parts import lin, shade

GROUND = (0.20, 0.36, 0.09)  # linear albedo of the grass the models stand on (bounce light)


# ---------------------------------------------------------------- materials

class N:
    """Small helper to write shader node graphs."""

    def __init__(self, tree):
        self.t = tree

    def new(self, kind, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.t.links.new(a, b)

    def math(self, op, a, b=None):
        n = self.new("ShaderNodeMath", operation=op)
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.link(v, n.inputs[i])
        return n.outputs[0]

    def noise(self, vec, scale, detail=3.0):
        n = self.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        self.link(vec, n.inputs["Vector"])
        return n.outputs["Fac"]

    def vec(self, x, y, z):
        n = self.new("ShaderNodeCombineXYZ")
        for i, v in enumerate((x, y, z)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.link(v, n.inputs[i])
        return n.outputs[0]


def material(key):
    kind, color = key
    m = bpy.data.materials.new(f"{kind}-{color:06x}")
    m.use_nodes = True
    g = N(m.node_tree)
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Specular IOR Level"].default_value = 0.3
    pos = g.new("ShaderNodeNewGeometry").outputs["Position"]
    sep = g.new("ShaderNodeSeparateXYZ")
    g.link(pos, sep.inputs[0])
    px, py, pz = sep.outputs
    wall_uv = g.vec(g.math("ADD", px, py), pz, 0.0)

    rough, bump, strength = 0.8, None, 0.0
    var = []  # (factor socket, amount): brightness variation around 1
    fine = g.noise(pos, 45.0)

    def brick(width, height, mortar, tone):
        b = g.new("ShaderNodeTexBrick")
        b.offset = 0.5
        b.inputs["Scale"].default_value = 1.0
        b.inputs["Brick Width"].default_value = width
        b.inputs["Row Height"].default_value = height
        b.inputs["Mortar Size"].default_value = mortar
        b.inputs["Mortar Smooth"].default_value = 0.3
        b.inputs["Color1"].default_value = lin(shade(color, 1.1))
        b.inputs["Color2"].default_value = lin(shade(color, 0.82))
        b.inputs["Mortar"].default_value = lin(tone)
        g.link(wall_uv, b.inputs["Vector"])
        return b.outputs["Color"], g.math("SUBTRACT", 1.0, b.outputs["Fac"])

    base = None
    if kind == "plaster":
        rough, bump, strength = 0.9, g.noise(pos, 38.0, 4.0), 0.0016
        var = [(g.noise(pos, 9.0), 0.16), (fine, 0.07)]
    elif kind == "stone":
        base, h = brick(0.11, 0.058, 0.007, shade(color, 0.62))
        rough, strength = 0.88, 0.0045
        bump = g.math("ADD", h, g.math("MULTIPLY", g.noise(pos, 28.0), 0.5))
        var = [(g.noise(pos, 17.0), 0.3), (fine, 0.1)]
    elif kind == "brick":
        base, h = brick(0.07, 0.033, 0.0045, 0xD9CDBB)
        rough, strength, bump = 0.86, 0.003, h
        var = [(g.noise(pos, 24.0), 0.22), (fine, 0.1)]
    elif kind == "wood":
        stretched = g.vec(g.math("MULTIPLY", px, 9.0), g.math("MULTIPLY", py, 9.0), g.math("MULTIPLY", pz, 1.1))
        grain = g.noise(stretched, 8.0, 4.0)
        seam = g.math("LESS_THAN", g.math("FRACT", g.math("MULTIPLY", g.math("ADD", px, py), 24.0)), 0.07)
        rough, strength = 0.68, 0.0022
        bump = g.math("SUBTRACT", grain, g.math("MULTIPLY", seam, 0.9))
        var = [(grain, 0.55), (seam, -0.3)]
    elif kind == "bark":
        grain = g.noise(g.vec(g.math("MULTIPLY", px, 8.0), g.math("MULTIPLY", py, 8.0), pz), 9.0, 4.0)
        rough, bump, strength, var = 0.95, grain, 0.006, [(grain, 0.8)]
    elif kind == "tile":
        rough, bump, strength = 0.55, g.noise(pos, 60.0), 0.0012
        var = [(g.noise(pos, 26.0), 0.3), (fine, 0.1)]
    elif kind == "thatch":
        straw = g.noise(g.vec(g.math("MULTIPLY", px, 10.0), g.math("MULTIPLY", py, 10.0), g.math("MULTIPLY", pz, 1.5)), 14.0, 3.0)
        rough, bump, strength, var = 0.95, straw, 0.007, [(straw, 0.9)]
    elif kind == "ashlar":  # large dressed sandstone blocks
        base, h = brick(0.15, 0.075, 0.004, shade(color, 0.76))
        rough, strength = 0.86, 0.0025
        bump = g.math("ADD", h, g.math("MULTIPLY", g.noise(pos, 30.0), 0.35))
        var = [(g.noise(pos, 6.0), 0.14), (fine, 0.06)]
    elif kind == "ceramic":  # smooth white panels with faint seams
        base, h = brick(0.17, 0.12, 0.0028, shade(color, 0.8))
        rough, strength, bump = 0.38, 0.0008, h
        var = [(g.noise(pos, 5.0), 0.05)]
    elif kind == "concrete":
        rough, bump, strength = 0.9, g.noise(pos, 40.0, 4.0), 0.0018
        var = [(g.noise(pos, 6.0), 0.2), (fine, 0.1)]
    elif kind == "metal":
        rough, var = 0.42, [(g.noise(pos, 30.0), 0.18)]
    elif kind == "gold":
        rough = 0.3
    elif kind == "water":
        rough, bump, strength, var = 0.12, g.noise(pos, 24.0), 0.002, [(g.noise(pos, 12.0), 0.2)]
    elif kind in ("soil", "sand"):
        rough, bump, strength = 0.95, g.noise(pos, 55.0), 0.004
        var = [(g.noise(pos, 8.0), 0.3), (fine, 0.25)]
    elif kind == "grass":
        rough, bump, strength = 0.9, g.noise(pos, 60.0), 0.005
        var = [(g.noise(pos, 7.0), 0.45), (fine, 0.35)]
    elif kind == "cobble":
        v = g.new("ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE")
        v.inputs["Scale"].default_value = 17.0
        g.link(pos, v.inputs["Vector"])
        h = g.math("MINIMUM", g.math("MULTIPLY", v.outputs["Distance"], 8.0), 1.0)
        rough, bump, strength = 0.9, h, 0.004
        var = [(h, 0.28), (g.noise(pos, 14.0), 0.2), (fine, 0.1)]
    elif kind == "foliage":
        rough, var = 0.75, [(g.noise(pos, 22.0), 0.45), (fine, 0.2)]
    elif kind == "rock":
        rough, bump, strength, var = 0.88, g.noise(pos, 18.0, 5.0), 0.01, [(g.noise(pos, 11.0, 5.0), 0.55), (fine, 0.15)]
    elif kind == "wool":
        rough, bump, strength, var = 1.0, g.noise(pos, 70.0), 0.006, [(g.noise(pos, 40.0), 0.2)]
    elif kind == "cow":
        spots = g.math("GREATER_THAN", g.noise(pos, 16.0, 1.0), 0.56)
        var = [(spots, -0.75)]
    elif kind == "cloth":
        rough, var = 0.92, [(g.noise(pos, 30.0), 0.14)]
    elif kind == "petal":
        rough = 0.65
    else:  # paint, endgrain, glass, glow
        rough, var = 0.7, [(g.noise(pos, 20.0), 0.12)]
    if kind == "gold":
        var = [(g.noise(pos, 20.0), 0.2)]

    if base is None:
        rgb = g.new("ShaderNodeRGB")
        rgb.outputs[0].default_value = lin(color)
        base = rgb.outputs[0]
    mul = None
    for sock, amount in var:
        # noise sits around 0.5; masks are 0/1
        centred = sock if sock.node.bl_idname == "ShaderNodeMath" else g.math("SUBTRACT", sock, 0.5)
        term = g.math("MULTIPLY", centred, amount * (1.0 if sock.node.bl_idname == "ShaderNodeMath" else 1.8))
        mul = term if mul is None else g.math("ADD", mul, term)
    if mul is not None:
        sc = g.new("ShaderNodeVectorMath", operation="SCALE")
        g.link(base, sc.inputs[0])
        g.link(g.math("ADD", 1.0, mul), sc.inputs["Scale"])
        base = sc.outputs[0]
    g.link(base, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    if bump is not None:
        b = g.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = 1.0
        b.inputs["Distance"].default_value = strength
        g.link(bump, b.inputs["Height"])
        g.link(b.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def flat_material(name, rgb):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = 1.0
    b.inputs["Specular IOR Level"].default_value = 0.0
    return m


def normal_material():
    m = bpy.data.materials.new("true-normal")
    m.use_nodes = True
    t = m.node_tree
    g = N(t)
    geo = g.new("ShaderNodeNewGeometry")
    a = g.new("ShaderNodeVectorMath", operation="MULTIPLY_ADD")
    g.link(geo.outputs["True Normal"], a.inputs[0])
    a.inputs[1].default_value = (0.5, 0.5, 0.5)
    a.inputs[2].default_value = (0.5, 0.5, 0.5)
    e = g.new("ShaderNodeEmission")
    g.link(a.outputs[0], e.inputs["Color"])
    g.link(e.outputs[0], t.nodes["Material Output"].inputs["Surface"])
    return m


# ---------------------------------------------------------------- scene

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = False
    sc.world = bpy.data.worlds.new("sky")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1, 1, 1, 1)
    bg.inputs["Strength"].default_value = 1.0
    sc.world.light_settings.distance = 1.0


def to_b(v):
    return (v[0], -v[2], v[1])


def make_object(name, verts, faces, mats, mat_index, smooth):
    me = bpy.data.meshes.new(name)
    me.from_pydata([to_b(v) for v in verts], [], faces)
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set("material_index", np.array(mat_index, dtype=np.int32))
    me.polygons.foreach_set("use_smooth", np.array(smooth, dtype=bool))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def activate(ob):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def unwrap(ob):
    activate(ob)
    ob.data.uv_layers.new(name="uv")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0035, area_weight=0.0,
                             margin_method="FRACTION")
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(ob, size, kind, samples, passes=None, non_color=False):
    img = bpy.data.images.new("bake", size, size, alpha=False, float_buffer=True)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    for m in set(ob.data.materials):
        nt = m.node_tree
        node = nt.nodes.get("bake-target") or nt.nodes.new("ShaderNodeTexImage")
        node.name = "bake-target"
        node.image = img
        nt.nodes.active = node
    bpy.context.scene.cycles.samples = samples
    activate(ob)
    kw = dict(type=kind, margin=6, use_clear=True)
    if passes:
        kw["pass_filter"] = passes
    bpy.ops.object.bake(**kw)
    px = np.empty(size * size * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(size, size, 4)[::-1, :, :3].copy()  # top row first


def srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * np.power(a, 1 / 2.4) - 0.055)


def to_img(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


def blur(a, passes=1):
    """Small [1 2 1] blur of a float HxWx3 array."""
    for _ in range(passes):
        for axis in (0, 1):
            a = (np.roll(a, 1, axis) + 2 * a + np.roll(a, -1, axis)) / 4
    return a


def resize(a, size):
    return np.stack([np.asarray(Image.fromarray(a[..., c].astype(np.float32), mode="F").resize((size, size), Image.BILINEAR))
                     for c in range(a.shape[2])], axis=-1)


def baked_maps(ob, out, name, color_size, light_size, normal_size, ground=True, samples=96, quality=88):
    """Bake albedo x (soft sky shadows + corner darkening + bounce light), plus normal and roughness maps."""
    mats = list(ob.data.materials)
    ground_ob = None
    if ground:
        ground_ob = make_object("ground", [(-4, -0.003, 4), (4, -0.003, 4), (4, -0.003, -4), (-4, -0.003, -4)], [(0, 1, 2, 3)],
                                [flat_material("ground", GROUND)], [0], [False])
    light = bake(ob, light_size, "DIFFUSE", samples, {"DIRECT", "INDIRECT"})
    nm = normal_material()
    for i in range(len(mats)):
        ob.data.materials[i] = nm
    up = bake(ob, light_size, "EMIT", 4, non_color=True)[..., 2:3] * 2 - 1  # Blender z = game up
    for i, m in enumerate(mats):
        ob.data.materials[i] = m
    if ground_ob:
        ground_ob.hide_render = True
    albedo = bake(ob, color_size, "DIFFUSE", 6, {"COLOR"})
    normal = bake(ob, normal_size, "NORMAL", 6, non_color=True)
    rough = bake(ob, normal_size // 2, "ROUGHNESS", 2, non_color=True)

    # what an unobstructed surface with this tilt would receive; dividing by it leaves only occlusion and bounce
    g = np.array(GROUND, dtype=np.float32) if ground else 0.3
    expected = (1 + up) / 2 + (1 - up) / 2 * (g if ground else np.array([g] * 3, dtype=np.float32))
    ao = np.clip(blur(light, 1) / np.maximum(expected, 0.08), 0.0, 1.25)
    lum = ao @ np.array([0.3, 0.6, 0.1], dtype=np.float32)
    tint = ao / np.maximum(lum[..., None], 0.05)
    shadow = 0.28 + 0.72 * np.power(np.clip(lum, 0, 1.12), 0.85)
    factor = shadow[..., None] * (1 + (np.clip(tint, 0.7, 1.35) - 1) * 0.7)
    color = albedo * resize(factor, color_size)
    to_img(srgb(color)).save(f"{out}/{name}_c.webp", quality=quality, method=5)
    to_img(normal).save(f"{out}/{name}_n.webp", quality=88, method=5)
    to_img(rough).save(f"{out}/{name}_r.webp", quality=80, method=5)
    if ground_ob:
        bpy.data.objects.remove(ground_ob)


def ground_shadow(ob, out, name, size=1.9, res=96):
    """Soft contact shadow the model throws on the flat ground around it (used as a decal)."""
    h = size / 2
    plane = make_object("shadow", [(-h, 0.002, h), (h, 0.002, h), (h, 0.002, -h), (-h, 0.002, -h)], [(0, 1, 2, 3)],
                        [flat_material("white", (1, 1, 1))], [0], [False])
    plane.data.uv_layers.new(name="uv").data.foreach_set("uv", np.array([0, 0, 1, 0, 1, 1, 0, 1], dtype=np.float32))
    light = bake(plane, res, "DIFFUSE", 96, {"DIRECT", "INDIRECT"})
    lum = np.clip(blur(light, 2)[..., 0], 0, 1)
    dark = np.clip((0.97 - lum) * 1.15, 0, 0.8)
    edge = np.minimum(1.0, np.minimum.outer(*([np.minimum(np.arange(res), np.arange(res)[::-1])] * 2)) / 6.0)
    alpha = dark * edge
    to_img(np.repeat((1 - alpha)[..., None], 3, axis=2)).save(f"{out}/{name}_s.webp", quality=85, method=5)
    bpy.data.objects.remove(plane)


# ---------------------------------------------------------------- glb

def write_glb(path, meshes, extras=None):
    """meshes: {name: dict(position=Nx3, normal=Nx3, uv=Nx2?, color=Nx3?, index=M)} -> a minimal glTF binary."""
    blob = bytearray()
    views, accessors, gmeshes, nodes = [], [], [], []

    def add(arr, comp, kind, target, mm=False):
        data = arr.tobytes()
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target})
        blob.extend(data)
        acc = {"bufferView": len(views) - 1, "componentType": comp, "count": len(arr), "type": kind}
        if mm:
            acc["min"], acc["max"] = [float(x) for x in arr.min(0)], [float(x) for x in arr.max(0)]
        accessors.append(acc)
        return len(accessors) - 1

    for name, d in meshes.items():
        attrs = {"POSITION": add(d["position"].astype(np.float32), 5126, "VEC3", 34962, True),
                 "NORMAL": add(d["normal"].astype(np.float32), 5126, "VEC3", 34962)}
        if "uv" in d:
            attrs["TEXCOORD_0"] = add(d["uv"].astype(np.float32), 5126, "VEC2", 34962)
        if "color" in d:
            attrs["COLOR_0"] = add(d["color"].astype(np.float32), 5126, "VEC3", 34962)
        idx = d["index"]
        small = idx.max() < 65535
        ia = add(idx.astype(np.uint16 if small else np.uint32), 5123 if small else 5125, "SCALAR", 34963)
        gmeshes.append({"name": name, "primitives": [{"attributes": attrs, "indices": ia}]})
        nodes.append({"name": name, "mesh": len(gmeshes) - 1})
    while len(blob) % 4:
        blob.append(0)
    doc = {"asset": {"version": "2.0", "generator": "grid-town tools/models"}, "scene": 0,
           "scenes": [{"nodes": list(range(len(nodes))), "extras": extras or {}}], "nodes": nodes, "meshes": gmeshes,
           "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(blob)}]}
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
        f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        f.write(struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))


def vertex_normals(verts, faces, smooth):
    v = np.array(verts, dtype=np.float64)
    fn = []
    vn = np.zeros_like(v)
    for f, s in zip(faces, smooth):
        p = v[f]
        n = np.cross(p, np.roll(p, -1, axis=0)).sum(0)  # Newell
        ln = np.linalg.norm(n)
        n = n / ln if ln > 1e-12 else np.array([0.0, 1.0, 0.0])
        fn.append(n)
        if s:
            vn[f] += n
    vn /= np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-9)
    return fn, vn


def pack_mesh(K, face_ids, loop_uv=None, loop_start=None, offset=(0, 0, 0)):
    """Indexed arrays for a subset of the kit's faces (game coordinates)."""
    fn, vn = K._normals
    seen, pos, nrm, uv, col, index = {}, [], [], [], [], []
    for fi in face_ids:
        face = K.faces[fi]
        _mat, _bucket, smooth, color = K.attr[fi]
        ids = []
        for j, vi in enumerate(face):
            n = vn[vi] if smooth else fn[fi]
            t = loop_uv[loop_start[fi] + j] if loop_uv is not None else None
            key = (vi, tuple(np.round(n, 3)), None if t is None else (round(float(t[0]), 5), round(float(t[1]), 5)), color)
            k = seen.get(key)
            if k is None:
                k = seen[key] = len(pos)
                p = K.verts[vi]
                pos.append((p[0] - offset[0], p[1] - offset[1], p[2] - offset[2]))
                nrm.append(n)
                if t is not None:
                    uv.append((t[0], 1 - t[1]))
                if color is not None:
                    col.append(lin(color)[:3])
            ids.append(k)
        for j in range(1, len(ids) - 1):
            index += [ids[0], ids[j], ids[j + 1]]
    d = {"position": np.array(pos), "normal": np.array(nrm), "index": np.array(index)}
    if uv:
        d["uv"] = np.array(uv)
    if col:
        d["color"] = np.array(col)
    return d
