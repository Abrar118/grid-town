import { describe, expect, it } from 'vitest';
import {
  AGES,
  BRIDGE_COST_PER_HEX,
  BUILDINGS,
  CHAPTERS,
  LEVELS,
  SEASON_TARGETS,
  arcadeStars,
  bridgeError,
  buildBridge,
  buyLand,
  canBuildBridge,
  canBuy,
  canPlace,
  choosePolicy,
  currentAge,
  currentSeason,
  endlessTarget,
  findBridgeBetween,
  gameMode,
  generateArchipelago,
  getLevel,
  hasPlayableAction,
  islandIds,
  isIslandConnected,
  key,
  landCost,
  newGame,
  objectiveProgress,
  place,
  placeAny,
  setFreeHazards,
  shipRoutes,
  useFreePower,
  validateArchipelago,
} from '../src/core';
import type { BuildingKind, GameState, SeasonId } from '../src/core';

describe('arcade level data', () => {
  it('has 35 levels across 7 chapters with valid fields and story text', () => {
    expect(LEVELS).toHaveLength(35);
    expect(CHAPTERS).toHaveLength(7);

    LEVELS.forEach((lvl, idx) => {
      expect(lvl.id).toBe(idx + 1);
      expect(lvl.name.length).toBeGreaterThan(0);
      expect(lvl.summary.length).toBeGreaterThan(15);
      expect(lvl.intro.length).toBeGreaterThanOrEqual(2);
      expect(lvl.intro.length).toBeLessThanOrEqual(4);
      expect(lvl.outro.length).toBeGreaterThanOrEqual(1);
      expect(lvl.outro.length).toBeLessThanOrEqual(3);
      for (const line of [...lvl.intro, ...lvl.outro]) {
        expect(line.text.trim().length).toBeGreaterThan(0);
      }
      expect(lvl.seasonTargets).toHaveLength(2);
      expect(lvl.seasonTargets[1]).toBeGreaterThan(lvl.seasonTargets[0]);
      expect(lvl.starThresholds[0]).toBe(lvl.seasonTargets[1]);
      expect(lvl.seeds).toHaveLength(3);
      expect(lvl.starThresholds[1]).toBeGreaterThan(lvl.starThresholds[0]);
      expect(lvl.starThresholds[2]).toBeGreaterThan(lvl.starThresholds[1]);
      expect(lvl.objective.length).toBeGreaterThan(0);

      for (const cond of lvl.objective) {
        if (cond.type === 'buildCount' || cond.type === 'kindOnEachIsland' || cond.type === 'noKind') {
          expect(BUILDINGS[cond.kind]).toBeDefined();
          const kindAge = AGES.findIndex((a) => a.id === BUILDINGS[cond.kind].age);
          const lvlAge = AGES.findIndex((a) => a.id === lvl.age);
          expect(kindAge).toBeLessThanOrEqual(lvlAge);
          if (cond.type === 'buildCount' && cond.minLevel) {
            expect(cond.minLevel).toBeLessThanOrEqual(BUILDINGS[cond.kind].maxLevel);
          }
        }
      }
    });

    for (const ch of CHAPTERS) {
      expect(ch.opening.length).toBeGreaterThanOrEqual(5);
      expect(ch.opening.length).toBeLessThanOrEqual(10);
      expect(ch.closing.length).toBeGreaterThanOrEqual(5);
      expect(ch.closing.length).toBeLessThanOrEqual(10);
      for (const line of [...ch.opening, ...ch.closing]) {
        expect(line.text.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('shows every season at least once (and in fact >= 2 times) in each age', () => {
    const allSeasons = new Set<SeasonId>(['spring', 'summer', 'monsoon', 'winter']);
    for (const age of AGES) {
      const counts = new Map<number, number>();
      for (const lvl of LEVELS.filter((l) => l.age === age.id)) {
        const s1 = lvl.startSeason;
        const s2 = (lvl.startSeason + 1) % 4;
        counts.set(s1, (counts.get(s1) ?? 0) + 1);
        counts.set(s2, (counts.get(s2) ?? 0) + 1);
      }
      expect(counts.size).toBe(allSeasons.size);
      for (const n of counts.values()) expect(n).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('archipelago generator', () => {
  it('is deterministic and produces valid maps within max radius for all 35 levels', () => {
    for (const lvl of LEVELS) {
      const a = generateArchipelago(100 + lvl.id, lvl.islands);
      const b = generateArchipelago(100 + lvl.id, lvl.islands);
      expect(a.radius).toBeLessThanOrEqual(lvl.id === 32 ? 8 : 7);
      expect(Object.keys(a.cells).sort()).toEqual(Object.keys(b.cells).sort());
      expect(validateArchipelago(a.cells, lvl.islands)).toBe(true);
    }
  });

  it('gives level 32 two islands at least 6 sea hexes apart and level 34 four islands', () => {
    const l32 = generateArchipelago(1, getLevel(32)!.islands);
    const i0 = Object.values(l32.cells).filter((c) => c.islandId === 0);
    const i1 = Object.values(l32.cells).filter((c) => c.islandId === 1);
    expect(i0.length).toBeGreaterThan(0);
    expect(i1.length).toBeGreaterThan(0);
    let minGap = Infinity;
    for (const a of i0) {
      for (const b of i1) {
        const d = Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
        minGap = Math.min(minGap, d - 1);
      }
    }
    expect(minGap).toBeGreaterThanOrEqual(6);
    expect(findBridgeBetween(l32.cells, 0, 1)).toBeNull();

    const l34 = generateArchipelago(1, getLevel(34)!.islands);
    expect(new Set(Object.values(l34.cells).map((c) => c.islandId)).size).toBe(4);
  });
});

describe('bridges, ship routes, and connectivity', () => {
  it('enforces bridge rules, cost, and updates connectivity with events', () => {
    let s = newGame(42, { mode: 'arcade', levelId: 6 }); // Bronze, 2 islands, gap 1
    expect(islandIds(s)).toEqual([0, 1]);
    expect(isIslandConnected(s, 0)).toBe(true);
    expect(isIslandConnected(s, 1)).toBe(false);

    // Non-harbor placement on unconnected island rejected
    const remote = Object.values(s.cells).find((c) => c.islandId === 1 && (c.terrain === 'grass' || c.terrain === 'sand'))!;
    expect(canPlace(s, remote, 'cottage')).toBe(false);

    const br = findBridgeBetween(s.cells, 0, 1)!;
    expect(br).not.toBeNull();
    expect(br.sea.length).toBe(1);

    // Not enough coins
    s = { ...s, coins: 0 };
    expect(canBuildBridge(s, br.from, br.to)).toBe(false);
    expect(bridgeError(s, br.from, br.to)).toMatch(/coins/);

    // Same island rejected
    const homeCells = Object.values(s.cells).filter((c) => c.islandId === 0);
    expect(canBuildBridge(s, homeCells[0], homeCells[1])).toBe(false);

    // Valid bridge
    s = { ...s, coins: 10 };
    expect(canBuildBridge(s, br.from, br.to)).toBe(true);
    const res = buildBridge(s, br.from, br.to);
    expect(res.state.coins).toBe(10 - br.sea.length * BRIDGE_COST_PER_HEX);
    expect(res.state.bridges).toHaveLength(1);
    expect(isIslandConnected(res.state, 1)).toBe(true);
    expect(res.events.some((e) => e.type === 'bridgeBuilt')).toBe(true);
    expect(res.events.some((e) => e.type === 'islandConnected' && e.islandId === 1 && e.via === 'bridge')).toBe(true);

    // Duplicate bridge rejected
    expect(canBuildBridge(res.state, br.from, br.to)).toBe(false);
    expect(canBuildBridge(res.state, br.to, br.from)).toBe(false);

    // Now remote island accepts buildings
    expect(canPlace(res.state, remote, 'cottage')).toBe(true);
  });

  it('links distant islands via Harbor ship routes in Industrial age', () => {
    let s = newGame(7, { mode: 'arcade', levelId: 22 }); // Industrial, 2 ship-only islands
    expect(islandIds(s)).toEqual([0, 1]);
    expect(findBridgeBetween(s.cells, 0, 1)).toBeNull();

    const coast0 = Object.values(s.cells).find((c) => c.islandId === 0 && canPlace(s, c, 'harbor'))!;
    const coast1 = Object.values(s.cells).find((c) => c.islandId === 1 && canPlace(s, c, 'harbor'))!;
    expect(coast0).toBeDefined();
    expect(coast1).toBeDefined();

    // Place first harbor on island 0
    s = { ...s, hand: [{ id: 901, kind: 'harbor' }, ...s.hand.slice(1)] };
    const r1 = place(s, 0, coast0);
    s = r1.state;
    expect(shipRoutes(s)).toHaveLength(0);
    expect(isIslandConnected(s, 1)).toBe(false);

    // Place second harbor on unconnected island 1 -> connects automatically!
    s = { ...s, hand: [{ id: 902, kind: 'harbor' }, ...s.hand.slice(1)] };
    const r2 = place(s, 0, coast1);
    s = r2.state;
    expect(shipRoutes(s)).toHaveLength(1);
    expect(isIslandConnected(s, 1)).toBe(true);
    expect(r2.events.some((e) => e.type === 'islandConnected' && e.islandId === 1 && e.via === 'ship')).toBe(true);
  });
});

describe('arcade run rules, objectives, and stars', () => {
  it('runs 2 seasons of 8 turns with fixed age and computes stars on win', () => {
    let s = newGame(1, { mode: 'arcade', levelId: 1 });
    expect(gameMode(s)).toBe('arcade');
    expect(s.turnsPerSeason).toBe(8);
    expect(currentAge(s).id).toBe('stone');
    expect(objectiveProgress(s)).toHaveLength(1);

    // Score high enough and complete season 1 -> policy council
    s = { ...s, turn: 7, growthBonus: 100, score: 100 };
    const slot = s.hand.findIndex((c) => Object.values(s.cells).some((cell) => canPlace(s, cell, c.kind)));
    const cell = Object.values(s.cells).find((c) => canPlace(s, c, s.hand[slot].kind))!;
    const mid = place(s, slot, cell);
    expect(mid.state.phase).toBe('choosingPolicy');
    expect(mid.state.policyOffer).toHaveLength(4);
    expect(currentAge(mid.state).id).toBe('stone');

    // Choose policy -> season 2 (still Stone age)
    s = choosePolicy(mid.state, mid.state.policyOffer[0]).state;
    expect(s.phase).toBe('placing');
    expect(s.seasonIndex).toBe(1);
    expect(currentAge(s).id).toBe('stone');

    // End season 2 with 3-star score
    const lvl = getLevel(1)!;
    s = { ...s, turn: 15, stats: { ...s.stats, grown: 5 }, growthBonus: lvl.starThresholds[2] + 5, score: lvl.starThresholds[2] + 5 };
    const slot2 = s.hand.findIndex((c) => Object.values(s.cells).some((cell2) => canPlace(s, cell2, c.kind)));
    const cell2 = Object.values(s.cells).find((c) => canPlace(s, c, s.hand[slot2].kind))!;
    const end = place(s, slot2, cell2);
    expect(end.state.phase).toBe('won');
    expect(arcadeStars(end.state)).toBe(3);
  });

  it('loses early if season 1 target is missed and borrowed time is spent', () => {
    let s = newGame(2, { mode: 'arcade', levelId: 5 });
    s = { ...s, turn: 7, growthBonus: -500, overtimeUsed: true };
    const cell = Object.values(s.cells).find((c) => canPlace(s, c, s.hand[0].kind))!;
    const res = place(s, 0, cell);
    expect(res.state.phase).toBe('lost');
    expect(arcadeStars(res.state)).toBe(0);
  });

  it('loses on final turn if score target is met but objective is incomplete', () => {
    let s = newGame(3, { mode: 'arcade', levelId: 6 }); // connect 2 islands
    s = { ...s, turn: 15, seasonStart: 8, seasonsCompleted: 1, seasonIndex: 3, growthBonus: 200, overtimeUsed: true };
    const cell = Object.values(s.cells).find((c) => canPlace(s, c, s.hand[0].kind))!;
    const res = place(s, 0, cell);
    expect(res.state.phase).toBe('lost');
    expect(objectiveProgress(res.state)[0].done).toBe(false);
  });

  it('treats old saves without mode as classic or daily', () => {
    const classic = newGame(10);
    const oldClassic: GameState = { ...classic, mode: undefined };
    expect(gameMode(oldClassic)).toBe('classic');
    const daily = newGame(10, { daily: true });
    const oldDaily: GameState = { ...daily, mode: undefined };
    expect(gameMode(oldDaily)).toBe('daily');
  });
});

describe('endless mode', () => {
  it('computes Year 1 normal targets then rises by 10% step per year', () => {
    expect(endlessTarget(0)).toBe(SEASON_TARGETS[0]);
    expect(endlessTarget(1)).toBe(SEASON_TARGETS[1]);
    expect(endlessTarget(2)).toBe(SEASON_TARGETS[2]);
    expect(endlessTarget(3)).toBe(SEASON_TARGETS[3]);
    // The last step (480 - 320 = 160) grows 10% a year.
    expect(endlessTarget(4)).toBe(480 + 176);
    expect(endlessTarget(5)).toBe(480 + 352);
    expect(endlessTarget(8)).toBe(endlessTarget(7) + 194);
  });

  it('cycles past Winter into Year 2 and the Nuclear Age', () => {
    let s = newGame(11, { mode: 'endless' });
    expect(gameMode(s)).toBe('endless');
    expect(s.year).toBe(1);

    // Jump to end of Winter year 1 (turn 59 -> 60)
    s = { ...s, turn: 59, seasonIndex: 3, seasonsCompleted: 3, growthBonus: 500 };
    const cell = Object.values(s.cells).find((c) => canPlace(s, c, s.hand[0].kind))!;
    const endWinter = place(s, 0, cell);
    expect(endWinter.state.phase).toBe('choosingPolicy');
    const next = choosePolicy(endWinter.state, endWinter.state.policyOffer[0]).state;
    expect(next.seasonIndex).toBe(0);
    expect(next.year).toBe(2);
    expect(currentAge(next).id).toBe('nuclear');
  });

  it('ends when nothing can be placed, no rerolls, no buyable land, and no power', () => {
    let s = newGame(12, { mode: 'endless' });
    // Fill every open cell and lock none.
    const filled: GameState['cells'] = {};
    for (const [k, c] of Object.entries(s.cells)) {
      filled[k] = { ...c, locked: false, building: { kind: 'cottage', level: 1, placedTurn: 0 } };
    }
    s = { ...s, cells: filled, rerolls: 0, powers: [] };
    expect(hasPlayableAction(s)).toBe(false);

    // Clear just one cell so one placement leaves board full -> game over!
    const oneKey = Object.keys(filled)[0];
    s = { ...s, cells: { ...filled, [oneKey]: { ...filled[oneKey], building: null, terrain: 'grass' } } };
    const res = place(s, 0, s.cells[oneKey]);
    expect(res.state.phase).toBe('lost');
    expect(res.events.some((e) => e.type === 'gameOver' && !e.won)).toBe(true);
  });
});

describe('free-build mode', () => {
  it('places any of all 28 kinds with no turn limit or game over', () => {
    let s = newGame(20, { mode: 'free' });
    expect(gameMode(s)).toBe('free');
    expect(s.freeHazards).toBe(true);

    // Free land opening
    const locked = Object.values(s.cells).find((c) => canBuy(s, c));
    if (locked) {
      expect(landCost(s)).toBe(0);
      const bought = buyLand(s, locked);
      expect(bought.state.cells[key(locked)].locked).toBe(false);
      s = bought.state;
    }

    // Place a Modern building (solar) and verify score updates & season advances every 15 placements
    const grassCells = Object.values(s.cells).filter((c) => !c.locked && c.terrain === 'grass' && !c.building);
    expect(currentSeason(s).id).toBe('spring');
    for (let i = 0; i < 15; i++) {
      const k: BuildingKind = i === 0 ? 'solar' : 'cottage';
      s = placeAny(s, k, grassCells[i]).state;
    }
    expect(s.turn).toBe(15);
    expect(s.phase).toBe('placing');
    expect(currentSeason(s).id).toBe('summer');
    expect(s.score).toBeGreaterThan(0);

    // Toggle hazards off
    s = setFreeHazards(s, false);
    expect(s.freeHazards).toBe(false);

    // Use free powers without holding them
    const forest = Object.values(s.cells).find((c) => !c.locked && c.terrain === 'forest');
    if (forest) {
      const axed = useFreePower(s, 'axe', { at: forest }).state;
      expect(axed.cells[key(forest)].terrain).toBe('grass');
      expect(axed.powers).toHaveLength(0);
    }

    const built = Object.values(s.cells).find((c) => c.building && c.building.kind === 'cottage');
    if (built) {
      const remodeled = useFreePower(s, 'remodel', { at: built, kind: 'park' }).state;
      expect(remodeled.cells[key(built)].building?.kind).toBe('park');
    }
  });
});
