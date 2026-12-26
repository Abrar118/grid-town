// Shared types. core/ never imports from render/, ui/ or the DOM.

export interface Hex {
  q: number;
  r: number;
}

/** `${q},${r}` */
export type CellKey = string;

export type Terrain = 'grass' | 'sand' | 'forest' | 'mountain' | 'water';

export type BuildingKind =
  | 'cottage'
  | 'garden'
  | 'market'
  | 'farm'
  | 'workshop'
  | 'teahouse'
  | 'school'
  | 'lighthouse'
  | NewKind
  | FutureKind;

/** The 20 age cards (see docs/design.md). */
export type NewKind =
  | 'fishinghut'
  | 'well'
  | 'shrine'
  | 'granary'
  | 'potter'
  | 'pasture'
  | 'quarry'
  | 'smithy'
  | 'watchtower'
  | 'inn'
  | 'chapel'
  | 'windmill'
  | 'castle'
  | 'factory'
  | 'harbor'
  | 'tenement'
  | 'railstation'
  | 'park'
  | 'hospital'
  | 'solar';

/** Power and the Nuclear Age (docs/nuclear-age.md): Free build, Campaign, Endless and Arcade chapter 7; never in Classic, Daily or Arcade levels 1 to 30. */
export type FutureKind =
  | 'coalplant'
  | 'hydro'
  | 'reactor'
  | 'caskyard'
  | 'vault'
  | 'isotopelab'
  | 'shelter'
  | 'habspire'
  | 'exchange'
  | 'skyfarm'
  | 'maglevhub'
  | 'megacity';

/** Base kinds are always in the deck; the rest must be unlocked (see design v2 §6). */
export type UnlockableKind = 'teahouse' | 'school' | 'lighthouse' | NewKind;

export type AgeId = 'stone' | 'bronze' | 'iron' | 'medieval' | 'industrial' | 'modern' | 'nuclear';

export type Level = 1 | 2 | 3;

export interface Building {
  kind: BuildingKind;
  level: Level;
  placedTurn: number;
  /** Set when the building dropped a level (flood, failed wish); a Hospital nearby restores it. Old saves lack it. */
  hurt?: { level: Level; turn: number };
}

export type GameMode = 'classic' | 'daily' | 'arcade' | 'endless' | 'free';

/** What a bridge carries: people on the first three, cars on `road`, trains on `rail`, both on `double`. */
export type BridgeType = 'timber' | 'stone' | 'steel' | 'road' | 'rail' | 'double';

export interface Bridge {
  from: Hex;
  to: Hex;
  /** Hexes crossed strictly between from and to, in order. Any direction; at most 3 in Arcade. */
  sea: Hex[];
  /** Absent in Arcade and old saves: the look then follows the age. */
  type?: BridgeType;
}

/** Laid hex by hex (Free build and Nuclear Age levels); joins touching hexes of the same way. */
export type Way = 'road' | 'rail';

/** A maglev between two buildings (Free build and Nuclear Age levels). It connects their islands. */
export interface MaglevLine {
  id: number;
  from: Hex;
  to: Hex;
  /** Hexes from `from` to `to`, both included, around mountains and tall towers. */
  path: Hex[];
}

/** What kind of island to raise in Free build. */
export type IslandPlan = 'natural' | 'power' | 'city' | 'megacity';

export interface ShipRoute {
  from: Hex;
  to: Hex;
  islands: [number, number];
}

export interface ObjectiveStatus {
  done: boolean;
  label: string;
  current: number;
  needed: number;
}

export interface Cell extends Hex {
  terrain: Terrain;
  /** 0..1, stable per cell, for visual variety only (tile height, tree count). */
  variety: number;
  building: Building | null;
  /** Not yet bought: shown as wild land, can't be built on. */
  locked: boolean;
  /** Recomputed after every move. */
  polluted: boolean;
  /** This cell floods at the end of the next turn unless protected. */
  floodWarning: boolean;
  /** Turns this cell has burned (0 = just caught fire). Absent when not burning. Old saves lack it. */
  burning?: number;
  /** This cell catches fire at the end of the next turn (dry spell). Old saves lack it. */
  fireWarning?: boolean;
  /** Island index for multi-island maps (0 = home). Absent in classic/daily single-island maps. */
  islandId?: number;
  /** A special hex (see marvels.ts). Springs stay under the building; the others are used up by the first one. */
  marvel?: MarvelId;
  /** Frozen by a storm: the building here scores nothing and can't grow until state.turn reaches this. */
  frozenUntil?: number;
  /** A road or railway lies here, so nothing can be built. */
  way?: Way;
  /** Part of the big building on that hex (Megacity), so nothing can be built. */
  annex?: CellKey;
  /** Fenced off after a reactor leak until state.turn reaches this: scores nothing, can't be built on. */
  tainted?: number;
}

/** Special hexes that reward whoever builds on them. */
export type MarvelId = 'spring' | 'ruins' | 'chest' | 'moonstone';

export interface MarvelInfo {
  id: MarvelId;
  name: string;
  text: string;
}

/** Three touching buildings that form a named bonus (see districts.ts). */
export type DistrictId =
  | 'village-green' | 'market-row' | 'breadbasket' | 'craft-yard' | 'fishers-wharf' | 'pilgrims-rest'
  | 'harvest-home' | 'potters-lane' | 'herders-meadow' | 'tea-garden'
  | 'iron-works' | 'harbour-watch'
  | 'town-square' | 'royal-court' | 'scholars-corner' | 'millers-rise'
  | 'steam-quarter' | 'grand-port'
  | 'green-city' | 'solar-commons';

export interface DistrictInfo {
  id: DistrictId;
  name: string;
  /** The three kinds that must touch each other, in any order (a Tenement counts as a cottage). */
  kinds: [BuildingKind, BuildingKind, BuildingKind];
  bonus: number;
}

/** Permanent finds from Arcade chests; a few can be carried into each level (see relics.ts). */
export type RelicId =
  | 'purse' | 'loaded-die' | 'compass' | 'trowel' | 'horseshoe' | 'rain-bell'
  | 'quill' | 'ruler' | 'tide-clock' | 'beacon-shard' | 'ferry-token' | 'storm-glass'
  | 'copper-coil' | 'lead-seal'
  /** Not a find: help offered after losing a level twice. */
  | 'helping-hand';

export interface RelicInfo {
  id: RelicId;
  name: string;
  text: string;
}

export type StormId = 'gale' | 'undertow' | 'cinder' | 'frost' | 'squall' | 'long-storm' | 'blackout';
export type StormStrike = 'wither' | 'ignite' | 'freeze';

export interface StormInfo {
  id: StormId;
  name: string;
  text: string;
  /** Strike used each time, in order, repeating. */
  strikes: StormStrike[];
  /** Hexes marked per strike. */
  marks: number;
  /** Only coastal hexes are marked. */
  coastOnly?: boolean;
}

/** The boss of a chapter: calm it by growing the town while it strikes marked hexes. */
export interface StormState {
  id: StormId;
  hp: number;
  maxHp: number;
  /** Placements until the marked hexes are struck. */
  strikeIn: number;
  strikes: number;
  marks: Hex[];
}

export interface Request {
  id: number;
  /** The building whose resident asks. */
  at: Hex;
  want: 'near' | 'avoid';
  kind: BuildingKind;
  radius: number;
  /** Turn number (state.turn value) at which it is judged / expires. */
  dueTurn: number;
  /** Player-facing text, e.g. "I'd love a garden within 2 steps of home". */
  text: string;
}

export type SeasonId = 'spring' | 'summer' | 'monsoon' | 'winter';

export type PolicyId =
  | 'green-charter'
  | 'row-houses'
  | 'guild-hall'
  | 'harvest-fair'
  | 'coastal-trade'
  | 'timber-rights'
  | 'market-day'
  | 'green-thumb'
  | 'fishers-guild'
  | 'stonemasons'
  | 'firebreaks'
  | 'levees'
  | 'trade-winds'
  | 'sacred-grounds'
  | 'big-families'
  | 'clean-air'
  | 'market-charter'
  | 'rich-soil'
  | 'patronage'
  | 'extra-hands';

export type PowerId = 'wild-plot' | 'axe' | 'blasting' | 'drain' | 'remodel' | 'move' | 'rain-charm';

export interface PowerInfo {
  id: PowerId;
  name: string;
  text: string;
}

export interface Card {
  id: number;
  kind: BuildingKind;
}

export type Phase = 'placing' | 'choosingPolicy' | 'won' | 'lost';

export interface GameState {
  seed: number;
  /** Current RNG state, so the game is a pure function of seed + moves. */
  rng: number;
  /** Game mode. Old saves lack it (derived from `daily`). */
  mode?: GameMode;
  /** Arcade level id (1..30, riddles from 101) when mode === 'arcade'. */
  levelId?: number;
  /** Arcade: the turn the current season began on. Old saves lack it (derived from the turn count). */
  seasonStart?: number;
  /** Arcade: extra turns granted this season because its goal was missed (once per level). */
  overtime?: number;
  overtimeUsed?: boolean;
  /** Arcade: draws in a row without a card the objective still needs. */
  drought?: number;
  /** Relics carried into this level. */
  relics?: RelicId[];
  /** The chapter boss, while it still rages (hp > 0) or once calmed (hp 0). */
  storm?: StormState;
  /** Districts formed this run (each counts once) and the hexes they were formed on. */
  districts?: { id: DistrictId; at: Hex[] }[];
  /** Points from districts, moonstones and calmed storms. */
  extraBonus?: number;
  /** Hints left (Arcade). */
  hints?: number;
  radius: number;
  cells: Record<CellKey, Cell>;
  /** Placements made so far in the whole run (0..60). */
  turn: number;
  turnsPerSeason: number;
  /** 0..3 (index into SEASONS). */
  seasonIndex: number;
  /** Completed seasons in this run (arcade: 0..2, endless: grows forever). */
  seasonsCompleted?: number;
  /** 1-based year count for endless mode. */
  year?: number;
  /** Whether hazards (flood/fire) run in free-build mode (default true). */
  freeHazards?: boolean;
  /** Bridges built across sea hexes in multi-island maps. */
  bridges?: Bridge[];
  maglevs?: MaglevLine[];
  /** Turns until an unserved reactor leaks. Absent while all waste has a place. */
  leakIn?: number;
  /** Island ids connected to home island 0. */
  connectedIslands?: number[];
  hand: Card[];
  /** Cards still to come, in draw order. Absent in old saves (treated as empty, so it refills). */
  bag: BuildingKind[];
  nextCardId: number;
  rerolls: number;
  score: number;
  growthBonus: number;
  requestBonus: number;
  coins: number;
  landBought: number;
  requests: Request[];
  nextRequestId: number;
  undos: number;
  /** Unlocked kinds that are in this run's deck. */
  unlocked: UnlockableKind[];
  daily: boolean;
  seasonTargets: number[];
  policies: PolicyId[];
  /** Non-empty only while phase === 'choosingPolicy'. */
  policyOffer: PolicyId[];
  phase: Phase;
  /** Blessing meter (see docs/design.md "Blessings"). The five fields below are absent in old saves: read them with `?? 0` / `?? []`. */
  /** Score gained toward the next Blessing, 0..BLESSING_STEP-1. */
  blessingProgress: number;
  /** Highest score seen so far; only gains above it fill the meter, so losing and regaining score can't be farmed. */
  blessingHigh: number;
  /** Blessings earned but waiting for a free power slot. */
  blessings: number;
  /** Held power cards (at most POWER_SLOTS). */
  powers: PowerId[];
  /** The 3 powers on offer; non-empty until choosePower() picks one. Does not block play. */
  powerOffer: PowerId[];
  /** Rain charm: the next flood is harmless. */
  rainCharm: boolean;
  stats: {
    placed: number;
    grown: number;
    longestChain: number;
    requestsDone: number;
    requestsFailed: number;
    floods: number;
    washedAway: number;
    burned: number;
    extinguished: number;
    /** Buildings placed on sand. Old saves lack the fields below, so read them with `?? 0`. */
    sandPlaced: number;
    /** Fires that started (ignitions). */
    fires: number;
    /** Buildings burned down during Summer. */
    summerBurned: number;
    /** Times a cottage-family building dropped a level (flood, failed wish). */
    cottageDropped?: number;
    /** Buildings that dropped a level from a flood. */
    floodShrank?: number;
    /** Reactor leaks so far. */
    leaks?: number;
    /** `${kind}${level}` -> times a building of that kind was placed (level 1) or grew to that level. */
    reached: Record<string, number>;
  };
}

export type GameEvent =
  | { type: 'placed'; at: Hex; kind: BuildingKind }
  | { type: 'grew'; at: Hex; kind: BuildingKind; level: Level; name: string; chainStep: number }
  | { type: 'chain'; length: number; bonus: number }
  | { type: 'scoreDelta'; at: Hex; delta: number }
  | { type: 'handDrawn'; hand: Card[] }
  | { type: 'seasonEnd'; season: SeasonId; score: number; target: number; passed: boolean }
  | { type: 'policyOffered'; ids: PolicyId[] }
  | { type: 'policyChosen'; id: PolicyId }
  | { type: 'seasonStart'; season: SeasonId }
  | { type: 'gameOver'; won: boolean; score: number }
  | { type: 'coins'; amount: number; at?: Hex }
  | { type: 'landBought'; at: Hex; cost: number }
  | { type: 'requestNew'; request: Request }
  | { type: 'requestDone'; request: Request; bonus: number; coins: number }
  | { type: 'requestFailed'; request: Request; penalty: number }
  | { type: 'floodWarning'; cells: Hex[] }
  | { type: 'flood'; hits: { at: Hex; washedAway: boolean; protected: boolean }[] }
  | { type: 'fireWarning'; at: Hex }
  | { type: 'fireStart'; at: Hex }
  | { type: 'fireSpread'; from: Hex; to: Hex }
  | { type: 'burnedDown'; at: Hex; kind: BuildingKind | null }
  | { type: 'extinguished'; at: Hex; cost: number }
  | { type: 'shrank'; at: Hex; kind: BuildingKind; level: Level }
  | { type: 'recovered'; at: Hex; kind: BuildingKind; level: Level }
  | { type: 'ageStart'; age: AgeId }
  | { type: 'blessing'; count: number }
  | { type: 'powerOffered'; ids: PowerId[] }
  | { type: 'powerChosen'; id: PowerId }
  | { type: 'powerUsed'; id: PowerId; at?: Hex; to?: Hex; kind?: BuildingKind }
  | { type: 'bridgeBuilt'; from: Hex; to: Hex; sea: Hex[]; cost: number }
  | { type: 'islandConnected'; islandId: number; via: 'bridge' | 'ship' | 'maglev' }
  | { type: 'wayBuilt'; at: Hex; way: Way }
  | { type: 'maglevBuilt'; line: MaglevLine }
  /** A way, bridge or maglev was taken away. */
  | { type: 'linkRemoved'; what: 'way' | 'bridge' | 'maglev'; at: Hex }
  | { type: 'leakWarning'; at: Hex; turns: number }
  | { type: 'leak'; at: Hex; cells: Hex[] }
  | { type: 'islandRaised'; islandId: number; at: Hex; cells: Hex[] }
  | { type: 'district'; id: DistrictId; at: Hex[]; bonus: number }
  | { type: 'marvel'; id: MarvelId; at: Hex }
  | { type: 'overtime'; turns: number }
  | { type: 'stormMarks'; at: Hex[]; strike: StormStrike }
  | { type: 'stormHit'; amount: number; hp: number }
  | { type: 'stormStrike'; strike: StormStrike; hits: { at: Hex; result: 'gone' | 'shrank' | 'burning' | 'frozen' | 'sheltered' | 'missed' }[] }
  | { type: 'stormCalmed'; id: StormId; bonus: number };

export interface StepResult {
  state: GameState;
  events: GameEvent[];
}

export interface ScoreBreakdown {
  total: number;
  parts: { label: string; value: number }[];
}

export interface PlacementPreview {
  /** Change to the total score if this card is played here (including growth bonus). */
  delta: number;
  perCell: { at: Hex; delta: number }[];
  grows: { at: Hex; name: string }[];
  /** Number of growth passes this move triggers (0 = none, 2+ = a chain). */
  chain: number;
  /** Requests this move would complete. */
  requestsDone: number[];
  /** Districts this move would form. */
  districts: DistrictId[];
}

export interface BuildingInfo {
  kind: BuildingKind;
  /** Names by level, index 0 = level 1. */
  names: string[];
  maxLevel: Level;
  /** One short line for the card, e.g. "Loves gardens, hates workshops". */
  blurb: string;
  /** Short scoring lines for the card/tooltip. */
  rules: string[];
  /** Growth hint per level that can still grow, index 0 = from level 1. */
  growHints: string[];
  weight: number;
  /** The age this kind joins the deck (once unlocked). Base kinds are 'stone'. */
  age: AgeId;
  /** Only buildable on these terrains (default grass and sand). */
  terrains?: Terrain[];
  /** Extra placement limit: must touch a mountain, must touch water or sea, or only one on the island. */
  limit?: 'mountain' | 'coast' | 'single';
}

export interface AgeInfo {
  id: AgeId;
  name: string;
}

export interface AchievementInfo {
  id: string;
  name: string;
  text: string;
  unlocks?: UnlockableKind;
}

export interface PolicyInfo {
  id: PolicyId;
  name: string;
  text: string;
}

export interface SeasonInfo {
  id: SeasonId;
  name: string;
}
