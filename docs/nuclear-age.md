# The Nuclear Age

A seventh age after Modern: giant towers, power plants, trains, cars and maglevs, and islands built for one job.
This file is the brief for the models and the rules. Anyone (or any session) can build from it.

## Where it appears

| Mode | What it gets |
|---|---|
| Free build | Everything. It is back on the title screen for everyone. |
| Campaign | The age and its buildings, with power and waste. No bridges or maglevs between islands. |
| Endless | The age from turn 60, with its buildings in the deck (not Megacity or Maglev Hub). |
| Arcade | A seventh chapter, levels 31 to 35, with the new buildings, maglevs, roads, rails and bridge types. Levels 1 to 30 keep their cards. Bridges may point in any direction. |
| Classic, Daily | No new buildings. |

## Bridges

**Why they stopped short:** `straightBridgeSea` only accepted the six exact hex directions and at most 3 sea hexes, and pond cells (`terrain: 'water'`) on a ragged shore blocked it although they look like sea.

- A bridge joins two land hexes on different islands in **any direction**. Every hex strictly between them (`hexLineBetween`) must be open sea or a `water` cell.
- **No length limit**, except in Arcade: 3 sea hexes, because its levels are built around gaps that only ships cross.
- The Arcade map generator keeps the old strict check (`straightBridgeSea`), so no level map changes.
- Error texts say what to do, for example "Another island is in the way" or "Bridges reach 3 sea hexes here".

| Type | Deck | Traffic |
|---|---|---|
| `timber` | planks (`bridge0`) | people |
| `stone` | stone (`bridge1`) | people |
| `steel` | steel (`bridge2`) | people |
| `road` | two lanes, kerbs, lamps (`bridge3`) | cars both ways, people |
| `rail` | track on girders (`bridge4`) | trains |
| `double` | road below, track on top (`bridge5`) | cars and trains |

In Free build and Arcade chapter 7 you pick the type. Without a type (other levels and old saves) it follows the age: timber up to Medieval, stone in Industrial, steel in Modern, road in Nuclear. Long bridges stand on piers (`pier0`), one every 3 sections.

## Roads, rails and maglevs (Free build and Arcade chapter 7)

- **Road** and **rail** are laid hex by hex on open grass or sand (`Cell.way`). A way hex can't hold a building. It joins every touching hex of the same way, every bridge of a matching type that starts there, and for rail every touching Rail Station.
- Cars drive on connected road hexes and road decks; trains on connected rail hexes and rail decks. At a dead end they turn back. A lone bridge has traffic too.
- **Maglev:** pick one building, then another, at any distance, over land and sea (`MaglevLine`). The track runs 1.35 above the ground on pylons, goes around mountains and tall towers, and ends at a stop beside each building. The train glides back and forth. Up to 4 lines per building.
- **They pay off:** a market or Exchange touching a road scores +1, and a Rail Station touching a railway +2.
- **In Arcade** they cost coins and no turn: 1 per road or rail hex, and 4 plus 1 per 2 hexes of track for a maglev. A maglev connects islands like a bridge does. A Maglev Hub may be built on an island that is not connected yet, as a Harbor may, so far islands can be reached.
- Remove works on ways, bridges and maglevs. Undo works as for buildings.

## Arcade chapter 7

| Level | Teaches | Goal, besides points |
|---|---|---|
| 31 | Power | 2 Hab towers, and no power shortage at the end |
| 32 | Maglevs | Two islands too far for a bridge: connect both with a maglev |
| 33 | Reactor and waste | A Reactor and a Cask Yard standing, no leak |
| 34 | Roads and rails | 4 islands: a maglev and a road or rail bridge, connect all |
| 35 | Boss storm, everything together | Calm the storm and grow a Hab Spire |

Leaks count in turns there. Each level must be provably winnable, like the other 30.

## Islands you can raise (Free build)

| Plan | Size | What it is |
|---|---|---|
| `natural` | radius 2 (19 hexes) | As today. |
| `power` | radius 2 | Rocky rim, a lagoon of 3 `water` hexes in the middle, paved shore. Hydro Plants thrive here. |
| `city` | radius 3 (37 hexes) | Flat, all buildable, for tower districts. |
| `megacity` | radius 1 (7 hexes) | One Megacity covers the whole island. The centre holds the building; the other 6 cells have `annex` set to the centre's key and can't be built on. |

Islands may lie up to 26 hexes from the middle (was 13).

## Power and waste

One table (`POWER` in `src/core/power.ts`), per level. Islands joined by a bridge or a maglev share one power net, so a power island can feed a city island. Only the new kinds need power, so old towns lose nothing.

| Makes | | Uses | |
|---|---|---|---|
| Coal Plant | 4 | Hab Block / Tower / Spire | 2 / 3 / 5 |
| Hydro Plant | 1 per touching water or sea hex | Exchange / Grand Exchange | 2 / 4 |
| Solar Farm | 2 | Sky Farm, Isotope Lab, Maglev Hub | 2 each |
| Reactor / Twin Reactor | 10 / 18 | Megacity | 12 |
| | | Each maglev line | 1 |

- **Short of power:** the new kinds on that net score half (rounded down), their windows stay dark and maglevs stand still.
- **Waste:** a Cask Yard serves 2 reactors, a Deep Vault serves 6, anywhere on the same net. If reactors are not served, `leakIn` counts down 5 turns and the game warns each turn. At 0 there is a **leak**: the six hexes around that reactor are fenced off for 15 turns (`tainted`): nothing scores or can be built there. A Shelter within 2 steps keeps its surroundings safe. Nobody is hurt; people move out until it is clean. No leaks while Free build hazards are off.

## Buildings

`near` = within 2 steps. "Homes" = the cottage family; Hab towers and the Megacity count as homes.

| Kind | Names by level | Age | Score | Grows / limit |
|---|---|---|---|---|
| `coalplant` | Coal Plant | industrial | 4, smoke 2 steps, −2 per home near | |
| `hydro` | Hydro Plant | modern | 3, +1 per touching water or sea | coast |
| `reactor` | Reactor, Twin Reactor | nuclear | 8 / 14, −3 per touching home | coast; grows with an Isotope Lab near |
| `caskyard` | Cask Yard | nuclear | 1, −1 per touching home | can't be removed while its reactors need it |
| `vault` | Deep Vault | nuclear | 3, +1 per touching mountain | mountain |
| `isotopelab` | Isotope Lab | nuclear | 4, +2 per reactor near, +1 per hospital or school near | |
| `shelter` | Shelter | nuclear | 1, +1 per touching home (max +3) | |
| `habspire` | Hab Block, Hab Tower, Hab Spire | nuclear | 6 / 10 / 16, +1 per touching garden or park | 2: an Exchange or market near; 3: a maglev stops here |
| `exchange` | Exchange, Grand Exchange | nuclear | 5 / 9, +1 per home near (max +6) | 2: a Hab Tower and a Rail Station or Maglev Hub near |
| `skyfarm` | Sky Farm | nuclear | 5, +1 per touching Hab tower | |
| `maglevhub` | Maglev Hub | nuclear | 4, +2 per maglev line ending here | |
| `megacity` | Megacity | nuclear | 40, +3 per maglev line ending here | only by raising its island |

### Campaign numbers

The same power table counts per island (rivals always have enough). Short of power halves what the new kinds make. A staffed Twin Reactor cancels the Winter joy loss. An unserved reactor costs 6 joy and has a 10% chance each turn to leak: it and the buildings touching it count as damaged unless a Shelter is near.

| Kind | Job, places | Makes per worker | Other | Cost |
|---|---|---|---|---|
| coalplant | Stoker 2 | goods 2 | joy −4 | wood 24, coins 12 |
| hydro | Engineer 1 | coins 3 | | wood 28, coins 14 |
| reactor | Engineer 2, 3 | ideas 4, coins 4 | joy −3 | wood 40, goods 20, coins 30 |
| caskyard | | | joy −1 | wood 14, coins 8 |
| vault | | | | wood 30, goods 20, coins 20 |
| isotopelab | Scientist 3 | ideas 6 | wounds heal faster, like a Hospital | wood 30, goods 10, coins 20 |
| shelter | | | guard +4 without workers | wood 16, goods 6 |
| habspire | | | homes 14, 20, 28 | wood 32, goods 14, coins 16 |
| exchange | Broker 3, 5 | coins 8 | | wood 30, goods 12, coins 20 |
| skyfarm | Grower 3 | food 9 | | wood 28, goods 8, coins 14 |
| maglevhub | Driver 2 | coins 9 | trade trips one turn shorter | wood 34, goods 16, coins 24 |
| megacity | not in Campaign | | | |

The age must be reachable: a builder that goes for ideas should enter it around turns 45 to 52 of 60, and every way to win must still pass `tests/campaign-wins.test.ts`.

## Look

Same diorama as the rest of the game, so old and new stand side by side. The new age is **monumental and clean**: huge stepped sandstone and white-ceramic towers with deep buttresses, rows of tiny lit windows that show how big they are, hanging gardens, gold edges and thin teal light lines. Think desert palace-cities and cathedral-sized blocks, in our own design: no logos, symbols or shapes copied from a film or game.

Colours: ceramic `0xf4efe4`, sandstone `0xdcc29a`, dark sandstone `0xa98a62`, graphite `0x3b424d`, steel `0x9aa5ae`, gold `0xf2c14e`, teal light `0x5fe0d2` (glow), warning yellow `0xf5c12e`, asphalt `0x4a4d52`, plus the existing palette.

Scale: a hex is 1.0 from centre to corner. Buildings stay within 0.66 of the centre. A cottage is 0.6 tall, a door 0.16. y = 0 is the ground.

### Building models (baked, same files as today)

| Model | Height | Parts that must be there |
|---|---|---|
| `coalplant1` | 1.3 | Brick hall with arched windows, two tapering stacks, conveyor to a coal heap, small crane, crates |
| `hydro1` | 0.7 | Curved stepped dam across the hex, 3 spillways with white water, turbine hall with tall windows, railing walkway, transformer yard |
| `reactor1` | 1.2 | Smooth containment dome with ribs and a gold ring, turbine hall, pump house with 2 intake pipes, fence, lamps |
| `reactor2` | 1.7 | Two domes and one waisted cooling tower (open top, dark inside), pipe bridge, control block with lit windows |
| `caskyard1` | 0.35 | Concrete pad, 9 ribbed upright casks with yellow bands, gantry crane, double fence, gate hut |
| `vault1` | 0.8 | Rock mound, huge round steel door in a concrete portal, rails leading in, warning stripes, vent stacks |
| `isotopelab1` | 0.85 | White clinic, round ring wing with a glass roof, teal light line, small garden, parked van |
| `shelter1` | 0.4 | Grass-covered bunker, blast door, stairs down, siren mast, sandbags, vents |
| `habspire1` | 1.5 | Stepped sandstone block, buttresses, 5 rows of tiny windows, roof garden, arched gate |
| `habspire2` | 2.3 | Taller, two setbacks, hanging gardens, sky bridge, ring of light at 1.35 (maglev height) |
| `habspire3` | 3.3 | Cathedral-sized: four corner piers, central spire with gold cap, terraces, 12+ window rows, docking arch at 1.35 |
| `exchange1` | 1.8 | Twin graphite-and-glass slabs, lit shop arcade, gold sign bands (no letters), plaza |
| `exchange2` | 2.8 | Curved tower with glowing vertical seams, sky lobby, landing pad, two-storey market hall |
| `skyfarm1` | 1.6 | Stack of 6 open round decks with crops in green and gold, glass core, water tank, lift |
| `maglevhub1` | 1.5 | Vaulted glass hall on a raised concourse with the platform at 1.35, stairs, lamps, entrance arch |
| `megacity1` | 5.5 | Fills a whole 7-hex island (within 2.3 of the centre). A terraced mountain of a city: 5 stepped tiers, giant buttresses, hundreds of small windows, central spire, hanging gardens, arched harbours at the water line, docking arches at 1.35 on all 6 sides. Texture 2048, no contact-shadow file |

### Transport models

Length runs along x, centred on 0, deck top at y = 0 unless noted.

| Model | Size | Parts |
|---|---|---|
| `bridge3` road section | 0.8 long, 0.62 wide | Asphalt, centre dashes, kerbs, steel edge beam, rail, one lamp |
| `bridge4` rail section | 0.8 × 0.42 | Girder truss below, sleepers, 2 rails |
| `bridge5` double section | 0.8 × 0.62 | Road at y 0, posts, rail deck at y 0.42 with truss sides |
| `pier0` | top y 0, 1.6 deep, 0.3 × 0.5 | Tapered concrete pier with a cap |
| `roadstub0`, `roadhub0` | from the centre to one hex edge (0.866), 0.44 wide; hub radius 0.26 | Asphalt strip with kerb, dashes, a small tree or lamp at the side; plain round junction |
| `railstub0`, `railhub0` | same length, 0.3 wide | Ballast, sleepers, 2 rails; round junction |
| `maglevtrack0` | 0.8 × 0.16 | Slim ceramic beam with teal light line |
| `maglevpylon0` | 1.35 tall, top at y 0 | Y-shaped ceramic pylon, small foot |
| `maglevstop0` | platform at y 0, stands 1.35 tall | Platform with canopy, lift shaft, bench, lamp |
| `maglevnose0`, `maglevcar0` | 0.62 and 0.5 long, 0.2 wide, 0.2 tall | White streamlined train, dark window band, teal line |
| `train0`, `traincar0`, `trainwagon0` | 0.5 / 0.46 / 0.46 long, 0.2 wide, 0.22 tall | Red diesel engine, cream passenger car with windows, open wagon with crates |
| `car0`, `car1`, `truck0` | 0.2 / 0.22 / 0.3 long, 0.1 wide | Small rounded car, taxi-like car, box truck; one plain body colour each so the game can tint them |
| `hotground0` | radius 0.6 | Bare soil, broken fence, 4 yellow signs, 3 drums |

Budgets: buildings up to 15,000 triangles, Megacity 40,000, vehicles 1,500, track pieces 800. All new files together under 9 MB.

## Who owns which files

| Part | Files |
|---|---|
| Models | `tools/models/*`, `public/models/*` |
| Rules | `src/core/*`, their tests |
| Drawing | `src/render/*`, their tests |
| Screens | `src/ui/*` (not `ui/campaign`), `src/main.ts` |
| Campaign | `src/campaign/*`, `src/ui/campaign/*`, their tests |
