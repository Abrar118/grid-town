import { describe, expect, it } from 'vitest';
import {
  EXTINGUISH_COST, FREE_START_COINS, FREE_UPGRADE_COST, canExtinguish, canPlace, extinguish, key, newGame, placeAny, previewFree,
  removeBuilding, setFreeHazards, totalScore, upgradeBuilding, upgradeCost,
} from '../src/core';
import type { BuildingKind, GameState, Hex } from '../src/core';

const free = (freeHazards = false): GameState => newGame(7, { mode: 'free', freeHazards });
const spot = (s: GameState, kind: BuildingKind): Hex => Object.values(s.cells).find((c) => canPlace(s, c, kind))!;
const build = (s: GameState, kind: BuildingKind) => placeAny(s, kind, spot(s, kind));

describe('free build economy', () => {
  it('starts with coins and earns from markets each placement', () => {
    const s = free();
    expect(s.coins).toBe(FREE_START_COINS);
    const a = build(s, 'market');
    expect(a.state.coins).toBe(FREE_START_COINS + 1);
    expect(a.events).toContainEqual({ type: 'coins', amount: 1 });
    expect(build(a.state, 'garden').state.coins).toBe(FREE_START_COINS + 2);
  });

  it('can pay to put out a fire', () => {
    const s = build(free(), 'cottage').state;
    const at = Object.values(s.cells).find((c) => c.building)!;
    const lit = { ...s, cells: { ...s.cells, [key(at)]: { ...at, burning: 0 } } };
    expect(canExtinguish(lit, at)).toBe(true);
    expect(extinguish(lit, at).state.coins).toBe(s.coins - EXTINGUISH_COST);
  });

  it('residents make wishes, and an unmet one fades without a penalty', () => {
    let s = free();
    let seen = 0;
    let faded = 0;
    for (let i = 0; i < 40; i++) {
      const before = s.requests;
      const r = build(s, i % 8 === 0 ? 'cottage' : 'well');
      seen += r.events.filter((e) => e.type === 'requestNew').length;
      const done = r.events.filter((e) => e.type === 'requestDone').length;
      expect(r.events.some((e) => e.type === 'requestFailed')).toBe(false);
      faded += before.filter((q) => !r.state.requests.some((x) => x.id === q.id)).length - done;
      s = r.state;
    }
    expect(seen).toBeGreaterThan(0);
    expect(faded).toBeGreaterThan(0);
    expect(s.requestBonus).toBeGreaterThanOrEqual(0);
  });
});

describe('free build tools', () => {
  it('previewFree matches the real placement and is null where blocked', () => {
    const s = build(free(), 'garden').state;
    const at = spot(s, 'cottage');
    expect(previewFree(s, 'cottage', at)!.delta).toBe(placeAny(s, 'cottage', at).state.score - s.score);
    const taken = Object.values(s.cells).find((c) => c.building)!;
    expect(previewFree(s, 'cottage', taken)).toBeNull();
  });

  it('upgrades for coins up to the top level', () => {
    let s: GameState = { ...build(free(), 'cottage').state, coins: 100 };
    const at = Object.values(s.cells).find((c) => c.building)!;
    expect(upgradeCost(s, at)).toBe(FREE_UPGRADE_COST);
    s = upgradeBuilding(s, at).state;
    expect(s.cells[key(at)].building!.level).toBe(2);
    expect(s.coins).toBe(100 - FREE_UPGRADE_COST);
    s = upgradeBuilding(s, at).state;
    expect(s.score).toBe(totalScore(s));
    expect(upgradeCost(s, at)).toBeNull();
    expect(() => upgradeBuilding(s, at)).toThrow();
  });

  it('will not upgrade without the coins, or outside free build', () => {
    const s: GameState = { ...build(free(), 'cottage').state, coins: 0 };
    const at = Object.values(s.cells).find((c) => c.building)!;
    expect(() => upgradeBuilding(s, at)).toThrow(/coins/);
    expect(upgradeCost({ ...s, mode: 'classic' }, at)).toBeNull();
    expect(() => removeBuilding({ ...s, mode: 'classic' }, at)).toThrow();
  });

  it('removing a building clears the cell, its score and its wish', () => {
    const s = build(free(), 'cottage').state;
    const at = Object.values(s.cells).find((c) => c.building)!;
    const wish = { id: 1, at: { q: at.q, r: at.r }, want: 'near' as const, kind: 'garden' as const, radius: 2, dueTurn: 9, text: '' };
    const r = removeBuilding({ ...s, requests: [wish] }, at).state;
    expect(r.cells[key(at)].building).toBeNull();
    expect(r.requests).toEqual([]);
    expect(r.score).toBe(totalScore(r));
  });

  it('turning disasters off ends the fire and flood under way', () => {
    const s = build(free(true), 'cottage').state;
    const at = Object.values(s.cells).find((c) => c.building)!;
    const lit = { ...s, cells: { ...s.cells, [key(at)]: { ...at, burning: 0, floodWarning: true } } };
    const off = setFreeHazards(lit, false);
    expect(off.cells[key(at)].burning).toBeUndefined();
    expect(off.cells[key(at)].floodWarning).toBe(false);
    expect(off.cells[key(at)].building).not.toBeNull();
  });
});
