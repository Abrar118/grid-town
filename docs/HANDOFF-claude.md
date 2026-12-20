# Handoff: Grid Town Native Ray-Traced Renderer (Gemini → Claude)

Paused mid-implementation at the TypeScript / Rust boundary on user request.
Read `docs/native-rt.md` and `docs/HANDOFF-gemini.md` for background. This file gives the exact state of the working tree, every root-cause visual gap found in `src/render/`, the byte-for-byte wire protocol now emitted by TypeScript, and the verified Rust/WGSL plan to finish it.

---

## Current State (IMPORTANT: Split Protocol Boundary!)

- **TypeScript side is COMPLETE and passes `npx tsc --noEmit`**:
  - `src/render/materials.ts`: exports `GtMatMeta` (`{ foliage, snow, kind }`) and sets `m.userData.gt` inside `patch()`.
  - `src/render/walkers.ts`: tags `body`/`head` with `userData.rtShadow = true` and `lantern` with `userData.pointLight = { kind: 'lantern' }`.
  - `src/render/cellfx.ts`: tags `flames` with `userData.pointLight = { kind: 'fire', stride: FLAMES }`.
  - `src/render/renderer.ts`: `IslandRenderer.frame` now passes `(this.scene, this.camera, this.sun, this.hemi, this.renderer.toneMappingExposure, this.look, this.graphics.postFx, this.time)` to `this.native.frame(...)`.
  - `src/render/native.ts`: fully upgraded with UVs (`packGeometry`), 2D texture packing (`packTexture` → `rt_tex` / `rt_drop_tex`), exterior quadrant point-light extraction (`extractEmitters`), slot-indexed delta compression (`FrameDelta`), 4-pass run sorting, sea uniforms + monsoon ripples, and post-FX / season / fog uniforms.
- **Rust & WGSL side is UNTOUCHED**:
  - `src-tauri/Cargo.toml`, `src-tauri/src/main.rs`, `src-tauri/src/rt/mod.rs`, `src-tauri/src/rt/scene.wgsl` are still on the old protocol (`INST_F32 = 24`, 36 B/vert `rt_geom` without UVs, old `HEAD` `rt_frame`, no `rt_tex`/`rt_drop_tex`).
  - **Do not run the desktop app in RT mode until Rust is updated to the new protocol below.**
- **Tests & Docs not yet added**:
  - No `tests/native-rt.test.ts`, no Rust `#[cfg(test)]` `naga` shader validation tests, and `docs/native-rt.md` has not been updated yet.

---

## Root-Cause Audit: Why RT Looked Bad Compared to WebGL

Auditing all of `src/render/` revealed four major visual gaps beyond the initial handoff notes:

1. **Terrain, rock, building, and foliage textures are 3D procedural (`src/render/surface.ts`), not 2D `mat.map`**:
   - WebGL grass, sand, earth skirts, rock crags, buildings, and trees have no UVs or 2D `mat.map`. Their rich mottling, rock strata, brick/plank/shingle courses, and screen-space bump normals come from a single deterministic `64×64×64` RGBA periodic value-noise 3D texture (`buildNoiseData(64)` with `mulberry32(0x9e3779b1 + ch * 7919)`, `CELLS = [4, 8, 16, 32]`, trilinear mipmaps) sampled at model/world position (`building` uses local `v.pos` so courses align with rotated walls; `ground`/`rock`/`foliage` use world `w.xyz`).
   - `materials.ts` also applies seasonal foliage tint (`U.foliage` — already multiplied into `tint` on CPU in `native.ts`) and upward-normal winter snow (`smoothstep(0.35, 0.7, n.y) * u_snow * snow_weight`, passed in `u.sky.w` and `emis.w`).
2. **Where 2D textures DO exist**:
   - **Footpaths (`src/render/footpaths.ts`)**: `PlaneGeometry(1, 1)` with `alphaMap` (`64×16` RGBA `DataTexture`) + per-instance `aWear` attribute. `packTexture` converts `alphaMap`-only materials to `(255, 255, 255, alpha)` so faded dirt edges stay warm brown instead of turning black, and `native.ts` folds `aWear` into per-instance `alpha`.
   - **Sea (`src/render/water.ts`)**: `uLand` (`192×192` Red `DataTexture` distance-to-land SDF, `ClampToEdge`) drives turquoise shallows, warm sand tint, caustics, lapping shore foam, and alpha (`0.6..1.0`) over underwater earth skirts. `native.ts` uploads `uLand` via `rt_tex` and assigns its `texId` directly to the sea instance.
3. **`MeshBasicMaterial`, `AdditiveBlending`, and `THREE.Fog(45, 125)`**:
   - Previously, `MeshBasicMaterial` (resident lanterns, lighthouse glow, hover ring, green/red synergy highlights, coins, mist, smoke puffs) was shaded with Lambert/PI, turning bright night glows and UI highlights dark. `native.ts` now marks them `SURF_UNLIT = 6` (tone-mapped basic) or `SURF_UNLIT_RAW = 7` (`toneMapped: false`).
   - Previously, `AdditiveBlending` meshes (fire flames, embers, fireflies, flood/fire warning rings, pulse domes, level-up light columns, rotating lighthouse beam) were skipped completely. `native.ts` now streams them as `PASS_ADDITIVE = 3`.
   - Distance fog (`THREE.Fog(fogColor, 45, 125)`) was absent, leaving a hard polygon edge on the 500×500 sea plane. `fogNear`/`fogFar` and `fog.rgb` are now in `U`.
4. **Night point lights must sit outside solid building walls**:
   - Averaging a building's `win` mesh vertices places the centroid *inside* the opaque cottage wall box, which would occlude 100% of shadow rays. `extractEmitters` in `native.ts` clusters `win`/`glow` triangles into up to 4 XZ quadrants and nudges each `+0.09` along its outward normal (`+0.03` Y).
   - TLAS flags split `FLAG_TLAS_SHADOW = 4` (mask `0x01`: terrain, skirts, mountains, trees, building `lit`/`leaf`/`sails`, walker `body`/`head`) from `FLAG_TLAS_REFLECT = 8` (mask `0x02`: clouds, `win` panes, `glow` bulbs), so shadow rays (`mask = 0x01`) never self-occlude on lantern bulbs/window panes while sea reflection rays (`mask = 0x03`) still reflect clouds and glowing night windows.

---

## Exact Binary Wire Protocol Now Emitted by `src/render/native.ts`

### 1. `rt_geom`
- Bytes `0..12`: `u32[3] = [id, verts, indices]`
- Bytes `12 .. 12 + verts * 44`: `f32[verts * 11]` laid out sequentially:
  - `pos`: `0 .. 3*verts` (stride 12, slot 0)
  - `nrm`: `3*verts .. 6*verts` (stride 12, slot 1)
  - `col`: `6*verts .. 9*verts` (stride 12, slot 2)
  - `uv`: `9*verts .. 11*verts` (stride 8, slot 3)
- Bytes `12 + verts * 44 .. 12 + verts * 44 + indices * 4`: `u32[indices]`
- **Note**: `BlasTriangleGeometry.first_index` must be updated from `verts * 9` to `Some(verts as u32 * 11)`.

### 2. `rt_tex` & `rt_drop_tex` (register both in `src-tauri/src/main.rs`)
- **`rt_tex`**:
  - Bytes `0..16`: `u32[4] = [id, width, height, flags]`
    - `flags`: bit 0 (`1`) = `wrapS == Repeat`, bit 1 (`2`) = `wrapT == Repeat`, bit 2 (`4`) = `srgb` (`Rgba8UnormSrgb` vs `Rgba8Unorm`)
  - Bytes `16 .. 16 + width * height * 4`: RGBA8 row-major pixels.
  - `id == 0` is reserved for a built-in 1×1 white opaque `(255, 255, 255, 255)` texture.
- **`rt_drop_tex`**: packed `u32` texture IDs to remove.
- Clear `TEXS`, `GEOS`, reflection slab, and delta cache inside `rt_enable(..., false)`.

### 3. Per-Instance Record (`INST_F32 = 28`, `112` bytes = `7 × vec4<f32>`)
16-byte aligned for both vertex attributes (`@location(4..10)`, slot 4) and `var<storage, read> inst_buf: array<Inst>`:
- `[0..16)`: `mat4` (`m0..m3`, column-major)
- `[16..20)`: `tint` `(r, g, b, alpha)` *(foliage tint and footpath `aWear` already folded in)*
- `[20..24)`: `emis` `(er, eg, eb, snow_weight)`
- `[24..28)`: `meta` `(geo_id, tex_id, surf_kind, flags)`
  - `surf_kind`: `0 = none`, `1 = ground`, `2 = rock`, `3 = building`, `4 = foliage`, `5 = water`, `6 = unlit`, `7 = unlit_raw`
  - `flags` (integer stored as `f32`):
    - bits `0..1` (`flags & 3`): `pass` (`0 = opaque`, `1 = water`, `2 = translucent`, `3 = additive`)
    - bit `2` (`4`): `FLAG_TLAS_SHADOW` → TLAS mask `0x01`
    - bit `3` (`8`): `FLAG_TLAS_REFLECT` → TLAS mask `0x02`
    - bit `4` (`16`): `FLAG_USE_VCOL` → multiply `v.col` in `vs` (`select(vec3(1.0), v.col, (flags & 16u) != 0u)`)

### 4. `rt_frame`
- **Bytes `0..16`** (`u32[4]`): `[magic, total_instances, patch_or_inst_count, light_count]`
  - `MAGIC_FULL = 0x5254_0000`
  - `MAGIC_DELTA = 0x5254_0001`
- **Bytes `16..32`** (`f32[4]`): `[clear_r, clear_g, clear_b, 1.0]`
- **Bytes `32..640`** (`608` bytes = `152` `f32`s = `38 × vec4<f32>` uniform struct `U`):
  | Float range | Field | Notes |
  |---|---|---|
  | `0..16` | `vp: mat4x4<f32>` | Current view-projection (GL clip z `-w..w`) |
  | `16..32` | `inv_vp: mat4x4<f32>` | Exact inverse of `vp` (handles `camera.setViewOffset`) |
  | `32..48` | `prev_vp: mat4x4<f32>` | **Filled by Rust** from previous frame's `vp` |
  | `48..52` | `sun: vec4<f32>` | `(dir.xyz, debug_flag)` — **Rust sets `.w = 1.0` if `GRIDTOWN_RT_DEBUG` set** |
  | `52..56` | `cam: vec4<f32>` | `(cam_pos.xyz, time_sec)` |
  | `56..60` | `prev_cam: vec4<f32>` | `(prev_cam.xyz, has_history)` — **Filled by Rust** |
  | `60..64` | `sun_col: vec4<f32>` | `(sun.color * intensity, sun_spread)` |
  | `64..68` | `sky: vec4<f32>` | `(hemi.color * intensity, U.snow.value)` |
  | `68..72` | `ground: vec4<f32>` | `(hemi.groundColor * intensity, SURF.detail.value)` |
  | `72..76` | `fog: vec4<f32>` | `(fog.rgb, exposure)` |
  | `76..80` | `post: vec4<f32>` | `(bloom_strength, vignette, saturation, light_count)` |
  | `80..84` | `tint_frame: vec4<f32>` | `(atmos_tint.rgb, frame_idx)` — **Rust fills `.w`** |
  | `84..88` | `sea_deep: vec4<f32>` | `(uDeep.rgb, night)` |
  | `88..92` | `sea_shallow: vec4<f32>` | `(uShallow.rgb, uRich)` |
  | `92..96` | `sea_foam: vec4<f32>` | `(uFoam.rgb, uExtent=28)` |
  | `96..100` | `screen: vec4<f32>` | `(w, h, 1/w, 1/h)` — **Filled by Rust** |
  | `100..104` | `sea_extra: vec4<f32>` | `(uMaxD=6, fog_near=45, fog_far=125, 0)` |
  | `104..152` | `ripples: array<vec4<f32>, 12>` | `(x, z, t0, 0)` monsoon rain ripples |
- **Bytes `640 .. 640 + light_count * 32`**: `light_count` (`0..=128`) `PtLight { pos_rad: vec4<f32>, col: vec4<f32> }`.
- **Remainder**:
  - `MAGIC_FULL`: `total_instances * 112` bytes.
  - `MAGIC_DELTA`: `patch_count` records of `(u32 slot_idx, [u8; 112])` (`116` bytes each).
    - If `cpu_instances.len() != total_instances * 112`, return `Err("delta desync")` (`native.ts` catches it, resets `FrameDelta`, and sends a full frame on the next tick).
    - If `patch_count == 0`, skip `write_buffer(&t.instances)`, `t.runs` rebuild, and `build_tlas`.

---

## Remaining Work: Rust + WGSL Multi-Pass Pipeline

1. **Dependencies & Commands**:
   - `src-tauri/src/main.rs`: register `rt::rt_tex` and `rt::rt_drop_tex`.
   - `src-tauri/Cargo.toml`: add `[dev-dependencies] naga = { version = "=31.0.1", features = ["wgsl-in", "msl-out"] }` (`naga 31.0.1` is already in `Cargo.lock`, so `cargo test` runs completely offline!).

2. **3D Noise Volume & Reflection Geometry Slab (`src-tauri/src/rt/mod.rs`)**:
   - Generate the `64×64×64` `Rgba8Unorm` 3D noise texture (`buildNoiseData` port + 7 periodic 2×2×2 box-filtered mip levels) once on `Gpu` init with a `Repeat` trilinear sampler.
   - Maintain a compact reflection storage slab (`geo_meta: array<vec4<u32>>`, `rt_verts: array<vec2<u32>>` packing `snorm8x4` normal + `unorm8x4` `color * 0.5`, `rt_indices: array<u32>`) synced on `rt_geom` (compacted if dropped dead space > 2 MB), plus `BufferUsages::STORAGE` on `t.instances` so water reflection rays can fetch exact triangle vertex colors, normals, snow, and emissive windows via `hit.instance_custom_data`, `hit.primitive_index`, `hit.barycentrics`, and `hit.object_to_world`.
   - Group runs by `(pass, geo_id, tex_id)` and bind `@group(1)` per-run texture bind group (`tex0` = 1×1 white; water binds `uLand`).

3. **5-Pass Linear HDR Frame (`scene.wgsl` + `post.wgsl`)**:
   - **Pass 1 (1× Opaque RT Prepass)**: `depth_1x` (`Depth32Float`, `RENDER_ATTACHMENT | TEXTURE_BINDING | COPY_SRC`), `gbuf` (`Rgba16Float`: `geom_nrm.xyz, ao_raw`), `rt_light` (`Rgba16Float`: `pt_light.rgb, sun_vis_raw`). Runs only `pass == 0` opaque lit runs (`surf_kind < 6`), with frame-animated PCG seed (`frame_idx * 747796405u`), 4 AO rays (`AO_RANGE = 0.6`, mask `0x01`), 4 sun cone rays (`u.sun_col.w`, mask `0x01`), and point-light loop keeping top 2 contributors + weighted reservoir sample for any remaining lights (up to 3 shadow rays, mask `0x01`, `tmax = dist - 0.04`).
   - **Pass 2 (1× Denoise in `post.wgsl`)**:
     - `fs_temporal`: reconstruct `world` from `depth_1x` + `inv_vp`, reproject with `prev_vp`, validate against `prev_depth_1x` and `prev_nrm`, blend ~88% history into unblurred ping-pong `hist_light[ping]` / `hist_gbuf[ping]` (keep temporal history **unblurred** so shadows never bleed across frames).
     - `fs_atrous1` & `fs_atrous2`: 2-step (step=1, step=2) normal+depth edge-stopping à-trous bilateral filter downstream of temporal history into `denoised_light` & `denoised_ao`.
     - Copy `depth_1x -> prev_depth_1x` at end of command encoder and flip `t.ping ^= 1`.
   - **Pass 3 (4× MSAA Main HDR Pass)**: `hdr_msaa` (`Rgba16Float`, `sample_count: 4`) resolving to `hdr_resolved` (`Rgba16Float`, `sample_count: 1`), `depth_msaa` (`Depth32Float`, `sample_count: 4`). Clear `hdr_msaa` to linear `u.fog.rgb` so fogged horizon and sky tone-map identically. Four pipelines in order:
     - `opaque` (`depth_write: true`, `blend: None`)
     - `water` (`depth_write: true`, `blend: ALPHA_BLENDING` — blends `0.6..1.0` over underwater earth skirts; vertex wave displacement + `water.ts` depth gradient/sand/caustics/foam/specular/sparkles/ripples + 1 closest-hit reflection ray `RAY_FLAG_NONE`, `mask = 0x03`)
     - `blended` (`depth_write: false`, `blend: ALPHA_BLENDING` — footpaths, mist, glass, ponds, smoke, hover/synergy rings, ghost)
     - `additive` (`depth_write: false`, `blend: ADDITIVE` — flames, embers, fireflies, warning rings, pulses, light columns, lighthouse beam)
     - Opaque lit pixels read `(denoised_light, denoised_ao)` with a 2×2 depth/normal-weighted tap (eliminates MSAA silhouette halos), apply `surface.ts` 3D procedural `gt_detail` + screen-space bump + winter snow, and fog to `u.fog.rgb`.
     - `SURF_UNLIT_RAW` (`toneMapped: false`) divides by `max(u.fog.w, 0.25)` so exposure doesn't dim glows/UI rings while HDR > 1.0 feeds Bloom.
   - **Pass 4 (HDR Bloom Pyramid, `post.wgsl`)**: 4 mips (`w/2..w/16`, `Rgba16Float`), soft-knee threshold `0.94` (`knee = 0.2`) + 13-tap Karis downsample, 3×3 tent additive upsample. Skip completely when `u.post.x <= 0.001` (`postFx` off) and bind a 1×1 black dummy view.
   - **Pass 5 (Composite + Atmosphere + Khronos Neutral Tonemap → sRGB Swapchain)**: `hdr_resolved + bloom * u.post.x`, apply `postfx.ts` saturation (`u.post.z`), `uTint` (`u.tint_frame.rgb`), vignette (`u.post.y`), `* exposure` (`u.fog.w`, defaulting to `1.0` if `<= 0` before first `rt_frame`), then `neutral()`. Support `GRIDTOWN_RT_DEBUG=1` (`u.sun.w > 0.5`) showing denoised `(1 - ao, sun_vis, length(pt_light))`.

4. **Tests & Verification**:
   - Add `tests/native-rt.test.ts` (testing `packGeometry`, `packTexture`, `extractEmitters`, `FrameDelta`, `vp`/`inv_vp` round-trip with `setViewOffset`).
   - Add `#[cfg(test)]` in `src-tauri/src/rt/mod.rs` validating `scene.wgsl` and `post.wgsl` through `naga` (`Capabilities::RAY_QUERY`) + `naga::back::msl::write_string` with `lang_version: (2, 4)`, plus noise & delta patching unit tests.
   - Update `docs/native-rt.md`.
   - Run all 4 checks: `npx tsc --noEmit`, `npx vitest run`, `cd src-tauri && cargo test && cargo check`, `npx tauri build`.

---

## Verified `wgpu =31.0.1` & `naga =31.0.1` Gotchas (Already Checked in Local Registry Sources)

- `queue.write_texture` takes `wgpu::TexelCopyTextureInfo` and `wgpu::TexelCopyBufferLayout`.
- `TextureDescriptor` requires `texture_binding_view_dimension: None`; `RenderPipelineDescriptor` uses `multiview_mask: None`; `RenderPassColorAttachment` requires `depth_slice: None`; `PipelineLayoutDescriptor` takes `bind_group_layouts: &[Option<&BindGroupLayout>]` and `immediate_size: 0`.
- `wgpu::TlasInstance::new(blas, transform, custom_data, mask, intersection_index, flags)` — **3rd argument** is `custom_data` (24-bit, exposed as `hit.instance_custom_data` on Metal via `get_committed_user_instance_id()`).
- Water reflection ray queries **must** use `RAY_FLAG_NONE` (`0u`), NOT `RAY_FLAG_TERMINATE_ON_FIRST_HIT`.
- **WGSL uniform control flow**: compute `dpdx(i.world)` and `dpdy(i.world)` at the top of `fs` before any `surf_kind` branching, and use `textureSampleLevel` inside conditional branches.
- **RenderPass attachment hazard**: keep two bind groups (`bind0_pre` with 1×1 dummy textures for `denoised_*`/`depth_1x`, and `bind0_main` with the real views) so Pass 1 never binds `depth_1x` as both depth attachment and sampled texture.
- **Offline MSL test**: macOS sandbox blocks Metal GPU adapters (`rt-probe` returns `NotFound`), so `naga::back::msl` in `cargo test` is the offline validator — pass `naga::back::msl::Options { lang_version: (2, 4), ..Default::default() }` or `naga` will fail with `UnsupportedRayTracing` (default is Metal 1.0).
