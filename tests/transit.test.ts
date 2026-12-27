import { describe, expect, it } from 'vitest';
import {
  FREE_MAP_RADIUS, LEVELS, bridgeError, bridgeLook, bridgeSea, buildBridge, buildMaglev, canPlace, currentAge, distance, getLevel,
  hexesInRadius, isIslandConnected, islandError, islandFootprint, key, layWay, linkAt, maglevCost, maglevError, maglevPath, newGame, objectiveProgress,
  placeAny, raiseIsland, removeBuilding, removeLink, scoreCell, spendUndo, useFreePower, wayCost, wayError,
} from '../src/core';
import type { BuildingKind, Cell, GameState, Hex, Level, Terrain } from '../src/core';

type Spot = [number, number, number, Terrain?];

/** A free-build board holding exactly these cells: [q, r, island, terrain]. */
const board = (...at: Spot[]): GameState => {
  const cells: Record<string, Cell> = {};
  for (const [q, r, islandId, terrain = 'grass'] of at) {
    cells[key({ q, r })] = { q, r, islandId, terrain, variety: 0, building: null, locked: false, polluted: false, floodWarning: false };
  }
  return { ...newGame(1, { mode: 'free', freeHazards: false }), cells };
};
/** A grass disc on one island. */
const disc = (q: number, radius: number, island = 0): Spot[] => hexesInRadius({ q, r: 0 }, radius).map((h) => [h.q, h.r, island]);
const at = (q: number, r = 0): Hex => ({ q, r });
const put = (s: GameState, h: Hex, kind: BuildingKind, level: Level = 1): GameState => ({
  ...s,
  cells: { ...s.cells, [key(h)]: { ...s.cells[key(h)], building: { kind, level, placedTurn: 0 } } },
});
const A = at(0);
const roundTrips = (s: GameState): void => expect(JSON.parse(JSON.stringify(s))).toEqual(s);

describe('bridges in any direction', () => {
  it('spans a gap that is not on one of the six axes', () => {
    expect(bridgeError(board([0, 0, 0], [3, -1, 1]), A, { q: 3, r: -1 })).toBeNull();
  });
  it('crosses a water cell on the shore', () => {
    expect(bridgeError(board([0, 0, 0], [1, 0, 0, 'water'], [3, 0, 1]), A, at(3))).toBeNull();
  });
  it('has no length limit in free build: 40 sea hexes', () => {
    const r = buildBridge(board([0, 0, 0], [41, -13, 1]), A, { q: 41, r: -13 }, 'double');
    expect(r.state.bridges![0].sea).toHaveLength(40);
    expect(r.state.bridges![0].type).toBe('double');
    expect(bridgeLook(r.state, r.state.bridges![0])).toBe('double');
    expect(bridgeLook(r.state, {})).toBe('road');
    roundTrips(r.state);
  });
  it('says why in plain words', () => {
    expect(bridgeError(board([0, 0, 0], [2, 0, 2], [4, 0, 1]), A, at(4))).toBe('Another island is in the way');
    expect(bridgeError(board([0, 0, 0], [1, 0, 0], [4, 0, 1]), A, at(4))).toMatch(/shores that face/);
    const arcade = { ...board([0, 0, 0], [5, -1, 1]), mode: 'arcade' as const, levelId: 8 };
    expect(bridgeError(arcade, A, { q: 5, r: -1 })).toBe('Bridges reach 3 sea hexes here');
    expect(bridgeSea(arcade, A, { q: 5, r: -1 })).toBeNull();
  });
});

describe('roads and railways', () => {
  it('blocks building, pays a market and a station, and can be removed', () => {
    let s = board(...disc(0, 2));
    s = placeAny(s, 'cottage', at(-1)).state;
    s = placeAny(s, 'market', A).state;
    const before = scoreCell(s, A).total;
    const road = layWay(s, at(1), 'road');
    expect(road.events[0]).toEqual({ type: 'wayBuilt', at: at(1), way: 'road' });
    expect(scoreCell(road.state, A).total).toBe(before + 1);
    expect(road.state.turn).toBe(s.turn);
    expect(canPlace(road.state, at(1), 'garden')).toBe(false);
    expect(wayError(road.state, at(1), 'rail')).toMatch(/already a road/);
    const station = put(layWay(s, at(1, -1), 'rail').state, at(0, -1), 'railstation');
    expect(scoreCell(station, at(0, -1)).parts).toContainEqual({ label: 'Railway', value: 2 });
    expect(linkAt(road.state, at(1))).toEqual({ what: 'way', id: 0 });
    const gone = removeLink(road.state, at(1)).state;
    expect(gone.cells['1,0'].way).toBeUndefined();
    expect(scoreCell(gone, A).total).toBe(before);
  });
});

describe('maglevs', () => {
  /** Home disc and an island 12 hexes east, a cottage on each. */
  const two = (): GameState => put(put(board(...disc(0, 2), ...disc(14, 1, 1)), A, 'cottage'), at(14), 'cottage');

  it('links two buildings over the sea, joins their islands and goes when a building does', () => {
    const r = buildMaglev(two(), A, at(14));
    expect(r.state.maglevs![0]).toMatchObject({ id: 1, from: A, to: at(14) });
    expect(r.state.maglevs![0].path).toHaveLength(15);
    expect(r.state.coins).toBe(two().coins);
    expect(linkAt(r.state, at(7))).toEqual({ what: 'maglev', id: 1 });
    expect(maglevError(r.state, at(14), A)).toMatch(/already/);
    roundTrips(r.state);
    const removed = removeBuilding(r.state, at(14));
    expect(removed.state.maglevs).toEqual([]);
    expect(removed.events).toContainEqual({ type: 'linkRemoved', what: 'maglev', at: at(14) });
    expect(useFreePower(r.state, 'move', { at: at(14), to: at(13) }).state.maglevs).toEqual([]);
    expect(removeLink(r.state, at(7)).state.maglevs).toEqual([]);
  });
  it('goes around mountains and tall towers, and reroutes when one is built in the way', () => {
    const open = buildMaglev(two(), A, at(14)).state;
    const blocked = placeAny(open, 'exchange', at(1)).state;
    const path = blocked.maglevs![0].path;
    expect(path.map(key)).not.toContain('1,0');
    expect(path).toHaveLength(16);
    for (let i = 1; i < path.length; i++) expect(distance(path[i - 1], path[i])).toBe(1);
  });
  it('gives up when mountains wall a building in, and is quick over 50 hexes', () => {
    const walled = board([0, 0, 0], [1, 0, 0, 'mountain'], [1, -1, 0, 'mountain'], [0, -1, 0, 'mountain'], [-1, 0, 0, 'mountain'], [-1, 1, 0, 'mountain'], [0, 1, 0, 'mountain'], [9, 0, 1]);
    const t = performance.now();
    expect(maglevPath(walled, A, at(50))).toBeNull();
    expect(maglevPath(board([25, 0, 0, 'mountain']), A, at(50))).toHaveLength(52);
    expect(performance.now() - t).toBeLessThan(500);
  });
  it('takes four lines per building at most', () => {
    let s = put(board(...disc(0, 3)), A, 'cottage');
    for (const q of [1, 2, 3, -1, -2]) s = put(s, at(q), 'cottage');
    for (const q of [1, 2, 3, -1]) s = buildMaglev(s, A, at(q)).state;
    expect(maglevError(s, A, at(-2))).toMatch(/4 maglev lines/);
  });
});

describe('islands to raise', () => {
  const free = (): GameState => newGame(7, { mode: 'free', freeHazards: false });
  const EAST = at(12);
  const fresh = (s: GameState) => Object.values(s.cells).filter((c) => c.islandId === 1);

  it('each plan has its size and ground', () => {
    const power = fresh(raiseIsland(free(), EAST, 'power').state);
    expect(power).toHaveLength(19);
    const pond = power.filter((c) => c.terrain === 'water');
    expect(pond).toHaveLength(3);
    for (const a of pond) for (const b of pond) expect(distance(a, b)).toBeLessThanOrEqual(1);
    expect(power.filter((c) => c.terrain === 'mountain')).toHaveLength(3);
    expect(power.filter((c) => c.terrain === 'sand')).toHaveLength(13);
    const city = fresh(raiseIsland(free(), EAST, 'city').state);
    expect(city).toHaveLength(37);
    expect(city.every((c) => c.terrain === (distance(c, EAST) === 3 ? 'sand' : 'grass'))).toBe(true);
    expect(islandFootprint(EAST, 'megacity')).toHaveLength(7);
    expect(FREE_MAP_RADIUS).toBe(26);
  });
  it('a megacity fills its island, and removing it frees the ground', () => {
    const r = raiseIsland(free(), EAST, 'megacity');
    const s = r.state;
    expect(s.cells[key(EAST)].building?.kind).toBe('megacity');
    expect(fresh(s).filter((c) => c.annex === key(EAST))).toHaveLength(6);
    expect(canPlace(s, at(13), 'cottage')).toBe(false);
    expect(canPlace(s, A, 'megacity')).toBe(false);
    // Unpowered it is worth half.
    expect(scoreCell(s, EAST).total).toBe(20);
    expect(r.events).toContainEqual({ type: 'scoreDelta', at: EAST, delta: 20 });
    // A click on any of its hexes links the megacity itself.
    const linked = buildMaglev(put(s, A, 'cottage'), A, at(13)).state;
    expect(linked.maglevs![0].to).toEqual(EAST);
    const cleared = removeBuilding(linked, EAST).state;
    expect(fresh(cleared).some((c) => c.annex)).toBe(false);
    expect(cleared.maglevs).toEqual([]);
  });
  it('cannot rise under a bridge', () => {
    const s = buildBridge(board([0, 0, 0], [24, 0, 1]), A, at(24)).state;
    expect(islandError(s, at(12))).toMatch(/bridge/);
  });
});

describe('Nuclear Age arcade levels', () => {
  /** A stand-in level until chapter 7 is written. */
  const withLevel = <T>(f: () => T): T => {
    LEVELS.push({ ...getLevel(26)!, id: 999, age: 'nuclear', objective: [{ type: 'maglevs', count: 1 }, { type: 'ways', way: 'road', count: 1 }, { type: 'poweredAtEnd' }, { type: 'noLeak' }] });
    try {
      return f();
    } finally {
      LEVELS.pop();
    }
  };
  const arcade = (coins: number): GameState => ({
    ...put(put(board(...disc(0, 2), ...disc(14, 1, 1)), A, 'cottage'), at(14), 'maglevhub'),
    mode: 'arcade', levelId: 999, coins, connectedIslands: [0],
  });

  it('maglevs and ways cost coins, connect islands and count as goals', () =>
    withLevel(() => {
      const s = arcade(30);
      expect(currentAge(s).id).toBe('nuclear');
      expect(canPlace(s, at(13), 'maglevhub')).toBe(true);
      expect(canPlace(s, at(13), 'cottage')).toBe(false);
      expect(maglevCost(s, A, at(14))).toBe(4 + 7);
      expect(wayCost(s)).toBe(1);
      const line = buildMaglev(s, A, at(14));
      expect(line.state.coins).toBe(19);
      expect(isIslandConnected(line.state, 1)).toBe(true);
      expect(line.events).toContainEqual({ type: 'islandConnected', islandId: 1, via: 'maglev' });
      const road = layWay(line.state, at(1), 'road').state;
      expect(road.coins).toBe(18);
      // The hub needs 2 power and the line 1; nothing makes any.
      expect(objectiveProgress(road).map((o) => o.done)).toEqual([true, true, false, true]);
      expect(objectiveProgress(put(road, at(-1), 'coalplant'))[2].done).toBe(true);
      expect(spendUndo(line.state, road).cells['1,0'].way).toBeUndefined();
      expect(maglevError(arcade(3), A, at(14))).toBe('You need 11 coins');
    }));

  it('levels 1 to 30 have none of it', () => {
    const s = put(put({ ...arcade(30), levelId: 26 }, at(1), 'cottage'), at(14), 'cottage');
    expect(maglevError(s, A, at(14))).toMatch(/Nuclear Age/);
    expect(wayError(s, at(-1), 'road')).toMatch(/Nuclear Age/);
    const old: GameState = { ...board([0, 0, 0], [3, 0, 1]), mode: 'arcade', levelId: 26, coins: 20 };
    expect(buildBridge(old, A, at(3), 'rail').state.bridges![0].type).toBeUndefined();
  });
});

describe('chapter 7 relics', () => {
  it('Copper Coil takes 2 coins off a maglev', () => {
    let s = newGame(1, { mode: 'arcade', levelId: 32 });
    const [a, b] = [0, 1].map((id) => Object.values(s.cells).find((c) => (c.islandId ?? 0) === id && ['grass', 'sand'].includes(c.terrain))!);
    s = put(put(s, a, 'garden'), b, 'maglevhub');
    const full = maglevCost(s, a, b);
    expect(full).toBeGreaterThan(4);
    expect(maglevCost({ ...s, relics: ['copper-coil'] }, a, b)).toBe(full - 2);
  });
});

describe('ways at the end of a double bridge', () => {
  it('says where the other one goes', () => {
    let s = buildBridge(board([0, 0, 0], [1, 0, 0], [6, 0, 1]), at(1), at(6), 'double').state;
    s = layWay(s, at(1), 'road').state;
    expect(wayError(s, at(1), 'rail')).toBe('Lay the railway on a hex beside this one; it joins the upper deck');
    expect(wayError(s, at(1), 'road')).toBe('There is already a road here');
    s = layWay(s, at(6), 'rail').state;
    expect(wayError(s, at(6), 'road')).toBe('Lay the road on a hex beside this one; it joins the lower deck');
    expect(wayError(s, at(0), 'rail')).toBeNull();
  });
});
