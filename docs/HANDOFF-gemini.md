# Handoff: Grid Town native ray-traced renderer

Read `docs/native-rt.md` first: it has the design and what each step built. This file says where things stand and what to do next.

## Project rules
- Everything stays inside this folder. Keep code simple and fix bugs at the root, in the shared function.
- Mac first. Windows/RTX is parked; its setup notes are in `docs/native-rt.md`.
- Checks to run after a change:
  - `npx tsc --noEmit`
  - `npx vitest run` (141 tests)
  - `cd src-tauri && cargo check`
  - `npx tauri build`
- The app is at `src-tauri/target/release/bundle/macos/Grid Town.app`. Run its binary from a terminal to see the Rust logs.

## Architecture in one paragraph
Three.js stays the scene owner. Every frame, `src/render/native.ts` (`NativeScene.frame`) packs the camera, lights and every visible mesh instance into binary data. Each instance is 24 floats: mat4, tint rgba, emissive rgb and the geometry id. It sends this to Rust over raw Tauri IPC (`rt_frame`). Geometry is uploaded once (`rt_geom`) and builds a BLAS. In `src-tauri/src/rt/mod.rs`, Rust rebuilds the TLAS every frame and rasterises with wgpu 31. The fragment shader `src-tauri/src/rt/scene.wgsl` fires ray queries for soft sun shadows (4 rays) and AO (4 rays). Lighting matches three.js Lambert with hemisphere light, exposure and Khronos Neutral tone mapping. The CAMetalLayer sits behind a transparent WKWebView, so the HTML UI draws on top. You switch renderers in Settings → Renderer; the choice is saved in localStorage `grid-town:renderer`.

## Done and confirmed by the user on the Mac
- Steps 1–2: native surface under the webview, and no smears.
- Panning works and the picture stays live after WebGL → RT → WebGL → RT. One surface is kept per session; do not drop and recreate it, because the stale CAMetalLayer then sits on top.
- See-through materials (the fog over wild land) use the alpha-blended pipeline and are left out of the TLAS.
- Night and emissive lighting match WebGL.

## Done this round, not yet checked by the user
- Anti-aliasing: MSAA was removed (it cost 3x GPU time); see "Performance" in `docs/native-rt.md` (temporal jitter).

## User's complaint still open: "ray tracing looks very bad compared to WebGL"
Do these in order, biggest visual win first:
1. **Textures.** WebGL's grass, sand and rock have maps; the native side gets flat `mat.color` only.
   - Send UVs in `rt_geom`; its layout today is pos, nrm, col.
   - Upload each texture once with a new `rt_tex` command, and add a texture id to each instance (grow `INST_F32`).
   - Sample it in `fs`.
   - Check how the WebGL materials get their maps, since some may be procedural: rg `map` in `src/render/`.
2. **Sea.** WebGL uses a ShaderMaterial; native gives it a flat `WATER` tint (`native.ts`).
   - Add a water flag per instance.
   - In `fs`, trace one reflection ray, add a sun specular and add wave normals driven by a time uniform.
3. **Denoise.** 4 rays give a slight grain. Cheapest fix: temporal accumulation. Reproject with the previous view-projection matrix and blend about 10% each frame. Or use a small bilateral blur on a separate shadow/AO target.
4. **Bloom/post-FX**, to match the WebGL post chain.
5. **Point lights** for night windows and lanterns, with shadow rays.
6. **Send frame deltas** instead of the full instance list. CPU cost is under 3 ms today, so this is low priority.

## Things that bite
- wgpu is pinned to `=31.0.1`. Its API differs from older examples: `queue.present`, `Option` vertex buffers, `depth_write_enabled: Some(..)`, `BlasTriangleGeometry.first_index` counts indices.
- `GRIDTOWN_RT_DEBUG=1` env shows shadows and AO as false colour.
- Sync Tauri commands run on the main thread; the macOS layer code relies on that.
- Validate WGSL offline: a naga check crate was used, but it lived in a temp dir, so recreate it if needed.
