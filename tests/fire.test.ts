import { describe, expect, it } from 'vitest';
import { canExtinguish, distance, extinguish, extinguishCost, neighbors, place, scoreCell } from '../src/core';
import type { GameEvent, GameState } from '../src/core';
import { blankState, put, terrain } from './helpers';

const C = { q: 0, r: 0 };

/** Radius-2 board whose outer ring is sand (never burns), set in the given season at the given turn within it. */
function arena(season: number, turnInSeason: number): GameState {
  let s = blankState();
  for (const c of Object.values(s.cells)) if (distance(c, C) === 2) s = terrain(s, c.q, c.r, 'sand');
  return { ...s, seasonIndex: season, turn: season * s.turnsPerSeason + turnInSeason, coins: 0 };
}

let n = 0;
/** One turn: a lighthouse on the next free outer sand cell. Returns the new state and its events. */
function turn(s: GameState): { state: GameState; events: GameEvent[] } {
  const spot = Object.values(s.cells).find((c) => distance(c, C) === 2 && !c.building)!;
  return place({ ...s, hand: [{ id: ++n, kind: 'lighthouse' }] }, 0, spot);
}

const types = (events: GameEvent[]) => events.map((e) => e.type);

describe('fire hazard', () => {
  it('warns a workshop on turn 7 of Summer and ignites it on turn 8', () => {
    let s = put(arena(1, 6), 0, 0, 'workshop');
    const warned = turn(s);
    expect(types(warned.events)).toContain('fireWarning');
    expect(warned.state.cells['0,0'].fireWarning).toBe(true);
    s = warned.state;
    const lit = turn(s);
    expect(lit.events).toContainEqual({ type: 'fireStart', at: C });
    expect(lit.state.cells['0,0'].burning).toBe(0);
    expect(lit.state.cells['0,0'].fireWarning).toBe(false);
    expect(scoreCell(lit.state, C).total).toBe(0);
  });

  it('warns a forest next to a building when there is no workshop, and does nothing with no candidate', () => {
    let s = terrain(put(arena(3, 6), 1, 0, 'cottage'), 0, 0, 'forest');
    const w = turn(s);
    expect(w.events.find((e) => e.type === 'fireWarning')).toEqual({ type: 'fireWarning', at: C });
    s = arena(3, 6);
    expect(types(turn(s).events)).not.toContain('fireWarning');
  });

  it('does not happen in Spring or Monsoon', () => {
    for (const season of [0, 2]) {
      const w = turn(put(arena(season, 6), 0, 0, 'workshop'));
      expect(types(w.events)).not.toContain('fireWarning');
    }
  });

  it('spreads to one neighbouring building, not onto the burning cell again', () => {
    let s = put(put(arena(1, 6), 0, 0, 'workshop'), 1, 0, 'cottage');
    s = { ...s, cells: { ...s.cells, '0,0': { ...s.cells['0,0'], burning: 0 } } };
    const r = turn(s);
    expect(r.events).toContainEqual({ type: 'fireSpread', from: C, to: { q: 1, r: 0 } });
    expect(r.state.cells['1,0'].burning).toBe(0);
    expect(r.state.cells['0,0'].burning).toBe(1);
    expect(scoreCell(r.state, { q: 1, r: 0 }).total).toBe(0);
  });

  it('is stopped by gardens, water, sand and mountains', () => {
    let s = put(arena(1, 6), 0, 0, 'workshop');
    const [a, b, c, d, e, f] = neighbors(C);
    s = put(s, a.q, a.r, 'garden');
    s = terrain(s, b.q, b.r, 'water');
    s = put(terrain(s, c.q, c.r, 'sand'), c.q, c.r, 'cottage');
    s = terrain(s, d.q, d.r, 'mountain');
    s = terrain(s, e.q, e.r, 'water');
    s = terrain(s, f.q, f.r, 'sand');
    s = { ...s, cells: { ...s.cells, '0,0': { ...s.cells['0,0'], burning: 0 } } };
    const r = turn(s);
    expect(types(r.events)).not.toContain('fireSpread');
    expect(Object.values(r.state.cells).filter((x) => x.burning !== undefined)).toHaveLength(1);
  });

  it('destroys a building after 2 turns and turns a burnt forest to grass', () => {
    let s = put(arena(1, 6), 0, 0, 'workshop');
    s = terrain(s, 1, 0, 'forest');
    s = {
      ...s,
      cells: { ...s.cells, '0,0': { ...s.cells['0,0'], burning: 0 }, '1,0': { ...s.cells['1,0'], burning: 0 } },
    };
    const one = turn(s);
    expect(one.state.cells['0,0'].building?.kind).toBe('workshop');
    expect(one.state.cells['0,0'].burning).toBe(1);
    const two = turn(one.state);
    expect(two.state.cells['0,0'].building).toBeNull();
    expect(two.state.cells['0,0'].burning).toBeUndefined();
    expect(two.events).toContainEqual({ type: 'burnedDown', at: C, kind: 'workshop' });
    expect(two.state.stats.burned).toBe(1);
    expect(two.state.cells['1,0'].terrain).toBe('grass');
    expect(two.events).toContainEqual({ type: 'burnedDown', at: { q: 1, r: 0 }, kind: null });
  });

  it('can be put out for 3 coins, using no turn', () => {
    let s = put(arena(1, 6), 0, 0, 'workshop');
    s = { ...s, coins: 2, cells: { ...s.cells, '0,0': { ...s.cells['0,0'], burning: 1 } } };
    expect(extinguishCost(s)).toBe(3);
    expect(canExtinguish(s, C)).toBe(false);
    expect(() => extinguish(s, C)).toThrow();
    s = { ...s, coins: 5 };
    expect(canExtinguish(s, C)).toBe(true);
    expect(canExtinguish(s, { q: 1, r: 0 })).toBe(false);
    const r = extinguish(s, C);
    expect(r.state.coins).toBe(2);
    expect(r.state.turn).toBe(s.turn);
    expect(r.state.cells['0,0'].burning).toBeUndefined();
    expect(r.state.cells['0,0'].building?.kind).toBe('workshop');
    expect(r.state.stats.extinguished).toBe(1);
    expect(r.events).toEqual([{ type: 'extinguished', at: C, cost: 3 }]);
  });

  it('is deterministic and loads from saves without the fire fields', () => {
    const s = put(put(put(arena(1, 6), 0, 0, 'workshop'), 1, 0, 'cottage'), -1, 0, 'farm');
    const run = (start: GameState): GameState => {
      let cur = start;
      for (let i = 0; i < 5; i++) cur = turn(cur).state;
      return cur;
    };
    const old = JSON.parse(JSON.stringify(s)) as GameState;
    delete (old.stats as Partial<GameState['stats']>).burned;
    delete (old.stats as Partial<GameState['stats']>).extinguished;
    const a = run(s);
    expect(run(JSON.parse(JSON.stringify(s)) as GameState)).toEqual(a);
    expect(run(old).cells).toEqual(a.cells);
    expect(Object.values(a.cells).some((c) => c.burning !== undefined || c.building === null)).toBe(true);
  });
});
