// Everything that can be asked about a campaign (no changes happen here).
import { AGES, BUILDINGS, buildingName } from '../core/data';
import { newGame } from '../core/game';
import { distance, key, neighbors, parseKey } from '../core/hex';
import { POWER, STORAGE } from '../core/power';
import { nextRandom, seedRng } from '../core/rng';
import { scoreCell } from '../core/scoring';
import type { BuildingKind, Cell, CellKey, GameState, Hex } from '../core/types';
import {
  AGE_COST, ALLY_AT, BEACON_AGE, BEACON_COST, BEACON_PARTS, BOONS, CARGO, DIFFICULTIES, FREEDOM_COST, HALL_INFO, JOBS, LEADERS, RESOURCES, RES_VALUE,
  SOLDIERS_PER_SHIP, SOLDIER_COST, TRADER_COST, TRADE_AT, WARSHIP_COST,
} from './data';
import type { Action, BoonId, Campaign, Faction, FactionId, Offer, Person, Res, Stance, Store } from './types';
import { isLand } from './world';

export const emptyStore = (): Store => ({ food: 0, wood: 0, goods: 0, coins: 0, ideas: 0 });
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

// ---- land and buildings ----

export function landOf(c: Campaign, f: FactionId): Cell[] {
  const out: Cell[] = [];
  for (const k in c.cells) {
    const x = c.cells[k];
    if (x.islandId === f) out.push(x);
  }
  return out;
}
export function buildingsOf(c: Campaign, f: FactionId): Cell[] {
  const out: Cell[] = [];
  for (const k in c.cells) {
    const x = c.cells[k];
    if (x.islandId === f && x.building) out.push(x);
  }
  return out;
}
export const isHall = (c: Campaign, k: CellKey): boolean => c.factions.some((f) => f.hall === k);
export const isDamaged = (c: Campaign, k: CellKey): boolean => c.damaged.includes(k);

export function nameOfCell(c: Campaign, k: CellKey): string {
  const b = c.cells[k]?.building;
  return !b ? 'Open land' : isHall(c, k) ? HALL_INFO.name : buildingName(b.kind, b.level);
}

export const workersAt = (c: Campaign, k: CellKey): Person[] => {
  const f = c.factions[c.cells[k]?.islandId ?? -1];
  return f ? f.people.filter((p) => p.duty.type === 'work' && p.duty.at === k) : [];
};

export function slotsAt(c: Campaign, k: CellKey): number {
  const b = c.cells[k]?.building;
  if (!b || isHall(c, k)) return 0;
  return JOBS[b.kind].slots?.[b.level - 1] ?? 0;
}

export const skillOf = (p: Person): number => (p.xp >= 20 ? 3 : p.xp >= 10 ? 2 : p.xp >= 4 ? 1 : 0);

let base: GameState | null = null;
/** An ordinary game state over the given land, so the normal scoring rules can judge a spot. */
function scoringState(cells: Record<CellKey, Cell>): GameState {
  base ??= { ...newGame(1), policies: [], turn: 0 };
  return { ...base, radius: 20, cells };
}

/** How much more a building makes here than on an ordinary spot: 10% per point the normal rules would give. */
export function spotBonus(c: Campaign, f: FactionId, kind: BuildingKind, at: Hex): number {
  const cells: Record<CellKey, Cell> = {};
  for (const x of landOf(c, f)) cells[key(x)] = x;
  const k = key(at);
  const here = cells[k];
  if (!here) return 0;
  if (here.building?.kind !== kind) cells[k] = { ...here, building: { kind, level: 1, placedTurn: 0 } };
  return clamp(scoreCell(scoringState(cells), at).total, 0, 8) / 10;
}

const BOON_MAKES: Partial<Record<BoonId, { res: Res; kinds: BuildingKind[] }>> = {
  harvest: { res: 'food', kinds: ['farm', 'fishinghut', 'pasture', 'windmill', 'granary'] },
  timber: { res: 'wood', kinds: ['workshop', 'quarry'] },
  guilds: { res: 'goods', kinds: ['potter', 'smithy', 'factory'] },
  bazaar: { res: 'coins', kinds: ['market', 'teahouse', 'inn'] },
  academy: { res: 'ideas', kinds: ['shrine', 'chapel', 'school'] },
};

export const has = (f: Faction, b: BoonId): boolean => f.boons.includes(b);
export const joyFactor = (joy: number): number => (joy >= 75 ? 1.15 : joy >= 60 ? 1.05 : joy >= 40 ? 1 : joy >= 25 ? 0.85 : 0.7);

/** What one ordinary worker of this kind makes for a faction, before spot, skill and joy. */
export function makesPer(f: Faction, kind: BuildingKind): Partial<Store> {
  const out: Partial<Store> = { ...JOBS[kind].makes };
  for (const b of f.boons) {
    const m = BOON_MAKES[b];
    if (m?.kinds.includes(kind)) out[m.res] = (out[m.res] ?? 0) + 1;
  }
  return out;
}

/** Power and waste totals for one island. Rivals always have enough power. */
export interface IslandPower {
  made: number;
  used: number;
  short: boolean;
  /** True once a power building or a user of power exists on this island. */
  active: boolean;
  reactors: number;
  storage: number;
  unserved: number;
}

export function powerOf(c: Campaign, f: FactionId): IslandPower {
  let made = 0;
  let used = 0;
  let active = false;
  let reactors = 0;
  let storage = 0;
  const hall = c.factions[f].hall;
  for (const k in c.cells) {
    const x = c.cells[k];
    if (x.islandId !== f || !x.building || k === hall) continue;
    const { kind, level } = x.building;
    // Waste stays while a reactor is out of service, and sealed casks stay sealed.
    if (kind === 'reactor') reactors++;
    storage += STORAGE[kind] ?? 0;
    const p = POWER[kind];
    if (!p) continue;
    active = true;
    if (isDamaged(c, k)) continue;
    const at = (v: number[]): number => v[Math.min(level, v.length) - 1];
    if (p.uses) used += at(p.uses);
    if (!p.makes) continue;
    const wet = kind !== 'hydro' ? 1 : neighbors(x).filter((n) => (c.cells[key(n)]?.terrain ?? 'water') === 'water').length;
    made += at(p.makes) * wet;
  }
  const short = f === 0 && used > made;
  return { made, used, short, active, reactors, storage, unserved: Math.max(0, reactors - storage) };
}

/** Non-damaged reactors on this island without waste storage. */
export function unservedReactors(c: Campaign, f: FactionId): Cell[] {
  const list = buildingsOf(c, f);
  const reactors = list.filter((x) => x.building!.kind === 'reactor');
  const storage = list.reduce((n, x) => n + (STORAGE[x.building!.kind] ?? 0), 0);
  return reactors.slice(storage).filter((x) => !isDamaged(c, key(x)));
}

/** True when a standing Shelter sits within 2 steps of `at`. */
export const isSheltered = (c: Campaign, f: FactionId, at: Hex): boolean =>
  buildingsOf(c, f).some((x) => x.building!.kind === 'shelter' && !isDamaged(c, key(x)) && distance(x, at) <= 2);

/** A staffed Twin Reactor cancels Winter joy loss. */
export const hasTwinReactor = (c: Campaign, f: FactionId): boolean =>
  buildingsOf(c, f).some((x) => x.building!.kind === 'reactor' && x.building!.level >= 2 && !isDamaged(c, key(x)) && workersAt(c, key(x)).length > 0);

/** What a building makes each turn with these workers (default: the people there now). */
export function outputAt(c: Campaign, k: CellKey, workers: Person[] = workersAt(c, k), shortPower?: boolean): Partial<Store> {
  const cell = c.cells[k];
  const f = c.factions[cell?.islandId ?? -1];
  if (!cell?.building || !f || isDamaged(c, k)) return {};
  const rival = f.id === 0 ? 1 : DIFFICULTIES[c.difficulty].rivalYield;
  if (f.hall === k) return { ...HALL_INFO.makes };
  const { kind, level } = cell.building;
  const makes = makesPer(f, kind);
  if (!workers.length || !Object.keys(makes).length) return {};
  const hands = workers.reduce((n, p) => n + 1 + 0.1 * (p.trade === kind ? skillOf(p) : 0), 0);
  const factor = hands * (1 + spotBonus(c, f.id, kind, cell)) * (1 + 0.15 * (level - 1)) * joyFactor(f.joy) * rival;
  const short = Boolean(POWER[kind]?.uses && (shortPower ?? powerOf(c, f.id).short));
  return Object.fromEntries(
    Object.entries(makes).map(([r, n]) => {
      const v = Math.max(1, Math.round(n * factor));
      return [r, short ? Math.floor(v / 2) : v];
    }),
  );
}

// ---- the island as a whole ----

export const homesOf = (c: Campaign, f: FactionId): number => {
  const short = powerOf(c, f).short;
  return buildingsOf(c, f).reduce((n, x) => {
    const k = key(x);
    if (c.factions[f].hall === k) return n + HALL_INFO.homes;
    if (isDamaged(c, k)) return n;
    const { kind, level } = x.building!;
    const h = JOBS[kind].homes?.[level - 1] ?? 0;
    return n + (short && POWER[kind]?.uses ? Math.floor(h / 2) : h);
  }, 0);
};

export const seasonOf = (turn: number): number => Math.floor((turn - 1) / 5) % 4;

export function joyParts(c: Campaign, f: FactionId): { label: string; value: number }[] {
  const me = c.factions[f];
  const parts = [{ label: 'A quiet life', value: 50 }];
  const add = (label: string, value: number): void => void (value && parts.push({ label, value }));
  let good = 0;
  let bad = 0;
  let smoke = 0;
  for (const x of buildingsOf(c, f)) {
    const k = key(x);
    const j = JOBS[x.building!.kind].joy?.[x.building!.level - 1] ?? 0;
    if (me.hall === k || isDamaged(c, k)) continue;
    if (j < 0) bad += j;
    else if (!slotsAt(c, k) || workersAt(c, k).length) good += j;
    if (x.polluted && JOBS[x.building!.kind].homes) smoke -= 2;
  }
  add('Gardens and good places', good);
  add('Noisy work', bad);
  add('Smoke over homes', smoke);
  add('Festivals', has(me, 'festivals') ? 12 : 0);
  add('High spirits', me.cheer);
  add('Crowded island', -Math.max(0, me.people.length - 8));
  add('No room to sleep', -5 * Math.max(0, me.people.length - homesOf(c, f)));
  add('Empty stores', me.store.food <= 0 ? -15 : 0);
  add('Allies', 4 * me.allies.length);
  add('War', -4 * me.war.length);
  add('Serving another island', me.overlord !== undefined ? -8 : 0);
  add('Fires', -4 * c.damaged.filter((k) => c.cells[k].islandId === f).length);
  add('Reactor waste', -6 * powerOf(c, f).unserved);
  add('Winter', seasonOf(c.turn) === 3 && !hasTwinReactor(c, f) ? -4 : 0);
  return parts;
}

export const joyOf = (c: Campaign, f: FactionId): number => clamp(joyParts(c, f).reduce((n, p) => n + p.value, 0), 0, 100);
export const foodNeed = (c: Campaign, f: FactionId): number => c.factions[f].people.length;

const soldiersAll = (f: Faction): Person[] => f.people.filter((p) => p.duty.type === 'soldier' || p.duty.type === 'away');
/** Soldiers at home and fit to fight. */
export const soldiersOf = (c: Campaign, f: FactionId): Person[] => c.factions[f].people.filter((p) => p.duty.type === 'soldier' && !p.hurt);

/** One soldier's strength: better tools, smiths, drill and practice. */
export function soldierStrength(c: Campaign, f: FactionId, who: Person[] = soldiersOf(c, f)): number {
  const me = c.factions[f];
  const smiths = buildingsOf(c, f).reduce((n, x) => n + (x.building!.kind === 'smithy' && !isDamaged(c, key(x)) ? workersAt(c, key(x)).length : 0), 0);
  const skill = who.length ? who.reduce((n, p) => n + (p.trade === 'soldier' ? skillOf(p) : 0), 0) / who.length : 0;
  return (1 + 0.2 * me.age + Math.min(0.3, 0.1 * smiths) + 0.1 * skill) * (has(me, 'drill') ? 1.25 : 1) * (LEADERS[me.leader].might ?? 1);
}

/** Strength of the hall, towers, shelters and walls, without soldiers. */
export function guardOf(c: Campaign, f: FactionId): number {
  const me = c.factions[f];
  const towers = buildingsOf(c, f).reduce((n, x) => {
    const k = key(x);
    if (isDamaged(c, k)) return n;
    const info = JOBS[x.building!.kind];
    if (!info.guard) return n;
    return n + (info.slots ? info.guard * workersAt(c, k).length : info.guard);
  }, 0);
  return Math.round(HALL_INFO.guard + (has(me, 'militia') ? 8 : 0) + towers * (1 + 0.15 * me.age));
}

export const armyPower = (c: Campaign, f: FactionId): number => soldiersOf(c, f).length * soldierStrength(c, f);
/** Help that allies send when an island is attacked. */
export const allyHelp = (c: Campaign, f: FactionId, against: FactionId): number =>
  c.factions[f].allies.filter((a) => a !== against).reduce((n, a) => n + armyPower(c, a) / 3, 0);

export const shipSlots = (c: Campaign, f: FactionId): number =>
  2 + Math.ceil(c.factions[f].age / 2) + 2 * buildingsOf(c, f).filter((x) => x.building!.kind === 'harbor' && !isDamaged(c, key(x))).length;
export const freeTraders = (c: Campaign, f: FactionId): number => c.factions[f].traders - c.routes.filter((r) => r.owner === f).length;
export const freeWarships = (c: Campaign, f: FactionId): number => c.factions[f].warships - c.raids.filter((r) => r.owner === f).reduce((n, r) => n + r.ships, 0);

/** The most of one thing an island can store. Ideas need no barn. */
export const capOf = (c: Campaign, f: FactionId): number => 50 + 25 * c.factions[f].age + 20 * buildingsOf(c, f).filter((x) => x.building!.kind === 'granary').length;

/** Share of what a vassal makes that goes to its overlord. */
const TRIBUTE = 0.2;

/** Everything made in a turn, before people eat and soldiers are paid. */
export function grossOf(c: Campaign, f: FactionId): Store {
  const out = emptyStore();
  const short = f === 0 && powerOf(c, f).short;
  for (const x of buildingsOf(c, f)) for (const [r, n] of Object.entries(outputAt(c, key(x), undefined, short))) out[r as Res] += n;
  return out;
}

export function tributeOf(gross: Store): Partial<Store> {
  return { wood: Math.floor(gross.wood * TRIBUTE), goods: Math.floor(gross.goods * TRIBUTE), coins: Math.floor(gross.coins * TRIBUTE) };
}

/** Net change of the stores next turn (trade ships come on top). */
export function incomeOf(c: Campaign, f: FactionId): Store {
  const out = grossOf(c, f);
  const pay = (s: Partial<Store>, sign: number): void => {
    for (const [r, n] of Object.entries(s)) out[r as Res] += sign * n;
  };
  if (c.factions[f].overlord !== undefined) pay(tributeOf(out), -1);
  for (const v of c.factions) if (v.overlord === f) pay(tributeOf(grossOf(c, v.id)), 1);
  out.food -= foodNeed(c, f);
  out.coins -= Math.ceil(soldiersAll(c.factions[f]).length / 2);
  return out;
}

export function scoreOf(c: Campaign, f: FactionId): number {
  const me = c.factions[f];
  const vassals = c.factions.filter((v) => v.overlord === f).length;
  return (
    me.people.length * 2 + buildingsOf(c, f).reduce((n, x) => n + 2 * x.building!.level, 0) + me.age * 15 + me.beacon * 10 + me.allies.length * 12 + vassals * 20 +
    Math.floor(me.store.coins / 10) + Math.floor(me.store.goods / 5) - (me.overlord !== undefined ? 15 : 0)
  );
}

// ---- ages ----

export const nextAge = (c: Campaign, f: FactionId): { name: string; cost: number } | null => {
  const n = c.factions[f].age + 1;
  return n < AGES.length ? { name: AGES[n].name, cost: AGE_COST[n] } : null;
};

/** Three boons to choose from; the same three until one is taken. */
export function boonOffer(c: Campaign, f: FactionId): BoonId[] {
  const left = (Object.keys(BOONS) as BoonId[]).filter((b) => !has(c.factions[f], b));
  let rng = seedRng(c.seed, 100 + f * 10 + c.factions[f].age);
  const out: BoonId[] = [];
  while (out.length < 3 && left.length) {
    const [v, n] = nextRandom(rng);
    rng = n;
    out.push(left.splice(Math.floor(v * left.length), 1)[0]);
  }
  return out;
}

const AGE_ORDER = AGES.map((a) => a.id);
export const ageOfKind = (kind: BuildingKind): number => AGE_ORDER.indexOf(BUILDINGS[kind].age);
export const buildable = (c: Campaign, f: FactionId): BuildingKind[] =>
  (Object.keys(JOBS) as BuildingKind[]).filter((k) => k !== 'megacity' && ageOfKind(k) <= c.factions[f].age);

// ---- other islands ----

export const islandName = (c: Campaign, f: FactionId): string => LEADERS[c.factions[f].leader].island;

/** How b stands toward a: 'vassal' means b serves a, 'overlord' that b rules a. */
export function standing(c: Campaign, a: FactionId, b: FactionId): 'war' | 'peace' | 'ally' | 'vassal' | 'overlord' {
  if (c.factions[b].overlord === a) return 'vassal';
  if (c.factions[a].overlord === b) return 'overlord';
  if (c.factions[a].war.includes(b)) return 'war';
  return c.factions[a].allies.includes(b) ? 'ally' : 'peace';
}

/** Whether a faction sees another's exact army: allies, vassals, or an envoy living there. */
export const knows = (c: Campaign, f: FactionId, by: FactionId = 0): boolean =>
  f === by || ['ally', 'vassal'].includes(standing(c, by, f)) || c.factions[by].people.some((p) => p.duty.type === 'envoy' && p.duty.to === f);

/** Rivals who stand with the player: allies, vassals, and vassals of those. */
export function unity(c: Campaign): { joined: number; needed: number } {
  const mine = (id: FactionId): boolean => ['ally', 'vassal'].includes(standing(c, 0, id));
  const joined = c.factions.filter((f) => f.id && (mine(f.id) || (f.overlord !== undefined && f.overlord !== 0 && mine(f.overlord)))).length;
  return { joined, needed: c.factions.length - 1 };
}

const staffed = (c: Campaign, f: FactionId, kind: BuildingKind): boolean => buildingsOf(c, f).some((x) => x.building!.kind === kind && !isDamaged(c, key(x)) && workersAt(c, key(x)).length > 0);
export const hasHospital = (c: Campaign, f: FactionId): boolean => staffed(c, f, 'hospital') || staffed(c, f, 'isotopelab');
export const hasLighthouse = (c: Campaign, f: FactionId): boolean => staffed(c, f, 'lighthouse');
export const hasMaglevHub = (c: Campaign, f: FactionId): boolean => staffed(c, f, 'maglevhub');

const far = (c: Campaign, a: FactionId, b: FactionId): number => distance(parseKey(c.factions[a].hall), parseKey(c.factions[b].hall));
/** Turns a raid needs to get there. */
export const raidTurns = (c: Campaign, f: FactionId, to: FactionId): number => (far(c, f, to) > 11 ? 3 : 2);
/** Turns between two cargoes of a trade route. */
export const routeTurns = (c: Campaign, f: FactionId, to: FactionId): number =>
  Math.max(1, raidTurns(c, f, to) - (has(c.factions[f], 'shipwrights') ? 1 : 0) - (hasLighthouse(c, f) ? 1 : 0) - (hasMaglevHub(c, f) ? 1 : 0));

/** Cargo sizes of one trip, about 12 coins' worth. What they want counts for more; what they sell costs less. */
export function price(c: Campaign, f: FactionId, to: FactionId, give: Res, get: Res): { give: number; get: number } {
  const them = c.factions[to];
  const worth = 12 * (0.95 + 0.3 * (them.relations[f] / 100)) * (them.wants === give ? 1.5 : 1);
  return { give: Math.max(1, Math.round(12 / RES_VALUE[give])), get: Math.max(1, Math.round(worth / (RES_VALUE[get] * (them.sells === get ? 0.75 : 1.1)))) };
}

/** How much a gift would warm them: less for each one already sent this season. */
export function giftWarmth(c: Campaign, f: FactionId, to: FactionId, res: Res): number {
  const them = c.factions[to];
  return Math.max(1, Math.round((5 * (0.7 + 0.6 * LEADERS[them.leader].friend) * (them.wants === res ? 1.6 : 1) * (has(c.factions[f], 'charm') ? 1.5 : 1)) / (1 + c.factions[f].gifts[to])));
}

/** A gift is worth about 10 coins, whatever it is. */
export const giftSize = (res: Res): number => Math.max(1, Math.round(10 / RES_VALUE[res]));

// ---- actions: prices and reasons ----

const half = (s: Partial<Store>): Partial<Store> => Object.fromEntries(Object.entries(s).map(([r, n]) => [r, Math.ceil(n / 2)]));

export function costOf(c: Campaign, f: FactionId, a: Action): Partial<Store> {
  const me = c.factions[f];
  switch (a.type) {
    case 'build':
      return JOBS[a.kind].cost;
    case 'improve': {
      const b = c.cells[key(a.at)]?.building;
      return b ? { wood: Math.round((JOBS[b.kind].cost.wood ?? 6) * 1.5 * b.level), goods: 3 * b.level } : {};
    }
    case 'repair':
      return { wood: 5 };
    case 'claim':
      return { coins: 5 + 2 * me.landBought };
    case 'assign':
      return a.duty.type === 'soldier' ? SOLDIER_COST : {};
    case 'ship': {
      const s = a.kind === 'trader' ? TRADER_COST : WARSHIP_COST;
      return has(me, 'shipwrights') ? half(s) : s;
    }
    case 'gift':
      return { [a.res]: giftSize(a.res) };
    case 'peace':
      // The stronger side asks for more.
      return { coins: (armyPower(c, a.to) > armyPower(c, f) ? 20 : 8) + 4 * me.age };
    case 'free':
      return { coins: FREEDOM_COST };
    case 'age':
      return { ideas: nextAge(c, f)?.cost ?? 0 };
    case 'beacon':
      return BEACON_COST;
    default:
      return {};
  }
}

const canPay = (s: Store, cost: Partial<Store>): boolean => RESOURCES.every((r) => s[r] >= (cost[r] ?? 0));
const missing = (s: Store, cost: Partial<Store>): string => {
  const r = RESOURCES.find((x) => s[x] < (cost[x] ?? 0))!;
  return `Needs ${cost[r]} ${r} (you have ${Math.floor(s[r])})`;
};

/** Why a building can't go on a hex, ignoring its price. */
export function siteProblem(c: Campaign, f: FactionId, kind: BuildingKind, at: Hex): string | null {
  const x = c.cells[key(at)];
  if (!x) return 'That is the sea';
  if (x.islandId !== f) return 'That is not your island';
  if (x.building) return 'Something is already built there';
  if (x.locked) return 'Claim this land first';
  if (!isLand(x.terrain)) return x.terrain === 'water' ? "Can't build on water" : x.terrain === 'forest' ? "Can't build in the forest" : "Can't build on a mountain";
  const info = BUILDINGS[kind];
  if (info.terrains && !info.terrains.includes(x.terrain)) return 'This goes on sand';
  if (info.limit === 'mountain' && !neighbors(at).some((n) => c.cells[key(n)]?.terrain === 'mountain')) return 'This must touch a mountain';
  if (info.limit === 'coast' && !neighbors(at).some((n) => !c.cells[key(n)] || (kind === 'hydro' && c.cells[key(n)]?.terrain === 'water'))) {
    return kind === 'hydro' ? 'This must touch water or the sea' : 'This must touch the sea';
  }
  if (info.limit === 'single' && buildingsOf(c, f).some((o) => o.building!.kind === kind)) return 'Only one on each island';
  return null;
}

/** Why an action is not possible right now, or null when it is. */
export function whyNot(c: Campaign, f: FactionId, a: Action): string | null {
  const me = c.factions[f];
  if (c.phase !== 'playing') return 'The campaign is over';
  const reason = ((): string | null => {
    switch (a.type) {
      case 'build':
        if (a.kind === 'megacity') return 'Not built in the campaign';
        return ageOfKind(a.kind) > me.age ? `Needs the ${AGES[ageOfKind(a.kind)].name}` : siteProblem(c, f, a.kind, a.at);
      case 'improve':
      case 'repair':
      case 'remove': {
        const k = key(a.at);
        const x = c.cells[k];
        if (!x?.building || x.islandId !== f) return 'Nothing of yours is built there';
        if (a.type === 'repair') return isDamaged(c, k) ? null : 'It is in good shape';
        if (me.hall === k) return 'The Town Hall stays as it is';
        if (a.type === 'remove') {
          const cap = STORAGE[x.building.kind] ?? 0;
          if (cap > 0) {
            const p = powerOf(c, f);
            if (p.reactors > 0 && p.storage - cap < p.reactors) return 'Your reactors need this for their waste';
          }
          return null;
        }
        if (isDamaged(c, k)) return 'Repair it first';
        if (x.building.level >= BUILDINGS[x.building.kind].maxLevel) return 'It is as good as it gets';
        const need = x.building.level === 1 ? 1 : 3;
        return me.age < need ? `Needs the ${AGES[need].name}` : null;
      }
      case 'claim': {
        const x = c.cells[key(a.at)];
        if (!x || x.islandId !== f) return 'That is not your island';
        if (!x.locked) return 'This land is already open';
        return neighbors(a.at).some((n) => c.cells[key(n)]?.islandId === f && !c.cells[key(n)].locked) ? null : 'Claim land next to your own first';
      }
      case 'assign': {
        const p = me.people.find((x) => x.id === a.person);
        if (!p) return 'Nobody by that name lives here';
        if (p.duty.type === 'away') return `${p.name} is at sea`;
        if (p.duty.type === 'sailor') return `${p.name} is sailing. Call the ship home first`;
        if (p.hurt && a.duty.type !== 'idle') return `${p.name} is hurt and must rest`;
        if (a.duty.type === 'work') {
          const x = c.cells[a.duty.at];
          if (x?.islandId !== f || !x.building) return 'Nobody can work there';
          if (isDamaged(c, a.duty.at)) return 'Repair it first';
          const there = workersAt(c, a.duty.at);
          if (there.includes(p)) return `${p.name} already works there`;
          return there.length < slotsAt(c, a.duty.at) ? null : slotsAt(c, a.duty.at) ? 'Every place there is taken' : 'Nobody works there';
        }
        if (a.duty.type === 'soldier') return p.duty.type === 'soldier' ? `${p.name} is already a soldier` : null;
        if (a.duty.type === 'envoy') {
          const to = a.duty.to;
          if (to === f || !c.factions[to]) return 'Pick another island';
          if (me.war.includes(to)) return `${islandName(c, to)} is at war with you`;
          return me.people.some((x) => x.duty.type === 'envoy' && x.duty.to === to) ? 'You already have an envoy there' : null;
        }
        return null;
      }
      case 'autoAssign':
        return me.people.some((p) => p.duty.type === 'idle' && !p.hurt) ? null : 'Everyone has something to do';
      case 'ship':
        return me.traders + me.warships < shipSlots(c, f) ? null : 'No room for more ships. A new age or a Harbor adds room';
      case 'route': {
        if (a.to === f || !c.factions[a.to]) return 'Pick another island';
        if (a.give === a.get || !CARGO.includes(a.give) || !CARGO.includes(a.get)) return 'Pick two different things';
        if (me.war.includes(a.to)) return `${islandName(c, a.to)} is at war with you`;
        if (c.factions[a.to].relations[f] < TRADE_AT) return 'They do not trust you enough. Send a gift first';
        if (freeTraders(c, f) < 1) return 'No free trade ship. Build one at the Town Hall';
        return me.people.some((p) => p.duty.type === 'idle' && !p.hurt) ? null : 'Someone without work must sail the ship';
      }
      case 'endRoute':
        return c.routes.some((r) => r.id === a.id && r.owner === f) ? null : 'That ship is already home';
      case 'gift':
      case 'ally':
      case 'demand':
      case 'peace':
      case 'war': {
        const to = c.factions[a.to];
        if (!to || a.to === f) return 'Pick another island';
        const st = standing(c, f, a.to);
        const name = islandName(c, a.to);
        if (a.type === 'war') return st === 'war' ? 'You are already at war' : st === 'vassal' ? 'They serve you' : st === 'overlord' ? null : null;
        if (me.talked.includes(a.to)) return `You already spoke with ${name} this turn`;
        if (a.type === 'peace') return st === 'war' ? null : 'You are not at war';
        if (st === 'war') return 'Make peace first';
        if (a.type === 'ally') {
          if (st !== 'peace') return st === 'ally' ? 'You are already allies' : st === 'vassal' ? 'They serve you' : 'Win your freedom first';
          if (to.overlord !== undefined) return `They serve ${islandName(c, to.overlord)}`;
          const need = allyNeed(c, f);
          if (to.relations[f] < need) return `They must like you more: ${to.relations[f]} of ${need}`;
          if (me.age < to.age - 1) return `${name} is too far ahead of you: reach the ${AGES[to.age - 1].name}`;
          if (LEADERS[to.leader].war > 0.6 && armyPower(c, f) < armyPower(c, a.to)) return `${LEADERS[to.leader].name} only joins the strong. Your army must be bigger than theirs`;
          return null;
        }
        if (a.type === 'demand') return st === 'peace' ? null : 'Only from islands at peace with you';
        return null;
      }
      case 'raid': {
        const st = a.to === f || !c.factions[a.to] ? null : standing(c, f, a.to);
        if (!st) return 'Pick another island';
        if (st === 'ally' || st === 'vassal') return 'They are on your side';
        const fit = new Set(soldiersOf(c, f).map((p) => p.id));
        if (!a.soldiers.length) return fit.size ? 'Send at least one soldier' : 'You have no soldiers at home';
        if (a.soldiers.some((id) => !fit.has(id))) return 'Some of these soldiers can not go';
        const ships = Math.ceil(a.soldiers.length / SOLDIERS_PER_SHIP);
        return freeWarships(c, f) >= ships ? null : `Needs ${ships} free warship${ships > 1 ? 's' : ''}`;
      }
      case 'stance':
        return null;
      case 'free':
        return me.overlord === undefined ? 'You are free' : null;
      case 'age':
        return !nextAge(c, f) ? 'This is the last age' : boonOffer(c, f).includes(a.boon) ? null : 'Pick one of the three';
      case 'beacon':
        if (me.age < BEACON_AGE) return `Needs the ${AGES[BEACON_AGE].name}`;
        if (me.overlord !== undefined) return 'Win your freedom first';
        return me.beacon >= BEACON_PARTS ? 'The Beacon is finished' : me.beaconTurn === c.turn ? 'One part each turn' : null;
      case 'answer': {
        const o = c.offers.find((x) => x.id === a.offer);
        if (!o) return 'That is settled already';
        if (a.option < 0 || a.option >= o.options.length) return 'Pick an answer';
        return answerable(c, o, a.option) ? null : 'You do not have enough for that';
      }
    }
  })();
  if (reason) return reason;
  const cost = costOf(c, f, a);
  return canPay(me.store, cost) ? null : missing(me.store, cost);
}

/** How much they must like you for an alliance: more for each friend you already have to share your time with. */
export const allyNeed = (c: Campaign, f: FactionId): number => Math.min(95, ALLY_AT + 8 * c.factions[f].allies.length);

/** What an answer to an offer costs the player. */
export function offerCost(c: Campaign, o: Offer, option: number): Partial<Store> {
  if (option === 1) return o.kind === 'gift' ? { goods: 3 } : {};
  if (o.kind === 'tribute' || o.kind === 'help') return { coins: o.amount };
  if (o.kind === 'trade') return { [c.factions[o.from].wants]: o.amount };
  return o.kind === 'festival' ? { food: o.amount, coins: 5 } : {};
}
export const answerable = (c: Campaign, o: Offer, option: number): boolean => canPay(c.factions[0].store, offerCost(c, o, option));

export const BEATS: Record<Stance, Stance> = { charge: 'archers', shields: 'charge', archers: 'shields' };
