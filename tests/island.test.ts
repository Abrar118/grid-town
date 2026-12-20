import { describe, expect, it } from 'vitest';
import { distance, generateIsland, hexesInRadius } from '../src/core';

const count = (cells: ReturnType<typeof generateIsland>, f: (t: string) => boolean) =>
  Object.values(cells).filter((c) => f(c.terrain)).length;

describe('generateIsland', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(generateIsland(42, 5)).toEqual(generateIsland(42, 5));
    expect(generateIsland(42, 5)).not.toEqual(generateIsland(43, 5));
  });
  it('covers radius 5 with 91 empty cells and varied tile heights', () => {
    const cells = generateIsland(7, 5);
    expect(Object.keys(cells)).toHaveLength(91);
    for (const h of hexesInRadius({ q: 0, r: 0 }, 5)) {
      const c = cells[`${h.q},${h.r}`];
      expect(c.building).toBeNull();
      expect(c.variety).toBeGreaterThanOrEqual(0);
      expect(c.variety).toBeLessThan(1);
    }
  });
  it('meets the design over 200 seeds', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const cells = generateIsland(seed, 5);
      const buildable = count(cells, (t) => t === 'grass' || t === 'sand');
      const mountain = count(cells, (t) => t === 'mountain');
      const forest = count(cells, (t) => t === 'forest');
      expect(buildable).toBeGreaterThanOrEqual(69);
      expect(mountain).toBeGreaterThanOrEqual(3);
      expect(mountain).toBeLessThanOrEqual(10);
      expect(forest).toBeGreaterThanOrEqual(8);
      expect(forest).toBeLessThanOrEqual(21);
      // ragged coastline: some edge water, edge otherwise sand
      const edge = Object.values(cells).filter((c) => distance({ q: 0, r: 0 }, c) === 5);
      expect(edge.every((c) => c.terrain === 'sand' || c.terrain === 'water')).toBe(true);
    }
    const edgeWater = [1, 2, 3, 4, 5, 6, 7, 8].map(
      (s) => Object.values(generateIsland(s, 5)).filter((c) => distance({ q: 0, r: 0 }, c) === 5 && c.terrain === 'water').length,
    );
    expect(edgeWater.some((n) => n > 0)).toBe(true);
  });
});
