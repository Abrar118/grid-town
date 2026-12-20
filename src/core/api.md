# core/ public API (implemented in src/core/*.ts, re-exported from src/core/index.ts)

Pure functions. No DOM, no Math.random (use rng.ts). States are never mutated: return new objects.

hex.ts
  key(h: Hex): CellKey;  parseKey(k): Hex
  neighbors(h): Hex[]            // 6, fixed order
  distance(a, b): number
  hexesInRadius(center, radius): Hex[]

rng.ts
  nextRandom(rngState: number): [value0to1: number, newState: number]   // mulberry32-style
  dailySeed(date: Date): number  // YYYYMMDD

data.ts
  BUILDINGS: Record<BuildingKind, BuildingInfo>
  POLICIES: Record<PolicyId, PolicyInfo>
  SEASONS: SeasonInfo[]          // spring, summer, monsoon, winter
  SEASON_TARGETS: number[]
  buildingName(kind, level): string

island.ts
  generateIsland(seed, radius): Record<CellKey, Cell>

scoring.ts
  scoreCell(state, h): ScoreBreakdown       // 0 total + no parts for empty cells
  totalScore(state): number                 // sum of buildings + growthBonus

growth.ts
  resolveGrowth(state): { state, events }   // repeated passes, chain bonus

game.ts
  newGame(seed: number): GameState          // phase 'placing', hand drawn
  canPlace(state, h): boolean
  place(state, handIndex, h): StepResult    // throws on illegal move
  reroll(state): StepResult                 // throws if rerolls === 0
  choosePolicy(state, id): StepResult
  previewPlacement(state, handIndex, h): PlacementPreview | null   // null if illegal
  currentSeason(state): SeasonInfo
  turnInSeason(state): number               // 1-based, for display

## v2 additions (see docs/design.md "v2 additions")

game.ts
  newGame(seed, opts?: { unlocked?: UnlockableKind[]; daily?: boolean }): GameState   // daily => unlocked ignored
  canBuy(state, h): boolean; landCost(state): number
  buyLand(state, h): StepResult              // no turn used; throws if illegal
  spendUndo(prev: GameState, current: GameState): GameState   // returns prev with undos = current.undos - 1; throws if 0 or season differs
  (place now also: coins income, requests, pollution, flood warnings/floods, shrinking)
  previewPlacement also fills chain and requestsDone

achievements.ts
  ACHIEVEMENTS: AchievementInfo[]
  earnedAchievements(state): string[]        // judged on a finished run (phase won/lost)

data.ts: BUILDINGS gains teahouse/school/lighthouse (+ L3 names for base kinds)

## fire (see docs/design.md section 9)

game.ts
  extinguishCost(state): number; canExtinguish(state, h): boolean; extinguish(state, h): StepResult   // no turn used
  EXTINGUISH_COST = 3
  (place now also runs runFire: warning turn 7, ignition turn 8 of Summer and Winter, one-cell-a-turn spread, burn-down after 2 turns)
types.ts: Cell.burning?, Cell.fireWarning?, stats.burned/extinguished, events fireWarning/fireStart/fireSpread/burnedDown/extinguished
