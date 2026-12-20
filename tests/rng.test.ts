import { describe, expect, it } from 'vitest';
import { dailySeed, nextRandom } from '../src/core';

describe('rng', () => {
  it('is deterministic and in [0,1)', () => {
    let s = 12345;
    const a: number[] = [];
    for (let i = 0; i < 1000; i++) {
      const [v, n] = nextRandom(s);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      a.push(v);
      s = n;
    }
    s = 12345;
    for (let i = 0; i < 1000; i++) {
      const [v, n] = nextRandom(s);
      expect(v).toBe(a[i]);
      s = n;
    }
  });
  it('does not mutate and roughly uniform', () => {
    expect(nextRandom(7)).toEqual(nextRandom(7));
    let s = 1;
    let sum = 0;
    for (let i = 0; i < 5000; i++) {
      const [v, n] = nextRandom(s);
      sum += v;
      s = n;
    }
    expect(sum / 5000).toBeGreaterThan(0.45);
    expect(sum / 5000).toBeLessThan(0.55);
  });
  it('dailySeed is YYYYMMDD', () => {
    expect(dailySeed(new Date(2026, 11, 19))).toBe(20261219);
    expect(dailySeed(new Date(2026, 0, 5))).toBe(20260105);
  });
});
