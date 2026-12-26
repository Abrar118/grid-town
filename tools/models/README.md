# Model pipeline

Builds everything in `public/models/`. The output is committed, so you only need this to change a model.

Needs Node 22.18+ and Python with Blender's `bpy` module (tested with bpy 5.3.1):

```sh
python -m venv .venv && . .venv/bin/activate
pip install bpy numpy pillow

node tools/models/export.ts /tmp/layouts.json                   # building layouts to JSON
python tools/models/build.py /tmp/layouts.json public/models    # buildings (add names to build only some)
python tools/models/nature.py public/models                     # trees, mountains, rocks, bridges, boats, villagers, clouds
python tools/models/transport.py public/models                  # Nuclear Age bridges, roads, rails, maglev, vehicles
python tools/models/textures.py public/models                   # ground textures
```

| File | What it does |
| --- | --- |
| `layout.ts`, `layout-extra.ts` | What each building is made of. Edit these to change a building. |
| `record.ts`, `export.ts` | Record the layouts as a list of parts. |
| `layout-nuclear.ts`, `parts_nuclear.py` | The Nuclear Age buildings and their part types (towers, arches, tiny windows, light lines). |
| `parts.py`, `kit.py` | Turn parts into detailed geometry (roof tiles, windows, shutters, animals). |
| `bake.py` | Bakes soft shadows, corner darkening and bounce light in Cycles and writes the GLB and textures. |

Per model: `.glb` (geometry), `_c.webp` (colour with baked light), `_n.webp` (normals), `_r.webp` (roughness),
and for buildings and trees `_s.webp` (soft ground shadow). The sun's shadow is still drawn live, so day and
night work.
