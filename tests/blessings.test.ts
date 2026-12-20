import { describe, expect, it } from 'vitest';
import {
  BLESSING_COST, BLESSING_STEP, POWER_SLOTS, buyBlessing, canBuyBlessing, choosePower, neighbors, newGame, place, powerError, usePower,
} from '../src/core';
import type { GameState, PowerId } from '../src/core';
import { blankState, put, terrain } from './helpers';

const holding = (s: GameState, ...powers: PowerId[]): GameState => ({ ...s, powers });
const at = (q: number, r: number) => ({ q, r });

describe('blessing meter', () => {
  it('earns a Blessing and opens an offer of 3 distinct powers', () => {
    const s = { ...blankState(), blessingProgress: BLESSING_STEP - 1 };
    const r = place(s, 0, at(0, 0));
    expect(r.state.score).toBeGreaterThan(0);
    expect(r.events.some((e) => e.type === 'blessing')).toBe(true);
    expect(r.state.powerOffer).toHaveLength(3);
    expect(new Set(r.state.powerOffer).size).toBe(3);
    expect(r.state.blessings).toBe(0);
  });

  it('cannot be farmed: only gains above the high-water mark count', () => {
    const s = { ...blankState(), blessingProgress: 5, blessingHigh: 1000 };
    const r = place(s, 0, at(0, 0));
    expect(r.state.blessingProgress).toBe(5);
    expect(r.state.blessingHigh).toBe(1000);
    // Score fell back below the mark, then rises again: still nothing.
    expect(place({ ...r.state, hand: s.hand }, 0, at(1, 0)).state.blessingProgress).toBe(5);
  });

  it('old saves without the fields still play', () => {
    const { blessingProgress: _p, blessingHigh: _h, blessings: _b, powers: _w, powerOffer: _o, rainCharm: _r, ...old } = blankState();
    const r = place(old as GameState, 0, at(0, 0));
    expect(r.state.blessingHigh).toBe(r.state.score);
    expect(r.state.powers ?? []).toEqual([]);
  });
});

describe('buying and slots', () => {
  it('buyBlessing costs coins and opens an offer', () => {
    const s = { ...blankState(), coins: BLESSING_COST + 1 };
    expect(canBuyBlessing(s)).toBe(true);
    const r = buyBlessing(s);
    expect(r.state.coins).toBe(1);
    expect(r.state.powerOffer).toHaveLength(3);
    expect(canBuyBlessing(r.state)).toBe(false); // an offer is open
    expect(() => buyBlessing({ ...blankState(), coins: BLESSING_COST - 1 })).toThrow();
  });

  it('choosePower takes a slot; a full slot bar makes the Blessing wait until one frees', () => {
    let s: GameState = { ...blankState(), powers: ['axe'], blessings: 1, powerOffer: ['drain', 'blasting', 'move'] };
    expect(() => choosePower(s, 'remodel')).toThrow();
    s = choosePower(s, 'drain').state;
    expect(s.powers).toHaveLength(POWER_SLOTS);
    expect(s.powerOffer).toEqual([]);
    expect(s.blessings).toBe(1); // still waiting: no free slot
    expect(canBuyBlessing({ ...s, coins: 99 })).toBe(false);
    // Using a power frees a slot and the waiting Blessing opens its offer.
    const used = usePower(terrain({ ...s, powers: ['rain-charm', 'axe'] }, 1, 0, 'forest'), 'rain-charm').state;
    expect(used.powers).toEqual(['axe']);
    expect(used.powerOffer).toHaveLength(3);
    expect(used.blessings).toBe(0);
  });

  it('offers are identical for identical daily play', () => {
    const play = (): PowerId[] => {
      let s = newGame(20260101, { daily: true });
      s = { ...s, coins: 30 };
      s = place(s, 0, at(0, 0)).state;
      return buyBlessing(s).state.powerOffer;
    };
    const a = play();
    expect(a).toHaveLength(3);
    expect(play()).toEqual(a);
  });
});

describe('power cards', () => {
  const base = (): GameState => holding(blankState(), 'wild-plot', 'axe');
  const turnBefore = (s: GameState) => s.turn;

  it('wild-plot: any open cell becomes grass with a building, no turn, no card used', () => {
    const s0 = holding(terrain(blankState(), 1, 0, 'mountain'), 'wild-plot', 'axe');
    const handBefore = s0.hand;
    const r = usePower(s0, 'wild-plot', { at: at(1, 0), kind: 'cottage' });
    expect(r.state.cells['1,0'].terrain).toBe('grass');
    expect(r.state.cells['1,0'].building).toMatchObject({ kind: 'cottage', level: 1 });
    expect(r.state.turn).toBe(turnBefore(s0));
    expect(r.state.hand).toBe(handBefore);
    expect(r.state.powers).toEqual(['axe']);
    expect(r.events.map((e) => e.type)).toEqual(expect.arrayContaining(['placed', 'powerUsed']));
  });

  it('wild-plot: rejects occupied cells, locked cells, unavailable kinds and limits', () => {
    const s = put(base(), 0, 0, 'cottage');
    expect(powerError(s, 'wild-plot', { at: at(0, 0), kind: 'garden' })).not.toBeNull();
    expect(powerError({ ...s, cells: { ...s.cells, '1,0': { ...s.cells['1,0'], locked: true } } }, 'wild-plot', { at: at(1, 0), kind: 'garden' })).not.toBeNull();
    expect(powerError(s, 'wild-plot', { at: at(1, 0), kind: 'teahouse' })).not.toBeNull(); // not unlocked
    expect(powerError(s, 'wild-plot', { at: at(1, 0), kind: 'cottage' })).toBeNull();
    expect(() => usePower(s, 'wild-plot', { at: at(0, 0), kind: 'garden' })).toThrow();
    expect(() => usePower(holding(s), 'wild-plot', { at: at(1, 0), kind: 'cottage' })).toThrow(); // not held
  });

  it('wild-plot respects unlocked kinds, age and single limit', () => {
    let s = holding(blankState(), 'wild-plot');
    s = { ...s, unlocked: ['castle', 'factory'], turn: 30 };
    expect(powerError(s, 'wild-plot', { at: at(0, 0), kind: 'castle' })).toBeNull();
    expect(powerError(s, 'wild-plot', { at: at(0, 0), kind: 'factory' })).not.toBeNull(); // industrial age not here yet
    expect(powerError(put(s, 1, 0, 'castle'), 'wild-plot', { at: at(0, 0), kind: 'castle' })).not.toBeNull(); // one castle
  });

  it('axe: forest -> grass; rejects other terrain', () => {
    const s = holding(terrain(blankState(), 1, 0, 'forest'), 'axe');
    expect(usePower(s, 'axe', { at: at(1, 0) }).state.cells['1,0'].terrain).toBe('grass');
    expect(() => usePower(s, 'axe', { at: at(0, 0) })).toThrow();
  });

  it('blasting: mountain -> grass; rejects other terrain', () => {
    const s = holding(terrain(blankState(), 1, 0, 'mountain'), 'blasting');
    expect(usePower(s, 'blasting', { at: at(1, 0) }).state.cells['1,0'].terrain).toBe('grass');
    expect(() => usePower(terrain(s, 1, 0, 'forest'), 'blasting', { at: at(1, 0) })).toThrow();
  });

  it('drain: pond -> grass, but not sea', () => {
    const s = holding(terrain(terrain(blankState(), 0, 0, 'water'), 2, 0, 'water'), 'drain');
    expect(usePower(s, 'drain', { at: at(0, 0) }).state.cells['0,0'].terrain).toBe('grass');
    expect(neighbors(at(2, 0)).some((n) => !s.cells[`${n.q},${n.r}`])).toBe(true);
    expect(() => usePower(s, 'drain', { at: at(2, 0) })).toThrow();
    expect(() => usePower(s, 'drain', { at: at(1, 0) })).toThrow();
  });

  it('remodel: building becomes another kind at level 1; empty cell is invalid', () => {
    const s = holding(put(blankState(), 0, 0, 'cottage', 2), 'remodel');
    const r = usePower(s, 'remodel', { at: at(0, 0), kind: 'market' });
    expect(r.state.cells['0,0'].building).toMatchObject({ kind: 'market', level: 1 });
    expect(() => usePower(s, 'remodel', { at: at(1, 0), kind: 'market' })).toThrow();
    expect(() => usePower(s, 'remodel', { at: at(0, 0), kind: 'cottage' })).toThrow();
  });

  it('remodel can set off growth', () => {
    // A cottage next to a garden grows; remodelling a farm beside it into a cottage... keep it simple: remodel into a garden beside a cottage.
    let s = holding(blankState(), 'remodel');
    s = put(put(s, 0, 0, 'cottage'), 1, 0, 'workshop');
    const r = usePower(s, 'remodel', { at: at(1, 0), kind: 'garden' });
    expect(r.state.cells['0,0'].building!.level).toBe(2);
    expect(r.events.some((e) => e.type === 'grew')).toBe(true);
  });

  it('move: keeps level; target must be empty and placeable', () => {
    const s = holding(put(put(blankState(), 0, 0, 'cottage', 2), 1, 0, 'garden'), 'move');
    const r = usePower(s, 'move', { at: at(0, 0), to: at(-1, 0) });
    expect(r.state.cells['0,0'].building).toBeNull();
    expect(r.state.cells['-1,0'].building).toMatchObject({ kind: 'cottage', level: 2 });
    expect(r.state.turn).toBe(s.turn);
    expect(() => usePower(s, 'move', { at: at(0, 0), to: at(1, 0) })).toThrow(); // occupied
    expect(() => usePower(s, 'move', { at: at(-1, 0), to: at(-2, 0) })).toThrow(); // nothing to move
    expect(() => usePower(terrain(s, -1, 0, 'forest'), 'move', { at: at(0, 0), to: at(-1, 0) })).toThrow(); // not buildable
  });

  it('move lets the single castle relocate', () => {
    const s = holding({ ...put(blankState(), 0, 0, 'castle'), unlocked: ['castle'] }, 'move');
    expect(usePower(s, 'move', { at: at(0, 0), to: at(1, 0) }).state.cells['1,0'].building!.kind).toBe('castle');
  });

  it('rain-charm: puts out fires and makes the next flood harmless', () => {
    let s = holding(terrain(put(blankState(), 0, 0, 'cottage'), 1, 0, 'sand'), 'rain-charm');
    s = { ...s, cells: { ...s.cells, '0,0': { ...s.cells['0,0'], burning: 0 } } };
    const r = usePower(s, 'rain-charm');
    expect(r.state.cells['0,0'].burning).toBeUndefined();
    expect(r.state.rainCharm).toBe(true);
    // Monsoon turn 5: a warned sand cottage is not washed away.
    let m: GameState = { ...put(r.state, 1, 0, 'cottage'), seasonIndex: 2, turn: 2 * 15 + 4 };
    m = { ...m, cells: { ...m.cells, '1,0': { ...m.cells['1,0'], floodWarning: true } } };
    const after = place(m, 0, at(-1, 0)).state;
    expect(after.cells['1,0'].building).not.toBeNull();
    expect(after.rainCharm).toBe(false);
  });
});
