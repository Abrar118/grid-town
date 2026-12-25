# Grid Town

A cozy puzzle city-builder on a low-poly hex island. Play one card a turn, let buildings grow into each other, and hit each season's target to keep the town alive.

![Grid Town gameplay](docs/media/gameplay.jpg)

<p>
  <img src="docs/media/town.jpg" width="49%" alt="A lit cottage at night">
  <img src="docs/media/story.jpg" width="49%" alt="Story dialogue with the Archivist">
</p>
<p>
  <img src="docs/media/map.jpg" width="49%" alt="The Archipelago Chart (Arcade map)">
</p>

**Video:** [30-second showcase with voiceover](docs/media/grid-town-showcase.mp4)

Rules and design: [`docs/design.md`](docs/design.md).

## Play

```sh
npm install
npm run dev            # browser, http://localhost:5173
npm run desktop        # desktop window (Tauri), same game
```

**Controls:** click a card (or press 1–4), then click a hex to build. With no card selected, click misty land to buy it with coins, or click a burning hex to put the fire out (3 coins). Left-drag or Q/E rotates, right-drag or WASD/Arrows pans, scroll or +/− zooms. R rerolls, U undoes (once a season), H opens How to play (every tutorial in one place), G opens graphics and sound settings, Esc deselects/closes, M mutes.

**v2:** level-3 buildings and longer chains, resident requests, pollution, monsoon floods and summer/winter fires that spread (gardens are firebreaks), buying land, auto-save with Continue, achievements that unlock the Tea House, School and Lighthouse, a real-time day/night cycle with lit windows and fireflies, residents walking between buildings, and PC graphics settings (Low/Medium/High/Ultra presets with high-poly meshes, HDR bloom, ambient snow/petals/stars, rich water reflections, and live FPS counter).

**v3:** worn dirt footpaths that form where residents walk often, surface detail textures on High/Ultra, a calmer reworked sea, and an ambient soundscape (sea, wind, birds by day, crickets at night, monsoon rain) with Master/Effects/Ambience sliders. Native hardware ray tracing for the desktop app is planned in `docs/native-rt.md`.

**Free build:** hover any card to see everything it does. Markets, harbors and granted wishes earn coins, which pay for upgrades and putting out fires. Click a building to upgrade or remove it, and undo up to 50 moves with U. Your free town is kept until you choose New free town.

**v4 visuals:** wind in the trees, drifting cloud shadows, rippling ponds, whitecaps, sailboats and gulls (all off on Low), and ambient occlusion on High as well as Ultra.

## Build

```sh
npm test               # rules tests (Vitest), including a balance check
npm run build          # static web build in dist/
npm run desktop:build  # desktop app in src-tauri/target/release/bundle/
```

The desktop build makes a `.app` and `.dmg` on macOS, and a `.deb` and AppImage on Linux. Build each on its own OS.

Android needs the SDK, NDK and a JDK (`ANDROID_HOME`, `NDK_HOME`, `JAVA_HOME`):

```sh
npm run tauri android build -- --apk --target aarch64 armv7
```

The APK is signed with the local Android debug key.

## Stack

| Part | Tool |
|---|---|
| Language | TypeScript |
| Dev server and bundler | Vite |
| 3D | Three.js with low-poly models made in Blender (baked lighting, PBR textures) and an HDR sky |
| UI | HTML and CSS over the canvas, Alegreya and Nunito fonts bundled locally |
| Sound | Web Audio API, all sounds generated in code |
| Tests | Vitest |
| Desktop | Tauri 2 |
| Saving | localStorage (mute setting, best scores) |

## Structure

```
grid-town/
├── docs/design.md     game rules and look
├── index.html
├── src/
│   ├── main.ts        wires rules, renderer, UI and sound together
│   ├── storage.ts     localStorage
│   ├── core/          game rules only: no DOM, no Three.js, fully tested
│   ├── render/        Three.js island, buildings, sea, effects
│   ├── ui/            parchment HUD, cards, tooltip, menus
│   └── audio/         synthesised sound effects
├── tests/             Vitest tests for core/
├── public/            app icon
└── src-tauri/         desktop shell (Rust)
```

`core/` never touches the screen. The renderer and UI only read the game state, and every move goes through `core/`.

## License

Licensed under the [Apache License 2.0](LICENSE). See [`NOTICE`](NOTICE).
