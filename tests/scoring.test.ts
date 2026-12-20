import { describe, expect, it } from 'vitest';
import { scoreCell, totalScore } from '../src/core';
import { blankState, put, terrain } from './helpers';

const O = { q: 0, r: 0 };
const score = (s: Parameters<typeof scoreCell>[0], h = O) => scoreCell(s, h).total;

describe('scoring', () => {
  it('empty cell scores 0 with no parts', () => {
    expect(scoreCell(blankState(), O)).toEqual({ total: 0, parts: [] });
  });
  it('cottage: base by level, gardens, capped cottages, workshops', () => {
    let s = put(blankState(), 0, 0, 'cottage');
    expect(score(s)).toBe(1);
    expect(score(put(blankState(), 0, 0, 'cottage', 3))).toBe(4);
    s = put(s, 1, 0, 'garden');
    expect(score(s)).toBe(2);
    s = put(put(put(s, 0, -1, 'cottage'), -1, 0, 'cottage'), 0, 1, 'cottage');
    expect(score(s)).toBe(1 + 1 + 2); // cottage neighbours capped at +2
    s = put(s, 1, -1, 'workshop');
    expect(score(s)).toBe(2);
  });
  it('row-houses uncaps cottages; guild-hall removes workshop penalty', () => {
    let s = blankState({ policies: ['row-houses'] });
    s = put(put(put(put(s, 0, 0, 'cottage'), 1, 0, 'cottage'), 0, -1, 'cottage'), -1, 0, 'cottage');
    expect(score(s)).toBe(1 + 3);
    let g = blankState({ policies: ['guild-hall'] });
    g = put(put(g, 0, 0, 'cottage'), 1, 0, 'workshop');
    expect(score(g)).toBe(1);
  });
  it('garden: base, crowding, grove, green-charter', () => {
    let s = put(blankState(), 0, 0, 'garden');
    expect(score(s)).toBe(2);
    s = put(s, 1, 0, 'garden');
    expect(score(s)).toBe(1);
    expect(score(put(blankState(), 0, 0, 'garden', 2))).toBe(4);
    expect(score(put(blankState({ policies: ['green-charter'] }), 0, 0, 'garden'))).toBe(4);
  });
  it('market: 0 without an adjacent cottage, else counts cottages within 2', () => {
    let s = put(blankState(), 0, 0, 'market');
    expect(score(s)).toBe(0);
    s = put(put(s, 1, 0, 'cottage'), -2, 0, 'cottage'); // adjacent + distance 2
    expect(score(s)).toBe(1 + 2);
    s = put(s, 2, 0, 'cottage'); // distance 2 only
    expect(score(s)).toBe(1 + 3);
    expect(score(put(put(blankState(), 0, 0, 'market', 2), 1, 0, 'cottage'))).toBe(2 + 1);
  });
  it('market-day: +2 per touching market', () => {
    const s = put(put(put(blankState({ policies: ['market-day'] }), 0, 0, 'market'), 1, 0, 'cottage'), -1, 0, 'market');
    expect(score(s)).toBe(1 + 1 + 2);
  });
  it('farm: water/sea capped at 3, farm neighbours, harvest-fair doubles', () => {
    // (2,0) has sea on 3 sides (E, NE, SE side off-board) -> exactly 3 or more; capped at 3
    let s = put(blankState(), 2, 0, 'farm');
    expect(score(s, { q: 2, r: 0 })).toBe(1 + 3);
    s = put(s, 1, 0, 'farm');
    expect(score(s, { q: 1, r: 0 })).toBe(1 + 0 + 1);
    const inland = put(blankState(), 0, 0, 'farm');
    expect(score(inland)).toBe(1);
    expect(score(terrain(put(blankState(), 1, 0, 'farm'), 1, -1, 'water'), { q: 1, r: 0 })).toBe(2);
    const pond = put(terrain(blankState(), 1, 0, 'water'), 0, 0, 'farm');
    expect(score(pond)).toBe(2);
    const fair = put(terrain(blankState({ policies: ['harvest-fair'] }), 1, 0, 'water'), 0, 0, 'farm');
    expect(score(fair)).toBe(4);
  });
  it('workshop: base, wild land, timber-rights, guild irrelevant', () => {
    let s = terrain(terrain(put(blankState(), 0, 0, 'workshop'), 1, 0, 'forest'), 0, -1, 'mountain');
    expect(score(s)).toBe(3 + 1 + 1);
    s = terrain(terrain(put(blankState({ policies: ['timber-rights'] }), 0, 0, 'workshop'), 1, 0, 'forest'), 0, -1, 'mountain');
    expect(score(s)).toBe(3 + 2 + 1);
    expect(score(put(blankState(), 0, 0, 'workshop', 2))).toBe(5);
  });
  it('coastal-trade: +2 on sand', () => {
    const s = put(terrain(blankState({ policies: ['coastal-trade'] }), 0, 0, 'sand'), 0, 0, 'garden');
    expect(score(s)).toBe(4);
  });
  it('totalScore = building scores + growthBonus', () => {
    const s = { ...put(put(blankState(), 0, 0, 'garden'), 2, 0, 'cottage'), growthBonus: 5 };
    expect(totalScore(s)).toBe(2 + 1 + 5);
  });
  it('does not mutate state', () => {
    const s = put(blankState(), 0, 0, 'cottage');
    const copy = structuredClone(s);
    scoreCell(s, O);
    totalScore(s);
    expect(s).toEqual(copy);
  });
});
