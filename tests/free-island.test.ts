import { describe, expect, it } from 'vitest';
import {
  FREE_MAP_RADIUS, ISLAND_RADIUS, ISLAND_SIZES, buildBridge, canBuildBridge, canPlace, canRaiseIsland, distance, islandError, islandFootprint, islandIds,
  isIslandConnected, newGame, placeAny, raiseIsland,
} from '../src/core';
import type { Cell, GameState, Hex, IslandPlan } from '../src/core';

const free = (seed = 7): GameState => newGame(seed, { mode: 'free' });
const EAST: Hex = { q: 9, r: 0 };

describe('raiseIsland', () => {
  it('footprint is 19 hexes', () => {
    expect(islandFootprint(EAST)).toHaveLength(19);
  });

  it('raises a connected 19-cell island with a new id and an event', () => {
    const s = free();
    const r = raiseIsland(s, EAST);
    expect(Object.keys(r.state.cells).length).toBe(Object.keys(s.cells).length + 19);
    const id = Math.max(...islandIds(s)) + 1;
    expect(islandIds(r.state)).toContain(id);
    expect(isIslandConnected(r.state, id)).toBe(true);
    expect(r.events).toEqual([expect.objectContaining({ type: 'islandRaised', islandId: id, at: EAST })]);
    const fresh = Object.values(r.state.cells).filter((c) => c.islandId === id);
    expect(fresh).toHaveLength(19);
    expect(r.state.cells['9,0'].terrain).toBe('grass');
    expect(fresh.some((c) => c.terrain === 'sand')).toBe(true);
    expect(fresh.filter((c) => c.terrain === 'forest').length).toBeLessThanOrEqual(2);
    expect(fresh.every((c) => !c.locked && c.building === null)).toBe(true);
  });

  it('is deterministic for a state and keeps the old cells untouched', () => {
    const s = free();
    const a = raiseIsland(s, EAST);
    const b = raiseIsland(s, EAST);
    expect(a.state).toEqual(b.state);
    for (const k of Object.keys(s.cells)) expect(a.state.cells[k]).toEqual(s.cells[k]);
    expect(raiseIsland(free(8), EAST).state.cells).not.toEqual(a.state.cells);
  });

  it('rejects overlap with land and touching land, but allows a one-hex sea gap', () => {
    const s = free();
    expect(islandError(s, { q: 0, r: 0 })).toMatch(/open sea/);
    expect(islandError(s, { q: 6, r: 0 })).toMatch(/open sea/);
    expect(islandError(s, { q: 8, r: 0 })).toMatch(/hex of sea/);
    expect(canRaiseIsland(s, { q: 9, r: 0 })).toBe(true);
    expect(() => raiseIsland(s, { q: 8, r: 0 })).toThrow();
  });

  it('rejects an island that overlaps or touches one raised before', () => {
    const s = raiseIsland(free(), EAST).state;
    expect(canRaiseIsland(s, { q: 12, r: 0 })).toBe(false);
    expect(canRaiseIsland(s, { q: 13, r: 0 })).toBe(false); // gap too small and out of range
    expect(canRaiseIsland(s, { q: -9, r: 0 })).toBe(true);
  });

  it('caps the map radius', () => {
    const s = free();
    expect(canRaiseIsland(s, { q: FREE_MAP_RADIUS - 2, r: 0 })).toBe(true);
    expect(canRaiseIsland(s, { q: FREE_MAP_RADIUS - 1, r: 0 })).toBe(false);
    expect(islandError(s, { q: FREE_MAP_RADIUS - 1, r: 0 })).toMatch(/far/);
    const far = Object.values(raiseIsland(s, { q: FREE_MAP_RADIUS - 2, r: 0 }).state.cells);
    expect(Math.max(...far.map((c) => distance({ q: 0, r: 0 }, c)))).toBe(FREE_MAP_RADIUS);
  });

  it('is only for free build', () => {
    expect(islandError(newGame(3), EAST)).toMatch(/free build/);
  });

  it('new cells are buildable with placeAny and the island can be bridged', () => {
    const s = raiseIsland(free(), EAST).state;
    expect(canPlace(s, { q: 9, r: 0 }, 'cottage')).toBe(true);
    const placed = placeAny(s, 'cottage', { q: 9, r: 0 }).state;
    expect(placed.cells['9,0'].building?.kind).toBe('cottage');
    // Gap of one sea hex: land at (5,0), sea (6,0), land (7,0).
    const from = { q: 5, r: 0 };
    const to = { q: 7, r: 0 };
    if (s.cells['5,0'].terrain !== 'water' && s.cells['7,0'].terrain !== 'water') {
      expect(canBuildBridge(s, from, to)).toBe(true);
      const b = buildBridge(s, from, to);
      expect(b.state.coins).toBe(s.coins);
      expect(isIslandConnected(b.state, 1)).toBe(true);
    }
  });
});

describe('island size', () => {
  const FAR: Hex = { q: 14, r: 0 };
  const risen = (plan: IslandPlan, radius?: number): { s: GameState; fresh: Cell[] } => {
    const s = raiseIsland(free(), FAR, plan, radius).state;
    return { s, fresh: Object.values(s.cells).filter((c) => c.islandId === 1) };
  };
  const hexes = (r: number): number => 3 * r * (r + 1) + 1;

  it('covers the picked radius and defaults to the old size', () => {
    for (const plan of ['natural', 'power', 'city', 'megacity'] as const) {
      expect(raiseIsland(free(), FAR, plan).state).toEqual(raiseIsland(free(), FAR, plan, ISLAND_RADIUS[plan]).state);
      for (let r = ISLAND_SIZES[plan].min; r <= ISLAND_SIZES[plan].max; r++) {
        expect(risen(plan, r).fresh, `${plan} ${r}`).toHaveLength(hexes(r));
        expect(islandFootprint(FAR, plan, r)).toHaveLength(hexes(r));
      }
    }
  });

  it('refuses sizes outside the limits', () => {
    for (const [plan, radius] of [['natural', 0], ['natural', 6], ['natural', 2.5], ['power', 1]] as const) {
      expect(islandError(free(), FAR, plan, radius), `${plan} ${radius}`).toMatch(/sizes/);
      expect(() => raiseIsland(free(), FAR, plan, radius)).toThrow();
    }
  });

  it('grows groves and a hill, and always leaves land to build on', () => {
    const count = (cells: Cell[], t: string): number => cells.filter((c) => c.terrain === t).length;
    expect(count(risen('natural', 1).fresh, 'forest')).toBe(0);
    const big = risen('natural', 5).fresh;
    expect(count(big, 'forest')).toBeGreaterThan(2);
    expect(count(big, 'mountain')).toBeGreaterThan(0);
    for (let r = 1; r <= 5; r++) expect(canPlace(risen('natural', r).s, FAR, 'cottage'), `size ${r}`).toBe(true);
  });

  it('keeps each special shape at the new size', () => {
    const power = risen('power', 4).fresh;
    expect(power.filter((c) => c.terrain === 'water')).toHaveLength(3);
    const rock = power.filter((c) => c.terrain === 'mountain');
    expect(rock).toHaveLength(3);
    for (const c of rock) expect(distance(FAR, c)).toBe(4);
    for (const c of risen('city', 1).fresh) expect(c.terrain).toBe(distance(FAR, c) === 1 ? 'sand' : 'grass');
    const mega = risen('megacity', 3).fresh;
    expect(mega.filter((c) => c.annex)).toHaveLength(6);
    for (const c of mega) expect(c.terrain).toBe(distance(FAR, c) === 3 ? 'sand' : 'grass');
  });
});
