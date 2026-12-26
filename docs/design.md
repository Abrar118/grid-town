# Grid Town: design

A cozy puzzle city-builder on a small hex island. Each turn you play one card from your hand onto a hex. Buildings **grow** when their neighbours fit, and growth can set off **chains**. Reach each season's score target to keep the town alive.

## Run structure

- 4 seasons: **Spring, Summer, Monsoon, Winter**, 15 turns each (60 placements).
- Each turn: a hand of 4 cards. Play 1 onto an empty buildable hex. Only that slot gets a new card; the other three stay put.
- **Ages:** the run moves through six ages, one per 10 turns: Stone, Bronze, Iron, Medieval, Industrial, Modern (60 turns = all six; `currentAge(state)`, derived from `state.turn`, so saves need nothing). Each kind has an age; a kind joins the deck once it is unlocked and its age has come. The five base kinds are Stone. Daily runs use base cards only but still advance through the ages.
- **Card bag:** cards come from a shuffled bag holding every available kind `max(1, round(weight / 5))` times (seeded, saved with the run). A kind already in your hand is skipped while the bag has anything else. An empty bag is refilled and reshuffled, so every kind comes round within one bag. When a new age starts, its unlocked kinds are shuffled into the bag (nothing happens if there are none). A one-per-island kind (Castle) already built is skipped like a held card.
- **Reroll:** 2 per season, replaces the whole hand. The discarded cards go to the back of the bag.
- At the end of each season, the score must be at least that season's **target**: `[95, 190, 320, 480]` (tuned in tests/balance.test.ts). Miss it and the run ends. (Arcade levels have their own goals and a second chance, see Borrowed time.)
- After seasons 1 to 3, the **Town Council** offers 4 policies (from those not yet owned). Pick 1. Policies last for the rest of the run.
- Passing Winter wins the run. The final score is what counts.

## Island

- Axial hex coordinates `(q, r)`, island radius 5 (91 cells), generated from a seed.
- Terrain: `grass` (buildable), `sand` (buildable, coastline), `forest` (not buildable), `mountain` (not buildable), `water` (an inland pond, not buildable).
- Anything off the map counts as **sea**. Sea and `water` both count as "water" for rules.
- Generation: the outer rings are mostly sand with a ragged coastline (some edge cells become `water`). 1 to 2 mountain clusters (3 to 5 cells), 2 to 3 forest clusters (4 to 7 cells), 0 to 1 pond. At least 69 buildable cells, so a 60-turn run fits.
- **Daily island:** seed = `YYYYMMDD` as a number.

## Buildings

There are 5 kinds. "Cottage family" means a cottage of any level.

| Kind | L1 | L2 | L3 | Card weight |
|---|---|---|---|---|
| cottage | Cottage | House | Townhouse | 30 |
| garden | Garden | Grove | | 15 |
| market | Market | Bazaar | | 12 |
| farm | Farm | Orchard | | 15 |
| workshop | Workshop | Mill | | 12 |

### Scoring (recomputed from the whole board every turn)

`adj` = the 6 touching hexes. `near` = within distance 2.

- **Cottage:** base 1 / 2 / 4 by level. +1 per adjacent garden. +1 per adjacent cottage, max +2. −2 per adjacent workshop.
- **Garden:** base 2 (Grove 4). −1 per adjacent garden.
- **Market:** base 1 (Bazaar 2). +1 per cottage within `near`. A market with no adjacent cottage scores 0.
- **Farm:** base 1 (Orchard 3). +1 per adjacent water or sea, max +3. +1 per adjacent farm.
- **Workshop:** base 3 (Mill 5). +1 per adjacent forest or mountain.

**Total score** = sum of all building scores + **growth bonus** + **request bonus** + **extras** (districts, moonstones, calmed storms, Lucky Horseshoe).

### Growth (checked after every placement and repeated until nothing changes)

| From | To | Condition |
|---|---|---|
| Cottage | House | ≥1 adjacent garden |
| House | Townhouse | ≥1 adjacent market and ≥2 adjacent cottages |
| Market | Bazaar | ≥3 cottages of level ≥2 within `near` |
| Garden | Grove | ≥2 adjacent cottages of level ≥2, and no adjacent workshop |
| Farm | Orchard | ≥1 adjacent water/sea and ≥1 adjacent farm |
| Workshop | Mill | ≥1 adjacent forest and a Bazaar within `near` |

A building grows at most one level per pass. Passes repeat until stable. A growth found in pass `n` (from 1) is a chain step `n` and adds `n` to the growth bonus. So a 3-pass chain pays 1 + 2 + 3.

## Policies

| id | Name | Effect |
|---|---|---|
| green-charter | Green Charter | Gardens +2 |
| row-houses | Row Houses | The cottage neighbour bonus has no cap |
| guild-hall | Guild Hall | Workshops no longer cost adjacent cottages −2 |
| harvest-fair | Harvest Fair | Farms score double |
| coastal-trade | Coastal Trade | Any building on sand +2 |
| timber-rights | Timber Rights | Workshops get +2 (not +1) per adjacent forest |
| market-day | Market Day | Markets +2 per adjacent market |
| green-thumb | Green Thumb | A Cottage also grows into a House next to a farm |
| fishers-guild | Fishers' Guild | Fishing Huts, Fisheries and Harbors +2 |
| stonemasons | Stonemasons | Quarries and Smithies get their mountain bonus twice |
| firebreaks | Firebreaks | Fire never spreads (it can still start) |
| levees | Levees | Floods do not damage anything |
| trade-winds | Trade Winds | Land costs 2 coins less (min 1) |
| sacred-grounds | Sacred Grounds | Shrines, Temples, Chapels and Cathedrals +2 |
| big-families | Big Families | The cottage neighbour bonus is capped at +3 |
| clean-air | Clean Air Act | Smoke penalties are halved (smoke −1, smithy and factory cottage penalties −1) |
| market-charter | Market Charter | Markets count cottages within 3 (scoring only) |
| rich-soil | Rich Soil | Farms grow into Orchards without water (still need a touching farm) |
| patronage | Patronage | Every building at its top level +1 |
| extra-hands | Extra Hands | +1 reroll each season (from the next season) |

## The 20 age cards

All are unlockable (card weight 5, so one bag copy each; two copies each would flood the bag) and need their achievement (below) before they enter the deck; they are drawn from their age on. "Level 2 base" is the base score of the grown form. A building that grows to level 2 follows the same growth passes and chains as the base kinds. Tenement counts as a cottage (cottage family) for every rule that counts cottages (market, tea house, school, well, chapel, hospital, growth conditions, wishes).

| Age | Kind (L1 / L2) | Base (L1/L2) | Scoring | Grows when | Limit |
|---|---|---|---|---|---|
| Stone | Fishing Hut / Fishery | 1 / 3 | +1 per touching water or sea (max +3) | a market touches | sand only |
| Stone | Well | 1 | +1 per touching cottage (max +3). Touching hexes cannot catch fire | | |
| Stone | Shrine / Temple | 2 / 4 | +1 per touching mountain | 3 different kinds of building touch | |
| Bronze | Granary / Storehouse | 1 / 3 | +1 per touching farm. Touching farms survive floods | a market within 2 | |
| Bronze | Potter | 2 | +1 per touching water or sea. Not a workshop: no cottage penalty, no smoke | | |
| Bronze | Pasture / Ranch | 1 / 3 | +1 per touching farm or pasture, −1 per touching cottage | 2 farms touch | |
| Iron | Quarry | 2 | +1 per touching mountain. Touching workshops get +1 | | must touch a mountain |
| Iron | Smithy / Foundry | 3 / 5 | +1 per touching quarry or mountain. Smokes like a workshop. Cottages touching it get −2 | a quarry within 2 | |
| Iron | Watchtower | 1 | +1 per building on sand within 2. Buildings within 2 cannot catch fire | | |
| Medieval | Inn / Guildhouse | 1 / 3 | +2 per touching market, +1 per touching workshop | a Bazaar touches | |
| Medieval | Chapel / Cathedral | 2 / 4 | +1 per cottage within 2 (max +4) | 4 Houses within 2 | |
| Medieval | Windmill | 2 | +1 per touching farm. Scores 0 if any forest touches | | |
| Medieval | Castle | 4 | +1 per House or Townhouse within 2, −2 per touching workshop or smithy | | one per island |
| Industrial | Factory / Plant | 5 / 7 | +1 per touching workshop or smithy. Smokes 2 steps (3 for a Plant). Every cottage within 2 gets −2 per factory | a quarry touches | |
| Industrial | Harbor | 2 | +2 per touching water or sea (max +6). +1 coin each turn | | sand, touching water or sea |
| Industrial | Tenement / Apartments | 3 / 5 | −1 per touching garden. Cottage family, not hurt by workshops, smithies, factories or smoke | a market and a factory within 2 | |
| Industrial | Rail Station | 1 | +1 per different kind of building within 2 | | |
| Modern | Park | 3 | −1 per touching park. Clears smoke within 2 steps | | |
| Modern | Hospital | 2 | +1 per cottage within 2 (max +6). Buildings within 2 that dropped a level recover it one turn later | | |
| Modern | Solar Farm | 3 | +1 if no forest touches, +1 per touching sand. Its own hex is never smoky | | |

Rulings: "Max 1" in the draft means the card never grows (max level 1), not a placement limit; only the Castle is one per island (`BuildingInfo.limit: 'single'`; `'mountain'` and `'coast'` are the Quarry's and Harbor's limits). Level 2 base scores are my numbers. Smithy and Factory smoke use the same `polluted` flag as the workshop (`SMOKE_RADIUS`); the Smithy's and Factory's explicit cottage penalties come on top of it, as the workshop's do, and the Guild Hall policy lifts only the plain workshop one. Hospital recovery uses `Building.hurt` (the level before a flood or failed wish took one), healing once a Hospital is within 2 and a turn has passed. Fire safety (Well, Watchtower) is checked where fire ignites or spreads. The `ageStart` and `recovered` events are new.

## Look and feel

Cozy low-poly diorama: a floating hex island in a deep blue animated sea with foam, faceted mountains with snow caps, pines and round trees, flower meadows, warm sun and soft shadows. The UI is parchment and brush strokes: cream torn-paper panels, dark brush banners, a teal highlight for selection, serif headings (Alegreya) and rounded body text (Nunito). Cards are small illustrated tiles, like a board game.

Each season tints the island: spring flowers, golden summer, monsoon rain and darker light, winter snow on the tops.

## v2 additions

All numbers are starting values; core's balance test tunes targets afterwards.

### 1. Longer chains
- Level 3 for every base kind: Garden→Grove→**Botanic Garden**, Market→Bazaar→**Grand Bazaar**, Farm→Orchard→**Homestead**, Workshop→Mill→**Guildhall**. L3 base scores: garden 7, market 4, farm 5, workshop 8.
- New L3 conditions (level-linked, so growth feeds growth):
  - Grove → Botanic Garden: ≥1 Townhouse adjacent and ≥1 Orchard within `near`.
  - Bazaar → Grand Bazaar: ≥2 Townhouses within `near`.
  - Orchard → Homestead: ≥1 adjacent House-or-better and ≥1 Mill within `near`.
  - Mill → Guildhall: ≥1 adjacent Grand Bazaar or ≥2 adjacent Townhouses.
  - House → Townhouse also accepts an adjacent **Orchard** instead of the market.
- `PlacementPreview.chain` = number of growth passes the move would trigger; the UI shows "Chain ×3" before you place.

### 2. Resident requests
- Every 6th turn (turns 5, 11, 17 …), a random cottage-family building without a request gets one.
- A request: `want: 'near'` (have a `kind` within `radius`) or `want: 'avoid'` (no `kind` within `radius`, judged on its due turn). Due 7 turns later. Max 3 open.
- `near` requests complete the moment they are satisfied: +5 score bonus (added to `requestBonus`) and +3 coins. `avoid` requests are checked at the due turn.
- A failed request: the resident leaves: −4 `requestBonus`, the building drops one level (min 1).
- Total score = buildings + growthBonus + requestBonus + extraBonus.

### 3. First run, undo, save
- 1 **undo** per season (`undos`), restored at season start. Undo reverts the last placement or land purchase of this season (main.ts keeps the previous state).
- The run auto-saves to localStorage after each move; the title shows **Continue**.
- Tutorials (ui/tutorials.ts): each shows once, the first time its feature appears in play (first card, first placement, first growth, chain, wish, coins, affordable land, pollution, policy, flood, dry spell, fire), never all at the start. The ? button or H opens How to play with every tutorial; unseen ones are tagged.

### 4. Problems that spread
- **Pollution:** each workshop pollutes cells within radius 1 (radius 2 for Mill and Guildhall). A garden of any level cleans every cell within 1 of it. `cell.polluted` is recomputed after every move. A polluted cottage, garden or farm scores −2.
- **Flood (Monsoon only):** on Monsoon turns 5 and 11 of the season, sand cells touching the sea flood. One turn before, those cells get `floodWarning: true`. A flooded building drops one level; a level 1 building is washed away (cell becomes empty). A **Lighthouse** within 2 protects a cell.

### 5. Growing the island
- At the start a seeded stretch of 6 to 10 beach cells on the outer ring is `locked` (still has terrain, shown as wild/misty); everything else is open, and every island has at least 63 open buildable cells (60 turns plus slack).
- **Coins:** each turn, +1 per market level and +1 per harbor on the board. Requests give +3, districts +2.
- Buying a locked cell that touches an open cell costs `4 + 2 × landBought` coins. It doesn't use a turn.

### 6. Unlocks and achievements
(The three below were the first unlocks; the 20 age cards follow the same system, see the achievement list at the end of this section.)
- Three unlockable buildings join the deck once unlocked (weight 8 each). Daily islands ignore unlocks so everyone plays the same deck.
  - **Tea House** (teahouse): base 2, +2 per adjacent market, +1 per adjacent cottage. Max level 1. Unlock: win a run.
  - **School** (school): base 2, +1 per cottage within `near`. Max level 1. Cottages adjacent to a school need only 1 adjacent cottage for Townhouse. Unlock: score 250 in a run.
  - **Lighthouse** (lighthouse): base 1, only on sand. Protects sand within 2 from floods. Max level 1. Unlock: complete 5 requests in one run.
- Achievements (checked at game end): win a run; score 250; 5 requests in a run; chain ×4; build 3 Townhouses; win with no workshop; buy 6 land cells; win the daily island.
- Local records: best score per daily seed and overall, shown on the title screen.
- Age-card achievements (checked at game end; each unlocks one card). New run stats: `sandPlaced`, `fires` (ignitions), `summerBurned`, and `reached[kind+level]` (placed = level 1, grown = level n).

| Achievement | Unlock | Condition |
|---|---|---|
| Beachcomber (sand-5) | Fishing Hut | Place 5 buildings on sand |
| Fire Watch (extinguish-2) | Well | Put out 2 fires |
| Getting Going (score-150) | Shrine | Score 150 |
| Orchardist (orchards-3) | Granary | Grow 3 Orchards |
| Quiet Town (no-workshop) | Potter | Win with no workshop standing |
| Farmhand (farms-8) | Pasture | Place 8 farms |
| Millwright (mills-3) | Quarry | Grow 3 Mills |
| Warming Up (chain-3) | Smithy | Chain of 3 |
| Fireproof Summer (summer-safe) | Watchtower | Reach Monsoon with no building burned down in Summer |
| Bazaar Town (bazaars-2) | Inn | Grow 2 Bazaars |
| Neighbourhood Watch (neighbourly) | Chapel | 5 wishes done and a Lighthouse standing at the end (the draft's "5 residents happy (have the Lighthouse)", made distinct from Good Neighbour) |
| Flourishing (score-300) | Windmill | Score 300 |
| Uptown (three-townhouses) | Castle | 3 Townhouses at the end |
| Boomtown (score-400) | Factory | Score 400 |
| Fisherfolk (huts-3) | Harbor | Have 3 Fishing Huts at the end of a run |
| Full Houses (cottages-12) | Tenement | 12 cottages (any level) at the end |
| Variety Show (kinds-10) | Rail Station | 10 different kinds on the island at the end |
| Industrial Revolution (win-factory) | Park | Win with a Factory standing |
| Trial by Elements (flood-fire) | Hospital | A flood that hit something and a fire in one run |
| Golden Age (score-500) | Solar Farm | Score 500 |

### 7. Day/night and walking residents
- **Day/night cycle:** real-time ~4-minute full day (`DAY_SECONDS = 240`, starting mid-morning at `START_TOD = 0.42`), modulating each season's palette through dawn, day, dusk, and a readable blue moonlit night.
- **Night lights & ambience:** building windows and market/bazaar stall lanterns light up at dusk with per-building delays; the lighthouse beam sweeps at night as well as during storms; fireflies drift over gardens and teahouses in clear night weather; sea sparkles shift to moonlight glints. Postcards (`snapshot()`) and card art (`thumbnail()`) stay in full daylight.
- **Walking residents:** 1 low-poly resident per cottage-family level (max 40) walks hex-to-hex BFS routes across unlocked grass and sand between their home and nearby markets, gardens, teahouses, schools, workshops, or lighthouses, skirting building footprints. Fewer residents walk at night, and those out carry warm lanterns.

### 8. PC graphics settings & smooth gameplay
- **Presets & controls (`G` key, HUD sliders icon, or Title screen):** Low / Medium / High (PC default) / Ultra presets plus individual toggles for **Geometry** (`low` / `medium` / `high` poly: beveled hex rims, sculpted alpine peaks, multi-tiered pines & smooth canopies, 5-petal flowers, rounded building towers/domes/walkers, contact AO), **Shadows** (`off` / `1024` / `2048` / `4096` soft PCF + walker/flora shadow casting), **Post-FX & Bloom** (4× MSAA HalfFloat HDR pipeline via `WebGLRenderer.setEffects` with warm `UnrealBloomPass` & subtle vignette), **Ambient Effects** (twinkling night starfield, GPU-driven winter snowfall / spring petals / summer motes, and Fresnel/specular/caustic sea shading), **Resolution** (`1×` / `1.5×` / `2×`), and an optional live **FPS counter**. Persisted in `localStorage`.
- **Smooth gameplay:** frame-coalesced pointer raycasting with lightweight invisible 6-sided pick proxies for buildings and mountains, pooled highlight meshes, cached same-hex hover tooltip movement, and damped PC keyboard camera controls (`WASD` / Arrows pan, `Q` / `E` rotate, `+/−` zoom).

### 9. Fire (dry spells)
- **When:** Summer and Winter (season indexes 1 and 3), like monsoon floods but seeded: on turn 7 of the season one cell gets `fireWarning: true`; at the end of turn 8 it ignites (`burning: 0`). The pick is seeded from `state.rng`: any unlocked workshop, or forest next to a building that can burn. No candidate means no fire that season.
- **Fuel:** forest and every building except gardens. Sand, water, mountains and locked land never burn, and gardens are firebreaks, so fire cannot cross them.
- **Spreading:** at the end of the turn after a cell caught fire, it lights ONE random neighbouring fuel cell (a chain moving one cell a turn). After `FIRE_BURN_TURNS = 2` end-of-turns a building is destroyed (cell empty, like a washed-away building) and a forest turns to grass. A fire still burning when a season ends carries into the next one.
- **Scoring:** a burning building scores 0 and does not grow while it burns (it is restored when put out).
- **Extinguish:** with no card selected, click a burning cell to put it out for 3 coins (`EXTINGUISH_COST`, `canExtinguish`, `extinguish`). No turn is used. Put out the newest flames to stop the chain.
- **State and events:** `Cell.burning?: number` (turns burned) and `Cell.fireWarning?: boolean` are optional, so old saves load. `stats.burned` (buildings destroyed) and `stats.extinguished`. Events `fireWarning`, `fireStart`, `fireSpread`, `burnedDown` (`kind: null` for forest), `extinguished`.
- **Why one-way spreading:** letting every burning cell spread each turn is a runaway blaze.
- **Presentation:** CellFx draws flickering emissive flames, scorch, black smoke and embers on burning cells and a smoke wisp plus amber ring on the warned cell. Crackle, collapse and hiss sounds are synthesised in `audio/sfx.ts`.

### 10. Blessings and power cards
- **Meter:** every `BLESSING_STEP = 80` points of score gained earns a Blessing (`blessingProgress` is 0..79; every 60 points with the Beacon Shard relic). Old Ruins give one too. Only gains above `blessingHigh`, the highest score seen, count, so losing score to a flood or fire and regaining it cannot be farmed. `canBuyBlessing` / `buyBlessing` buy one for `BLESSING_COST = 12` coins (needs a free slot and no open offer). Both cost no turn.
- **Offer:** a Blessing draws 3 distinct powers (not already held) with `state.rng` into `powerOffer`, and `choosePower(state, id)` takes one. The offer does not block play (the phase stays `placing`). Holding is capped at `POWER_SLOTS = 2`: with both slots full, earned Blessings wait in `state.blessings` and the offer opens when `usePower` frees a slot. The offer comes from `state.rng`, so identical daily play gives identical offers.
- **Powers** (`POWERS`, `usePower(state, id, { at, kind, to })`, `powerError` / `canUsePower` to validate): none uses a turn or a hand card. Growth passes and rescoring run after each; no request, hazard or age step runs.
  - `wild-plot`: an open (unlocked, empty) cell of any terrain becomes grass and gets a level 1 building of `powerKinds(state)` (base kinds plus unlocked kinds of the current age or earlier; daily: base only). Terrain and placement limits are checked against grass.
  - `axe` (forest), `blasting` (mountain), `drain` (a pond; water cells touching the map edge are sea and cannot be drained): the cell becomes grass.
  - `remodel`: a building becomes another kind from `powerKinds`, level 1.
  - `move`: a building goes to another empty buildable cell (`to`), keeping its level. Burning buildings cannot be remodelled or moved.
  - `rain-charm`: puts out every fire and sets `rainCharm`, which makes the next flood harmless (cleared on that flood turn).
- **State and events:** `blessingProgress`, `blessingHigh`, `blessings`, `powers`, `powerOffer`, `rainCharm` (absent in old saves: read with `??`; `blessingHigh` defaults to the current score). Events `blessing {count}`, `powerOffered {ids}`, `powerChosen {id}`, `powerUsed {id, at?, to?, kind?}`, plus `placed`, `grew`, `scoreDelta` and `extinguished` (cost 0) where they fit.
- **Balance:** the greedy bot (tests/bot.ts) buys a Blessing at 15 coins, prefers wild-plot, blasting, axe, drain, and uses a power whenever it scores.

### Tuned numbers and rulings (core v2)
- `SEASON_TARGETS` are `[95, 190, 320, 480]`. tests/balance.test.ts holds them: over 50 seeds the greedy bot must clear season 1 in at least 90% and all four seasons in 50% to 75%. Seasons are 15 turns, the hand is 4 cards, rerolls are 2 a season.
- Turn-indexed events: requests every 6th turn due 7 later, floods on turns 5 and 11, fire warning on turn 7 and ignition on turn 8.
- The open island always has at least 63 buildable cells, enough for the whole run. Land never becomes free; buying the 6 to 10 locked beach cells is optional.
- A garden clears the 6 cells **touching** it, not its own cell, so a lone garden next to a workshop is still smoky.
- `avoid` requests that hold on their due turn pay the same +5 and +3 coins as `near` ones. A request whose home is gone is dropped with no penalty.
- `canPlace(state, h, kind?)`: with a kind it also checks the card's terrains (lighthouse: sand).

## Districts

Three buildings that all touch each other (a triangle, not a row) can form a district (`src/core/districts.ts`). Each district counts once per run and pays its points plus 2 coins. One building can be part of several. Any level counts, and Tenements and Apartments count as cottages. The check runs when a building lands on a hex (placed, Wild Plot, Remodel or Move). With a card picked, gold hexes show where it would finish one. The District Book (D) lists all 20 and remembers the ones ever found.

| District | Buildings | Points |
|---|---|---|
| Village Green | Cottage, Cottage, Garden | 4 |
| Market Row | Market, Market, Cottage | 5 |
| Breadbasket | Farm, Farm, Farm | 5 |
| Craft Yard | Workshop, Workshop, Market | 5 |
| Fishers' Wharf | Fishing Hut, Fishing Hut, Market | 6 |
| Pilgrims' Rest | Shrine, Garden, Well | 6 |
| Harvest Home | Granary, Farm, Farm | 6 |
| Potters' Lane | Potter, Market, Cottage | 6 |
| Herders' Meadow | Pasture, Pasture, Farm | 6 |
| Tea Garden | Tea House, Garden, Cottage | 6 |
| Iron Works | Quarry, Smithy, Workshop | 8 |
| Harbour Watch | Lighthouse, Watchtower, Fishing Hut | 8 |
| Town Square | Inn, Chapel, Market | 8 |
| Royal Court | Castle, Chapel, Garden | 9 |
| Scholars' Corner | School, Garden, Cottage | 7 |
| Miller's Rise | Windmill, Granary, Farm | 8 |
| Steam Quarter | Factory, Rail Station, Tenement | 9 |
| Grand Port | Harbor, Market, Inn | 9 |
| Green City | Park, Hospital, Cottage | 9 |
| Solar Commons | Solar Farm, Park, School | 9 |

## Special hexes

Marked hexes scattered from the seed (`src/core/marvels.ts`), apart from each other, without changing the island. Treasure prefers sand.

| Hex | What it does |
|---|---|
| Hot Spring | The building on it scores double. Stays. |
| Old Ruins | The first building earns a Blessing. |
| Treasure | The first building digs up 6 coins. |
| Moonstone | The first building starts one level higher (no growth bonus). If its kind has no higher level, +4 points. |

Classic, daily and Endless islands have one of each. Free build has no ruins. Arcade levels and riddles list their own.

## Hints (Arcade)

The Hint button (T) picks a card, lights a hex in gold and says why (`src/core/advisor.ts`). 3 per level; no limit in riddles. It tries every card on every hex, one move ahead. Before that it may suggest putting out a fire, building a bridge the level needs, or rerolling when no card helps the goal. In a riddle it follows the stored answer, or asks you to take back a card if you have left it.

## Borrowed time (Arcade)

Miss a season goal (in the last season: score or objectives) and you get 3 more turns (5 with the Tide Clock relic), once per level. It ends as soon as the goal is met. A level won after borrowed time earns at most 2 stars. There is none for riddles, when no move is possible, or in the last season if a "no losses" or "no cottage loses a level" objective has already failed.

## Arcade, Endless, and Free Build

The Campaign has its own rules: [campaign-design.md](campaign-design.md). Full design of these modes in [arcade-design.md](arcade-design.md). Summary of core rules and implementation decisions:

- **Modes (`GameState.mode`):** `'classic' | 'daily' | 'arcade' | 'endless' | 'free'`. Old saves without `mode` are treated as `'daily'` if `state.daily` is true, else `'classic'`.
- **Arcade (`src/core/levels.ts`, `src/core/archipelago.ts`):**
  - 30 levels across 6 chapters (5 per age), each 2 seasons of 8 turns (some 9 or 10), with a fixed age and deck = base + all kinds with `age <= level.age` (ignores achievement unlocks).
  - Hazards scaled to Arcade seasons: floods on turns 3 & 6, fire warning turn 3 / ignition turn 4, requests every 4th turn due 4 later.
  - The bag holds extra copies of the kinds an objective needs, and after 3 draws without a needed card the next one is dealt.
  - Multi-island maps (`archipelago.ts`, radius ≤ 7) use verified axial layouts with 60° seeded rotation. Single-island levels may be a crescent, atoll, hourglass, star or ridge. Sea gaps are absent from `cells`, so rendering and `isWater` rules work directly. Classic and daily islands come from `island.ts`.
  - **Bridges** (Bronze+): straight axial line of 1–3 sea hexes between land cells on different islands, 4 coins per sea hex, no turn. Stored in `state.bridges`.
  - **Ship routes** (Industrial+): a Harbor on each of two islands links them regardless of distance. To prevent softlocks on ship-only islands, `canPlace` allows placing a `harbor` on an unconnected island's coastal sand once ships are enabled.
  - **Win & Stars:** both season goals met and all `objectiveProgress(state)` conditions done. Stars 1 / 2 / 3 per `level.starThresholds`, generated per level (see arcade-design.md).
- **Endless:** 15-turn seasons cycle forever, ages advance every 10 turns to Modern then stay. Year 1 uses `SEASON_TARGETS`; thereafter each season adds a step growing 10% per year (`endlessTarget(n)`). Council runs after every season until all 20 policies are owned, then advances directly. Game over on missed target or when `!hasPlayableAction(state)`.
- **Free build** (saved towns only, no longer on the title)**:** no turn limit, targets, or game over; `placeAny(state, kind, h)` places any of the 28 kinds; seasons advance every 15 placements; hazards toggle via `state.freeHazards` (default `true`); locked land is free (`landCost === 0`); all powers are usable freely via `useFreePower(state, id, args)` without holding or consuming cards.
- **Storage (`src/storage.ts`):** per-mode save slots (`loadModeRun` / `saveModeRun`, classic shares legacy `'run'`), arcade progress (`loadArcadeProgress` / `recordArcadeResult`: stars, unlocked level, losses, chests, equipped relics, island per level), found districts, and endless best (`loadEndlessBest` / `recordEndlessBest`).
