import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Cell, Hex } from '../src/core/types';
import { BattleScene, battlePlan } from '../src/render/battle';
import { Fleet, alongPath, boatPath, hexAt, loopAt, makeWarship } from '../src/render/fleet';
import { Flags } from '../src/render/flags';
import { hexToWorld, keyOf } from '../src/render/hex';
import { makeMats } from '../src/render/materials';
import type { BattleView, BoatView } from '../src/render/people-types';

/** Round islands of the given radius. */
function islands(...list: [Hex, number][]): Record<string, Cell> {
  const cells: Record<string, Cell> = {};
  for (const [c, radius] of list) {
    for (let q = -radius; q <= radius; q++) {
      for (let r = -radius; r <= radius; r++) {
        if (Math.abs(q + r) > radius) continue;
        cells[keyOf(c.q + q, c.r + r)] = { q: c.q + q, r: c.r + r, terrain: 'grass', variety: 0 } as Cell;
      }
    }
  }
  return cells;
}

// home west, rival far to the east (beyond the arcade search radius), a third island in the way
const cells = islands([{ q: -12, r: 0 }, 2], [{ q: 12, r: 0 }, 2], [{ q: 0, r: 0 }, 3], [{ q: 0, r: -8 }, 2]);
const home = { q: -10, r: 0 };
const rival = { q: 10, r: 0 };

const onLand = (x: number, z: number): boolean => {
  const h = hexAt(x, z);
  return cells[keyOf(h.q, h.r)] !== undefined;
};

describe('boat paths', () => {
  it('finds the hex under a point', () => {
    for (const [q, r] of [[0, 0], [5, -3], [-7, 9]]) {
      const w = hexToWorld(q, r);
      for (const [dx, dz] of [[0, 0], [0.8, 0], [-0.4, 0.7], [0, -0.95]]) expect(hexAt(w.x + dx, w.z + dz)).toEqual({ q, r });
    }
  });

  it('never cross land and end just off the two shores', () => {
    for (const kind of ['trader', 'warship'] as const) {
      // an inland hex works too: the boat leaves from the nearest shore
      for (const from of [home, { q: -12, r: 0 }, { q: -12, r: 2 }]) {
        const path = boatPath(cells, from, rival, kind)!;
        const p = { x: 0, z: 0 };
        for (let d = 0; d <= path.len; d += 0.05) {
          alongPath(path, d, p);
          expect(onLand(p.x, p.z)).toBe(false);
        }
        const end = hexToWorld(rival.q, rival.r);
        alongPath(path, path.len, p);
        expect(Math.hypot(p.x - end.x, p.z - end.z)).toBeLessThan(2);
      }
    }
  });

  it('gives no path out of closed water', () => {
    const lake = islands([{ q: 0, r: 0 }, 3]);
    delete lake[keyOf(0, 0)];
    expect(boatPath(lake, { q: 1, r: 0 }, { q: 30, r: 0 }, 'trader')).toBeNull();
  });

  it('loops out and home with a stop at each end', () => {
    expect(loopAt(11.5, 0)).toEqual({ d: 0, dir: 1, moving: true });
    expect(loopAt(11.5, 10.5)).toEqual({ d: 11.5, dir: -1, moving: false });
    expect(loopAt(11.5, 12.2).d).toBeCloseTo(10.35);
    expect(loopAt(11.5, 21.5)).toEqual({ d: 0, dir: 1, moving: false });
  });
});

describe('fleet', () => {
  const mats = makeMats();
  beforeAll(() => {
    // four draw calls and under 900 triangles a warship
    const parts = makeWarship(mats, 0xff0000).object.children as THREE.Mesh[];
    expect(parts.length).toBe(4);
    const tris = parts.reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
    expect(tris).toBeLessThan(900);
  });

  it('leaves loop boats where they are when another joins the route', () => {
    const f = new Fleet(mats);
    const trader = (id: string): BoatView => ({ id, kind: 'trader', color: 1, from: home, to: rival, at: 'loop' });
    f.setBoats([], cells);
    expect(f.group.visible).toBe(false);
    f.setBoats([ship(0.5)], cells);
    const before = new THREE.Vector3();
    expect(f.positionOf('w', before)).toBe(true);
    expect(before.length()).toBeGreaterThan(1);
    f.reset();
    // trader models are not loaded in tests; a warship can loop too
    const loop = (id: string): BoatView => ({ ...trader(id), kind: 'warship' });
    f.setBoats([loop('a')], cells);
    f.update(1 / 30, 3);
    f.setBoats([loop('a'), loop('b')], cells);
    f.update(0, 3);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    f.positionOf('a', a);
    f.positionOf('b', b);
    expect(a.distanceTo(b)).toBeGreaterThan(1.5);
    f.setBoats([loop('b')], cells);
    f.update(0, 3);
    const after = new THREE.Vector3();
    f.positionOf('b', after);
    expect(after.distanceTo(b)).toBeLessThan(0.01);
    f.dispose();
  });

  const ship = (at: number, id = 'w'): BoatView => ({ id, kind: 'warship', color: 0xb8402f, from: home, to: rival, at });
  const run = (f: Fleet, seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 30) f.update(1 / 30, t);
  };
  const where = (f: Fleet, id = 'w'): THREE.Vector3 => {
    const v = new THREE.Vector3();
    expect(f.positionOf(id, v)).toBe(true);
    return v;
  };

  it('glides to a new `at` and keeps its place', () => {
    const f = new Fleet(mats);
    f.setBoats([ship(0)], cells);
    run(f, 1);
    const start = where(f);
    f.setBoats([ship(1)], cells);
    run(f, 0.5);
    const mid = where(f);
    run(f, 1.5);
    const end = where(f);
    expect(start.distanceTo(end)).toBeGreaterThan(20);
    expect(mid.distanceTo(start)).toBeGreaterThan(2);
    expect(mid.distanceTo(end)).toBeGreaterThan(2);
    f.setBoats([ship(1), ship(1, 'w2')], cells);
    run(f, 1);
    // the second ship of a convoy does not sit on the first
    expect(where(f).distanceTo(where(f, 'w2'))).toBeGreaterThan(1.2);
    f.setBoats([], cells);
    expect(f.positionOf('w', new THREE.Vector3())).toBe(false);
    run(f, 1);
    expect(f.group.visible).toBe(false);
    f.dispose();
  });

  it('plants a second flag for the overlord', () => {
    const flags = new Flags(mats, (k) => (cells[k] ? { x: 0, y: 0.2, z: 0 } : undefined));
    flags.set([{ at: home, color: 1, over: 2 }, { at: rival, color: 3 }, { at: { q: 40, r: 0 }, color: 4 }]);
    const [poles, knobs, cloths] = flags.group.children as THREE.InstancedMesh[];
    expect([poles.count, knobs.count, cloths.count]).toEqual([2, 2, 3]);
    flags.dispose();
  });
});

describe('battle', () => {
  const battle: BattleView = {
    at: rival,
    from: home,
    attackerColor: 0xb8402f,
    defenderColor: 0x2c9a94,
    attackers: 30,
    defenders: 9,
    rounds: [{ attackersLost: 10, defendersLost: 3 }, { attackersLost: 19, defendersLost: 2 }],
    won: false,
  };

  it('shows at most 12 a side, scales the losses and leaves survivors standing', () => {
    const p = battlePlan(battle);
    expect(p.shown).toEqual([12, 9]);
    // 29 of 30 lost would round to all 12: one stays
    expect(p.deaths[0].filter((r) => r === 0).length).toBe(4);
    expect(p.deaths[0].filter((r) => r === -1).length).toBe(1);
    expect(p.deaths[1].filter((r) => r >= 0).length).toBe(5);
    expect(battlePlan(battle)).toEqual(p);
  });

  it('lasts 5 to 8 seconds however many rounds', () => {
    for (let n = 0; n <= 12; n++) {
      const len = battlePlan({ ...battle, rounds: Array.from({ length: n }, () => ({ attackersLost: 1, defendersLost: 1 })) }).length;
      expect(len).toBeGreaterThanOrEqual(5);
      expect(len).toBeLessThanOrEqual(8);
    }
  });

  it('plays the same way twice, reports hits and then hides', () => {
    const topOf = (k: string): { x: number; y: number; z: number } | undefined => {
      const c = cells[k];
      return c ? { ...hexToWorld(c.q, c.r), y: 0.2 } : undefined;
    };
    const record = (): { hits: string[]; frame: number[]; len: number } => {
      const scene = new BattleScene(makeMats(), topOf);
      const hits: string[] = [];
      scene.onHit = (x, y, z, kind) => hits.push(`${kind} ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)}`);
      const len = scene.play(battle, 10);
      let frame: number[] = [];
      for (let t = 10; t < 10 + len + 0.1; t += 1 / 30) {
        scene.update(1 / 30, t);
        if (frame.length === 0 && t > 13.5) frame = [...(scene.group.children[0] as THREE.InstancedMesh).instanceMatrix.array];
      }
      expect(scene.playing).toBe(false);
      expect(scene.group.visible).toBe(false);
      scene.dispose();
      return { hits, frame, len };
    };
    const a = record();
    expect(a).toEqual(record());
    expect(a.hits.map((h) => h.split(' ')[0])).toEqual(['land', 'clash', 'clash', 'cheer']);
  });
});
