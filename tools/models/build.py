"""Builds the building models. Usage: python build.py layouts.json out_dir [name ...]"""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

import numpy as np

import bake as B
from kit import Mesh
from parts import build_part, sails

TEXTURED = ("lit", "leaf")
SAIL_OFFSET = (6.0, 2.0, 0.0)  # baked away from the building so it does not shade itself
# models that need other map sizes than the default
OPTIONS = {"megacity1": dict(color_size=2048, light_size=768, normal_size=1024, shadow=False, quality=76)}


def finish(K, out, name, color_size=768, light_size=384, normal_size=384, shadow=True, sail_faces=(), ground=True, quality=88):
    """Unwraps the textured faces of a kit mesh, bakes their maps and writes <name>.glb."""
    K._normals = B.vertex_normals(K.verts, K.faces, [a[2] for a in K.attr])
    textured = [i for i, a in enumerate(K.attr) if a[1] in TEXTURED]
    # panes (tiny windows, light lines) sit flat on a wall: baking them would leave dark rims
    others = [i for i, a in enumerate(K.attr) if a[1] not in TEXTURED and a[1] != "glass" and a[0][0] != "pane"]
    B.reset()
    mats, order = [], {}

    def obj(label, ids):
        used = {}
        verts, faces, mi, smooth = [], [], [], []
        for fi in ids:
            f = []
            for vi in K.faces[fi]:
                if vi not in used:
                    used[vi] = len(verts)
                    verts.append(tuple(K.verts[vi]))
                f.append(used[vi])
            faces.append(f)
            key = K.attr[fi][0]
            if key not in order:
                order[key] = len(mats)
                mats.append(B.material(key))
            mi.append(order[key])
            smooth.append(K.attr[fi][2])
        return verts, faces, mi, smooth

    main = obj("model", textured)
    rest = obj("rest", others) if others else None
    ob = B.make_object("model", main[0], main[1], mats, main[2], main[3])
    if rest:
        B.make_object("rest", rest[0], rest[1], mats, rest[2], rest[3])
    B.unwrap(ob)
    n_loops = len(ob.data.loops)
    uv = np.empty(n_loops * 2, dtype=np.float32)
    ob.data.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    starts, total = {}, 0
    for fi in textured:
        starts[fi] = total
        total += len(K.faces[fi])
    assert total == n_loops, (total, n_loops)

    B.baked_maps(ob, out, name, color_size, light_size, normal_size, ground=ground, quality=quality)

    sail_set = set(sail_faces)
    meshes = {}
    for bucket in TEXTURED:
        ids = [i for i in textured if K.attr[i][1] == bucket and i not in sail_set]
        if ids:
            meshes[bucket] = B.pack_mesh(K, ids, uv, starts)
    if sail_set:
        ids = [i for i in textured if i in sail_set]
        meshes["sails"] = B.pack_mesh(K, ids, uv, starts, offset=SAIL_OFFSET)
    for bucket in ("win", "glow", "glass"):
        ids = [i for i, a in enumerate(K.attr) if a[1] == bucket]
        if ids:
            meshes[bucket] = B.pack_mesh(K, ids)
    if shadow:
        # the model itself, minus the sails, casts the contact shadow
        if sail_set:
            B.bpy.data.objects.remove(ob)
            m2 = obj("model", [i for i in textured if i not in sail_set])
            ob = B.make_object("model", m2[0], m2[1], mats, m2[2], m2[3])
        B.ground_shadow(ob, out, name)
    B.write_glb(f"{out}/{name}.glb", meshes)
    return sum(len(m["index"]) // 3 for m in meshes.values())


def build_building(name, parts, out):
    K = Mesh(seed=sum(map(ord, name)))
    sail = None
    for p in parts:
        if p["op"] == "sails":
            sail = p
        else:
            build_part(K, p)
    first = len(K.faces)
    if sail:
        K.push(B_translation(SAIL_OFFSET))
        sails(K, sail)
        K.pop()
    return finish(K, out, name, sail_faces=range(first, len(K.faces)), **OPTIONS.get(name, {}))


def B_translation(v):
    from mathutils import Matrix
    return Matrix.Translation(v)


if __name__ == "__main__":
    layouts = json.loads(Path(sys.argv[1]).read_text())
    out = sys.argv[2]
    Path(out).mkdir(parents=True, exist_ok=True)
    for name in sys.argv[3:] or layouts:
        t = time.time()
        tris = build_building(name, layouts[name], out)
        print(f"BUILT {name}: {tris} tris, {time.time() - t:.0f}s", flush=True)
