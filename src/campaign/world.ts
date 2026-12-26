import { distance, hexesInRadius, key, neighbors, parseKey } from '../core/hex';
import { nextRandom, seedRng } from '../core/rng';
import type { Building, Cell, CellKey, Hex, Terrain } from '../core/types';
import { CARGO, DIFFICULTIES, FACTION_LEADERS, HALL_KIND, LEADERS, NAMES, START, baseMood } from './data';
import type { Campaign, Difficulty, Faction, Person, Res, Store } from './types';

/** Island centres: Haven in the middle, the rivals around it, three hexes of sea between them. */
const CENTERS: Hex[] = [
  { q: 0, r: 0 },
  { q: -6, r: -4 },
  { q: 10, r: -4 },
  { q: 6, r: 4 },
  { q: -10, r: 4 },
];
export const WORLD_RADIUS = 14;
/** Buildable hexes open at the start. */
const OPEN_LAND = 13;

type Rand = () => number;

export const isLand = (t: Terrain): boolean => t === 'grass' || t === 'sand';

function island(id: number, center: Hex, rand: Rand): Cell[] {
  const home = id === 0;
  const kept = new Set<CellKey>();
  const hexes = hexesInRadius(center, 4).filter((h) => {
    const d = distance(center, h);
    const keep = d <= 2 || (d === 3 && rand() < (home ? 0.92 : 0.7)) || (d === 4 && home && rand() < 0.22 && neighbors(h).some((n) => kept.has(key(n))));
    if (keep) kept.add(key(h));
    return keep;
  });
  const cells = new Map<CellKey, Cell>();
  for (const h of hexes) {
    const edge = neighbors(h).some((n) => !kept.has(key(n)));
    cells.set(key(h), { q: h.q, r: h.r, terrain: edge && rand() < 0.55 ? 'sand' : 'grass', variety: rand(), building: null, locked: true, polluted: false, floodWarning: false, islandId: id });
  }
  const grow = (terrain: Terrain, size: number, from: number, to: number): void => {
    const pool = [...cells.values()].filter((c) => c.terrain === 'grass' && distance(center, c) >= from && distance(center, c) <= to);
    if (!pool.length) return;
    const blob = [pool[Math.floor(rand() * pool.length)]];
    blob[0].terrain = terrain;
    while (blob.length < size) {
      const next = blob.flatMap((b) => neighbors(b).map((n) => cells.get(key(n)))).filter((c): c is Cell => !!c && c.terrain === 'grass' && distance(center, c) >= 1);
      if (!next.length) break;
      const pick = next[Math.floor(rand() * next.length)];
      pick.terrain = terrain;
      blob.push(pick);
    }
  };
  grow('forest', home ? 3 : 2, 1, 2);
  grow('mountain', 2, 2, 3);
  if (home || rand() < 0.5) grow('forest', 2, 2, 3);
  grow('water', 1, 1, 2);
  return [...cells.values()];
}

/** Every island needs wood, stone, water, a beach and enough room, so no start is a dead end. */
function fair(cells: Cell[], center: Hex): boolean {
  const byKey = new Map(cells.map((c) => [key(c), c]));
  const count = (t: Terrain): number => cells.filter((c) => c.terrain === t).length;
  const beside = (t: Terrain): number => cells.filter((c) => isLand(c.terrain) && neighbors(c).some((n) => byKey.get(key(n))?.terrain === t)).length;
  const beach = cells.filter((c) => c.terrain === 'sand' && neighbors(c).some((n) => !byKey.has(key(n)))).length;
  return byKey.get(key(center))!.terrain === 'grass' && beside('forest') >= 3 && beside('mountain') >= 2 && count('water') === 1 && beach >= 4 && count('grass') >= 9 && count('grass') + count('sand') >= 17;
}

const building = (kind: Building['kind'], level: Building['level'] = 1): Building => ({ kind, level, placedTurn: 0 });

export function makePerson(id: number, name: string, look: number): Person {
  return { id, name, look, duty: { type: 'idle' }, xp: 0 };
}

/** The first free name, starting from a random one, so an island seldom has two of a kind. */
export function freshName(people: Person[], roll: number): string {
  const used = new Set(people.map((p) => p.name));
  const start = Math.floor(roll * NAMES.length);
  for (let i = 0; i < NAMES.length; i++) {
    const n = NAMES[(start + i) % NAMES.length];
    if (!used.has(n)) return n;
  }
  return NAMES[start];
}

/** What an island is short of and what it has plenty of this season. */
export function marketWish(rand: Rand): { wants: Res; sells: Res } {
  const wants = CARGO[Math.floor(rand() * CARGO.length)];
  const rest = CARGO.filter((r) => r !== wants);
  return { wants, sells: rest[Math.floor(rand() * rest.length)] };
}

export function newCampaign(seed: number, difficulty: Difficulty): Campaign {
  let rng = seedRng(seed, 11);
  const rand: Rand = () => {
    const [v, n] = nextRandom(rng);
    rng = n;
    return v;
  };
  const cells: Record<CellKey, Cell> = {};
  const factions: Faction[] = [];
  let nextId = 1;
  const wishes = CENTERS.map(() => marketWish(rand));
  CENTERS.forEach((center, id) => {
    let land = island(id, center, rand);
    for (let i = 0; i < 200 && !fair(land, center); i++) land = island(id, center, rand);
    const byKey = new Map(land.map((c) => [key(c), c]));
    // Open the land nearest to the hall; wild hexes in between open too.
    let open = 0;
    for (const c of [...land].sort((a, b) => distance(center, a) - distance(center, b) || a.variety - b.variety)) {
      if (open >= OPEN_LAND) break;
      c.locked = false;
      if (isLand(c.terrain)) open++;
    }
    byKey.get(key(center))!.building = building(HALL_KIND, 2);
    const free = (test: (c: Cell) => boolean): Cell | undefined => land.find((c) => !c.locked && !c.building && isLand(c.terrain) && test(c));
    const near = (c: Cell, t: Terrain): boolean => neighbors(c).some((n) => byKey.get(key(n))?.terrain === t);
    (free((c) => distance(center, c) === 1 && !near(c, 'water')) ?? free(() => true))!.building = building('cottage');
    (free((c) => near(c, 'water')) ?? free(() => true))!.building = building('farm');
    for (const c of land) cells[key(c)] = c;
    const people: Person[] = [];
    for (let i = 0; i < 6; i++) people.push(makePerson(nextId++, freshName(people, rand()), Math.floor(rand() * 1e6)));
    const leader = FACTION_LEADERS[id];
    const scale = id === 0 ? DIFFICULTIES[difficulty].playerStart : 1;
    factions.push({
      id,
      leader,
      store: Object.fromEntries(Object.entries(START).map(([r, n]) => [r, Math.round(n * scale)])) as Store,
      age: 0,
      boons: [],
      hall: key(center),
      people,
      joy: 50,
      growth: 0,
      traders: id === 0 ? 1 : 0,
      warships: 0,
      stance: LEADERS[leader].stance,
      relations: FACTION_LEADERS.map((other, j) => (j === id ? 0 : baseMood(leader, other))),
      war: [],
      allies: [],
      ...wishes[id],
      beacon: 0,
      cheer: 0,
      landBought: 0,
      talked: [],
      gifts: FACTION_LEADERS.map(() => 0),
    });
  });
  return { version: 1, seed, rng, difficulty, turn: 1, cells, damaged: [], factions, routes: [], raids: [], offers: [], log: [], phase: 'playing', lastRaid: 0, nextId };
}

/** Where a raid comes ashore: the nearest open beach without a building, so the fight has room. */
export function landingAt(c: Campaign, f: number, from: number): Hex {
  const all = docksToward(c, f, from);
  const open = all.filter((h) => !c.cells[key(h)].locked && c.cells[key(h)].terrain !== 'forest');
  return open.find((h) => !c.cells[key(h)].building) ?? open[0] ?? all[0];
}

const docks = new Map<string, Hex[]>();

/** Coastal hexes of an island, the ones nearest to another island first: ships leave and land there. */
export function docksToward(c: Campaign, f: number, to: number): Hex[] {
  const id = `${c.seed}:${f}:${to}`;
  let out = docks.get(id);
  if (!out) {
    const goal = parseKey(c.factions[to].hall);
    out = Object.values(c.cells)
      .filter((x) => x.islandId === f && x.terrain !== 'water' && x.terrain !== 'mountain' && neighbors(x).some((n) => !c.cells[key(n)]))
      .sort((a, b) => distance(a, goal) - distance(b, goal) || a.variety - b.variety)
      .map((x) => ({ q: x.q, r: x.r }));
    if (docks.size > 200) docks.clear();
    docks.set(id, out);
  }
  return out;
}
