import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { BuildingKind, Terrain } from '../src/core/types';
import { SEASONS } from '../src/render/seasons';
import { computeLook, makeLook, todAt } from '../src/render/daynight';
import { DIRS, hexToWorld, keyOf } from '../src/render/hex';
import { makeMats } from '../src/render/materials';
import { MAX_WALKERS, Walkers, bfsTree, planWalkers, type PlanCell } from '../src/render/walkers';

interface Spec {
  terrain: Terrain;
  locked?: boolean;
  kind?: BuildingKind;
  level?: number;
}

/** Hex disc of radius R; `pick` decides each cell. */
function makeMap(R: number, pick: (q: number, r: number) => Spec): { cells: PlanCell[]; terrain: Map<string, Spec> } {
  const cells: PlanCell[] = [];
  const terrain = new Map<string, Spec>();
  for (let q = -R; q <= R; q++)
    for (let r = Math.max(-R, -q - R); r <= Math.min(R, -q + R); r++) {
      const s = pick(q, r);
      terrain.set(keyOf(q, r), s);
      cells.push({ q, r, walkable: !s.locked && (s.terrain === 'grass' || s.terrain === 'sand'), kind: s.kind, level: s.level });
    }
  return { cells, terrain };
}

describe('walker planning', () => {
  it('paths never cross locked, forest, mountain or water cells and move hex to hex', () => {
    const { cells, terrain } = makeMap(6, (q, r) => {
      const h = (q * 7 + r * 13 + 100) % 11;
      if (q === 0 && r === 0) return { terrain: 'grass', kind: 'market', level: 1 };
      if (h === 0) return { terrain: 'forest' };
      if (h === 1) return { terrain: 'mountain' };
      if (h === 2) return { terrain: 'water' };
      if (h === 3) return { terrain: 'grass', locked: true };
      if (h === 4) return { terrain: 'grass', kind: 'cottage', level: 3 };
      if (h === 5) return { terrain: 'sand', kind: 'garden', level: 1 };
      return { terrain: h % 2 ? 'grass' : 'sand' };
    });
    const plans = planWalkers(cells, 42);
    expect(plans.length).toBeGreaterThan(0);
    for (const p of plans) {
      expect(p.cells[0]).toBe(p.home);
      expect(p.cells[p.cells.length - 1]).toBe(p.dest);
      for (const k of p.cells) {
        const s = terrain.get(k)!;
        expect(s.locked).toBeFalsy();
        expect(['grass', 'sand']).toContain(s.terrain);
      }
      for (let i = 1; i < p.cells.length; i++) {
        const [aq, ar] = p.cells[i - 1].split(',').map(Number);
        const [bq, br] = p.cells[i].split(',').map(Number);
        expect(DIRS.some(([dq, dr]) => aq + dq === bq && ar + dr === br)).toBe(true);
      }
    }
  });

  it('one walker per cottage level plus one, at most 40, none for unreachable homes', () => {
    const { cells } = makeMap(4, (q, r) => {
      if (q === 0 && r === 0) return { terrain: 'grass', kind: 'cottage', level: 3 };
      if (q === 1 && r === 0) return { terrain: 'grass', kind: 'cottage', level: 2 };
      if (q === -1 && r === 0) return { terrain: 'grass', kind: 'market', level: 1 };
      return { terrain: 'grass' };
    });
    const plans = planWalkers(cells, 1);
    expect(plans.filter((p) => p.home === '0,0')).toHaveLength(4);
    expect(plans.filter((p) => p.home === '1,0')).toHaveLength(3);

    const many = makeMap(5, (q, r) => ({ terrain: 'grass', kind: (q + r) % 2 ? 'cottage' : 'garden', level: 3 }));
    expect(planWalkers(many.cells, 1).length).toBeLessThanOrEqual(MAX_WALKERS);

    const walled = makeMap(3, (q, r) => {
      if (q === 0 && r === 0) return { terrain: 'grass', kind: 'cottage', level: 1 };
      if (q === 2 && r === 0) return { terrain: 'grass', kind: 'market', level: 1 };
      return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) === 1 ? { terrain: 'water' } : { terrain: 'grass' };
    });
    expect(planWalkers(walled.cells, 1)).toHaveLength(0);
  });

  it('keeps previous destinations when they stay valid', () => {
    const { cells } = makeMap(4, (q, r) => {
      if (q === 0 && r === 0) return { terrain: 'grass', kind: 'cottage', level: 1 };
      if (q === 2 && r === 0) return { terrain: 'grass', kind: 'market', level: 1 };
      if (q === -2 && r === 1) return { terrain: 'grass', kind: 'garden', level: 1 };
      return { terrain: 'grass' };
    });
    const a = planWalkers(cells, 3);
    const prev = new Map(a.map((p) => [p.id, p.dest]));
    const other = a[0].dest === '2,0' ? '-2,1' : '2,0';
    const b = planWalkers(cells, 3, new Map([[a[0].id, other]]));
    expect(b[0].dest).toBe(other);
    expect(planWalkers(cells, 3, prev)[0].dest).toBe(a[0].dest);
  });

  it('bfs does not start from a blocked cell', () => {
    const byKey = new Map<string, PlanCell>([['0,0', { q: 0, r: 0, walkable: false }]]);
    expect(bfsTree(byKey, '0,0').order).toHaveLength(0);
  });
});

describe('walker motion', () => {
  it('stays on the planned corridor and animates without errors', () => {
    const { cells } = makeMap(3, (q, r) => {
      if (q === 0 && r === 0) return { terrain: 'grass', kind: 'cottage', level: 1 };
      if (q === 2 && r === 0) return { terrain: 'grass', kind: 'market', level: 1 };
      return { terrain: 'grass' };
    });
    const plans = planWalkers(cells, 5);
    const w = new Walkers(makeMats());
    const geo = (k: string): { x: number; y: number; z: number; building: boolean } => {
      const [q, r] = k.split(',').map(Number);
      const { x, z } = hexToWorld(q, r);
      return { x, y: 0.4, z, building: k === '0,0' || k === '2,0' };
    };
    w.rebuild(plans, geo, 5, 0);
    expect(w.count).toBe(2);
    for (let i = 0; i < 2000; i++) w.update(1 / 60, i / 60, i > 1000 ? 1 : 0);
    w.update(0, 33, 0);
    w.clear();
    expect(w.count).toBe(0);
    w.dispose();
  });

  it('walks straight over empty hexes, skirts buildings, and turns around without jumping', () => {
    const w = new Walkers(makeMats());
    const plan = [{ id: '0,0#0', home: '0,0', dest: '3,0', cells: ['0,0', '1,0', '2,0', '3,0'] }];
    const geo = (k: string): { x: number; y: number; z: number; building: boolean } => {
      const [q, r] = k.split(',').map(Number);
      const { x, z } = hexToWorld(q, r);
      return { x, y: 0.4, z, building: k === '0,0' || k === '2,0' || k === '3,0' };
    };
    w.rebuild(plan, geo, 7, 0);
    const body = w.group.children[0] as THREE.InstancedMesh;
    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const { x: x1 } = hexToWorld(1, 0);
    const { x: x2, z: z2 } = hexToWorld(2, 0);

    let maxEmptyZ = 0;
    let minBldgDist = Infinity;
    let maxJump = 0;
    let sawEmpty = false;
    let sawBldg = false;
    let prev: { x: number; z: number } | null = null;
    let maxX = -Infinity;
    let returnedAfterPeak = false;

    for (let i = 0; i < 2400; i++) {
      w.update(1 / 60, i / 60, 0);
      body.getMatrixAt(0, mat);
      mat.decompose(pos, quat, scl);
      if (scl.x < 0.01) {
        prev = null;
        continue;
      }
      if (prev) maxJump = Math.max(maxJump, Math.hypot(pos.x - prev.x, pos.z - prev.z));
      prev = { x: pos.x, z: pos.z };
      if (pos.x > maxX) maxX = pos.x;
      if (maxX > x2 + 0.5 && pos.x < x1) returnedAfterPeak = true;
      if (Math.abs(pos.x - x1) < 0.35) {
        sawEmpty = true;
        maxEmptyZ = Math.max(maxEmptyZ, Math.abs(pos.z));
      }
      if (Math.abs(pos.x - x2) < 0.35) {
        sawBldg = true;
        minBldgDist = Math.min(minBldgDist, Math.hypot(pos.x - x2, pos.z - z2));
      }
    }

    expect(sawEmpty).toBe(true);
    expect(sawBldg).toBe(true);
    expect(returnedAfterPeak).toBe(true);
    expect(maxEmptyZ).toBeLessThan(0.25);
    expect(minBldgDist).toBeGreaterThanOrEqual(0.48);
    expect(maxJump).toBeLessThan(0.05);
    w.dispose();
  });
});

describe('day / night look', () => {
  it('full day equals the season palette, night is dimmer and bluer, monsoon darker', () => {
    const d = makeLook();
    const n = makeLook();
    for (const id of ['spring', 'summer', 'monsoon', 'winter'] as const) {
      const p = SEASONS[id];
      computeLook(d, p, 0.5);
      expect(d.night).toBeCloseTo(0, 2);
      expect(d.exposure).toBeCloseTo(p.exposure, 2);
      expect(d.lightIntensity).toBeCloseTo(p.sunIntensity, 1);
      expect(d.fog.getHex()).toBe(p.fog.getHex());
      computeLook(n, p, 0);
      expect(n.night).toBeCloseTo(1, 2);
      expect(n.moon).toBe(true);
      expect(n.exposure / p.exposure).toBeLessThan(0.7);
      expect(n.exposure / p.exposure).toBeGreaterThan(0.5);
      expect(n.hemiIntensity).toBeGreaterThan(p.hemiIntensity * 0.75);
      expect(n.fog.b).toBeGreaterThan(n.fog.r);
    }
    const rain = makeLook();
    const clear = makeLook();
    computeLook(rain, SEASONS.monsoon, 0);
    computeLook(clear, SEASONS.spring, 0);
    expect(rain.exposure / SEASONS.monsoon.exposure).toBeLessThan(clear.exposure / SEASONS.spring.exposure);
  });

  it('sun and moon sit on opposite sides, dawn is pinker than dusk is golden, start is mid-morning', () => {
    const sun = makeLook();
    const moon = makeLook();
    computeLook(sun, SEASONS.spring, 0.4);
    computeLook(moon, SEASONS.spring, 0.9);
    expect(sun.moon).toBe(false);
    expect(moon.moon).toBe(true);
    expect(sun.lightPos.z).toBeGreaterThan(0);
    expect(moon.lightPos.z).toBeLessThan(0);
    const dawn = makeLook();
    const dusk = makeLook();
    computeLook(dawn, SEASONS.spring, 0.26);
    computeLook(dusk, SEASONS.spring, 0.74);
    expect(dawn.lightColor.b).toBeGreaterThan(dusk.lightColor.b);
    expect(todAt(0)).toBeGreaterThan(0.3);
    expect(todAt(0)).toBeLessThan(0.5);
    expect(todAt(240 * 3)).toBeCloseTo(todAt(0), 5);
  });
});
