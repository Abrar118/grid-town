import { describe, expect, it } from 'vitest';
import { distance, hexesInRadius, key, neighbors, parseKey } from '../src/core';

describe('hex', () => {
  it('round-trips keys', () => {
    expect(key({ q: -2, r: 3 })).toBe('-2,3');
    expect(parseKey('-2,3')).toEqual({ q: -2, r: 3 });
  });
  it('neighbors in fixed order', () => {
    expect(neighbors({ q: 0, r: 0 })).toEqual([
      { q: 1, r: 0 }, { q: 1, r: -1 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -1, r: 1 }, { q: 0, r: 1 },
    ]);
  });
  it('distance', () => {
    const o = { q: 0, r: 0 };
    expect(distance(o, o)).toBe(0);
    for (const n of neighbors(o)) expect(distance(o, n)).toBe(1);
    expect(distance({ q: 2, r: -3 }, { q: -1, r: 1 })).toBe(4);
  });
  it('hexesInRadius counts 1+3r(r+1)', () => {
    expect(hexesInRadius({ q: 0, r: 0 }, 5)).toHaveLength(91);
    expect(hexesInRadius({ q: 3, r: -1 }, 2)).toHaveLength(19);
    expect(hexesInRadius({ q: 0, r: 0 }, 5).every((h) => distance({ q: 0, r: 0 }, h) <= 5)).toBe(true);
  });
});
