import { describe, expect, it } from 'vitest';
import {
  AGES, BUILDINGS, LEAK_TURNS, POWER, TAINT_TURNS, buildBridge, canPlace, currentAge, evaluateCondition, isFuture, isPowered,
  newGame, place, placeAny, powerKinds, powerNets, removeBuilding, removeError, resolveGrowth, scoreCell, setFreeHazards, totalScore,
  wasteShort,
} from '../src/core';
import type { BuildingKind, GameState, Hex, Level } from '../src/core';
import { blankState, put, terrain } from './helpers';

const C: Hex = { q: 0, r: 0 };
const at = (q: number, r = 0): Hex => ({ q, r });
const free = (s = blankState()): GameState => ({ ...s, mode: 'free', freeHazards: true });
const score = (s: GameState, q: number, r = 0): number => scoreCell(s, at(q, r)).total;

describe('power', () => {
  it('adds up what each net makes and uses, per level', () => {
    let s = put(put(put(free(), 0, 0, 'habspire', 3), 1, 0, 'solar'), 2, 0, 'hydro');
    // The hydro plant on the rim has sea on three sides.
    expect(powerNets(s)).toEqual([{ islands: [0], made: 5, used: 5, short: false, reactors: 0, storage: 0 }]);
    s = put(s, -1, 0, 'skyfarm');
    expect(powerNets(s)[0]).toMatchObject({ used: 7, short: true });
    expect(isPowered(s, C)).toBe(false);
    expect(isPowered(s, at(1))).toBe(true);
    expect(isPowered(put(s, -1, 0, 'reactor', 2), C)).toBe(true);
    expect(POWER.reactor!.makes).toEqual([10, 18]);
  });
  it('halves what needs power when the net is short, rounded down', () => {
    const s = put(put(free(), 0, 0, 'habspire'), 1, 0, 'garden');
    expect(score(s, 0)).toBe(3); // (6 + 1 garden) / 2
    expect(scoreCell(s, C).parts).toContainEqual({ label: 'No power', value: -4 });
    expect(score(put(s, -1, 0, 'solar'), 0)).toBe(7);
  });
  it('islands joined by a bridge share one net', () => {
    let s = put(free(), 0, 0, 'habspire');
    s = { ...s, cells: { ...s.cells, '6,0': { ...s.cells['0,0'], q: 6, islandId: 1, building: { kind: 'coalplant', level: 1, placedTurn: 0 } } } };
    expect(powerNets(s)).toHaveLength(2);
    const joined = buildBridge(s, at(2), at(6)).state;
    expect(powerNets(joined)).toHaveLength(1);
    expect(isPowered(joined, C)).toBe(true);
    expect(joined.score).toBe(totalScore(joined));
  });
});

describe('waste', () => {
  const lone = (s: GameState): GameState => {
    let n = s;
    for (let i = 0; i < LEAK_TURNS; i++) {
      const r = placeAny(n, 'well', Object.values(n.cells).find((c) => canPlace(n, c, 'well'))!);
      n = r.state;
    }
    return n;
  };

  it('warns five turns, then fences off the ground around the reactor', () => {
    let s = placeAny(free(), 'cottage', at(-2)).state;
    const first = placeAny(s, 'reactor', at(2));
    expect(wasteShort(first.state)).toBe(true);
    expect(first.state.leakIn).toBe(LEAK_TURNS);
    expect(first.events).toContainEqual({ type: 'leakWarning', at: at(2), turns: LEAK_TURNS });
    s = lone(first.state);
    expect(s.leakIn).toBeUndefined();
    expect(s.stats.leaks).toBe(1);
    const hit = s.cells['1,0'];
    expect(hit.tainted).toBe(s.turn + TAINT_TURNS);
    expect(canPlace(s, hit, 'garden')).toBe(false);
    if (hit.building) expect(score(s, 1)).toBe(0);
    expect(setFreeHazards(s, false).cells['1,0'].tainted).toBeUndefined();
    expect(evaluateCondition(s, { type: 'noLeak' }).done).toBe(false);
  });
  it('a Shelter near keeps the ground clean; storage stops the countdown', () => {
    const sheltered = lone(placeAny(placeAny(free(), 'shelter', C).state, 'reactor', at(2)).state);
    expect(sheltered.stats.leaks).toBe(1);
    expect(Object.values(sheltered.cells).some((c) => c.tainted !== undefined)).toBe(false);
    const warned = placeAny(free(), 'reactor', at(2)).state;
    const stored = placeAny(warned, 'caskyard', at(-2)).state;
    expect(stored.leakIn).toBeUndefined();
    expect(removeError(stored, at(-2))).toMatch(/Cask Yard/);
    expect(() => removeBuilding(stored, at(-2))).toThrow(/Cask Yard/);
    const spare = removeBuilding(stored, at(2)).state;
    expect(removeError(spare, at(-2))).toBeNull();
  });
  it('does not count down with hazards off', () => {
    expect(placeAny({ ...free(), freeHazards: false }, 'reactor', at(2)).state.leakIn).toBeUndefined();
    expect(placeAny({ ...free(), relics: ['lead-seal'] }, 'reactor', at(2)).state.leakIn).toBe(LEAK_TURNS + 2);
  });
});

describe('the new kinds', () => {
  it('count as homes, score and grow as written', () => {
    let s = put(put(put(free(), 0, 0, 'habspire'), 1, 0, 'garden'), -1, 0, 'exchange');
    s = put(put(s, 1, -1, 'railstation'), -2, 0, 'reactor');
    expect(scoreCell(s, at(1)).parts.length).toBeGreaterThan(0);
    expect(score(s, -1)).toBe(6); // 5 + 1 home near, powered
    expect(score(s, -2)).toBe(8);
    const grown = resolveGrowth(s).state;
    expect(grown.cells['0,0'].building!.level).toBe(2);
    expect(grown.cells['-1,0'].building!.level).toBe(2); // Hab Tower and Rail Station near
    expect(score(put(put(free(), 0, 0, 'vault'), 2, 0, 'solar'), 0)).toBe(3);
    expect(score(put(terrain(free(), 1, 0, 'mountain'), 0, 0, 'vault'), 0)).toBe(4);
  });
  it('a town with none of them scores and has power as before', () => {
    let s = blankState();
    const town: [number, number, BuildingKind, Level][] = [[0, 0, 'cottage', 2], [1, 0, 'garden', 1], [-1, 0, 'market', 1], [0, 1, 'tenement', 1], [0, -1, 'solar', 1]];
    for (const [q, r, k, l] of town) s = put(s, q, r, k, l);
    const classic = totalScore(s);
    for (const mode of ['free', 'endless', 'arcade'] as const) expect(totalScore({ ...s, mode })).toBe(classic);
    expect(powerNets(s)[0].short).toBe(false);
  });
});

describe('where they appear', () => {
  const future = (s: GameState): BuildingKind[] => powerKinds(s).filter(isFuture);
  const turn = (mode: 'classic' | 'daily' | 'endless', n: number): GameState => ({ ...newGame(3, { mode }), turn: n });

  it('Classic, Daily and Arcade levels 1 to 30 never draw them', () => {
    expect(currentAge(turn('classic', 60)).id).toBe('modern');
    expect(currentAge(turn('daily', 60)).id).toBe('modern');
    for (const s of [turn('classic', 60), turn('daily', 60), newGame(3, { mode: 'arcade', levelId: 30 })]) expect(future(s)).toEqual([]);
  });
  it('Endless draws them as their ages come, never a Megacity or Maglev Hub', () => {
    expect(future(turn('endless', 39))).toEqual([]);
    expect(future(turn('endless', 40))).toEqual(['coalplant']);
    expect(future(turn('endless', 50))).toEqual(['coalplant', 'hydro']);
    const late = future(turn('endless', 60));
    expect(currentAge(turn('endless', 60)).id).toBe('nuclear');
    expect(late).toHaveLength(10);
    expect(late).not.toContain('maglevhub');
    let s = turn('endless', 59);
    s = place(s, 0, Object.values(s.cells).find((c) => canPlace(s, c, s.hand[0].kind))!).state;
    expect(s.bag.filter(isFuture).length).toBeGreaterThanOrEqual(8);
  });
  it('Free build has the last age and every kind but a hand-placed Megacity', () => {
    const s = newGame(3, { mode: 'free' });
    expect(currentAge(s).id).toBe(AGES[AGES.length - 1].id);
    expect(future(s)).toHaveLength(11);
    for (const c of Object.values(s.cells)) expect(canPlace(s, c, 'megacity')).toBe(false);
  });
  it('"every age" still means the six old ones', () => {
    expect(evaluateCondition(blankState(), { type: 'allAges' }).needed).toBe(6);
    expect(Object.keys(BUILDINGS)).toHaveLength(40);
    expect(evaluateCondition(put(free(), 0, 0, 'habspire'), { type: 'allAges' }).current).toBe(0);
  });
});
