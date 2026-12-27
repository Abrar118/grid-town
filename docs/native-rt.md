# Native ray-traced renderer (desktop app only)

Status: steps 1 and 2 (first cut) confirmed on the Mac: the island draws natively, with no smears in either mode. Next: step 3. Windows is parked. Step 0 is done on the M5 Pro.

## Why native

As of Dec 2026, no browser or OS webview gives a web page access to RT cores. That covers WebGL, WebGPU, and the WKWebView and WebKitGTK views that Tauri uses. So hardware ray tracing has to run as Rust code inside the Tauri app. The web build keeps the Three.js renderer.

MetalFX is not a ray tracer. It is Apple's upscaling, frame-generation and denoising tool. We use it on the Mac to render rays at a lower resolution and upscale the result.

## Step 0: the probe (`native/rt-probe`)

`cargo run --release` inside `native/rt-probe` checks the GPU in three stages:
1. Does the GPU expose `wgpu::Features::EXPERIMENTAL_RAY_QUERY`?
2. Can it open a device with that feature?
3. Can it build a BLAS and TLAS and cast 4096 rays at one triangle from a compute shader?

Result on the M5 Pro (Metal): all three pass, with 2080 of 4096 rays hitting. That is the exact count for a half-square on a 64×64 grid. Step 0 still has to be run on the RTX 5060 Ti PC, which runs Windows (DX12 first, Vulkan as a fallback).

## Architecture: JS owns the scene, Rust owns the pixels

Rewriting the 6.3k lines of `src/render` in Rust would be a huge job and would leave two copies of every model. So the split is:

- **Three.js keeps building and animating the scene.** That covers every model, walkers, particles, the season tint and time of day. In native mode it stops drawing; the WebGL canvas is hidden.
- **A bridge (`src/render/native/bridge.ts`) streams the scene to Rust:**
  - Each geometry is sent once and stored by id, as raw `Float32Array` positions, normals and colours via Tauri's binary IPC.
  - Each frame sends only what changed: instances added, removed or moved (mesh id, matrix, material id).
  - It also sends the camera, the sun and moon, the window and lantern lights, and the time-of-day look.
  - Walkers and particles are the only per-frame traffic, roughly 30 KB per frame.
- **A Rust crate (`src-tauri/src/rt/`)** draws into a wgpu surface on the window's native view. A transparent webview on top keeps all of today's HTML UI as it is (cards, HUD, modals, fx labels).
  - On macOS only the WKWebView goes transparent, and only in native mode (see step 1 below).

### Frame (wgpu, ray queries)

1. Draw a G-buffer: albedo from vertex colour, normal, depth and motion. This is plain rasterising, with flat shading to match the current look.
2. Ray-trace from each pixel:
   - Soft sun and moon shadows from an area light, 1 ray per pixel.
   - Short-range ambient occlusion, 1 ray.
   - Shadowed point lights for night windows and lanterns (importance-sampled, 1 ray).
   - One bounce of diffuse colour, at half resolution.
3. Water: port the sea shader to WGSL, then ray-trace mirror reflections of the island and sky, plus refraction tint over the shallows.
4. Accumulate over time, reprojecting with motion vectors, then run an à-trous denoiser.
5. Tone-map (Khronos Neutral, as now), add bloom, then upscale:
   - Mac: MetalFX temporal upscaler, reached through `objc2-metal-fx` on the Metal texture that wgpu `as_hal` returns.
   - PC: a WGSL temporal upscaler, or native resolution if the GPU has the headroom.

Acceleration structures:
- One BLAS per unique geometry, compacted once built.
- One TLAS for all instances, rebuilt with `PREFER_FAST_BUILD` when they change (one per frame slot). A few thousand instances costs about 1 ms of GPU time.

## Steps

| # | Step | Done when |
|---|------|-----------|
| 0 | GPU probe | Passes on the M5 Pro ✅ and the RTX PC (Windows) — Windows build type-checks ✅ |
| 1 | Window plumbing: wgpu surface under a transparent webview; a Graphics setting "Renderer: WebGL / Ray traced" that only shows when the probe passes | The native clear colour shows behind the HUD on the Mac and the PC |
| 2 | Scene bridge plus raster G-buffer | The native image matches the WebGL image, unlit, from the same camera |
| 3 | RT shadows, AO and night lights, with the denoiser | Stable image at 60 fps at 1440p |
| 4 | Water with RT reflections | The island reflects in the sea |
| 5 | MetalFX (Mac) and temporal upscale (PC) | Under 8 ms per frame on both machines |
| 6 | `snapshot()` reads the native frame back for postcards, falls back cleanly, and ships in the release build | Full run played in ray-traced mode |

## Step 1 as built

- `src-tauri/src/rt/mod.rs`:
  - `rt_probe` opens the GPU once, with ray queries on, and returns `{supported, adapter, backend}`.
  - `rt_enable(on)` creates or drops a wgpu surface on the `main` window, on the main thread, and clears it to teal.
  - The window's `Resized` event reconfigures and redraws.
- macOS: wgpu adds its `CAMetalLayer` as the top sublayer of the content view, so `metal_layer_to_back` moves it to index 0, under the WKWebView.
- No `transparent` window. A transparent NSWindow or WKWebView left ghost trails wherever the tooltip moved, even in WebGL mode. So the window stays opaque, and `webview_transparent` turns off the WKWebView's `drawsBackground` (the same private key wry uses) only while native mode is on.
- `src/render/native.ts`:
  - Calls Tauri through `__TAURI_INTERNALS__.invoke`, so no npm dependency is needed.
  - When on, it adds `html.gt-native`, which makes the page transparent and sets the WebGL canvas to `opacity: 0`. The canvas stays in place so pointer picking still works.
  - The choice is saved in localStorage `grid-town:renderer`.
- Settings: a "Renderer: WebGL / Ray traced" row is added only when the probe passes. It never appears in the browser build.
- Three.js still draws while hidden. Stopping it is part of step 2.

## Step 2 first cut

- `NativeScene` (in `src/render/native.ts`) walks the visible scene every frame.
  - It sends each `BufferGeometry` once, through `rt_geom` (raw binary IPC): position, normal and colour as f32x3 each, then u32 indices. A disposed geometry is removed with `rt_drop`.
  - Each frame it sends `rt_frame`: view-projection, sun direction, clear colour, then 21 floats per instance (matrix, tint, geometry id), grouped by geometry.
  - If the previous frame is still in flight, the new frame is skipped.
- Skipped: Points, sprites, additive or other non-normal blending, and nearly invisible materials. Shader materials such as the sea get a flat water tint.
- Rust draws each geometry as one instanced call per group: vertex colour × tint, a simple sun term and a depth buffer.
- Still to do: textures (terrain maps), deltas instead of the full list, and timing the IPC.

## Step 3, first cut (shadows and AO)

- Each geometry gets a BLAS when `rt_geom` uploads it: OPAQUE triangles, indices read from the same buffer, PREFER_FAST_TRACE.
- `build_tlas` rebuilds the TLAS every frame with one instance per drawn instance (PREFER_FAST_BUILD). Its capacity grows to the next power of two.
- The device now uses `adapter.limits()`. The "minimum supported" acceleration-structure limits are too small for one island.
- `scene.wgsl` traces from the raster pass's fragment shader. There is no separate G-buffer yet.
  - 4 cosine-weighted AO rays over 0.6 units.
  - 4 shadow rays inside a small cone around the sun.
  - Each pixel gets its own noise from a pcg hash. No temporal accumulation or denoiser yet, so expect fine grain.
- GPU validation errors are logged (`wgpu: …` on stderr) instead of crashing the app.
- Lighting now follows three.js, and day/night drives it:
  - Sun or moon colour × intensity.
  - Hemisphere sky and ground light, with Lambert = albedo/π.
  - Per-material emissive: windows at night, and the cloud glow.
  - Exposure from `toneMappingExposure`, then Khronos Neutral, written to an sRGB surface.
- An instance is now 24 floats; the extra 3 hold emissive colour.
- Switching to WebGL keeps the native surface and only pauses it. Dropping the surface left its CAMetalLayer attached, and the next surface's layer ended up underneath it, which froze the picture.
- See-through materials (tint alpha < 1, such as the fog over wild land) are sent last. They draw with an alpha-blended pipeline that does not write depth, and are left out of the TLAS so they cast no shadows.
- Debug: start the binary with `GRIDTOWN_RT_DEBUG=1` to colour pixels by ray results. Red = AO hits, green = sun visible, blue = N·L.
- Still to do: shadowed point lights for night windows and lanterns, a denoiser with temporal accumulation, textures, and only sending what changed each frame.

## Anti-aliasing

No MSAA (see Performance). The vertex shader jitters the projection by a 16-point Halton offset per frame and `post.wgsl` accumulates it (0.9 history, 3x3 clamp), so edges converge to supersampled quality when the camera rests. Reprojection uses the unjittered matrices.

## Windows / RTX setup (working, 2026-12-20)

Verified on the RTX 5060 Ti PC: `rt-probe` passes (2080 / 4096 rays), and `npm run desktop` with Renderer → Ray traced shows the island under the HTML UI. wgpu's default adapter pick there is **Vulkan**, not DX12 (both backends report ray queries; the in-app probe shows which one is used). The WebView2 piece is `webview_transparent` in `src-tauri/src/rt/mod.rs`, which sets the controller's default background to alpha 0 while native mode is on. The window needs no `transparent` flag. DX12 also works: the app honours `WGPU_BACKEND=dx12` (or `vulkan`), and with it the island draws under the UI on DX12 too. `rt-probe` ignores that variable. Not yet checked: long-session stability and frame-rate numbers.

Standard path: DX12 with DXR 1.1 inline ray queries (`RayQuery` in SM 6.5). wgpu 31 exposes `EXPERIMENTAL_RAY_QUERY` on DX12 only when the GPU reports `D3D12_RAYTRACING_TIER_1_1` **and** the shader compiler reaches SM 6.5 (`wgpu-hal/src/dx12/adapter.rs`). The default compiler is `Auto`, which falls back to FXC (SM 5.1) when DXC is missing. That would report "unsupported" even on an RTX card. Both crates therefore enable wgpu's `static-dxc` feature on Windows. Vulkan (`VK_KHR_ray_query`) is the fallback: set `WGPU_BACKEND=vulkan`.

On the PC:
1. Install the latest NVIDIA Game Ready driver. The RTX 5060 Ti reports DXR tier 1.1.
2. Install Visual Studio Build Tools with "Desktop development with C++" (MSVC plus the Windows SDK) and the "C++ ATL for latest v143 build tools (x86 & x64)" component (the static DXC needs `atls.lib`).
3. Install Rust with rustup, using the default `x86_64-pc-windows-msvc` toolchain. Install Node LTS.
4. WebView2 is preinstalled on Windows 10 and 11.
5. Step 0: run `cargo run --release` in `native/rt-probe`. Expect an RTX adapter (`Dx12`), with ray queries supported and 2080 of 4096 rays hitting. If it fails, retry with `WGPU_BACKEND=vulkan`.
6. Step 1: run `npm install`, then `npm run desktop`. In Settings, pick Renderer → Ray traced. The teal clear colour should show behind the HUD. Tauri's `transparent` flag is supported on Windows, so no extra flag is needed.
7. Known unknown: WebView2 transparency over a DX12 swapchain on the same HWND. Wry's `wgpu` example and the FabianLars `tauri-v2-wgpu` demo report that it works on Windows. If the webview turns opaque, check `background_color` and that the page's `html` and `body` really are transparent.

## Risks

- wgpu ray queries are marked experimental and their API changes between versions. Pin the exact wgpu version.
- A transparent webview over a native surface: on macOS this uses WKWebView, and on Windows WebView2, whose transparent background Tauri supports. Linux (WebKitGTK) is out of scope for ray tracing and keeps the WebGL renderer.
- Tauri's binary IPC has a cost on every frame. Keep per-frame traffic to deltas, and measure it in step 2.

## Denoiser and water (2026-12-27)

One AO ray and one sun ray per pixel are filtered SVGF-style, on the lighting only, so textures and edges stay sharp.

1. Opaque pass (`scene.wgsl fs_gbuf`): writes `base` (albedo / PI, with bumps and normal maps folded in), `add` (emission and fog), geometric normal + view depth, and motion, with no ray tracing.
2. Lighting pass (`scene.wgsl fs_light`): one fullscreen pass that reads the G-buffer and traces one AO ray and one sun ray per visible opaque pixel. Final colour = `base * light + add`.
3. `denoise.wgsl`: reproject the light (rejected by normal and depth, clamped to the new frame's neighbourhood so moving things leave no shadow trails, variance from luminance moments), 4 a-trous passes (steps 1, 2, 4, 8; 3x3 taps; pixels with no variance are skipped), then resolve.
4. Water (`fs_water`), translucent and additive surfaces (`fs`) are drawn over the result against the same depth; their light is not filtered.

Samples are interleaved gradient noise in screen space plus the R2 sequence over frames.

The sea is the current `water.ts` look with gradient noise and five directional waves; value noise is left only in `cloud()`, which must match `CLOUD_GLSL`.

Testing: `GRIDTOWN_RT_SHOT=<path>` writes the final image (PPM) at frame `GRIDTOWN_RT_SHOT_FRAME` (default 120) and again 16 frames later (`<path>.2`, same jitter, so differences are noise or movement).

## Parity pass (protocol v2, shading, HDR post)

- Wire protocol v2, described below (UVs, `rt_tex`, 28-float instances, full/delta frames, point lights). TS tests: `tests/native-rt.test.ts`; shader validation: `cargo test` (naga → MSL for `scene.wgsl`, `denoise.wgsl` and `post.wgsl`).
- `scene.wgsl`: hash-noise port of `surface.ts` detail + snow, linear fog, point lights (≤4 shadow rays), `water.ts` sea port with one reflection ray. Outputs linear HDR.
- `post.wgsl`: temporal anti-aliasing (0.9 history, 3x3 clamp, reprojection from the scene depth), 4-mip bloom, `postfx.ts` composite, exposure + Khronos Neutral.
- 1 sun-shadow + 1 AO ray per pixel per frame (accumulated). ~42 FPS at 2x HiDPI on M5 Pro (was ~23).
- Stars, sea depth, bloom gain and point-light shadows were closed in the Performance pass below.

## Performance

Measure with `GRIDTOWN_RT_TIMING=1` (Rust logs every 60 frames: CPU parse, upload + TLAS, surface acquire, encode + submit, whole `rt_frame`, call interval; GPU time of the TLAS build, each pass (timestamp queries, resolved after the frame has finished) and MetalFX, and submit-to-done wall time of one sampled frame on an idle queue; JS pack cost and `rt_frame` round trip via `rt_log`). Run the bundled app directly, in the background, and kill it after ~15 s. `localStorage['grid-town:rt-timing']` turns on the JS line alone (browser console).

Measured on M5 Pro, 2880x1800, island behind the title screen (the display is 60 Hz, so intervals cap at 16.7 ms):

| | before | after |
|---|---|---|
| GPU scene pass | 21.5 ms | 5.9 ms |
| GPU submit to done | ~35-40 ms (queued) | 7.1 ms |
| CPU `rt_frame` | 21.5 ms (all in surface acquire, i.e. waiting on the GPU) | 1.8 ms |
| JS pack | 0.3-0.4 ms | 0.8 ms |
| frame interval | 23.3 ms (43 fps) | 16.7 ms (60 fps, vsync) |

What the numbers showed: CPU and IPC were never the limit (parse 0.03 ms, upload + TLAS 0.3 ms, JS pack under 1 ms); the GPU scene pass was. Skipping work in the shader (temporary mask, removed) gave: AO ray 3.5 ms, sun ray 2.3 ms, surface noise 3.2 ms, sea 2.8 ms, point lights 0 ms (daytime), everything skipped 7.5 ms. Turning 4x MSAA off took the full shader from 21.2 ms to 6.6 ms: the fragment work, rays included, ran far more often than once per pixel with MSAA on this GPU (many small triangles; per-triangle shading at edges), so it was the dominant cost, not the rays themselves.

Changes kept:
- **No MSAA, temporal jitter instead.** Colour and depth are single-sample; `scene.wgsl` jitters clip xy by a Halton offset, `post.wgsl` accumulates it with 0.9 history.
- **Resolution setting.** JS sends `min(dpr, renderScale) / dpr` in uniform 103; the scene, history and bloom targets are that fraction of the surface and the composite samples the history with a linear filter. The remaining GPU time is mostly geometry (about 5 ms with all fragment work removed), so lowering the scale buys little on this scene, but it follows the WebGL setting.
- **Point lights.** One shadow ray per pixel, for a light picked in proportion to its contribution; the estimate is `total - c_k / p_k` when that ray is blocked (unbiased, exact for one dominant light). Was up to 4 rays plus a loop over every light. Not measurable by day (no lights on); it matters at night.
- **Sea writes depth** (three.js's transparent sea does too), so the temporal pass reprojects it with real depth instead of rotation only.
- **Stars** (`Starfield` marks `points.userData.rtStars`): `native.ts` emits one additive camera-facing quad per star, sized in CSS pixels like the WebGL point sprites, with the same falloff texture and twinkle, in the existing additive pass.
- **Bloom.** UnrealBloomPass (radius 0.42) weights its 5 levels 0.66 / 0.63 / 0.6 / 0.57 / 0.54, 3.0 in total; 4 levels at gain 0.75 sum to the same. Kept the gain, set the prefilter knee to Unreal's smoothWidth 0.01.

Not tried: a depth-only prepass for opaque geometry. Apple GPUs already shade only the visible opaque fragment, and the fragment cost is no longer the bottleneck. Not verified by eye: AA quality in motion and the night point-light and star look (no screenshots were allowed).

## Wire protocol (`src/render/native.ts` → `src-tauri/src/rt/`)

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
- **Bytes `32..672`** (`640` bytes = `160` `f32`s = `40 × vec4<f32>` uniform struct `U`):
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
  | `100..104` | `sea_extra: vec4<f32>` | `(uMaxD=6, fog_near=45, fog_far=125, render_scale)` |
  | `104..152` | `ripples: array<vec4<f32>, 12>` | `(x, z, t0, 0)` monsoon rain ripples |
  | `152..156` | `plain_sky: vec4<f32>` | `(plain fog rgb, cloud shadow strength)` |
  | `156..160` | `upscale: vec4<f32>` | `(jitter.x, jitter.y, factor, 0)` — JS writes the factor at `158`, **Rust fills the rest** |
- **Bytes `672 .. 672 + light_count * 32`**: `light_count` (`0..=128`) `PtLight { pos_rad: vec4<f32>, col: vec4<f32> }`.
- **Remainder**:
  - `MAGIC_FULL`: `total_instances * 112` bytes.
  - `MAGIC_DELTA`: `patch_count` records of `(u32 slot_idx, [u8; 112])` (`116` bytes each).
    - If `cpu_instances.len() != total_instances * 112`, return `Err("delta desync")` (`native.ts` catches it, resets `FrameDelta`, and sends a full frame on the next tick).
    - If `patch_count == 0`, skip `write_buffer(&t.instances)`, `t.runs` rebuild, and `build_tlas`.

## WebGL parity for the Blender models (2026-12-26)

Added to the protocol; where this differs from the sections above, this is current.

- Uniform block `U` is 40 `vec4`s (header 672 bytes). Floats `152..156`: plain (not pre-inverted) fog rgb for the sea's sky reflection, and cloud shadow strength.
- Instance flag bits: `32` ground texture projected from world space (one `rt_tex` per layer), `64` normal map, `128` pond shading, `256` `uv.x` is the vertex alpha.
- `rt_tex` flag `8`: a same-sized normal map follows the colour image. Rust builds mipmaps on upload.
- The sky HDR's ambient light is averaged in JS (`skyLight` in `sky.ts`) and added to the hemisphere colours.
- The High+ colour grade is in `post.wgsl`, signalled by saturation 1.15.
- Not ported: roughness/specular on land and buildings, contact-shadow decals (rays cover them), tilt-shift blur, wind sway on trees.

## Upscaling (step 5, Mac) (2026-12-27)

- `src-tauri/src/rt/upscale.rs` is the only file that knows MetalFX and DLSS. Each has `name`, `new(device, input, output)`, `input()` (the render size) and `encode(encoder, inputs, jitter, reset)`.
- DLSS Super Resolution (cargo feature `dlss`, Windows, built as in `WINDOWS.md`; not yet run on an RTX card): `dlss_wgpu` 7.0.0 opens Vulkan with NGX's extensions, and if that or DLSS fails wgpu opens the GPU as usual. Quality / Balanced / Performance are DLSS's modes of the same names, at the render size DLSS asks for. Flags: HDR, motion vectors at render size, auto-exposure. Jitter and motion conventions match the MetalFX inputs below. `encode` returns DLSS's own command buffer, submitted right after the encoder's.
- The G-buffer, denoiser and forward pass run at output size x factor (Quality 0.67, Balanced 0.58, Performance 0.5, the default). MetalFX temporal replaces `fs_temporal`; bloom and composite run at output size. Off, or a Mac without MetalFX, keeps the old path.
- Inputs: HDR colour, depth (not reversed: far = 1), motion (RG16F, previous minus current in UV), jitter in render pixels as `(+x, -y)`. Any other sign blurs a still camera.
- Moving things get true motion from the previous frame's instance matrix. No reactive mask: boats and walkers showed no trails.
- Scene textures use a mip bias of log2(factor). The jitter cycle is 8 / factor² frames.
- The framework is weak-linked, so the app still starts where it is missing. The command buffer for MetalFX is its own, submitted between wgpu's two.
- Point lights are binned on the CPU into a 32 x 32 ground grid (`light_grid`), so a night pixel only loops over the lights that reach it. Same picture; at night it took Off from 20 to 15 ms.

### Frame cost (2026-12-27)

- Two frames are in flight, so what one frame writes must not be read by the frame before it. Uniforms, instance and light buffers, the TLAS, depth, HDR colour and motion all exist twice and take turns. Sharing them made the GPU run one frame at a time.
- The raster passes skip instances whose box is outside the view. The TLAS keeps them, so off-screen things still cast shadows.
- Opaque surfaces are lit in one fullscreen pass (`fs_light`) from the G-buffer, because tracing in the triangle pass lit each pixel several times.
- Each kind of surface has only its own code in its shader (the sea uses `fs_water`).
- The sea is 2 triangles.
- GPU ms per frame on an M5 Pro, offscreen, Performance, for a town of 81 buildings: 4.7-4.8 at 2880x1800; at 3600x2260, 9.9 -> 6.9 by day and 10.4 -> 7.1 by night. MetalFX itself is about 1 ms of that in the window and 2 ms fullscreen.
- Not done: turning off wgpu's loop and ray-query shader checks would save 4-8%, at the price of `unsafe` and undefined behaviour on a NaN ray.
