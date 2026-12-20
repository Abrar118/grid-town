import { describe, expect, it } from 'vitest';
import { resolveGrowth } from '../src/core';
import { blankState, put, terrain } from './helpers';

const lvl = (s: ReturnType<typeof blankState>, q: number, r: number) => s.cells[`${q},${r}`].building!.level;

describe('growth', () => {
  it('cottage becomes a House next to a garden (pass 1, +1)', () => {
    const s = put(put(blankState(), 0, 0, 'cottage'), 1, 0, 'garden');
    const { state, events } = resolveGrowth(s);
    expect(lvl(state, 0, 0)).toBe(2);
    expect(state.growthBonus).toBe(1);
    expect(events.filter((e) => e.type === 'grew')).toHaveLength(1);
    expect(events.some((e) => e.type === 'chain')).toBe(false);
    expect(state.stats.grown).toBe(1);
  });
  it('does not mutate its input', () => {
    const s = put(put(blankState(), 0, 0, 'cottage'), 1, 0, 'garden');
    const copy = structuredClone(s);
    resolveGrowth(s);
    expect(s).toEqual(copy);
  });
  it('green-thumb lets farms grow cottages too', () => {
    const base = put(put(blankState(), 0, 0, 'cottage'), 1, 0, 'farm');
    expect(lvl(resolveGrowth(base).state, 0, 0)).toBe(1);
    const policy = { ...base, policies: ['green-thumb' as const] };
    expect(lvl(resolveGrowth(policy).state, 0, 0)).toBe(2);
  });
  it('chain: garden then House then Townhouse pays 1 + 2 + 3 across 3 passes', () => {
    // Center cottage C (0,0), garden G(1,0) makes it a House at pass 1.
    // Pass 2: House needs market + 2 cottages -> Townhouse.
    let s = blankState();
    s = put(s, 0, 0, 'cottage');
    s = put(s, 0, -1, 'cottage', 2); // already a House, stays (needs market adjacent: it has none)
    s = put(s, -1, 0, 'cottage', 2);
    s = put(s, 1, -1, 'market');
    s = put(s, 1, 0, 'garden');
    const { state, events } = resolveGrowth(s);
    expect(lvl(state, 0, 0)).toBe(3);
    const grew = events.filter((e) => e.type === 'grew');
    expect(grew.map((e) => (e as { chainStep: number }).chainStep)).toContain(2);
    const chain = events.find((e) => e.type === 'chain') as { length: number; bonus: number };
    expect(chain.length).toBeGreaterThanOrEqual(2);
    expect(state.stats.longestChain).toBe(chain.length);
    expect(state.growthBonus).toBe(chain.bonus);
  });
  it('3-pass chain bonus is 1 + 2 + 3', () => {
    // pass1: cottage A -> House (garden). pass2: market M -> Bazaar needs 3 Houses within 2: A + 2 existing Houses.
    // pass3: workshop W -> Mill needs forest adjacent and Bazaar within 2.
    let s = blankState();
    s = put(s, 0, 0, 'market');
    s = put(s, 1, 0, 'cottage'); // A: grows with garden at (2,-1)? (1,0) neighbours include (2,-1)
    s = put(s, 2, -1, 'garden');
    s = put(s, -1, 0, 'cottage', 2);
    s = put(s, 0, -1, 'cottage', 2);
    s = put(s, -1, 1, 'workshop'); // adjacent to the market, forest next to it
    s = terrain(s, -2, 1, 'forest');
    const { state, events } = resolveGrowth(s);
    expect(lvl(state, 1, 0)).toBe(2);
    expect(lvl(state, 0, 0)).toBe(2);
    expect(lvl(state, -1, 1)).toBe(2);
    expect(events.filter((e) => e.type === 'grew').map((e) => (e as { chainStep: number }).chainStep)).toEqual([1, 2, 3]);
    expect(state.growthBonus).toBe(6);
    expect(events.find((e) => e.type === 'chain')).toEqual({ type: 'chain', length: 3, bonus: 6 });
  });
  it('garden -> Grove needs 2 Houses touching and no workshop', () => {
    let s = put(put(put(blankState(), 0, 0, 'garden'), 1, 0, 'cottage', 2), -1, 0, 'cottage', 2);
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(2);
    s = put(s, 0, 1, 'workshop');
    expect(lvl(resolveGrowth(s).state, 0, 0)).toBe(1);
  });
  it('farm -> Orchard needs water/sea and a farm neighbour', () => {
    const edge = put(put(blankState(), 2, 0, 'farm'), 1, 0, 'farm');
    expect(lvl(resolveGrowth(edge).state, 2, 0)).toBe(2);
    const inland = put(put(blankState(), 0, 0, 'farm'), 1, 0, 'farm');
    expect(lvl(resolveGrowth(inland).state, 0, 0)).toBe(1);
  });
  it('no growth leaves state untouched', () => {
    const s = put(blankState(), 0, 0, 'cottage');
    const r = resolveGrowth(s);
    expect(r.events).toEqual([]);
    expect(r.state.growthBonus).toBe(0);
  });
});
