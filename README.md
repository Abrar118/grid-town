# Grid Town

A cozy puzzle city-builder on a low-poly hex island. Play one card a turn, let buildings grow into each other, and hit each season's target to keep the town alive.

![Grid Town gameplay](docs/media/gameplay.jpg)

<p>
  <img src="docs/media/town.jpg" width="49%" alt="A Nuclear Age town at night with lit towers">
  <img src="docs/media/story.jpg" width="49%" alt="Story dialogue with the Archivist">
</p>

**Video:** [30-second showcase with voiceover](docs/media/grid-town-showcase.mp4)

Rules and design: [`docs/design.md`](docs/design.md). Campaign: [`docs/campaign-design.md`](docs/campaign-design.md). Arcade and Endless: [`docs/arcade-design.md`](docs/arcade-design.md).

## Play

```sh
npm install
npm run dev            # browser, http://localhost:5173
npm run desktop        # desktop window (Tauri), same game
```

**Controls:** click a card (or press 1–4), then click a hex to build. With no card selected, click misty land to buy it with coins, or click a burning hex to put the fire out (3 coins). Left-drag or Q/E rotates, right-drag or WASD/Arrows pans, scroll or +/− zooms. Z and C use your two power cards, R rerolls, U undoes (once a season), T shows a hint (Arcade), F opens the District Book, H opens How to play (every tutorial in one place), G opens graphics and sound settings, Esc deselects/closes, M mutes, F11 toggles fullscreen (not on phones). The ↻ button in Free build starts a new town (press it twice).

**Modes:** Campaign, Arcade, a four-season run, the daily island and Endless.

**Campaign:** five islands, four rival leaders who build their own towns. Give every villager a job, send trade ships, make friends, or fight. Win by uniting the islands, lighting the Great Beacon, or having the most points after 60 turns. The rivals are part of the game and run offline.

![The Campaign: five islands, trade ships and rival towns](docs/media/campaign.jpg)

**Arcade:** 35 levels in 7 chapters on a 3D world map, with 1 to 3 stars each. Some levels span several islands joined by bridges, ships or maglevs. Seven storm bosses, 12 card riddles with no luck in them, and chests with 14 relics. Every level is played on islands proven to allow 3 stars. If you get stuck: hints, borrowed time, a Helping Hand, or sail past.

**Districts and special hexes:** three buildings that all touch can form one of 20 districts. Hot springs, old ruins, treasure and moonstones hide on the islands.

**v2:** level-3 buildings and longer chains, resident requests, pollution, monsoon floods and summer/winter fires that spread (gardens are firebreaks), buying land, auto-save with Continue, achievements that unlock the Tea House, School and Lighthouse, a real-time day/night cycle with lit windows and fireflies, residents walking between buildings, and PC graphics settings (Low/Medium/High/Ultra presets with high-poly meshes, HDR bloom, ambient snow/petals/stars, rich water reflections, and live FPS counter).

**v3:** worn dirt footpaths that form where residents walk often, surface detail textures on High/Ultra, a calmer reworked sea, and an ambient soundscape (sea, wind, birds by day, crickets at night, monsoon rain) with Master/Effects/Ambience sliders. Native hardware ray tracing for the desktop app is planned in `docs/native-rt.md`.

**Free build:** build a town with no limits, under Quick play. Raise power islands, city islands and whole Megacities, and join them with bridges of any length, roads, railways and maglevs.

**Nuclear Age:** Hab towers, reactors and their waste, dams and maglevs, in Free build, Arcade chapter 7, Endless and the Campaign. See `docs/nuclear-age.md`.

**v4 visuals:** wind in the trees, drifting cloud shadows, rippling ponds, whitecaps, sailboats and gulls (all off on Low), and ambient occlusion on High as well as Ultra.

## Build

```sh
npm test               # Vitest: rules, UI, balance, and the proof that levels can be won
npm run build          # static web build in dist/
npm run desktop:build  # desktop app in src-tauri/target/release/bundle/
```

The desktop build makes a `.app` and `.dmg` on macOS, and a `.deb` and AppImage on Linux. Build each on its own OS.

Android needs the SDK, NDK and a JDK (`ANDROID_HOME`, `NDK_HOME`, `JAVA_HOME`):

```sh
npm run tauri android build -- --apk --target aarch64 armv7
```

The APK is signed with the local Android debug key.

## After a rule change

Arcade islands, score goals and riddle answers are generated and checked in. If a rule, card or level changes, make them again and check:

```sh
node scripts/tune-levels.mjs            # level islands and goals: src/core/level-tuning.ts
node scripts/make-riddles.mjs           # all riddles: src/core/riddle-data.ts
node scripts/make-riddles.mjs 103 108   # only these riddles
npm test -- levels-solvable riddles     # prove levels and riddles give 3 stars
```

The scripts run the TypeScript sources directly, so they need a recent Node. Each takes about a minute. How the proof works: [`docs/arcade-design.md`](docs/arcade-design.md).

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
| Saving | localStorage (runs, Arcade progress, settings, best scores, achievements) |

## Structure

```
grid-town/
├── docs/              rules, look and Arcade design
├── scripts/           level and riddle generators, release builds
├── index.html
├── src/
│   ├── main.ts        wires rules, renderer, UI and sound together
│   ├── storage.ts     localStorage
│   ├── core/          game rules only: no DOM, no Three.js, fully tested
│   ├── render/        Three.js island, buildings, sea, effects
│   ├── ui/            walnut and brass HUD, cards, tooltip, menus
│   └── audio/         synthesised sound effects
├── tests/             Vitest tests
├── public/            app icon
└── src-tauri/         desktop shell (Rust)
```

`core/` never touches the screen. The renderer and UI only read the game state, and every move goes through `core/`.

## License

Licensed under the [Apache License 2.0](LICENSE). See [`NOTICE`](NOTICE).
