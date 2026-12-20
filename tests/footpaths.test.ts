import { describe, expect, it } from 'vitest';
import { Footpaths, WEAR_DECAY, WEAR_PER_PASS, type PathCell } from '../src/render/footpaths';
import { hexToWorld, keyOf } from '../src/render/hex';
import { MAX_WALKERS, Walkers } from '../src/render/walkers';
import { makeMats } from '../src/render/materials';

/** Row of cells q = 0..5 along r = 0; `bad` marks cells not walkable, `homes` carry a building. */
function row(bad: number[] = [], homes: number[] = []): (key: string) => PathCell | undefined {
  return (key) => {
    const [q, r] = key.split(',').map(Number);
    if (r !== 0 || q < 0 || q > 5) return undefined;
    const { x, z } = hexToWorld(q, r);
    return { x, y: 0.5, z, walkable: !bad.includes(q), building: homes.includes(q) };
  };
}
const k = (q: number): string => keyOf(q, 0);

describe('footpaths', () => {
  it('wear grows with traffic, regardless of direction', () => {
    const f = new Footpaths();
    f.setTerrain(row());
    expect(f.wearOf(k(0), k(1))).toBe(0);
    f.addTraversal(k(0), k(1));
    f.addTraversal(k(1), k(0));
    expect(f.wearOf(k(0), k(1))).toBeCloseTo(2 * WEAR_PER_PASS, 5);
    f.update(1);
    expect(f.strips).toBe(1);
  });

  it('saturates at 1', () => {
    const f = new Footpaths();
    f.setTerrain(row());
    for (let i = 0; i < 100; i++) f.addTraversal(k(2), k(3));
    expect(f.wearOf(k(2), k(3))).toBe(1);
  });

  it('decays slowly when unused and disappears', () => {
    const f = new Footpaths();
    f.setTerrain(row());
    for (let i = 0; i < 100; i++) f.addTraversal(k(0), k(1));
    f.update(60);
    expect(f.wearOf(k(0), k(1))).toBeCloseTo(1 - 60 * WEAR_DECAY, 5);
    expect(f.strips).toBe(1);
    f.update(1 / WEAR_DECAY);
    expect(f.wearOf(k(0), k(1))).toBe(0);
    expect(f.strips).toBe(0);
  });

  it('clear resets everything', () => {
    const f = new Footpaths();
    f.setTerrain(row());
    f.addTraversal(k(0), k(1), 5);
    f.update(1);
    f.clear();
    expect(f.wearOf(k(0), k(1))).toBe(0);
    expect(f.strips).toBe(0);
  });

  it('draws nothing for edges that touch non-walkable cells or unknown cells', () => {
    const f = new Footpaths();
    f.setTerrain(row([2]));
    f.addTraversal(k(1), k(2), 5);
    f.addTraversal(k(2), k(3), 5);
    f.addTraversal(k(5), keyOf(6, 0), 5);
    f.update(1);
    expect(f.strips).toBe(0);
    f.addTraversal(k(3), k(4), 5);
    f.update(1);
    expect(f.strips).toBe(1);
  });

  it('draws the short gap between two neighbouring buildings', () => {
    const f = new Footpaths();
    f.setTerrain(row([], [1, 2]));
    f.addTraversal(k(1), k(2), 5);
    f.addTraversal(k(2), k(3), 5);
    f.update(1);
    expect(f.strips).toBe(2); // neighbouring buildings are a common route: the gap between their plazas still shows a path
  });
});

describe('walker traffic hook', () => {
  it('reports each edge once per pass, in both directions', () => {
    const mats = makeMats();
    const w = new Walkers(mats);
    const cells = [0, 1, 2, 3].map(k);
    const geo = (key: string) => {
      const q = Number(key.split(',')[0]);
      const { x, z } = hexToWorld(q, 0);
      return { x, y: 0.5, z, building: q === 0 || q === 3 };
    };
    w.rebuild([{ id: 'a#0', home: cells[0], dest: cells[3], cells }], geo, 1, 0);
    const seen: string[] = [];
    w.onTraverse = (a, b) => seen.push(`${a}>${b}`);
    for (let t = 0; t < 120; t += 0.1) w.update(0.1, t, 0);
    expect(seen.length).toBeGreaterThanOrEqual(6);
    expect(seen.slice(0, 6)).toEqual([`${k(0)}>${k(1)}`, `${k(1)}>${k(2)}`, `${k(2)}>${k(3)}`, `${k(3)}>${k(2)}`, `${k(2)}>${k(1)}`, `${k(1)}>${k(0)}`]);
    expect(MAX_WALKERS).toBeGreaterThan(0);
    w.dispose();
    mats.dispose();
  });
});
