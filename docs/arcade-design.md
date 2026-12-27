# Arcade, Endless and Free Build: design

## Arcade

- 35 levels in order, 5 per chapter, one chapter per age. Beating level n opens level n+1.
- A level is 2 seasons of 8 turns (some levels have 9 or 10). It plays Spring then Summer, or Monsoon then Winter. Fire (Summer and Winter) and floods (Monsoon) follow the season.
- Each season has a score goal. The level also has objectives. To win, meet both goals and have every objective done at the end.
- Stars: 1, 2 or 3 by final score, with thresholds set per level (`src/core/level-tuning.ts`, and chapter 7 inside `src/core/levels.ts`). Best stars are saved.
- Deck: the base 5 plus every card of the level's age or earlier. Achievement unlocks are ignored.
- Hand of 4, 2 rerolls and 1 undo a season, Blessings on, one Town Council between the two seasons.
- Districts, special hexes, hints and borrowed time: see [design.md](design.md).

## World map

One chapter at a time, drawn by the game's 3D renderer (`src/ui/world.ts`, `src/ui/worldmap.ts`).

- Each chapter has an islet for each of its 5 levels, its riddles (2 per chapter in chapters 1–6) and 2 chests.
- Islets you have not reached are in mist. Bridges appear between open ones.
- Stars put up buildings on a level's islet. An unbeaten boss's storm waits over its islet.
- Pins show the level number (a crown for a boss), a lock, "?" for a riddle, and stars.
- The chapter strip and arrows switch chapters. Story replays the chapter's scenes. Total stars and relics are at the top.
- Beating a boss for the first time sails the map on to the next chapter, if there is one. Tall screens stand the path upright.

Clicking a level opens its card: a small map of the island, objectives, special hexes, storm, star scores, relics, Play.

## Levels

"Spr" means Spring then Summer. "Mon" means Monsoon then Winter. Turns are per season. Bosses are in bold.

| # | Name | Seasons, turns | Islands | Objectives | Special hexes |
|---|---|---|---|---|---|
| 1 | First Shelter | Spr, 8 | 1 | Grow 2 buildings | Treasure |
| 2 | Warm Roofs | Mon, 8 | 1 | 2 Houses | Hot Spring |
| 3 | Salt and Nets | Spr, 8 | 1 crescent | 3 Fishing Huts | Treasure, Hot Spring |
| 4 | The Quiet Pond | Mon, 8 | 1 atoll | 1 Orchard, 1 district | Moonstone |
| **5** | The Old Shrine | Spr, 8 | 1 | 1 Temple, calm Old Gale | Ruins |
| 6 | First Crossing | Mon, 8 | 2 | Connect 2 islands | Ruins |
| 7 | Twin Stores | Spr, 8 | 2 | A Granary on each island | Treasure, Hot Spring |
| 8 | Amber Sparks | Mon, 8 | 1 star | A chain of 2 | Hot Spring, Moonstone |
| 9 | Meadow Crossing | Spr, 8 | 2 | 3 Pastures | Treasure, Moonstone |
| **10** | Three Lanterns | Mon, 8 | 3 | Connect all, calm the Undertow | Ruins, Treasure |
| 11 | Iron Veins | Spr, 8 | 1 ridge | 1 Quarry, 1 Foundry | Moonstone |
| 12 | Dry Watch | Spr, 8 | 1 crescent | 1 Watchtower, lose nothing to fire | Treasure, Hot Spring |
| 13 | Island Fair | Mon, 8 | 2 | 8 different kinds | Treasure, Ruins |
| 14 | Ridge Mills | Mon, 9 | 1 hourglass | 2 Mills, 1 district | 2 Moonstones, Hot Spring |
| **15** | The Long Span | Spr, 8 | 3 | Connect all, calm Cinder | Ruins, Treasure |
| 16 | Keep on the Hill | Mon, 8 | 1 hourglass | 1 Castle, 2 wishes | Hot Spring, Ruins |
| 17 | Bell and Spire | Spr, 9 | 1 | 1 Cathedral | 2 Moonstones |
| 18 | Guild Square | Mon, 10 | 1 star | 2 Bazaars, 1 Guildhouse | 2 Moonstones, Treasure |
| 19 | Four Winds | Spr, 8 | 4 | Connect 3 islands, 2 districts | Ruins, Treasure, Hot Spring |
| **20** | Crown of Four | Mon, 9 | 4 | Connect all, calm Grandfather Frost, 1 Townhouse | Ruins, Treasure, Moonstone |
| 21 | Clean Steam | Spr, 8 | 1 ridge | 1 Plant, no cottage loses a level | Treasure, Hot Spring |
| 22 | White Sails | Spr, 8 | 2, ships only | 1 ship route | Ruins, Treasure |
| 23 | Three Ports | Mon, 9 | 3, ships only | 2 ship routes, grow 4 buildings | Ruins, Treasure, Hot Spring |
| 24 | New Quarters | Mon, 8 | 1 star | 6 Tenements | Moonstone, Hot Spring |
| **25** | Iron and Tide | Spr, 9 | 4, mixed | 1 bridge, 1 ship route, connect all, calm the Black Squall | Ruins, 2 Treasures |
| 26 | Clear Skies | Spr, 8 | 1 atoll | 1 Park, no cottage in smoke, 2 districts | Hot Spring, Ruins |
| 27 | Steady Hands | Mon, 8 | 1 crescent | 1 Hospital, 2 wishes | Ruins, Treasure |
| 28 | Sunlit Roofs | Spr, 8 | 1 | 3 Solar Farms, no Factory | 2 Hot Springs, Moonstone |
| 29 | Silver Rails | Spr, 8 | 4 | A Rail Station on every connected island | Ruins, Treasure, Moonstone |
| **30** | The Great Beacon | Mon, 10 | 4, mixed | Connect all, a building from every age, calm the Long Storm | 2 Ruins, Treasure, Hot Spring |
| 31 | First Current | Spr, 9 | 1 atoll | 2 Hab Towers, no power shortage at end | Hot Spring, Moonstone |
| 32 | The Long Line | Mon, 9 | 2, gap 6+ | 1 maglev, connect all | Ruins, Treasure |
| 33 | Warm Core | Spr, 9 | 1 | 1 Reactor, 1 Cask Yard, no leak | Treasure, Hot Spring |
| 34 | Four Crossings | Mon, 10 | 4, mixed | 3 road hexes, 1 bridge, 1 maglev, connect all | Ruins, Treasure, Moonstone |
| **35** | City of Lights | Spr, 10 | 2 | 1 Hab Spire, calm Blackout | Ruins, Treasure, Moonstone, Hot Spring |

## Islands and connections

- A single island is round, or a crescent, atoll, hourglass, star or ridge. Maps have up to 4 islands within radius 7.
- You can only build on islands connected to home.
- **Bridge** (from the Bronze Age): a straight line over 1 to 3 sea hexes between two islands, 4 coins a hex, no turn.
- **Ship route** (from the Industrial Age): a Harbor on each of two islands links them at any distance. A Harbor may be built on an island that is not connected yet.

## Storms

Each boss level has a storm (`src/core/storms.ts`). It marks hexes in advance, mostly ones with buildings, and strikes them every 3 placements.

| Level | Storm | Strike | Marks | Strength |
|---|---|---|---|---|
| 5 | Old Gale | Wither | 1 | 14 |
| 10 | The Undertow | Wither, shore only | 2 | 16 |
| 15 | Cinder | Ignite | 1 | 18 |
| 20 | Grandfather Frost | Freeze | 2 | 20 |
| 25 | The Black Squall | Wither, ignite in turn | 2 | 18 |
| 30 | The Long Storm | Wither, freeze, ignite in turn | 2 | 22 |
| 35 | Blackout | Freeze, wither, ignite in turn | 2 | 20 |

- **Wither:** the building loses a level; a level 1 building is gone. **Ignite:** it catches fire. **Freeze:** it scores nothing and cannot grow for 3 turns.
- A Shrine, Watchtower, Lighthouse, Chapel or Castle (grown or not) shelters everything within 2 steps, itself included. Ignite also fails on anything that cannot burn or is fire-safe.
- Strength lost: each growth takes its chain step, a district takes 4, a granted wish 2, a marked hex that is empty when struck 1.
- At 0 the storm is calm: +10 points, +5 coins, and the ice melts.

## Chests and relics

A chapter's chests open at 5 and 11 stars, counted over its levels and riddles. Each holds a relic, kept for good. Take up to 2 into a level (not into riddles).

| Chapter | Stars | Relic | Effect |
|---|---|---|---|
| 1 | 5 | Traveller's Purse | Start with 4 more coins |
| 1 | 11 | Loaded Die | +1 reroll a season |
| 2 | 5 | Ferryman's Token | Bridges cost 1 coin less a hex |
| 2 | 11 | Mason's Trowel | Districts pay 3 more points |
| 3 | 5 | Old Compass | +1 undo a season |
| 3 | 11 | Lucky Horseshoe | A move with a chain pays 3 more points |
| 4 | 5 | Golden Quill | The Town Council offers 2 more policies |
| 4 | 11 | Rain Bell | Start holding a Rain Charm |
| 5 | 5 | Beacon Shard | Blessings every 60 points, not 80 |
| 5 | 11 | Architect's Ruler | Start holding a Move card |
| 6 | 5 | Storm Glass | The storm loses 1 more strength on each turn you hit it |
| 6 | 11 | Tide Clock | Borrowed time lasts 5 turns |
| 7 | 5 | Copper Coil | Maglev lines cost 2 fewer coins |
| 7 | 11 | Lead Seal | Unserved reactors wait 2 more turns before a leak |

## Riddles

12 side levels, 2 per chapter (`src/core/riddles.ts`). The island and the whole hand are fixed: one season, no draws, rerolls, hazards, wishes or relics. Undo and hints are unlimited, and Restart begins again. A riddle opens once you are past the level in "After". Stars need the goal, plus a score: 3 stars is the stored answer's score, 1 and 2 stars are about 55% and 80% of it.

| Riddle | After | Cards | Goal |
|---|---|---|---|
| The Sand Drawing | 2 | 5 | Grow 4 buildings |
| Three Corners | 4 | 6 | 2 districts |
| Oda's Napkin | 7 | 6 | Grow 4 buildings |
| Falling Tiles | 9 | 6 | A chain of 3 |
| The Smith's Knot | 12 | 7 | Grow 5 buildings |
| Watchman's Rounds | 14 | 7 | 2 districts |
| The Bell Maker | 17 | 7 | Grow 7 buildings |
| Royal Tiles | 19 | 7 | A chain of 3 |
| Ship in a Bottle | 22 | 7 | 2 districts |
| Night Shift | 24 | 7 | Grow 6 buildings |
| The Glass Garden | 27 | 7 | 3 districts |
| The Last Riddle | 29 | 8 | A chain of 3 |

## Never stuck

- 3 hints a level.
- Borrowed time when a season goal is missed, once per level.
- The bag holds extra copies of the cards the objectives need. After 3 draws without one, the next draw is one.
- A hand that fits nowhere is swapped for free. A full town is judged at once.
- Each level has 3 islands. A loss keeps the island; New island moves to the next. A win also moves the level on to its next island.
- After 2 losses in a row on a level, the **Helping Hand** is offered: season goals 15% lower, 4 more coins, +1 reroll a season. It takes no relic slot. Star scores stay the same.
- After 3 losses in a row on the newest level, Captain Wren can **sail past** it: the next level opens, with no stars. Not on level 35.

## How "there is always a solution" is proven

- `scripts/tune-levels.mjs` plays each level on seeds 1 to 40 with a bot that follows the game's hints and uses Blessings and power cards. It takes no relics. It keeps the islands where every objective is done without borrowed time.
- It ranks those by score, skips the top 20% and picks the next 3.
- 3 stars: 94% of the lowest of the three scores, rounded down to a multiple of 5.
- 1 star: a share of the 3-star score by chapter (50, 54, 57, 60, 62, 64, 66%). 2 stars: halfway between.
- Season 1 goal: 70% of the lowest first-season score, at most half the 1-star score. Season 2 goal: the 1-star score.
- `tests/levels-solvable-1`, `-2` and `-3` (through `tests/prove-levels.ts`) replay all 3 islands of every level with the real goals. Each must end in a win with 3 stars.
- `scripts/make-riddles.mjs` searches islands and hands, stores an answer for each riddle and sets the goal from it. `tests/riddles.test.ts` follows the hints and must reach 3 stars.

This shows one way to 3 stars on every island. It does not promise that every way of playing gets there.

After changing rules, cards or levels:

```sh
node scripts/tune-levels.mjs
node scripts/make-riddles.mjs           # or with riddle ids: ... 103 108
npm test -- levels-solvable riddles
```

## Story: the Architect

You are the Architect of a people who washed ashore on a scattered archipelago after the Long Storm. The old Archivist remembers a legend: whoever unites all the islands and relights the **Great Beacon** will guide the lost fleet home. Pip, Mayor Oda and Captain Wren join along the way. Each chapter has an opening and closing scene, and each level and riddle has a short intro and outro. Scenes can be skipped.

Chapters: Stone "Ashore", Bronze "Across the Water", Iron "Fire and Stone", Medieval "The Crown of Islands", Industrial "Smoke and Sails", Modern "The Great Beacon", Nuclear "Towers of Light".

## Screens

- Title: its own screen over a living world (your saved Campaign, or a made-up one). Continue, Campaign, Arcade, then Quick play (New island, Daily island, Endless), Free build (Continue my town or New free town once a town is saved), Collection (Cards, Achievements, District Book), Settings and, in the desktop app, Exit game.
- A level starts with all its land in view, inside the space the panels leave free. A tall screen may turn the view to do that. If hexes would be too small to tap, it glides down to the home island.
- HUD in Arcade: objectives, storm strength and next strike, relics, Hint and Districts buttons.

## Endless

- Seasons of 15 turns cycle forever. Ages advance every 10 turns up to Modern.
- Year 1 goals are 95, 190, 320, 480. Each later season adds a step to the goal before it: 176 in year 2, growing 10% a year. A Town Council follows every season until all policies are owned.
- The run ends when a goal is missed or no action is possible. The best run is saved.

## Free build

No longer offered on the title: the Campaign replaced it. A saved free town still opens, and can be started over.

- No turns, targets or game over. Place any card, unlocked or not. Seasons advance every 15 placements.
- Disasters are on by default and can be switched off. Land and bridges are free.
- Axe, Blasting, Drain, Move and Remodel are free to use. Upgrades cost coins, buildings can be removed, and new islands can be raised. Undo goes back up to 50 moves.
- Districts and special hexes (no ruins) work here too. Separate save slot.
