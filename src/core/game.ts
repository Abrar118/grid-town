import { generateArchipelago } from './archipelago';
import { AGES, AGE_TURNS, BASE_KINDS, BUILDINGS, POLICIES, POWERS, SEASONS, SEASON_TARGETS, buildingName } from './data';
import { DISTRICT_COINS, districtById, districtSpots, districtsAt } from './districts';
import { resolveGrowth } from './growth';
import { distance, hexesInRadius, key, neighbors } from './hex';
import { generateIsland, isBuildable } from './island';
import { getLevel, type ObjectiveCondition } from './levels';
import { CHEST_COINS, CLASSIC_MARVELS, MOONSTONE_POINTS, scatterMarvels } from './marvels';
import { hasRelic } from './relics';
import { netOfIsland, powerNets, isFuture, wasteShort } from './power';
import { nextRandom, seedRng } from './rng';
import { hasPolicy, isBlocked, isKind, isWater, recomputePollution, scoreCell, totalScore } from './scoring';
import {
  FREEZE_TURNS, STORMS, STORM_BONUS, STORM_COINS, STORM_DISTRICT, STORM_EVERY, STORM_MISS, STORM_WISH,
} from './storms';
import { maglevBlocked, maglevError, maglevPath } from './transit';
import type {
  AgeInfo,
  Building,
  BuildingKind,
  Cell,
  CellKey,
  GameEvent,
  GameMode,
  GameState,
  Hex,
  IslandPlan,
  Level,
  MaglevLine,
  ObjectiveStatus,
  PlacementPreview,
  PolicyId,
  PowerId,
  RelicId,
  Request,
  SeasonInfo,
  ShipRoute,
  StepResult,
  StormState,
  StormStrike,
  Terrain,
  UnlockableKind,
} from './types';

const RADIUS = 5;
const TURNS_PER_SEASON = 15;
const ARCADE_TURNS_PER_SEASON = 8;
const REQUEST_EVERY = 6;
const REQUEST_DELAY = 7;
const ARCADE_REQUEST_EVERY = 4;
const ARCADE_REQUEST_DELAY = 4;
const MAX_REQUESTS = 3;
const REQUEST_REWARD = 5;
const REQUEST_COINS = 3;
const REQUEST_PENALTY = 4;
const FLOOD_TURNS = [5, 11];
const ARCADE_FLOOD_TURNS = [3, 6];
const MONSOON = 2;
/** Dry spells: Summer and Winter (season indexes 1 and 3). Warning on turn 7, ignition on turn 8 of the season (scaled for arcade). */
const FIRE_SEASONS = [1, 3];
const FIRE_TURN = 8;
const ARCADE_FIRE_TURN = 4;
/** A burning cell is destroyed once it has burned for this many end-of-turns. */
const FIRE_BURN_TURNS = 2;
export const EXTINGUISH_COST = 3;
export const BRIDGE_COST_PER_HEX = 4;
/** Turns of warning before an unserved reactor leaks, and turns the ground around it stays fenced off. */
export const LEAK_TURNS = 5;
export const TAINT_TURNS = 15;
const NEAR_REQUEST_KINDS: BuildingKind[] = ['garden', 'market', 'farm'];

const HAND_SIZE = 4;
const SEASON_REROLLS = 2;
const POLICY_CHOICES = 4;
/** Arcade: extra turns when a season's goal is missed, once per level. */
export const OVERTIME_TURNS = 3;
/** Arcade: hints per level. */
export const LEVEL_HINTS = 3;
/** Arcade: a card the objective needs is dealt after at most this many draws without one. */
const MAX_DROUGHT = 3;
/** Score gained per Blessing. */
export const BLESSING_STEP = 80;
export const BLESSING_COST = 12;
export const blessingStep = (state: GameState): number => (hasRelic(state, 'beacon-shard') ? 60 : BLESSING_STEP);
export const POWER_SLOTS = 2;
const POWER_CHOICES = 3;

const ALL_KINDS = Object.keys(BUILDINGS) as BuildingKind[];
const ageOfKind = (k: BuildingKind): number => AGES.findIndex((a) => a.id === BUILDINGS[k].age);
const NUCLEAR = AGES.findIndex((a) => a.id === 'nuclear');

/** Effective game mode, safe for old saves without `mode`. */
export function gameMode(state: GameState): GameMode {
  return state.mode ?? (state.daily ? 'daily' : 'classic');
}

/** 0-based season target curve for Endless mode: normal Year 1 targets, then step grows 10% per year. */
export function endlessTarget(seasonNum: number): number {
  if (seasonNum < SEASON_TARGETS.length) return SEASON_TARGETS[seasonNum];
  const baseStep = SEASON_TARGETS[SEASON_TARGETS.length - 1] - SEASON_TARGETS[SEASON_TARGETS.length - 2];
  let total = SEASON_TARGETS[SEASON_TARGETS.length - 1];
  for (let s = SEASON_TARGETS.length; s <= seasonNum; s++) {
    const extraYear = Math.floor((s - SEASON_TARGETS.length) / 4) + 1;
    total += Math.round(baseStep * Math.pow(1.1, extraYear));
  }
  return total;
}

/** Index into AGES: fixed in Arcade, the last in Free, one age per AGE_TURNS otherwise (only Endless goes past Modern). */
const ageIndex = (state: GameState): number => {
  const mode = gameMode(state);
  if (mode === 'free') return AGES.length - 1;
  if (mode === 'arcade' && state.levelId !== undefined) {
    const lvl = getLevel(state.levelId);
    if (lvl) return Math.max(0, AGES.findIndex((a) => a.id === lvl.age));
  }
  return Math.min(mode === 'endless' ? NUCLEAR : NUCLEAR - 1, Math.floor(state.turn / AGE_TURNS));
};

export function currentAge(state: GameState): AgeInfo {
  return AGES[ageIndex(state)];
}

/** Bridge types, roads, railways and maglevs: Free build and the Nuclear Age levels. */
export const nuclearTools = (state: GameState): boolean =>
  gameMode(state) === 'free' || (gameMode(state) === 'arcade' && ageIndex(state) === NUCLEAR);

/** Kinds that can be drawn: mode-specific rules. A Megacity only comes with its island. */
function eligibleKinds(state: GameState, age = ageIndex(state)): BuildingKind[] {
  const mode = gameMode(state);
  const byHand = ALL_KINDS.filter((k) => k !== 'megacity');
  if (mode === 'free') return byHand;
  // Before the Nuclear Age no level offers the newer kinds, even those of an earlier age.
  if (mode === 'arcade') return byHand.filter((k) => ageOfKind(k) <= age && (age === NUCLEAR || !isFuture(k)));
  const own = [...BASE_KINDS, ...state.unlocked.filter((k) => ageOfKind(k) <= age)];
  if (mode !== 'endless') return own;
  return [...own, ...byHand.filter((k) => isFuture(k) && k !== 'maglevhub' && ageOfKind(k) <= age)];
}

/** Arcade helper: boost bag copies of kinds directly needed by the level objective so 16-turn runs can draw them. */
function arcadeBoosts(state: GameState): Partial<Record<BuildingKind, number>> {
  if (gameMode(state) !== 'arcade' || state.levelId === undefined) return {};
  const lvl = getLevel(state.levelId);
  if (!lvl) return {};
  const boosts: Partial<Record<BuildingKind, number>> = {};
  const bump = (k: BuildingKind, n: number): void => {
    boosts[k] = Math.max(boosts[k] ?? 0, n);
  };
  for (const cond of lvl.objective) {
    switch (cond.type) {
      case 'buildCount':
        bump(cond.kind, Math.max(4, cond.count * 2));
        if (cond.kind === 'smithy' && (cond.minLevel ?? 1) >= 2) bump('quarry', 4);
        if (cond.kind === 'factory' && (cond.minLevel ?? 1) >= 2) bump('quarry', 4);
        if (cond.kind === 'shrine' && (cond.minLevel ?? 1) >= 2) bump('shrine', 4);
        if (cond.kind === 'workshop' && (cond.minLevel ?? 1) >= 2) {
          bump('workshop', 6);
          bump('market', 5);
          bump('garden', 5);
        }
        if (cond.kind === 'inn' && (cond.minLevel ?? 1) >= 2) {
          bump('inn', 6);
          bump('market', 6);
          bump('garden', 5);
        }
        if (cond.kind === 'chapel' && (cond.minLevel ?? 1) >= 2) {
          bump('chapel', 4);
          bump('cottage', 8);
          bump('garden', 6);
        }
        if (cond.kind === 'cottage' && (cond.minLevel ?? 1) >= 3) {
          bump('cottage', 8);
          bump('garden', 6);
          bump('market', 5);
        }
        if (cond.kind === 'tenement') bump('tenement', Math.max(10, cond.count * 2));
        if (cond.kind === 'pasture') bump('pasture', 6);
        if (cond.kind === 'solar') bump('solar', 6);
        if (cond.kind === 'habspire' && (cond.minLevel ?? 1) >= 2) {
          bump('habspire', 8);
          bump('exchange', 4);
          bump('market', 5);
        }
        break;
      case 'maglevs':
        bump('maglevhub', 4);
        break;
      case 'poweredAtEnd':
        bump('solar', 4);
        bump('reactor', 3);
        break;
      case 'noLeak':
        bump('caskyard', 4);
        break;
      case 'kindOnEachIsland':
        bump(cond.kind, Math.max(4, lvl.islands.count * 2));
        break;
      case 'shipRoutes':
        bump('harbor', Math.max(6, cond.count * 3));
        break;
      case 'allAges':
        bump('harbor', 5);
        break;
      case 'minBridges':
        break;
    }
  }
  return boosts;
}

const riddleOf = (state: GameState) => (state.levelId !== undefined ? getLevel(state.levelId)?.riddle : undefined);

/** A riddle level: a known hand, no luck, no hazards. */
export const isRiddle = (state: GameState): boolean => gameMode(state) === 'arcade' && !!riddleOf(state);

/** Kinds that help another kind grow. */
const HELPERS: Partial<Record<BuildingKind, BuildingKind[]>> = {
  cottage: ['garden', 'market', 'cottage'],
  garden: ['cottage'],
  market: ['cottage', 'garden'],
  farm: ['farm'],
  workshop: ['market', 'cottage', 'garden'],
  granary: ['market'],
  pasture: ['farm'],
  smithy: ['quarry'],
  inn: ['market', 'cottage', 'garden'],
  chapel: ['cottage', 'garden'],
  factory: ['quarry'],
  fishinghut: ['market'],
  tenement: ['market', 'factory'],
  habspire: ['exchange', 'market'],
  exchange: ['habspire', 'railstation', 'maglevhub'],
  reactor: ['isotopelab'],
};

/** Arcade: kinds that would move an unfinished objective forward (empty when none is about cards). */
export function neededKinds(state: GameState): Set<BuildingKind> {
  const want = new Set<BuildingKind>();
  const lvl = gameMode(state) === 'arcade' && state.levelId !== undefined ? getLevel(state.levelId) : undefined;
  if (!lvl) return want;
  const standing = Object.values(state.cells).flatMap((c) => (c.building ? [{ b: c.building, island: c.islandId ?? 0 }] : []));
  const kinds = new Set(standing.map((x) => x.b.kind));
  for (const cond of lvl.objective) {
    if (evaluateCondition(state, cond).done) continue;
    switch (cond.type) {
      case 'buildCount':
        if (standing.filter((x) => x.b.kind === cond.kind).length < cond.count) want.add(cond.kind);
        else for (const k of HELPERS[cond.kind] ?? eligibleKinds(state).filter((k) => !kinds.has(k))) want.add(k);
        break;
      case 'kindOnEachIsland':
        want.add(cond.kind);
        break;
      case 'shipRoutes':
        want.add('harbor');
        break;
      case 'connectAll':
        if (lvl.islands.connection === 'ship' || lvl.islands.connection === 'mixed') {
          want.add('harbor');
          if (nuclearTools(state)) want.add('maglevhub');
        }
        break;
      case 'maglevs':
        if (islandIds(state).some((id) => !isIslandConnected(state, id))) want.add('maglevhub');
        break;
      case 'poweredAtEnd':
        for (const k of ['solar', 'reactor', 'hydro', 'coalplant'] as const) want.add(k);
        break;
      case 'noLeak':
        if (wasteShort(state)) for (const k of ['caskyard', 'vault'] as const) want.add(k);
        break;
      case 'distinctKinds':
        for (const k of eligibleKinds(state)) if (!kinds.has(k)) want.add(k);
        break;
      case 'wishes':
        for (const r of state.requests) if (r.want === 'near' && !requestMet(state, r)) want.add(r.kind);
        break;
      case 'districts':
        for (const d of districtSpots(state)) if (eligibleKinds(state).includes(d.kind)) want.add(d.kind);
        break;
      case 'allAges': {
        const ages = new Set([...kinds].map((k) => BUILDINGS[k].age));
        for (const k of eligibleKinds(state)) if (!ages.has(BUILDINGS[k].age)) want.add(k);
        break;
      }
    }
  }
  return want;
}

/** Every kind in proportion to its weight (at least 1 copy; arcade boosts objective kinds). */
function weighted(kinds: BuildingKind[], state?: GameState): BuildingKind[] {
  const boosts = state ? arcadeBoosts(state) : {};
  return kinds.flatMap((k) => {
    const base = Math.max(1, Math.round(BUILDINGS[k].weight / 5));
    const copies = Math.max(base, boosts[k] ?? 0);
    return Array<BuildingKind>(copies).fill(k);
  });
}

function shuffle<T>(list: T[], startRng: number): { list: T[]; rng: number } {
  const out = [...list];
  let rng = startRng;
  for (let i = out.length - 1; i > 0; i--) {
    const [v, next] = nextRandom(rng);
    rng = next;
    const j = Math.floor(v * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return { list: out, rng };
}

/** Draws one card from the bag, skipping kinds already in `held` (and a one-per-island kind already built) while the bag has anything else. An empty bag (or one holding only such kinds) gets a fresh shuffled bag added behind what is left. Old saves have no bag. */
function drawCard(state: GameState, held: BuildingKind[]): GameState {
  const built = (k: BuildingKind): boolean => BUILDINGS[k].limit === 'single' && Object.values(state.cells).some((c) => c.building?.kind === k);
  const skip = (k: BuildingKind): boolean => held.includes(k) || built(k);
  let rng = state.rng;
  let bag = [...(state.bag ?? [])];
  // Arcade never lets luck starve an objective: after a few draws without a useful card, one is dealt.
  let drought = state.drought;
  if (gameMode(state) === 'arcade') {
    const want = [...neededKinds(state)].filter((k) => !built(k) && !held.includes(k));
    if (want.length === 0 || held.some((k) => neededKinds(state).has(k))) drought = 0;
    else drought = (drought ?? 0) + 1;
    if (drought > MAX_DROUGHT) {
      const at = bag.findIndex((k) => want.includes(k));
      let kind = bag[at];
      if (at >= 0) bag.splice(at, 1);
      else {
        const [v, next] = nextRandom(rng);
        rng = next;
        kind = want[Math.floor(v * want.length)];
      }
      return { ...state, bag, rng, drought: 0, hand: [...state.hand, { id: state.nextCardId, kind }], nextCardId: state.nextCardId + 1 };
    }
  }
  let i = bag.findIndex((k) => !skip(k));
  if (i < 0) {
    const fresh = shuffle(weighted(eligibleKinds(state), state), rng);
    rng = fresh.rng;
    bag = [...bag, ...fresh.list];
    i = Math.max(0, bag.findIndex((k) => !skip(k)));
  }
  const [kind] = bag.splice(i, 1);
  return { ...state, bag: [...bag], rng, drought, hand: [...state.hand, { id: state.nextCardId, kind }], nextCardId: state.nextCardId + 1 };
}

/** Rerolls and undos a season starts with. */
const seasonRerolls = (s: GameState): number =>
  SEASON_REROLLS + (hasPolicy(s, 'extra-hands') ? 1 : 0) + (hasRelic(s, 'loaded-die') ? 1 : 0) + (hasRelic(s, 'helping-hand') ? 1 : 0);
const seasonUndos = (s: GameState): number => 1 + (hasRelic(s, 'compass') ? 1 : 0);

const handPlayable = (s: GameState): boolean => {
  const cells = Object.values(s.cells);
  return s.hand.some((card) => cells.some((c) => canPlace(s, c, card.kind)));
};

/**
 * Nobody gets stuck: a hand that fits nowhere is swapped for free, and if the whole town is full the run is judged
 * right away instead of waiting for turns that can't be played.
 */
function unstick(state: GameState, events: GameEvent[]): GameState {
  const mode = gameMode(state);
  if (state.phase !== 'placing' || mode === 'free' || mode === 'endless' || isRiddle(state) || handPlayable(state)) return state;
  let s = state;
  const cells = Object.values(s.cells);
  if (cells.some((c) => canPlace(s, c, 'cottage'))) {
    for (let i = 0; i < 8 && !handPlayable(s); i++) s = drawHand(s);
    if (!handPlayable(s)) s = { ...s, hand: [{ ...s.hand[0], kind: 'cottage' }, ...s.hand.slice(1)] };
    events.push({ type: 'handDrawn', hand: s.hand });
    return s;
  }
  if (hasPlayableAction(s) || (s.powerOffer ?? []).length > 0) return s;
  const last = s.seasonTargets.length - 1;
  const won = s.score >= s.seasonTargets[last] && objectiveProgress(s).every((c) => c.done);
  events.push({ type: 'seasonEnd', season: currentSeason(s).id, score: s.score, target: s.seasonTargets[last], passed: won });
  events.push({ type: 'gameOver', won, score: s.score });
  return { ...s, phase: won ? 'won' : 'lost' };
}

/** Fresh hand. The cards being replaced (if any) go to the back of the bag, after the new ones are drawn. */
function drawHand(state: GameState): GameState {
  let s: GameState = { ...state, hand: [] };
  for (let i = 0; i < HAND_SIZE; i++) s = drawCard(s, s.hand.map((c) => c.kind));
  return { ...s, bag: [...s.bag, ...state.hand.map((c) => c.kind)] };
}

/** Free build: coins to begin with, and the price per level of upgrading a building by hand. */
export const FREE_START_COINS = 10;
export const FREE_UPGRADE_COST = 8;

export interface NewGameOptions {
  unlocked?: UnlockableKind[];
  daily?: boolean;
  mode?: GameMode;
  levelId?: number;
  freeHazards?: boolean;
  /** Arcade: relics carried into the level. */
  relics?: RelicId[];
}

export function newGame(seed: number, opts: NewGameOptions = {}): GameState {
  const mode: GameMode = opts.mode ?? (opts.levelId !== undefined ? 'arcade' : opts.daily ? 'daily' : 'classic');
  const daily = mode === 'daily' || !!opts.daily;

  if (mode === 'arcade') {
    const levelId = opts.levelId ?? 1;
    const lvl = getLevel(levelId);
    if (!lvl) throw new Error(`Unknown arcade level ${levelId}`);
    const arch = generateArchipelago(seed, lvl.islands);
    const relics = lvl.riddle ? [] : [...(opts.relics ?? [])];
    const helped = relics.includes('helping-hand');
    let state: GameState = {
      seed,
      rng: seedRng(seed, 2),
      mode: 'arcade',
      levelId: lvl.id,
      radius: arch.radius,
      cells: scatterMarvels(arch.cells, seed, lvl.marvels ?? []),
      turn: 0,
      seasonStart: 0,
      turnsPerSeason: lvl.riddle ? lvl.riddle.hand.length : (lvl.turns ?? ARCADE_TURNS_PER_SEASON),
      seasonIndex: lvl.startSeason,
      seasonsCompleted: 0,
      bridges: [],
      connectedIslands: [0],
      hand: [],
      bag: [],
      nextCardId: 1,
      rerolls: SEASON_REROLLS,
      score: 0,
      growthBonus: 0,
      requestBonus: 0,
      coins: (lvl.startCoins ?? 0) + (relics.includes('purse') ? 4 : 0) + (helped ? 4 : 0),
      landBought: 0,
      requests: [],
      nextRequestId: 1,
      undos: 1,
      unlocked: [],
      daily: false,
      seasonTargets: lvl.seasonTargets.map((t) => (helped ? Math.round(t * 0.85) : t)),
      relics,
      districts: [],
      extraBonus: 0,
      hints: LEVEL_HINTS,
      policies: [],
      policyOffer: [],
      phase: 'placing',
      blessingProgress: 0,
      blessingHigh: 0,
      blessings: 0,
      powers: [...(relics.includes('rain-bell') ? ['rain-charm' as const] : []), ...(relics.includes('ruler') ? ['move' as const] : [])],
      powerOffer: [],
      rainCharm: false,
      stats: {
        placed: 0, grown: 0, longestChain: 0, requestsDone: 0, requestsFailed: 0, floods: 0, washedAway: 0,
        burned: 0, extinguished: 0, sandPlaced: 0, fires: 0, summerBurned: 0, cottageDropped: 0, floodShrank: 0, reached: {},
      },
    };
    if (lvl.riddle) return { ...state, rerolls: 0, hand: lvl.riddle.hand.map((kind, i) => ({ id: i + 1, kind })), nextCardId: lvl.riddle.hand.length + 1 };
    state = { ...state, rerolls: seasonRerolls(state), undos: seasonUndos(state) };
    if (lvl.storm) {
      state.storm = { id: lvl.storm.id, hp: lvl.storm.hp, maxHp: lvl.storm.hp, strikeIn: STORM_EVERY, strikes: 0, marks: [] };
      state = markStorm(state);
    }
    return unstick(drawHand(state), []);
  }

  const state: GameState = {
    seed,
    rng: seedRng(seed, 2),
    mode,
    radius: RADIUS,
    // Free build has no Blessings, so it has no ruins either.
    cells: scatterMarvels(generateIsland(seed, RADIUS), seed, mode === 'free' ? CLASSIC_MARVELS.filter((m) => m !== 'ruins') : CLASSIC_MARVELS),
    turn: 0,
    turnsPerSeason: TURNS_PER_SEASON,
    seasonIndex: 0,
    seasonsCompleted: 0,
    ...(mode === 'endless' ? { year: 1 } : {}),
    ...(mode === 'free' ? { freeHazards: opts.freeHazards ?? true } : {}),
    bridges: [],
    connectedIslands: [0],
    hand: [],
    bag: [],
    nextCardId: 1,
    rerolls: SEASON_REROLLS,
    score: 0,
    growthBonus: 0,
    requestBonus: 0,
    coins: mode === 'free' ? FREE_START_COINS : 0,
    landBought: 0,
    requests: [],
    nextRequestId: 1,
    undos: 1,
    unlocked: daily ? [] : [...(opts.unlocked ?? [])],
    daily,
    seasonTargets: mode === 'free' ? [] : [...SEASON_TARGETS],
    policies: [],
    policyOffer: [],
    phase: 'placing',
    blessingProgress: 0,
    blessingHigh: 0,
    blessings: 0,
    powers: [],
    powerOffer: [],
    rainCharm: false,
    stats: {
      placed: 0, grown: 0, longestChain: 0, requestsDone: 0, requestsFailed: 0, floods: 0, washedAway: 0,
      burned: 0, extinguished: 0, sandPlaced: 0, fires: 0, summerBurned: 0, cottageDropped: 0, floodShrank: 0, reached: {},
    },
  };
  return mode === 'free' ? state : drawHand(state);
}

// ---- Multi-island connectivity, bridges, and ship routes -----------------------------------------------------------

export function islandIds(state: GameState): number[] {
  const ids = new Set<number>();
  for (const c of Object.values(state.cells)) ids.add(c.islandId ?? 0);
  return [...ids].sort((a, b) => a - b);
}

const shipsEnabled = (state: GameState): boolean => ageIndex(state) >= 4 || gameMode(state) === 'free';

/** Active ship routes: pairs of islands that both have a standing Harbor (Industrial+ or Free build). */
export function shipRoutes(state: GameState): ShipRoute[] {
  if (!shipsEnabled(state)) return [];
  const harbors = new Map<number, Hex>();
  for (const c of Object.values(state.cells)) {
    if (c.building?.kind !== 'harbor') continue;
    const id = c.islandId ?? 0;
    if (!harbors.has(id)) harbors.set(id, { q: c.q, r: c.r });
  }
  const ids = [...harbors.keys()].sort((a, b) => a - b);
  const routes: ShipRoute[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i];
      const b = ids[j];
      routes.push({ from: harbors.get(a)!, to: harbors.get(b)!, islands: [a, b] });
    }
  }
  return routes;
}

function computeConnectedIslands(state: GameState): number[] {
  // Free build has no connection restriction: every island is open from the moment it exists.
  if (gameMode(state) === 'free') return islandIds(state);
  const adj = new Map<number, Set<number>>();
  const link = (a: number, b: number): void => {
    if (a === b) return;
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  };
  for (const br of state.bridges ?? []) {
    const ca = state.cells[key(br.from)];
    const cb = state.cells[key(br.to)];
    if (ca && cb) link(ca.islandId ?? 0, cb.islandId ?? 0);
  }
  for (const m of state.maglevs ?? []) {
    const ca = state.cells[key(m.from)];
    const cb = state.cells[key(m.to)];
    if (ca && cb) link(ca.islandId ?? 0, cb.islandId ?? 0);
  }
  for (const sr of shipRoutes(state)) link(sr.islands[0], sr.islands[1]);

  const seen = new Set<number>([0]);
  const queue = [0];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return [...seen].sort((a, b) => a - b);
}

export function isIslandConnected(state: GameState, islandId: number): boolean {
  if (islandId === 0) return true;
  return (state.connectedIslands ?? [0]).includes(islandId);
}

/** Updates `connectedIslands` and emits `islandConnected` for any newly linked islands. */
function syncConnectivity(state: GameState, via: 'bridge' | 'ship' | 'maglev', events: GameEvent[]): GameState {
  const prev = new Set(state.connectedIslands ?? [0]);
  const next = computeConnectedIslands(state);
  for (const id of next) {
    if (!prev.has(id)) events.push({ type: 'islandConnected', islandId: id, via });
  }
  return { ...state, connectedIslands: next };
}

/** A bridge runs over this hex. */
const underBridge = (state: GameState, h: Hex): boolean => (state.bridges ?? []).some((b) => b.sea.some((x) => x.q === h.q && x.r === h.r));

/** A Harbor or (with maglevs) a Maglev Hub may go on an island that is not connected yet. */
const opensIsland = (state: GameState, kind: BuildingKind): boolean =>
  (kind === 'harbor' && shipsEnabled(state)) || (kind === 'maglevhub' && nuclearTools(state));

/** Terrain and placement limits of a kind at `h`, as if the cell had `terrain`. */
function kindFits(state: GameState, h: Hex, kind: BuildingKind, terrain: Terrain): boolean {
  if (kind === 'megacity') return false; // only by raising its island
  const terrains = BUILDINGS[kind].terrains;
  if (terrains && !terrains.includes(terrain)) return false;
  switch (BUILDINGS[kind].limit) {
    case 'mountain':
      return neighbors(h).some((n) => state.cells[key(n)]?.terrain === 'mountain');
    case 'coast':
      return neighbors(h).some((n) => isWater(state.cells[key(n)] ?? null));
    case 'single':
      return !Object.values(state.cells).some((x) => x.building?.kind === kind);
    default:
      return true;
  }
}

/** `kind` is optional: with it, the card's terrain and placement limits (lighthouse: sand, quarry: mountain, castle: one) are checked too. */
export function canPlace(state: GameState, h: Hex, kind?: BuildingKind): boolean {
  if (state.phase !== 'placing') return false;
  const c = state.cells[key(h)];
  if (!c || c.locked || c.building !== null || isBlocked(state, c) || !isBuildable(c.terrain)) return false;
  const iid = c.islandId ?? 0;
  // On multi-island maps, only connected islands are buildable — except for what can open up a far island.
  if (!isIslandConnected(state, iid) && !(kind && opensIsland(state, kind))) return false;
  return !kind || kindFits(state, h, kind, c.terrain);
}

/** Price of the next piece of land. Free in free-build mode. */
export function landCost(state: GameState): number {
  if (gameMode(state) === 'free') return 0;
  return Math.max(1, 4 + 2 * state.landBought - (hasPolicy(state, 'trade-winds') ? 2 : 0));
}

export function canBuy(state: GameState, h: Hex): boolean {
  if (state.phase !== 'placing') return false;
  const c = state.cells[key(h)];
  if (!c || !c.locked || !isBuildable(c.terrain) || state.coins < landCost(state)) return false;
  return neighbors(h).some((n) => state.cells[key(n)]?.locked === false);
}

/** Opens a locked cell. Uses no turn. */
export function buyLand(state: GameState, h: Hex): StepResult {
  if (!canBuy(state, h)) throw new Error(`Cannot buy land at ${key(h)}`);
  const cost = landCost(state);
  const k = key(h);
  const s: GameState = {
    ...state,
    coins: state.coins - cost,
    landBought: state.landBought + 1,
    cells: { ...state.cells, [k]: { ...state.cells[k], locked: false } },
  };
  return { state: s, events: [{ type: 'landBought', at: { q: h.q, r: h.r }, cost }] };
}

/** Takes back the last move: `prev` (the state before it) with one undo spent. */
export function spendUndo(prev: GameState, current: GameState): GameState {
  if (current.undos <= 0) throw new Error('No undos left');
  if (prev.seasonIndex !== current.seasonIndex) throw new Error('Cannot undo across seasons');
  return { ...prev, undos: current.undos - 1 };
}

export function currentSeason(state: GameState): SeasonInfo {
  return SEASONS[state.seasonIndex % SEASONS.length];
}

/** 0-based turn count completed within the current season (1..turnsPerSeason after each move). */
function seasonTurnPos(state: GameState): number {
  const mode = gameMode(state);
  if (mode === 'free') return state.turn % state.turnsPerSeason;
  if (state.seasonStart !== undefined) return state.turn - state.seasonStart;
  if (mode === 'arcade' || mode === 'endless') return state.turn - (state.seasonsCompleted ?? 0) * state.turnsPerSeason;
  return state.turn - state.seasonIndex * state.turnsPerSeason;
}

/** 1-based turn within the current season, for display. */
export function turnInSeason(state: GameState): number {
  if (gameMode(state) === 'free') return (state.turn % state.turnsPerSeason) + 1;
  return Math.min(state.turnsPerSeason + (state.overtime ?? 0), seasonTurnPos(state) + 1);
}

/** Turns left before this season is judged. */
export const turnsLeft = (state: GameState): number => Math.max(0, state.turnsPerSeason + (state.overtime ?? 0) - seasonTurnPos(state));

function buildingScores(state: GameState): Map<string, number> {
  const m = new Map<string, number>();
  for (const [k, c] of Object.entries(state.cells)) if (c.building) m.set(k, scoreCell(state, c).total);
  return m;
}

/** Picks `n` distinct unowned policies using the state's rng. */
function offerPolicies(state: GameState, n: number): { ids: PolicyId[]; rng: number } {
  const pool = (Object.keys(POLICIES) as PolicyId[]).filter((id) => !state.policies.includes(id));
  let rng = state.rng;
  const ids: PolicyId[] = [];
  while (ids.length < n && pool.length > 0) {
    const [v, next] = nextRandom(rng);
    rng = next;
    ids.push(pool.splice(Math.floor(v * pool.length), 1)[0]);
  }
  return { ids, rng };
}

const isHome = (b: Building | null | undefined): b is Building => isKind(b, 'cottage');
const article = (word: string): string => (/^[aeiou]/i.test(word) ? 'an' : 'a');

function hasKindNear(state: GameState, at: Hex, kind: BuildingKind, radius: number): boolean {
  return hexesInRadius(at, radius).some((n) => {
    const c = state.cells[key(n)];
    return (n.q !== at.q || n.r !== at.r) && c?.building?.kind === kind;
  });
}

function requestMet(state: GameState, r: Request): boolean {
  const near = hasKindNear(state, r.at, r.kind, r.radius);
  return r.want === 'near' ? near : !near;
}

/** Coins earned each turn: 1 per market level and 1 per harbor. */
function turnIncome(state: GameState): number {
  let n = 0;
  for (const c of Object.values(state.cells)) {
    if (c.building?.kind === 'market') n += c.building.level;
    else if (c.building?.kind === 'harbor') n++;
  }
  return n;
}

/** Drops the building at `h` one level (min 1) and remembers the level lost for a Hospital. Returns it if it shrank. */
function shrinkAt(cells: Record<CellKey, Cell>, h: Hex, turn: number): Building | null {
  const k = key(h);
  const b = cells[k].building;
  if (!b || b.level <= 1) return null;
  const down: Building = { ...b, level: (b.level - 1) as Level, hurt: { level: b.hurt?.level ?? b.level, turn } };
  cells[k] = { ...cells[k], building: down };
  return down;
}

/** Completes `near` wishes that are now met, judges the ones due, and now and then adds a new one. */
function runRequests(state: GameState, events: GameEvent[]): GameState {
  let s = state;
  let cells = state.cells;
  const open: Request[] = [];
  for (const r of state.requests) {
    if (!isHome(cells[key(r.at)]?.building)) continue; // the home is gone, so is the wish
    const met = requestMet(s, r);
    const due = s.turn >= r.dueTurn;
    if (met && (r.want === 'near' || due)) {
      s = {
        ...s,
        requestBonus: s.requestBonus + REQUEST_REWARD,
        coins: s.coins + REQUEST_COINS,
        stats: { ...s.stats, requestsDone: s.stats.requestsDone + 1 },
      };
      events.push({ type: 'requestDone', request: r, bonus: REQUEST_REWARD, coins: REQUEST_COINS });
      events.push({ type: 'coins', amount: REQUEST_COINS, at: r.at });
    } else if (due && gameMode(s) === 'free') {
      continue; // free build has no penalties: an unmet wish just fades
    } else if (due) {
      cells = { ...cells };
      const dropped = isHome(cells[key(r.at)]?.building);
      const down = shrinkAt(cells, r.at, s.turn);
      s = {
        ...s,
        cells,
        requestBonus: s.requestBonus - REQUEST_PENALTY,
        stats: {
          ...s.stats,
          requestsFailed: s.stats.requestsFailed + 1,
          cottageDropped: (s.stats.cottageDropped ?? 0) + (down && dropped ? 1 : 0),
        },
      };
      events.push({ type: 'requestFailed', request: r, penalty: REQUEST_PENALTY });
      if (down) events.push({ type: 'shrank', at: r.at, kind: down.kind, level: down.level });
    } else open.push(r);
  }
  s = { ...s, requests: open };

  const reqEvery = gameMode(s) === 'arcade' ? ARCADE_REQUEST_EVERY : REQUEST_EVERY;
  const reqDelay = gameMode(s) === 'arcade' ? ARCADE_REQUEST_DELAY : REQUEST_DELAY;
  if (s.turn % reqEvery !== reqEvery - 1 || open.length >= MAX_REQUESTS) return s;
  const homes = Object.values(s.cells).filter((c) => isHome(c.building) && c.building.kind !== 'megacity' && !open.some((r) => r.at.q === c.q && r.at.r === c.r));
  if (homes.length === 0) return s;
  let rng = s.rng;
  const roll = (n: number): number => {
    const [v, next] = nextRandom(rng);
    rng = next;
    return Math.floor(v * n);
  };
  const home = homes[roll(homes.length)];
  const at = { q: home.q, r: home.r };
  const options: { want: Request['want']; kind: BuildingKind }[] = [];
  for (const kind of NEAR_REQUEST_KINDS) if (!hasKindNear(s, at, kind, 2)) options.push({ want: 'near', kind });
  if (!hasKindNear(s, at, 'workshop', 2)) options.push({ want: 'avoid', kind: 'workshop' });
  if (options.length === 0) return { ...s, rng };
  const { want, kind } = options[roll(options.length)];
  const name = BUILDINGS[kind].names[0].toLowerCase();
  const request: Request = {
    id: s.nextRequestId,
    at,
    want,
    kind,
    radius: 2,
    dueTurn: s.turn + reqDelay,
    text: want === 'near' ? `I'd love ${article(name)} ${name} within 2 steps of home` : `Please, no ${name} within 2 steps of home`,
  };
  events.push({ type: 'requestNew', request });
  return { ...s, rng, requests: [...open, request], nextRequestId: s.nextRequestId + 1 };
}

/** Safe from floods: near a Lighthouse, a farm touching a Granary, or anywhere with Levees. */
const isProtected = (state: GameState, c: Cell): boolean =>
  hasPolicy(state, 'levees') ||
  hexesInRadius(c, 2).some((n) => state.cells[key(n)]?.building?.kind === 'lighthouse') ||
  (c.building?.kind === 'farm' && neighbors(c).some((n) => state.cells[key(n)]?.building?.kind === 'granary'));

/** A hurt building within 2 of a Hospital gets its lost level back a turn after the damage. */
function runRecovery(state: GameState, events: GameEvent[]): GameState {
  const cells = { ...state.cells };
  for (const c of Object.values(state.cells)) {
    const b = c.building;
    if (!b?.hurt || b.hurt.turn >= state.turn) continue;
    if (!hexesInRadius(c, 2).some((n) => (n.q !== c.q || n.r !== c.r) && cells[key(n)]?.building?.kind === 'hospital')) continue;
    const { hurt, ...rest } = b;
    const level = Math.max(b.level, hurt.level) as Level;
    cells[key(c)] = { ...c, building: { ...rest, level } };
    if (level > b.level) events.push({ type: 'recovered', at: { q: c.q, r: c.r }, kind: b.kind, level });
  }
  return { ...state, cells };
}

/** Floods on monsoon turns 5 and 11 (arcade: 3 and 6) hit the warned cells. One turn before, new cells get warned. */
function runFlood(state: GameState, events: GameEvent[]): GameState {
  if (state.seasonIndex !== MONSOON) return state;
  const floodTurns = gameMode(state) === 'arcade' ? ARCADE_FLOOD_TURNS : FLOOD_TURNS;
  const p = seasonTurnPos(state);
  let s = state;
  if (floodTurns.includes(p)) {
    const cells = { ...s.cells };
    const hits: { at: Hex; washedAway: boolean; protected: boolean }[] = [];
    const shrank: GameEvent[] = [];
    let washed = 0;
    let shrankCount = 0;
    let cottageDrop = 0;
    for (const [k, c] of Object.entries(s.cells)) {
      if (!c.floodWarning) continue;
      cells[k] = { ...c, floodWarning: false };
      const b = c.building;
      if (!b) continue;
      const at = { q: c.q, r: c.r };
      if (s.rainCharm || isProtected(s, c)) {
        hits.push({ at, washedAway: false, protected: true });
      } else if (b.level <= 1) {
        cells[k] = { ...cells[k], building: null };
        hits.push({ at, washedAway: true, protected: false });
        washed++;
        if (isHome(b)) cottageDrop++;
      } else {
        const down = shrinkAt(cells, at, s.turn)!;
        hits.push({ at, washedAway: false, protected: false });
        shrank.push({ type: 'shrank', at, kind: down.kind, level: down.level });
        shrankCount++;
        if (isHome(b)) cottageDrop++;
      }
    }
    s = { ...s, cells, rainCharm: false };
    if (hits.length > 0) {
      events.push({ type: 'flood', hits });
      s.stats = {
        ...s.stats,
        floods: s.stats.floods + 1,
        washedAway: s.stats.washedAway + washed,
        floodShrank: (s.stats.floodShrank ?? 0) + shrankCount,
        cottageDropped: (s.stats.cottageDropped ?? 0) + cottageDrop,
      };
      events.push(...shrank);
    }
  }
  if (floodTurns.some((t) => t - 1 === p)) {
    const cells = { ...s.cells };
    const warned: Hex[] = [];
    for (const [k, c] of Object.entries(s.cells)) {
      if (c.locked || c.terrain !== 'sand' || !neighbors(c).some((n) => isWater(s.cells[key(n)] ?? null))) continue;
      cells[k] = { ...c, floodWarning: true };
      warned.push({ q: c.q, r: c.r });
    }
    s = { ...s, cells };
    if (warned.length > 0) events.push({ type: 'floodWarning', cells: warned });
  }
  return s;
}

/** Gardens are firebreaks and sand never burns; forest and every other building can. Locked land is out of play. */
const flammable = (c: Cell | undefined): c is Cell =>
  !!c &&
  !c.locked &&
  c.burning === undefined &&
  c.terrain !== 'sand' &&
  (c.terrain === 'forest' || (c.building !== null && c.building.kind !== 'garden' && c.building.kind !== 'megacity'));

/** Touching a Well, or (for a building) within 2 of a Watchtower, keeps a cell from catching fire. */
const fireSafe = (cells: Record<CellKey, Cell>, c: Cell): boolean =>
  neighbors(c).some((n) => cells[key(n)]?.building?.kind === 'well') ||
  (!!c.building && hexesInRadius(c, 2).some((n) => (n.q !== c.q || n.r !== c.r) && cells[key(n)]?.building?.kind === 'watchtower'));

const calm = (c: Cell): Cell => {
  const { burning: _burning, ...rest } = c;
  return rest;
};

/**
 * Dry spells in Summer and Winter. Turn 7 of the season warns one workshop or forest next to a building; turn 8 it
 * ignites. At the end of the turn after it caught, a burning cell lights one neighbour (seeded), so a fire is a
 * chain that advances one cell a turn (letting every burning cell spread each turn is a runaway blaze: greedy bot
 * all-four-seasons 31/50 even with extinguishing, 7/50 without). After FIRE_BURN_TURNS end-of-turns a building is
 * destroyed and a forest turns to grass.
 */
function runFire(state: GameState, events: GameEvent[]): GameState {
  const fireTurn = gameMode(state) === 'arcade' ? ARCADE_FIRE_TURN : FIRE_TURN;
  const p = seasonTurnPos(state);
  const dry = FIRE_SEASONS.includes(state.seasonIndex);
  const burning = Object.values(state.cells).filter((c) => c.burning !== undefined);
  if (burning.length === 0 && !(dry && (p === fireTurn || p === fireTurn - 1))) return state;

  let rng = state.rng;
  const roll = (n: number): number => {
    const [v, next] = nextRandom(rng);
    rng = next;
    return Math.floor(v * n);
  };
  const cells = { ...state.cells };
  const at = (c: Hex): Hex => ({ q: c.q, r: c.r });
  const fuel = (c: Cell | undefined): c is Cell => flammable(c) && !fireSafe(cells, c);
  let burned = 0;
  let started = 0;
  let cottageDrop = 0;

  for (const c of hasPolicy(state, 'firebreaks') ? [] : burning.filter((b) => b.burning === 0)) {
    const targets = neighbors(c)
      .map((n) => cells[key(n)])
      .filter(fuel);
    if (targets.length === 0) continue;
    const t = targets[roll(targets.length)];
    cells[key(t)] = { ...t, burning: 0 };
    events.push({ type: 'fireSpread', from: at(c), to: at(t) });
  }
  for (const c of burning) {
    const k = key(c);
    const turns = c.burning! + 1;
    if (turns < FIRE_BURN_TURNS) {
      cells[k] = { ...c, burning: turns };
      continue;
    }
    // A building flooded away while burning leaves nothing to report.
    const kind = c.building?.kind ?? null;
    if (isHome(c.building)) cottageDrop++;
    cells[k] = { ...calm(c), building: null, terrain: c.terrain === 'forest' ? 'grass' : c.terrain };
    if (kind || c.terrain === 'forest') events.push({ type: 'burnedDown', at: at(c), kind });
    if (kind) burned++;
  }

  if (dry && p === fireTurn) {
    for (const [k, c] of Object.entries(cells)) {
      if (!c.fireWarning) continue;
      cells[k] = { ...c, fireWarning: false };
      if (fuel(c)) {
        started++;
        cells[k] = { ...cells[k], burning: 0 };
        events.push({ type: 'fireStart', at: at(c) });
      }
    }
  }
  if (dry && p === fireTurn - 1) {
    const isBuildingFuel = (c: Cell | undefined): boolean => !!c?.building && fuel(c);
    const candidates = Object.values(cells).filter(
      (c) => fuel(c) && (c.building?.kind === 'workshop' || (c.terrain === 'forest' && neighbors(c).some((n) => isBuildingFuel(cells[key(n)])))),
    );
    if (candidates.length > 0) {
      const c = candidates[roll(candidates.length)];
      cells[key(c)] = { ...c, fireWarning: true };
      events.push({ type: 'fireWarning', at: at(c) });
    }
  }

  const stats = {
    ...state.stats,
    burned: (state.stats.burned ?? 0) + burned,
    fires: (state.stats.fires ?? 0) + started,
    summerBurned: (state.stats.summerBurned ?? 0) + (state.seasonIndex === 1 ? burned : 0),
    cottageDropped: (state.stats.cottageDropped ?? 0) + cottageDrop,
  };
  return { ...state, cells, rng, stats };
}

export const extinguishCost = (_state: GameState): number => EXTINGUISH_COST;

export function canExtinguish(state: GameState, h: Hex): boolean {
  return state.phase === 'placing' && state.cells[key(h)]?.burning !== undefined && state.coins >= extinguishCost(state);
}

/** Puts out a burning cell for coins. Uses no turn. */
export function extinguish(state: GameState, h: Hex): StepResult {
  if (!canExtinguish(state, h)) throw new Error(`Cannot extinguish ${key(h)}`);
  const cost = extinguishCost(state);
  const k = key(h);
  const s: GameState = {
    ...state,
    coins: state.coins - cost,
    cells: { ...state.cells, [k]: calm(state.cells[k]) },
    stats: { ...state.stats, extinguished: (state.stats.extinguished ?? 0) + 1 },
  };
  return { state: s, events: [{ type: 'extinguished', at: { q: h.q, r: h.r }, cost }] };
}

// ---- Waste and maglev upkeep ----------------------------------------------------------------------------------------

/** One turn of reactor waste: warnings while it has no place to go, then a leak that fences off the ground around. */
function runLeak(state: GameState, events: GameEvent[]): GameState {
  let cells = state.cells;
  for (const [k, c] of Object.entries(state.cells)) {
    if (c.tainted === undefined || c.tainted > state.turn) continue;
    if (cells === state.cells) cells = { ...cells };
    const { tainted: _tainted, ...clean } = c;
    cells[k] = clean;
  }
  const s = cells === state.cells ? state : { ...state, cells };
  const short = powerNets(s).filter((n) => n.reactors > n.storage);
  const { leakIn, ...calmed } = s;
  if (short.length === 0) return leakIn === undefined ? s : calmed;
  // The newest reactor on each of those nets is the one too many.
  const sources = short.map((n) =>
    Object.values(s.cells)
      .filter((c) => c.building?.kind === 'reactor' && n.islands.includes(c.islandId ?? 0))
      .reduce((a, b) => (b.building!.placedTurn >= a.building!.placedTurn ? b : a)),
  );
  const left = leakIn === undefined ? LEAK_TURNS + (hasRelic(s, 'lead-seal') ? 2 : 0) : leakIn - 1;
  if (left > 0) {
    for (const c of sources) events.push({ type: 'leakWarning', at: { q: c.q, r: c.r }, turns: left });
    return { ...s, leakIn: left };
  }
  cells = { ...s.cells };
  for (const c of sources) {
    const sheltered = hexesInRadius(c, 2).some((n) => s.cells[key(n)]?.building?.kind === 'shelter');
    const hit = sheltered ? [] : neighbors(c).filter((n) => (s.cells[key(n)]?.terrain ?? 'water') !== 'water');
    for (const h of hit) cells[key(h)] = { ...cells[key(h)], tainted: s.turn + TAINT_TURNS };
    events.push({ type: 'leak', at: { q: c.q, r: c.r }, cells: hit });
  }
  return { ...calmed, cells, stats: { ...s.stats, leaks: (s.stats.leaks ?? 0) + sources.length } };
}

/**
 * After any change: maglevs that lost a building go, lines that a tower or mountain now blocks find a new way,
 * and the leak countdown stops once the waste has a place again.
 */
function tidy(state: GameState, events: GameEvent[]): GameState {
  let s = state;
  let changed = false;
  const lines: MaglevLine[] = [];
  for (const m of s.maglevs ?? []) {
    const gone = [m.from, m.to].find((h) => !s.cells[key(h)]?.building);
    if (gone) {
      events.push({ type: 'linkRemoved', what: 'maglev', at: gone });
      changed = true;
      continue;
    }
    const path = m.path.some((h) => maglevBlocked(s, h, [key(m.from), key(m.to)])) ? maglevPath(s, m.from, m.to) : null;
    changed ||= !!path;
    lines.push(path ? { ...m, path } : m);
  }
  if (changed) {
    s = { ...s, maglevs: lines };
    s = { ...s, connectedIslands: computeConnectedIslands(s) };
  }
  if (s.leakIn !== undefined && !wasteShort(s)) {
    const { leakIn: _leakIn, ...calmed } = s;
    s = calmed;
  }
  return s;
}

// ---- Arcade objectives & stars -------------------------------------------------------------------------------------

/** "2 Bakeries", "3 Mills", "1 House". */
export function plural(name: string, count: number): string {
  if (count === 1 || name.endsWith('s')) return name;
  return /[^aeiou]y$/i.test(name) ? `${name.slice(0, -1)}ies` : `${name}s`;
}

export function evaluateCondition(state: GameState, cond: ObjectiveCondition): ObjectiveStatus {
  const buildings = Object.values(state.cells).flatMap((c) => (c.building ? [{ cell: c, b: c.building }] : []));
  const allIslands = islandIds(state);
  const connected = new Set(state.connectedIslands ?? [0]);
  const bName = (k: BuildingKind, minLevel = 1): string => BUILDINGS[k].names[Math.min(minLevel, BUILDINGS[k].names.length) - 1];

  switch (cond.type) {
    case 'score':
      return { done: state.score >= cond.amount, label: `Reach score ${cond.amount}`, current: state.score, needed: cond.amount };
    case 'buildCount': {
      const minLevel = cond.minLevel ?? 1;
      const cur = buildings.filter(({ b }) => b.kind === cond.kind && b.level >= minLevel).length;
      const name = bName(cond.kind, minLevel);
      return {
        done: cur >= cond.count,
        label: cond.count === 1 ? `Have ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}` : `Have ${cond.count} ${plural(name, cond.count)}`,
        current: cur,
        needed: cond.count,
      };
    }
    case 'connectAll':
      return {
        done: connected.size >= allIslands.length,
        label: 'Connect all islands',
        current: connected.size,
        needed: allIslands.length,
      };
    case 'connectN':
      return {
        done: connected.size >= cond.count,
        label: `Connect ${cond.count} islands`,
        current: connected.size,
        needed: cond.count,
      };
    case 'minBridges': {
      const cur = (state.bridges ?? []).length;
      return {
        done: cur >= cond.count,
        label: cond.count === 1 ? 'Build a bridge' : `Build ${cond.count} bridges`,
        current: cur,
        needed: cond.count,
      };
    }
    case 'shipRoutes': {
      const cur = shipRoutes(state).length;
      return {
        done: cur >= cond.count,
        label: cond.count === 1 ? 'Open 1 ship route' : `Open ${cond.count} ship routes`,
        current: cur,
        needed: cond.count,
      };
    }
    case 'kindOnEachIsland': {
      const target = cond.connectedOnly ? allIslands.filter((id) => connected.has(id)) : allIslands;
      const cur = target.filter((id) => buildings.some(({ cell, b }) => (cell.islandId ?? 0) === id && b.kind === cond.kind)).length;
      const name = bName(cond.kind);
      return {
        done: target.length > 0 && cur >= target.length,
        label: cond.connectedOnly ? `${name} on each connected island` : `${name} on each island`,
        current: cur,
        needed: target.length,
      };
    }
    case 'surviveHazard': {
      const fireOk = (state.stats.burned ?? 0) === 0;
      const floodOk = (state.stats.washedAway ?? 0) === 0 && (state.stats.floodShrank ?? 0) === 0;
      if (cond.hazard === 'fire') return { done: fireOk, label: 'No fire losses', current: fireOk ? 1 : 0, needed: 1 };
      if (cond.hazard === 'flood') return { done: floodOk, label: 'No flood losses', current: floodOk ? 1 : 0, needed: 1 };
      // Where reactors can stand, a leak is a hazard too.
      const ok = fireOk && floodOk && !state.stats.leaks;
      return { done: ok, label: nuclearTools(state) ? 'No flood, fire or leak losses' : 'No flood or fire losses', current: ok ? 1 : 0, needed: 1 };
    }
    case 'distinctKinds': {
      const cur = new Set(buildings.map(({ b }) => b.kind)).size;
      return { done: cur >= cond.count, label: `Have ${cond.count} different kinds`, current: cur, needed: cond.count };
    }
    case 'coins':
      return { done: state.coins >= cond.amount, label: `Finish with ${cond.amount} coins`, current: state.coins, needed: cond.amount };
    case 'noCottageDrop': {
      const ok = (state.stats.cottageDropped ?? 0) === 0;
      return { done: ok, label: 'No cottage loses a level', current: ok ? 1 : 0, needed: 1 };
    }
    case 'noSmokeOnCottages': {
      const smoky = buildings.filter(({ cell, b }) => isKind(b, 'cottage') && b.kind === 'cottage' && cell.polluted).length;
      return { done: smoky === 0, label: 'No cottage in smoke', current: smoky === 0 ? 1 : 0, needed: 1 };
    }
    case 'noKind': {
      const count = buildings.filter(({ b }) => b.kind === cond.kind).length;
      return { done: count === 0, label: `No ${bName(cond.kind)} standing`, current: count === 0 ? 1 : 0, needed: 1 };
    }
    case 'allAges': {
      // The six ages before the Nuclear Age.
      const ages = new Set(buildings.map(({ b }) => BUILDINGS[b.kind].age).filter((a) => a !== 'nuclear'));
      return { done: ages.size >= NUCLEAR, label: 'Represent every age', current: ages.size, needed: NUCLEAR };
    }
    case 'maglevs': {
      const cur = (state.maglevs ?? []).length;
      return { done: cur >= cond.count, label: cond.count === 1 ? 'Build a maglev' : `Build ${cond.count} maglevs`, current: cur, needed: cond.count };
    }
    case 'ways': {
      const cur = Object.values(state.cells).filter((c) => c.way === cond.way).length;
      const name = cond.way === 'road' ? 'road' : 'rail';
      return { done: cur >= cond.count, label: `Lay ${cond.count} ${name} ${cond.count === 1 ? 'hex' : 'hexes'}`, current: cur, needed: cond.count };
    }
    case 'poweredAtEnd': {
      const ok = powerNets(state).every((n) => !n.short);
      return { done: ok, label: 'No power shortage', current: ok ? 1 : 0, needed: 1 };
    }
    case 'noLeak': {
      const ok = !state.stats.leaks;
      return { done: ok, label: 'No reactor leak', current: ok ? 1 : 0, needed: 1 };
    }
    case 'grow':
      return { done: state.stats.grown >= cond.count, label: `Grow ${cond.count} buildings`, current: state.stats.grown, needed: cond.count };
    case 'chain':
      return { done: state.stats.longestChain >= cond.length, label: `Set off a chain of ${cond.length}`, current: state.stats.longestChain, needed: cond.length };
    case 'districts': {
      const cur = (state.districts ?? []).length;
      return { done: cur >= cond.count, label: cond.count === 1 ? 'Form a district' : `Form ${cond.count} districts`, current: cur, needed: cond.count };
    }
    case 'wishes':
      return { done: state.stats.requestsDone >= cond.count, label: `Grant ${cond.count} wishes`, current: state.stats.requestsDone, needed: cond.count };
    case 'calmStorm': {
      const st = state.storm;
      const need = st?.maxHp ?? 1;
      const cur = need - (st?.hp ?? 0);
      return { done: cur >= need, label: `Calm ${st ? STORMS[st.id].name : 'the storm'}`, current: cur, needed: need };
    }
  }
}

/** Per-condition objective progress for the Arcade HUD. Empty outside Arcade mode. */
export function objectiveProgress(state: GameState): ObjectiveStatus[] {
  if (gameMode(state) !== 'arcade' || state.levelId === undefined) return [];
  const lvl = getLevel(state.levelId);
  if (!lvl) return [];
  return lvl.objective.map((c) => evaluateCondition(state, c));
}

/** Stars earned on an Arcade level (0 while playing or on loss; 1/2/3 on win). */
export function arcadeStars(state: GameState): 0 | 1 | 2 | 3 {
  if (gameMode(state) !== 'arcade' || state.phase !== 'won' || state.levelId === undefined) return 0;
  const lvl = getLevel(state.levelId);
  if (!lvl) return 1;
  // Borrowed time costs the third star.
  if (state.score >= lvl.starThresholds[2]) return state.overtimeUsed ? 2 : 3;
  if (state.score >= lvl.starThresholds[1]) return 2;
  return 1;
}

/** True if the player can place a card, reroll, buy land, or use a held power. */
export function hasPlayableAction(state: GameState): boolean {
  if (state.phase !== 'placing') return false;
  const cells = Object.values(state.cells);
  if (state.hand.some((card) => cells.some((c) => canPlace(state, c, card.kind)))) return true;
  if (state.rerolls > 0 && cells.some((c) => canPlace(state, c))) return true;
  if (cells.some((c) => canBuy(state, c))) return true;
  // A maglev out to a building on an unconnected island opens more room.
  if (gameMode(state) === 'arcade' && nuclearTools(state)) {
    const built = cells.filter((c) => c.building);
    const far = built.filter((c) => !isIslandConnected(state, c.islandId ?? 0));
    if (far.some((to) => built.some((from) => maglevError(state, from, to) === null))) return true;
  }
  for (const id of state.powers ?? []) {
    if (id === 'rain-charm') return true;
    for (const c of cells) {
      if (id === 'wild-plot' || id === 'remodel') {
        if (powerKinds(state).some((k) => powerError(state, id, { at: c, kind: k }) === null)) return true;
      } else if (id === 'move') {
        if (c.building && cells.some((to) => powerError(state, id, { at: c, to }) === null)) return true;
      } else if (powerError(state, id, { at: c }) === null) {
        return true;
      }
    }
  }
  return false;
}

export function place(state: GameState, handIndex: number, h: Hex): StepResult {
  if (state.phase !== 'placing') throw new Error(`Cannot place during phase ${state.phase}`);
  const mode = gameMode(state);
  if (mode === 'free') throw new Error('Use placeAny() in free-build mode');
  const card = state.hand[handIndex];
  if (!card) throw new Error(`No card at hand index ${handIndex}`);
  if (!canPlace(state, h, card.kind)) throw new Error(`Cannot place ${card.kind} at ${key(h)}`);

  const before = buildingScores(state);
  const k = key(h);
  let s: GameState = {
    ...state,
    cells: { ...state.cells, [k]: { ...state.cells[k], building: { kind: card.kind, level: 1, placedTurn: state.turn } } },
    turn: state.turn + 1,
    stats: {
      ...state.stats,
      placed: state.stats.placed + 1,
      sandPlaced: (state.stats.sandPlaced ?? 0) + (state.cells[k].terrain === 'sand' ? 1 : 0),
      reached: { ...state.stats.reached, [`${card.kind}1`]: (state.stats.reached?.[`${card.kind}1`] ?? 0) + 1 },
    },
  };
  const events: GameEvent[] = [{ type: 'placed', at: { q: h.q, r: h.r }, kind: card.kind }];
  const riddle = isRiddle(state);
  s = claimMarvel(s, h, events);

  if (card.kind === 'harbor' && shipsEnabled(s)) {
    s = syncConnectivity(s, 'ship', events);
  }

  const income = turnIncome(s);
  if (income > 0) {
    s = { ...s, coins: s.coins + income };
    events.push({ type: 'coins', amount: income });
  }

  s = growAll(s, events);
  s = formDistricts(s, h, events);

  if (!riddle) {
    s = runRequests(s, events);
    s = runRecovery(s, events);
    s = runFlood(s, events);
    s = runFire(s, events);
    s = runStorm(s, events);
    s = runLeak(s, events);
  }
  s = tidy(s, events);
  s = { ...s, cells: recomputePollution(s.cells) };
  s.score = totalScore(s);

  const after = buildingScores(s);
  for (const ck of new Set([...before.keys(), ...after.keys()])) {
    const delta = (after.get(ck) ?? 0) - (before.get(ck) ?? 0);
    if (delta !== 0) events.push({ type: 'scoreDelta', at: { q: s.cells[ck].q, r: s.cells[ck].r }, delta });
  }

  s = settle(s, state.score, events);

  // A new age adds its unlocked kinds to the bag (not in arcade, where age is fixed).
  if (ageIndex(s) > ageIndex(state)) {
    events.push({ type: 'ageStart', age: currentAge(s).id });
    const had = eligibleKinds(s, ageIndex(state));
    const added = eligibleKinds(s).filter((k) => !had.includes(k));
    if (added.length > 0) {
      const mixed = shuffle([...(s.bag ?? []), ...weighted(added, s)], s.rng);
      s = { ...s, bag: mixed.list, rng: mixed.rng };
    }
  }

  const others = state.hand.filter((_, i) => i !== handIndex);
  if (riddle) {
    s = { ...s, hand: others };
    if (s.hand.length > 0 && handPlayable(s)) return { state: s, events };
    return { state: endSeason(s, events), events };
  }

  // Only the played slot gets a new card; the rest of the hand stays where it is.
  const drawn = drawCard({ ...s, hand: [] }, others.map((c) => c.kind));
  const hand = [...others];
  hand.splice(handIndex, 0, drawn.hand[0]);
  s = { ...s, hand, bag: drawn.bag, rng: drawn.rng, drought: drawn.drought, nextCardId: drawn.nextCardId };

  const over =
    mode === 'arcade' ? turnsLeft(s) === 0 || (!!s.overtime && goalsMet(s)) : s.turn % s.turnsPerSeason === 0;
  if (over) return { state: endSeason(s, events), events };

  events.push({ type: 'handDrawn', hand: s.hand });
  if (mode === 'endless' && !hasPlayableAction(s)) {
    s = { ...s, phase: 'lost' };
    events.push({ type: 'gameOver', won: false, score: s.score });
  }
  return { state: unstick(s, events), events };
}

/** 0-based season of the run, for picking its target. */
const seasonNumber = (s: GameState): number => {
  const mode = gameMode(s);
  return mode === 'arcade' || mode === 'endless' ? (s.seasonsCompleted ?? 0) : s.seasonIndex;
};

/** The run's own list first, so a saved Endless run keeps the targets it was started with. */
const seasonTarget = (s: GameState, i: number): number => s.seasonTargets[i] ?? endlessTarget(i);

/** This season's target is reached and, in an Arcade level's last season, every objective is done. */
function goalsMet(s: GameState): boolean {
  const mode = gameMode(s);
  const i = seasonNumber(s);
  if (s.score < seasonTarget(s, i)) return false;
  return mode !== 'arcade' || i < s.seasonTargets.length - 1 || objectiveProgress(s).every((c) => c.done);
}

/** An objective that no extra turn can repair (a loss that already happened). */
function objectiveBroken(s: GameState): boolean {
  const lvl = s.levelId !== undefined ? getLevel(s.levelId) : undefined;
  return !!lvl?.objective.some((c) => (c.type === 'surviveHazard' || c.type === 'noCottageDrop' || c.type === 'noLeak') && !evaluateCondition(s, c).done);
}

/** Judges the season: win, loss, borrowed time, or on to the Town Council and the next season. */
function endSeason(state: GameState, events: GameEvent[]): GameState {
  let s = state;
  const mode = gameMode(s);
  const seasonIdx = seasonNumber(s);
  const target = seasonTarget(s, seasonIdx);
  const isLastSeason = mode !== 'endless' && seasonIdx === s.seasonTargets.length - 1;
  const passed = goalsMet(s);

  if (!passed && mode === 'arcade' && !isRiddle(s) && !s.overtimeUsed && !(isLastSeason && objectiveBroken(s)) && hasPlayableAction(s)) {
    const turns = hasRelic(s, 'tide-clock') ? 5 : OVERTIME_TURNS;
    events.push({ type: 'overtime', turns }, { type: 'handDrawn', hand: s.hand });
    return unstick({ ...s, overtime: turns, overtimeUsed: true }, events);
  }

  events.push({ type: 'seasonEnd', season: SEASONS[s.seasonIndex % SEASONS.length].id, score: s.score, target, passed });
  if (!passed || isLastSeason) {
    s = { ...s, phase: passed ? 'won' : 'lost', seasonsCompleted: seasonIdx + 1 };
    events.push({ type: 'gameOver', won: passed, score: s.score });
    return s;
  }
  const offer = offerPolicies(s, POLICY_CHOICES + (hasRelic(s, 'quill') ? 2 : 0));
  s = { ...s, rng: offer.rng, seasonsCompleted: seasonIdx + 1 };
  if (offer.ids.length > 0) {
    events.push({ type: 'policyOffered', ids: offer.ids });
    return { ...s, phase: 'choosingPolicy', policyOffer: offer.ids };
  }
  // All policies already owned (long Endless runs): advance directly to the next season.
  const nextSeason = (s.seasonIndex + 1) % SEASONS.length;
  s = {
    ...s,
    seasonIndex: nextSeason,
    year: mode === 'endless' ? Math.floor((seasonIdx + 1) / 4) + 1 : s.year,
    phase: 'placing',
    undos: seasonUndos(s),
    rerolls: seasonRerolls(s),
    ...(mode === 'endless' ? { seasonTargets: [...s.seasonTargets, endlessTarget(seasonIdx + 1)] } : {}),
  };
  events.push({ type: 'seasonStart', season: SEASONS[nextSeason].id });
  if (mode === 'endless' && !hasPlayableAction(s)) {
    s = { ...s, phase: 'lost' };
    events.push({ type: 'gameOver', won: false, score: s.score });
  }
  return s;
}

// ---- Marvels, districts and storms ---------------------------------------------------------------------------------

/** The building just put at `h` uses the special hex under it (a Hot Spring stays and works through scoring). */
function claimMarvel(state: GameState, h: Hex, events: GameEvent[]): GameState {
  const k = key(h);
  const c = state.cells[k];
  if (!c.marvel || !c.building) return state;
  events.push({ type: 'marvel', id: c.marvel, at: { q: c.q, r: c.r } });
  if (c.marvel === 'spring') return state;
  const { marvel, ...used } = c;
  let s: GameState = { ...state, cells: { ...state.cells, [k]: used } };
  if (marvel === 'chest') {
    s = { ...s, coins: s.coins + CHEST_COINS };
    events.push({ type: 'coins', amount: CHEST_COINS, at: { q: c.q, r: c.r } });
  } else if (marvel === 'ruins') {
    s = { ...s, blessings: (s.blessings ?? 0) + 1 };
    events.push({ type: 'blessing', count: 1 });
  } else {
    const b = c.building;
    if (b.level < BUILDINGS[b.kind].maxLevel) {
      const level = (b.level + 1) as Level;
      const reached = { ...s.stats.reached, [`${b.kind}${level}`]: (s.stats.reached?.[`${b.kind}${level}`] ?? 0) + 1 };
      s = { ...s, cells: { ...s.cells, [k]: { ...used, building: { ...b, level } } }, stats: { ...s.stats, reached } };
    } else s = { ...s, extraBonus: (s.extraBonus ?? 0) + MOONSTONE_POINTS };
  }
  return s;
}

/** Growth passes, plus the Lucky Horseshoe's share of a chain. */
function growAll(state: GameState, events: GameEvent[]): GameState {
  const grown = resolveGrowth(state);
  events.push(...grown.events);
  const chained = hasRelic(state, 'horseshoe') && grown.events.some((e) => e.type === 'chain');
  return chained ? { ...grown.state, extraBonus: (grown.state.extraBonus ?? 0) + 3 } : grown.state;
}

/** Pays for districts completed by the building at `h`. Each kind of district counts once per run. */
function formDistricts(state: GameState, h: Hex, events: GameEvent[]): GameState {
  let s = state;
  for (const d of districtsAt(state, h)) {
    const bonus = districtById(d.id).bonus + (hasRelic(s, 'trowel') ? 3 : 0);
    s = { ...s, districts: [...(s.districts ?? []), d], extraBonus: (s.extraBonus ?? 0) + bonus, coins: s.coins + DISTRICT_COINS };
    events.push({ type: 'district', id: d.id, at: d.at, bonus }, { type: 'coins', amount: DISTRICT_COINS, at: d.at[0] });
  }
  return s;
}

const STORM_SHELTERS: BuildingKind[] = ['shrine', 'watchtower', 'lighthouse', 'chapel', 'castle'];

/** Shrines, Watchtowers, Lighthouses, Chapels and Castles keep storms off everything within 2 steps. */
export const isSheltered = (state: GameState, h: Hex): boolean =>
  hexesInRadius(h, 2).some((n) => {
    const kind = state.cells[key(n)]?.building?.kind;
    return !!kind && STORM_SHELTERS.includes(kind);
  });

export const stormStrike = (st: StormState): StormStrike => STORMS[st.id].strikes[st.strikes % STORMS[st.id].strikes.length];

/** Picks the hexes of the next strike: mostly buildings, sometimes open ground. */
function markStorm(state: GameState): GameState {
  const st = state.storm!;
  const info = STORMS[st.id];
  let rng = state.rng;
  const roll = (n: number): number => {
    const [v, next] = nextRandom(rng);
    rng = next;
    return Math.floor(v * n);
  };
  const open = Object.values(state.cells).filter(
    (c) =>
      !c.locked && !isBlocked(state, c) && isBuildable(c.terrain) && isIslandConnected(state, c.islandId ?? 0) &&
      (!info.coastOnly || neighbors(c).some((n) => isWater(state.cells[key(n)] ?? null))),
  );
  const marks: Hex[] = [];
  while (marks.length < info.marks && marks.length < open.length) {
    const left = open.filter((c) => !marks.some((m) => m.q === c.q && m.r === c.r));
    const built = left.filter((c) => c.building);
    const pool = built.length > 0 && roll(10) < 6 ? built : left;
    const c = pool[roll(pool.length)];
    marks.push({ q: c.q, r: c.r });
  }
  return { ...state, rng, storm: { ...st, marks, strikeIn: STORM_EVERY } };
}

/** The town's growth wears the storm down; every few turns it strikes the marked hexes. */
function runStorm(state: GameState, events: GameEvent[]): GameState {
  if (!state.storm || state.storm.hp <= 0) return state;
  let hit = 0;
  for (const e of events) {
    if (e.type === 'grew') hit += e.chainStep;
    else if (e.type === 'district') hit += STORM_DISTRICT;
    else if (e.type === 'requestDone') hit += STORM_WISH;
  }
  let s = damageStorm(state, hit, events);
  if (s.storm!.hp <= 0) return s;
  s = { ...s, storm: { ...s.storm!, strikeIn: s.storm!.strikeIn - 1 } };
  if (s.storm!.strikeIn > 0) return s;

  const strike = stormStrike(s.storm!);
  const cells = { ...s.cells };
  const hits: Extract<GameEvent, { type: 'stormStrike' }>['hits'] = [];
  const after: GameEvent[] = [];
  const stats = { ...s.stats };
  let missed = 0;
  for (const at of s.storm!.marks) {
    const k = key(at);
    const c = cells[k];
    const b = c.building;
    if (!b) {
      missed++;
      hits.push({ at, result: 'missed' });
    } else if (isSheltered(s, at) || (strike === 'ignite' && (!flammable(c) || fireSafe(cells, c)))) {
      hits.push({ at, result: 'sheltered' });
    } else if (strike === 'ignite') {
      cells[k] = { ...c, burning: 0 };
      stats.fires = (stats.fires ?? 0) + 1;
      hits.push({ at, result: 'burning' });
    } else if (strike === 'freeze') {
      cells[k] = { ...c, frozenUntil: s.turn + FREEZE_TURNS };
      hits.push({ at, result: 'frozen' });
    } else {
      if (isHome(b)) stats.cottageDropped = (stats.cottageDropped ?? 0) + 1;
      const down = shrinkAt(cells, at, s.turn);
      if (!down) cells[k] = { ...calm(c), building: null };
      else after.push({ type: 'shrank', at, kind: down.kind, level: down.level });
      hits.push({ at, result: down ? 'shrank' : 'gone' });
    }
  }
  events.push({ type: 'stormStrike', strike, hits }, ...after);
  s = { ...s, cells, stats, storm: { ...s.storm!, strikes: s.storm!.strikes + 1 } };
  s = damageStorm(s, missed * STORM_MISS, events);
  if (s.storm!.hp <= 0) return s;
  s = markStorm(s);
  events.push({ type: 'stormMarks', at: s.storm!.marks, strike: stormStrike(s.storm!) });
  return s;
}

function damageStorm(state: GameState, base: number, events: GameEvent[]): GameState {
  if (base <= 0) return state;
  const amount = base + (hasRelic(state, 'storm-glass') ? 1 : 0);
  const st = state.storm!;
  const hp = Math.max(0, st.hp - amount);
  events.push({ type: 'stormHit', amount, hp });
  if (hp > 0) return { ...state, storm: { ...st, hp } };
  // Calmed: the ice melts and the town celebrates.
  const cells = { ...state.cells };
  for (const [k, c] of Object.entries(cells)) if (c.frozenUntil !== undefined) cells[k] = { ...c, frozenUntil: undefined };
  events.push({ type: 'stormCalmed', id: st.id, bonus: STORM_BONUS }, { type: 'coins', amount: STORM_COINS });
  return { ...state, cells, coins: state.coins + STORM_COINS, extraBonus: (state.extraBonus ?? 0) + STORM_BONUS, storm: { ...st, hp, marks: [] } };
}

/** Free-build placement: place any of the 28 building kinds directly without turn limits or game over. */
export function placeAny(state: GameState, kind: BuildingKind, h: Hex): StepResult {
  if (gameMode(state) !== 'free') throw new Error('placeAny() is only available in free-build mode');
  if (!canPlace(state, h, kind)) throw new Error(`Cannot place ${kind} at ${key(h)}`);

  const before = buildingScores(state);
  const k = key(h);
  const nextTurn = state.turn + 1;
  const nextSeason = Math.floor(nextTurn / TURNS_PER_SEASON) % SEASONS.length;
  let s: GameState = {
    ...state,
    cells: { ...state.cells, [k]: { ...state.cells[k], building: { kind, level: 1, placedTurn: state.turn } } },
    turn: nextTurn,
    seasonIndex: nextSeason,
    stats: {
      ...state.stats,
      placed: state.stats.placed + 1,
      sandPlaced: (state.stats.sandPlaced ?? 0) + (state.cells[k].terrain === 'sand' ? 1 : 0),
      reached: { ...state.stats.reached, [`${kind}1`]: (state.stats.reached?.[`${kind}1`] ?? 0) + 1 },
    },
  };
  const events: GameEvent[] = [{ type: 'placed', at: { q: h.q, r: h.r }, kind }];
  if (nextSeason !== state.seasonIndex) events.push({ type: 'seasonStart', season: SEASONS[nextSeason].id });
  s = claimMarvel(s, h, events);

  if (kind === 'harbor') s = syncConnectivity(s, 'ship', events);

  const income = turnIncome(s);
  if (income > 0) {
    s = { ...s, coins: s.coins + income };
    events.push({ type: 'coins', amount: income });
  }

  s = growAll(s, events);
  s = formDistricts(s, h, events);

  s = runRequests(s, events);
  if (s.freeHazards !== false) {
    s = runRecovery(s, events);
    s = runFlood(s, events);
    s = runFire(s, events);
    s = runLeak(s, events);
  }
  s = tidy(s, events);
  s = { ...s, cells: recomputePollution(s.cells) };
  s.score = totalScore(s);

  const after = buildingScores(s);
  for (const ck of new Set([...before.keys(), ...after.keys()])) {
    const delta = (after.get(ck) ?? 0) - (before.get(ck) ?? 0);
    if (delta !== 0) events.push({ type: 'scoreDelta', at: { q: s.cells[ck].q, r: s.cells[ck].r }, delta });
  }
  return { state: s, events };
}

/** Rescores after a building changed outside a turn, reporting each cell's score change. */
function rescore(state: GameState, next: GameState, events: GameEvent[]): GameState {
  const before = buildingScores(state);
  const tidied = tidy(next, events);
  const s: GameState = { ...tidied, cells: recomputePollution(tidied.cells) };
  s.score = totalScore(s);
  const after = buildingScores(s);
  for (const ck of new Set([...before.keys(), ...after.keys()])) {
    const delta = (after.get(ck) ?? 0) - (before.get(ck) ?? 0);
    if (delta !== 0) events.push({ type: 'scoreDelta', at: { q: s.cells[ck].q, r: s.cells[ck].r }, delta });
  }
  return s;
}

/** Scores a change to bridges, roads, railways or maglevs. No turn is used; a new maglev can set off growth. */
export function applyLinkChange(state: GameState, next: GameState, events: GameEvent[], via?: 'bridge' | 'maglev'): StepResult {
  let s = via ? syncConnectivity(next, via, events) : { ...next, connectedIslands: computeConnectedIslands(next) };
  if (via === 'maglev') {
    s = growAll(s, events);
    if (s.storm && s.storm.hp > 0) {
      s = damageStorm(s, events.reduce((n, e) => n + (e.type === 'grew' ? e.chainStep : 0), 0), events);
    }
  }
  s = rescore(state, s, events);
  if (gameMode(s) !== 'free' && s.score > state.score) s = settle(s, state.score, events);
  return { state: s, events };
}

/** Free-build: price of raising the building at `h` one level, or null when it is missing, burning or at its top level. */
export function upgradeCost(state: GameState, h: Hex): number | null {
  const c = state.cells[key(h)];
  if (gameMode(state) !== 'free' || !c?.building || c.burning !== undefined) return null;
  return c.building.level < BUILDINGS[c.building.kind].maxLevel ? FREE_UPGRADE_COST * c.building.level : null;
}

/** Free-build: spends coins to raise a building one level, whatever its neighbours. Uses no turn. */
export function upgradeBuilding(state: GameState, h: Hex): StepResult {
  const cost = upgradeCost(state, h);
  if (cost === null) throw new Error(`Cannot upgrade ${key(h)}`);
  if (state.coins < cost) throw new Error(`Need ${cost} coins`);
  const k = key(h);
  const b = state.cells[k].building!;
  const level = (b.level + 1) as Level;
  const { hurt: _hurt, ...rest } = b;
  const at = { q: h.q, r: h.r };
  const events: GameEvent[] = [{ type: 'grew', at, kind: b.kind, level, name: buildingName(b.kind, level), chainStep: 1 }];
  const raised: GameState = {
    ...state,
    coins: state.coins - cost,
    cells: { ...state.cells, [k]: { ...state.cells[k], building: { ...rest, level } } },
  };
  return { state: rescore(state, raised, events), events };
}

/** Some reactor on this Cask Yard's net would be left with nowhere to put its waste. */
function caskNeeded(state: GameState, c: Cell): boolean {
  if (c.building?.kind !== 'caskyard') return false;
  const net = netOfIsland(state, c.islandId ?? 0)!;
  return net.reactors > net.storage - 2;
}

const CASK_NEEDED = 'The reactors still need this Cask Yard';

/** Why the building at `h` can't be removed, or null when it can. */
export function removeError(state: GameState, h: Hex): string | null {
  const c = state.cells[key(h)];
  if (gameMode(state) !== 'free' || !c?.building) return 'There is nothing to remove';
  return caskNeeded(state, c) ? CASK_NEEDED : null;
}

/** Free-build: clears the building at `h` (and the maglevs that end there). Uses no turn and refunds nothing. */
export function removeBuilding(state: GameState, h: Hex): StepResult {
  const k = key(h);
  const err = removeError(state, h);
  if (err) throw new Error(`Cannot remove at ${k}: ${err}`);
  const cells = { ...state.cells, [k]: { ...calm(state.cells[k]), building: null } };
  // A Megacity gives its whole island back.
  for (const [ck, c] of Object.entries(cells)) {
    if (c.annex !== k) continue;
    const { annex: _annex, ...free } = c;
    cells[ck] = free;
  }
  const cleared = { ...state, cells, requests: state.requests.filter((r) => key(r.at) !== k) };
  const events: GameEvent[] = [];
  const s = rescore(state, cleared, events);
  return { state: { ...s, connectedIslands: computeConnectedIslands(s) }, events };
}

/** Free-build twin of previewPlacement: runs the real placeAny() on a copy. */
export function previewFree(state: GameState, kind: BuildingKind, h: Hex): PlacementPreview | null {
  return canPlace(state, h, kind) ? toPreview(state, placeAny(state, kind, h)) : null;
}

/** Toggle hazards (flood/fire) on or off in free-build mode. Turning them off also ends the ones under way. */
export function setFreeHazards(state: GameState, enabled: boolean): GameState {
  if (gameMode(state) !== 'free') throw new Error('setFreeHazards() is only available in free-build mode');
  if (enabled) return { ...state, freeHazards: true };
  const cells: Record<CellKey, Cell> = {};
  for (const [k, c] of Object.entries(state.cells)) {
    const { tainted: _tainted, ...clean } = c;
    cells[k] = c.burning !== undefined || c.fireWarning || c.floodWarning ? { ...calm(clean), fireWarning: false, floodWarning: false } : clean;
  }
  const { leakIn: _leakIn, ...rest } = state;
  const s: GameState = { ...rest, cells, freeHazards: false };
  s.score = totalScore(s);
  return s;
}

/** Radius of a raised island, by plan (natural: 19 hexes). */
export const ISLAND_RADIUS: Record<IslandPlan, number> = { natural: 2, power: 2, city: 3, megacity: 1 };
export const FREE_ISLAND_RADIUS = ISLAND_RADIUS.natural;
/** The sizes (radius) each plan can be raised at. */
export const ISLAND_SIZES: Record<IslandPlan, { min: number; max: number }> = {
  natural: { min: 1, max: 5 }, power: { min: 2, max: 5 }, city: { min: 1, max: 5 }, megacity: { min: 1, max: 5 },
};
/** No island cell may lie farther than this many hexes from the map origin. */
export const FREE_MAP_RADIUS = 26;

/** The hexes a new island would cover when raised around `center`. */
export const islandFootprint = (center: Hex, plan: IslandPlan = 'natural', radius = ISLAND_RADIUS[plan]): Hex[] => hexesInRadius(center, radius);

/** Why an island cannot be raised around `center`, or null when valid. */
export function islandError(state: GameState, center: Hex, plan: IslandPlan = 'natural', radius = ISLAND_RADIUS[plan]): string | null {
  if (gameMode(state) !== 'free') return 'islands are only raised in free build';
  if (state.phase !== 'placing') return `phase is ${state.phase}`;
  const { min, max } = ISLAND_SIZES[plan];
  if (!Number.isInteger(radius) || radius < min || radius > max) return `this island comes in sizes ${min} to ${max}`;
  const origin = { q: 0, r: 0 };
  for (const h of islandFootprint(center, plan, radius)) {
    if (state.cells[key(h)]) return 'needs open sea';
    if (neighbors(h).some((n) => state.cells[key(n)])) return 'leave a hex of sea between islands';
    if (distance(origin, h) > FREE_MAP_RADIUS) return 'too far out to sea';
    if (underBridge(state, h)) return 'a bridge crosses there';
  }
  return null;
}

export const canRaiseIsland = (state: GameState, center: Hex, plan?: IslandPlan, radius?: number): boolean => islandError(state, center, plan, radius) === null;

/** Free-build: raises a new island from the sea (a Megacity comes with its island). Uses no turn. */
export function raiseIsland(state: GameState, center: Hex, plan: IslandPlan = 'natural', radius = ISLAND_RADIUS[plan]): StepResult {
  const err = islandError(state, center, plan, radius);
  if (err) throw new Error(`Cannot raise island: ${err}`);
  let rng = state.rng;
  const rand = (): number => {
    const [v, n] = nextRandom(rng);
    rng = n;
    return v;
  };
  const islandId = Math.max(...islandIds(state)) + 1;
  const cells: Record<CellKey, Cell> = { ...state.cells };
  const fresh: Cell[] = islandFootprint(center, plan, radius).map((h) => {
    const ring = distance(center, h) === radius;
    const beach = plan === 'natural' ? ring && rand() < 0.8 : plan === 'power' || ring;
    const c: Cell = {
      q: h.q, r: h.r, terrain: beach ? 'sand' : 'grass', variety: rand(),
      building: null, locked: false, polluted: false, floodWarning: false, islandId,
    };
    cells[key(h)] = c;
    return c;
  });
  if (plan === 'natural') {
    // One small grove just inside the beach (never the centre, so the middle stays buildable).
    if (radius > 1 && rand() < 0.7) {
      const inner = fresh.filter((c) => distance(center, c) === 1);
      const first = inner[Math.floor(rand() * inner.length)];
      first.terrain = 'forest';
      if (rand() < 0.5) {
        const next = neighbors(first).map((n) => cells[key(n)]).filter((c) => c && c.islandId === islandId && distance(center, c) === 1 && c.terrain === 'grass');
        if (next.length) next[Math.floor(rand() * next.length)].terrain = 'forest';
      }
    }
    // Bigger islands: one more grove for each extra ring, and a hill from size 4.
    const inland = (): Cell[] => fresh.filter((c) => c.terrain === 'grass' && distance(center, c) > 0 && distance(center, c) < radius);
    const pick = (list: Cell[]): Cell => list[Math.floor(rand() * list.length)];
    for (let i = 2; i < radius; i++) {
      const first = pick(inland());
      first.terrain = 'forest';
      const next = inland().filter((c) => distance(first, c) === 1);
      if (next.length) pick(next).terrain = 'forest';
    }
    if (radius >= 4) {
      const top = pick(inland().filter((c) => distance(center, c) > 1));
      top.terrain = 'mountain';
      const next = inland().filter((c) => distance(top, c) === 1);
      if (next.length) pick(next).terrain = 'mountain';
    }
    if (!fresh.some((c) => c.terrain === 'sand')) fresh.find((c) => distance(center, c) === radius)!.terrain = 'sand';
  } else if (plan === 'power') {
    // A lagoon of three touching hexes, and rock on every other corner of the shore.
    const turn = Math.floor(rand() * 6);
    const around = neighbors(center);
    for (const h of [center, around[turn], around[(turn + 1) % 6]]) cells[key(h)].terrain = 'water';
    const first = rand() < 0.5 ? 0 : 1;
    for (let i = first; i < 6; i += 2) {
      cells[key({ q: center.q + radius * (around[i].q - center.q), r: center.r + radius * (around[i].r - center.r) })].terrain = 'mountain';
    }
  } else if (plan === 'megacity') {
    const home = key(center);
    // The city takes the six hexes round the centre; any further rings are free land with a beach.
    for (const c of fresh) if (distance(center, c) === 1) c.annex = home;
    cells[home].building = { kind: 'megacity', level: 1, placedTurn: state.turn };
  }
  const events: GameEvent[] = [{ type: 'islandRaised', islandId, at: { q: center.q, r: center.r }, cells: fresh.map((c) => ({ q: c.q, r: c.r })) }];
  const risen: GameState = { ...state, rng, cells };
  return { state: rescore(state, { ...risen, connectedIslands: computeConnectedIslands(risen) }, events), events };
}

export function reroll(state: GameState): StepResult {
  if (state.phase !== 'placing') throw new Error(`Cannot reroll during phase ${state.phase}`);
  if (state.rerolls <= 0) throw new Error('No rerolls left');
  const s = drawHand({ ...state, rerolls: state.rerolls - 1 });
  const events: GameEvent[] = [{ type: 'handDrawn', hand: s.hand }];
  return { state: unstick(s, events), events };
}

export function choosePolicy(state: GameState, id: PolicyId): StepResult {
  if (state.phase !== 'choosingPolicy') throw new Error(`Cannot choose a policy during phase ${state.phase}`);
  if (!state.policyOffer.includes(id)) throw new Error(`Policy ${id} was not offered`);
  const mode = gameMode(state);
  const nextSeason = (state.seasonIndex + 1) % SEASONS.length;
  const completed = mode === 'arcade' || mode === 'endless' ? (state.seasonsCompleted ?? state.seasonIndex + 1) : state.seasonIndex + 1;
  let s: GameState = {
    ...state,
    policies: [...state.policies, id],
    policyOffer: [],
    seasonIndex: nextSeason,
    seasonsCompleted: completed,
    ...(mode === 'endless' ? { year: Math.floor(completed / 4) + 1 } : {}),
    phase: 'placing',
    undos: seasonUndos(state),
    ...(state.seasonStart !== undefined ? { seasonStart: state.turn, overtime: 0 } : {}),
  };
  if (mode === 'endless' && s.seasonTargets.length <= completed) {
    s.seasonTargets = [...s.seasonTargets, endlessTarget(completed)];
  }
  s.rerolls = seasonRerolls(s);
  s.score = totalScore(s);
  const events: GameEvent[] = [
    { type: 'policyChosen', id },
    { type: 'seasonStart', season: SEASONS[nextSeason].id },
  ];
  s = settle(s, state.score, events);
  if (mode === 'endless' && !hasPlayableAction(s)) {
    s = { ...s, phase: 'lost' };
    events.push({ type: 'gameOver', won: false, score: s.score });
  }
  return { state: unstick(s, events), events };
}

/** Runs the real place() on a copy, so the preview is exactly what will happen. */
export function previewPlacement(state: GameState, handIndex: number, h: Hex): PlacementPreview | null {
  const card = state.hand[handIndex];
  if (!card || !canPlace(state, h, card.kind)) return null;
  return toPreview(state, place(state, handIndex, h));
}

function toPreview(state: GameState, { state: after, events }: StepResult): PlacementPreview {
  const preview: PlacementPreview = { delta: after.score - state.score, perCell: [], grows: [], chain: 0, requestsDone: [], districts: [] };
  for (const e of events) {
    if (e.type === 'scoreDelta') preview.perCell.push({ at: e.at, delta: e.delta });
    else if (e.type === 'grew') {
      preview.grows.push({ at: e.at, name: e.name });
      preview.chain = Math.max(preview.chain, e.chainStep);
    } else if (e.type === 'requestDone') preview.requestsDone.push(e.request.id);
    else if (e.type === 'district') preview.districts.push(e.id);
  }
  return preview;
}

// ---- Blessings and power cards -------------------------------------------------------------------------------------

/** Draws the 3 powers on offer when a Blessing is waiting, a slot is free and no offer is open. */
function openOffer(state: GameState, events: GameEvent[]): GameState {
  const held = state.powers ?? [];
  if ((state.powerOffer ?? []).length > 0 || (state.blessings ?? 0) <= 0 || held.length >= POWER_SLOTS) return state;
  const pool = (Object.keys(POWERS) as PowerId[]).filter((id) => !held.includes(id));
  let rng = state.rng;
  const ids: PowerId[] = [];
  while (ids.length < POWER_CHOICES && pool.length > 0) {
    const [v, next] = nextRandom(rng);
    rng = next;
    ids.push(pool.splice(Math.floor(v * pool.length), 1)[0]);
  }
  events.push({ type: 'powerOffered', ids });
  return { ...state, rng, powerOffer: ids, blessings: state.blessings - 1 };
}

/** Fills the meter with score gained above the high-water mark, earns Blessings, and opens an offer if one can be shown. */
function settle(state: GameState, scoreBefore: number, events: GameEvent[]): GameState {
  const high = state.blessingHigh ?? scoreBefore;
  let s: GameState = { ...state, blessingHigh: Math.max(high, state.score) };
  if (state.score > high) {
    const progress = (state.blessingProgress ?? 0) + state.score - high;
    const step = blessingStep(state);
    const earned = Math.floor(progress / step);
    if (earned > 0) events.push({ type: 'blessing', count: earned });
    s = { ...s, blessingProgress: progress % step, blessings: (state.blessings ?? 0) + earned };
  }
  return openOffer(s, events);
}

export function canBuyBlessing(state: GameState): boolean {
  return state.phase === 'placing' && state.coins >= BLESSING_COST && (state.powerOffer ?? []).length === 0 && (state.powers ?? []).length < POWER_SLOTS;
}

/** Spends coins on a Blessing, which opens an offer at once. Uses no turn. */
export function buyBlessing(state: GameState): StepResult {
  if (!canBuyBlessing(state)) throw new Error('Cannot buy a Blessing');
  const events: GameEvent[] = [{ type: 'blessing', count: 1 }];
  const s = openOffer({ ...state, coins: state.coins - BLESSING_COST, blessings: (state.blessings ?? 0) + 1 }, events);
  return { state: s, events };
}

/** Takes one of the offered powers into a slot; the next waiting Blessing (if any and a slot is free) opens its offer. */
export function choosePower(state: GameState, id: PowerId): StepResult {
  if (!(state.powerOffer ?? []).includes(id)) throw new Error(`Power ${id} was not offered`);
  const events: GameEvent[] = [{ type: 'powerChosen', id }];
  const s = openOffer({ ...state, powers: [...(state.powers ?? []), id], powerOffer: [] }, events);
  return { state: s, events };
}

/** Where a power acts: `at` is the target cell, `kind` the building to create, `to` the cell to move to. */
export interface PowerArgs {
  at?: Hex;
  kind?: BuildingKind;
  to?: Hex;
}

/** Kinds wild-plot and remodel can make: base kinds plus unlocked ones of the current age or earlier (daily: base only). */
export const powerKinds = (state: GameState): BuildingKind[] => eligibleKinds(state);

/** Why a power can't be used like this, or null when it can. */
function checkPowerError(state: GameState, id: PowerId, a: PowerArgs, requireHeld: boolean): string | null {
  if (state.phase !== 'placing') return `phase is ${state.phase}`;
  if (requireHeld && !(state.powers ?? []).includes(id)) return 'power not held';
  if (id === 'rain-charm') return null;
  const c = a.at && state.cells[key(a.at)];
  if (!c || c.locked) return 'no open cell there';
  const kindOk = !!a.kind && powerKinds(state).includes(a.kind);
  switch (id) {
    case 'wild-plot':
      if (c.building || isBlocked(state, c)) return 'cell is not empty';
      if (underBridge(state, c)) return 'a bridge runs over it';
      if (!kindOk) return 'kind not available';
      // Like canPlace: only connected islands are open to building (bar a Harbor or Maglev Hub).
      if (!isIslandConnected(state, c.islandId ?? 0) && !opensIsland(state, a.kind!)) return 'island is not connected';
      return kindFits(state, c, a.kind!, 'grass') ? null : `${a.kind} cannot go here`;
    case 'axe':
      return c.terrain === 'forest' ? null : 'not a forest';
    case 'blasting':
      return c.terrain === 'mountain' ? null : 'not a mountain';
    case 'drain':
      if (c.terrain !== 'water') return 'not water';
      if (underBridge(state, c)) return 'a bridge runs over it';
      return neighbors(c).every((n) => state.cells[key(n)]) ? null : 'the sea cannot be drained';
    case 'remodel':
      if (!c.building || c.burning !== undefined) return 'no building to remodel';
      if (c.building.kind === 'megacity') return 'a Megacity cannot be remodelled';
      if (isBlocked(state, c)) return 'this ground is fenced off';
      if (caskNeeded(state, c)) return CASK_NEEDED;
      if (!kindOk || a.kind === c.building.kind) return 'kind not available';
      return kindFits(state, c, a.kind!, c.terrain) ? null : `${a.kind} cannot go here`;
    case 'move': {
      if (!c.building || c.burning !== undefined) return 'no building to move';
      if (c.building.kind === 'megacity') return 'a Megacity cannot be moved';
      if (!a.to || (a.to.q === c.q && a.to.r === c.r)) return 'no target cell';
      const emptied = { ...state, cells: { ...state.cells, [key(c)]: { ...c, building: null } } };
      return canPlace(emptied, a.to, c.building.kind) ? null : 'cannot move there';
    }
  }
}

export function powerError(state: GameState, id: PowerId, a: PowerArgs = {}): string | null {
  return checkPowerError(state, id, a, true);
}

export const canUsePower = (state: GameState, id: PowerId, a: PowerArgs = {}): boolean => powerError(state, id, a) === null;

function applyPower(state: GameState, id: PowerId, a: PowerArgs, consume: boolean): StepResult {
  const err = checkPowerError(state, id, a, consume);
  if (err) throw new Error(`Cannot use ${id}: ${err}`);
  const before = buildingScores(state);
  const events: GameEvent[] = [];
  const cells = { ...state.cells };
  const held = [...(state.powers ?? [])];
  if (consume) held.splice(held.indexOf(id), 1);
  let s: GameState = { ...state, powers: held, cells };
  const from = a.at ? key(a.at) : '';
  const create = (k: string, kind: BuildingKind, placedTurn = state.turn): void => {
    cells[k] = { ...cells[k], building: { kind, level: 1, placedTurn } };
    const reached = { ...s.stats.reached, [`${kind}1`]: (s.stats.reached?.[`${kind}1`] ?? 0) + 1 };
    s = { ...s, stats: { ...s.stats, reached } };
    events.push({ type: 'placed', at: { q: cells[k].q, r: cells[k].r }, kind });
  };
  switch (id) {
    case 'wild-plot':
      cells[from] = { ...calm(cells[from]), terrain: 'grass' };
      create(from, a.kind!);
      break;
    case 'axe':
    case 'blasting':
    case 'drain':
      cells[from] = { ...calm(cells[from]), terrain: 'grass' };
      break;
    case 'remodel':
      cells[from] = { ...cells[from], building: null };
      create(from, a.kind!);
      break;
    case 'move': {
      const to = key(a.to!);
      cells[to] = { ...cells[to], building: cells[from].building };
      cells[from] = { ...cells[from], building: null };
      break;
    }
    case 'rain-charm':
      for (const [k, c] of Object.entries(cells)) {
        if (c.burning === undefined) continue;
        cells[k] = calm(c);
        events.push({ type: 'extinguished', at: { q: c.q, r: c.r }, cost: 0 });
      }
      s = { ...s, rainCharm: true };
      break;
  }
  events.push({ type: 'powerUsed', id, at: a.at && { q: a.at.q, r: a.at.r }, to: a.to && { q: a.to.q, r: a.to.r }, kind: a.kind });

  if (shipsEnabled(s) && (id === 'wild-plot' || id === 'remodel' || id === 'move')) {
    s = syncConnectivity(s, 'ship', events);
  }

  const target = id === 'move' ? a.to! : id === 'wild-plot' || id === 'remodel' ? a.at! : null;
  if (target) s = claimMarvel(s, target, events);
  s = growAll(s, events);
  if (target) s = formDistricts(s, target, events);
  if (s.storm && s.storm.hp > 0) {
    const hit = events.reduce((n, e) => n + (e.type === 'grew' ? e.chainStep : e.type === 'district' ? STORM_DISTRICT : 0), 0);
    s = damageStorm(s, hit, events);
  }
  s = tidy(s, events);
  s = { ...s, cells: recomputePollution(s.cells) };
  s.score = totalScore(s);
  const after = buildingScores(s);
  for (const ck of new Set([...before.keys(), ...after.keys()])) {
    const delta = (after.get(ck) ?? 0) - (before.get(ck) ?? 0);
    if (delta !== 0) events.push({ type: 'scoreDelta', at: { q: s.cells[ck].q, r: s.cells[ck].r }, delta });
  }
  if (!consume) return { state: s, events };
  return { state: settle(s, state.score, events), events };
}

/** Uses a held power. Costs no turn and no card; growth passes and rescoring run like after a placement. */
export function usePower(state: GameState, id: PowerId, a: PowerArgs = {}): StepResult {
  return applyPower(state, id, a, true);
}

/** Free-build power action: axe/blasting/drain/move/remodel/wild-plot/rain-charm usable freely without consuming cards. */
export function useFreePower(state: GameState, id: PowerId, a: PowerArgs = {}): StepResult {
  if (gameMode(state) !== 'free') throw new Error('useFreePower() is only available in free-build mode');
  return applyPower(state, id, a, false);
}
