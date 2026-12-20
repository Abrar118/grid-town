# Handoff Note for Claude — Grid Town

**Project root:** the repository root
**Last updated:** 2026-12-19 17:38 +06
**Status:** All changes complete, visually verified in Chrome, tests passing, production web bundle & macOS `.app` rebuilt.

---

## 1. Where You Left Off vs. Current State

Your last session stopped on a usage limit right after your background subagent landed the initial day/night cycle and walking residents (`src/render/daynight.ts`, `walkers.ts`, `fireflies.ts`, `tests/render-walkers.test.ts`), before code review, browser verification, docs updates, and the macOS rebuild.

Since then, the following work has been completed and verified:
1. **Reviewed, fixed, and visually verified** the day/night cycle & walking residents.
2. **Implemented the PC graphics upgrade** requested by the user: high-poly geometry, HDR post-processing (4× MSAA + warm bloom), ambient seasonal/night effects, upgraded water shader, a live parchment **Graphics Settings** modal, and smooth-gameplay performance & camera-control optimizations.
3. **Updated docs** (`README.md`, `docs/design.md`) and **rebuilt** both `dist/` and `src-tauri/target/release/bundle/macos/Grid Town.app`.

### Current Verification Snapshot
- `npx tsc --noEmit -p .` — **0 errors**
- `npx vitest run` — **12/12 test files, 119/119 tests passing** (`src/core/` rules and balance targets `[50, 130, 220, 315]` are untouched)
- `npm run build` — **clean** (`dist/`)
- `npx tauri build --bundles app` — **clean** (`src-tauri/target/release/bundle/macos/Grid Town.app`, 4.90 MiB, Dec 19 17:25)
- **Headless Chrome visual verification** — zero runtime errors and zero console warnings across Low vs. Ultra (Spring day, dusk, midnight with HDR bloom + stars, Winter snowfall, daytime postcard `snapshot()` taken from midnight, and the Graphics Settings modal + FPS counter running at 60 FPS on Ultra).

---

## 2. File-by-File Map of Changes Since Your Last Turn

### Day/Night & Walkers Polish
- `src/render/walkers.ts`
  - Fixed wide zigzagging across empty hexes: `VIA = 0.66` now only swings around tiles with `b.building`; empty open hexes use `0.06` (straight) / `0.16` (turn).
  - Eliminated the 1-frame lateral jump and 180° snap when leaving destinations: initialized heading from the initial path tangent, tapered lateral lane offset to `0` near doors (`endFade`), and added damped angular yaw turning.
  - Added `setGraphics(detail, castShadow)` for higher-poly 18-segment bodies (with rounded shoulders), 18×12 heads, subdivided lanterns, and real walker shadow casting on High/Ultra.
- `src/render/water.ts`
  - Tightened night moonlight sea glitter (`smoothstep(0.86, 0.99, ... * 1.3) * 0.28`) so glints stay crisp instead of blotching the sea.
  - Upgraded vertex/fragment shaders with analytical wave normals, Fresnel sky reflection, Blinn-Phong sun/moon specular shimmer, and shallow-water shore caustics (`uRich`), plus configurable sea mesh subdivision (`84`–`220`) and billowy detail-2 clouds with vertical bobbing.
- `src/render/renderer.ts`
  - `snapshot()` now hides `stars` and `motes` alongside `fireflies`/hover/ghost during daytime postcard capture and re-renders the restored time-of-day look in `finally` so finishing a run at night never flashes daylight on the live canvas for a frame.
  - Uses `THREE.PCFShadowMap` (Three `0.187.0` removed `PCFSoftShadowMap`, avoiding deprecation warnings).

### PC Graphics Settings & High-Poly Geometry
- `src/render/graphics.ts` *(new)* & `src/storage.ts`
  - `GraphicsSettings` schema with 4 presets (**Low**, **Medium**, **High** *(new PC default)*, **Ultra**) + **Custom** detection, controlling `meshDetail` (`low` / `medium` / `high`), `shadows` (`off` / `low` 1024 / `high` 2048 / `ultra` 4096), `postFx`, `ambientFx`, `renderScale` (`1` / `1.5` / `2`), and `showFps`.
  - Persisted in `localStorage` under `grid-town:graphics` (`loadGraphics` / `saveGraphics`).
- `src/render/geom.ts`, `src/render/terrain.ts`, `src/render/buildings.ts`, `src/render/cellfx.ts`
  - `beveledHexTopGeom()` (pointy-top `LatheGeometry` chamfer) for sunlit hex tile rims on Medium/High.
  - `applyContactAO()` baked vertex contact AO near ground creases (`y = 0..0.15`) on buildings, trees, and mountain bases (zero runtime GPU cost).
  - High-poly sculpted alpine peaks (`18×9` with ridge harmonics), 5-tier pines, multi-puff smooth canopies, 5-petal blossom flowers & 5-blade grass tufts with higher meadow density, pebbled pond rims, `Builder` round-segment scaling (preserving `seg <= 4` pyramids/flags and `seg === 6, r >= 0.6` hex pads) + roof ridge beams, smoother mist/smog puffs & 20-seg coins, and `384×384` beveled card thumbnails.

### Post-Processing & Ambient Effects
- `src/render/postfx.ts` *(new)* & `src/render/materials.ts`
  - Linear-HDR post-processing wired into Three `0.187.0`'s built-in `WebGLRenderer.setEffects([atmospherePass, bloomPass])` (`outputBufferType: THREE.HalfFloatType`).
  - `atmospherePass` (`ShaderPass`, `needsSwap = true`) resolves 4× MSAA `targetScene` into single-sampled `targetA` with subtle vibrance & corner vignette; `UnrealBloomPass` (`threshold = 0.94`, time-of-day strength) adds warm glow to lit night windows, lanterns, fireflies, lighthouse beams, and sparks without washing out daytime tiles.
  - Boosted `glow`, `lantern`, and `firefly` colors `1.35–1.45×` into HDR.
- `src/render/ambient.ts` *(new)* & `src/render/effects.ts`
  - `Starfield`: 420 twinkling GPU stars on an upper sky dome fading in with `U.night` (and dimmed in rain).
  - `SeasonalMotes`: zero-CPU GPU vertex-animated particles (`240` High / `380` Ultra) for falling Winter snowflakes, drifting Spring blossom petals, and Summer sunlit motes.
  - `Rain.setDensity(frac)` scales Monsoon rain via `setDrawRange` (up to 1400 lines).

### Graphics Settings UI & Smooth Gameplay
- `src/ui/settings.ts` *(new)*, `src/ui/hud.ts`, `src/ui/modals.ts`, `src/ui/hand.ts`, `src/ui/tooltip.ts`, `src/ui/ui.ts`, `src/ui/dom.ts`, `src/ui/styles.css`, `src/main.ts`
  - Parchment **Visuals & Performance** modal accessible from the HUD sliders icon, the Title screen `Graphics: <Preset>` link, or the **`G`** shortcut; updates the live 3D island in place (`renderer.setGraphics()`) without replaying the island intro (`introT0` preserved) or resetting camera, and refreshes card thumbnails (`ui.invalidateThumbs()`).
  - Optional live FPS pill (`gt-fps`) in the bottom-right corner (`onFps` callback at 2 Hz).
  - **Smooth gameplay optimizations:** frame-coalesced pointer raycasting (max 1 pick per rAF), invisible 6-sided pick proxy colliders on buildings & mountains, pooled hex highlight meshes, and `hoverCache` + `ui.moveTooltip(screen)` in `main.ts` so cursor motion within the same hex skips `previewPlacement`/`scoreCell`/highlight rebuilds.
  - **PC keyboard camera controls:** smoothly damped `WASD` / Arrow pan, `Q` / `E` orbit rotate, and `+` / `−` zoom in `renderer.ts`.

### Tests & Docs
- `tests/render-walkers.test.ts` (8 tests) — added empty-tile straightness, building skirting, and zero-jump turnaround checks.
- `tests/graphics.test.ts` *(new, 6 tests)* — presets/normalization, low vs. high poly building vertex counts & bounds, beveled terrain & lightweight mountain pick proxies, walker upgrades, and `Starfield` / `SeasonalMotes`.
- `README.md` & `docs/design.md` (added sections 7 & 8).

---

## 3. Invariants & Gotchas to Keep in Mind

- **`src/core/` stays pure:** no DOM, no Three.js, no browser APIs. All moves go through `core/`.
- **Three.js `0.187.0` `WebGLRenderer.setEffects`:**
  - Requires `outputBufferType: THREE.HalfFloatType` on `WebGLRenderer`.
  - **Do not** add `OutputPass` — Three `0.187.0` applies the renderer's tone mapping (`NeutralToneMapping`, exposure ×0.88) + sRGB conversion automatically after effects.
  - Pass `[]` (empty array, not `null`) to disable effects.
  - Keep a `needsSwap = true` pass (`atmospherePass`) *before* `UnrealBloomPass` (`needsSwap = false`) so bloom writes onto single-sampled `targetA` instead of multisampled `targetScene`.
- **Shadow map resizing:** whenever `sun.shadow.mapSize` changes, dispose and null `sun.shadow.map` so Three allocates a new shadow render target.
- **Building bounding-box tests:** both `tests/render-buildings.test.ts` and `tests/graphics.test.ts` assert every building at low and high detail stays within `box.max.y < 1.8` and `max(|x|, |z|) < 0.75`.
- **Dev console handle (`import.meta.env.DEV`):** `window.gridTown` exposes `{ renderer, getState, getGraphics, setGraphics, openSettings, place, buy, previewPlacement, canPlace, canBuy }`, and `renderer.setTimeOfDay(0..1 | null)` freezes time of day (`0` midnight, `0.25` dawn, `0.45` day, `0.75` dusk).

---

## 4. Natural Next Ideas (If the User Asks)

- **Spreading fire hazard** (the one remaining unbuilt item noted under `Later steps` in `docs/design.md`).
- **Worn dirt footpaths** subtly appearing along frequently walked resident corridors.
- **Audio controls** (master/SFX/ambience volume sliders alongside Graphics Settings, plus gentle seasonal ambient soundscapes like rain/wind/night crickets).
- **Custom seed entry** on the Title screen so players can share/replay specific islands.
