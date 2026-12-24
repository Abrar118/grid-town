import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { BuildingKind, Level } from '../src/core/types';
import { createBuilding } from '../src/render/buildings';
import type { MeshDetail } from '../src/render/graphics';
import { makeMats } from '../src/render/materials';
import { EXTRA } from '../tools/models/layout-extra';

const EXTRA_KINDS = Object.keys(EXTRA);

const TWO_LEVEL = ['fishinghut', 'shrine', 'granary', 'pasture', 'smithy', 'inn', 'chapel', 'factory', 'tenement'];

const tris = (meshes: THREE.Mesh[]): number => meshes.reduce((s, m) => s + (m.geometry.index?.count ?? m.geometry.attributes.position?.count ?? 0) / 3, 0);

describe('expansion buildings', () => {
  const mats = makeMats();
  const puffGeom = new THREE.IcosahedronGeometry(0.06, 1);
  it('covers all 20 kinds', () => expect(EXTRA_KINDS.length).toBe(20));

  for (const id of EXTRA_KINDS)
    for (const level of (TWO_LEVEL.includes(id) ? [1, 2] : [1]) as Level[])
      for (const detail of ['low', 'high'] as MeshDetail[])
        it(`builds ${id} L${level} (${detail})`, () => {
          const m = createBuilding(id as BuildingKind, level, { mats, puffGeom, detail });
          expect(m.meshes.length).toBeGreaterThan(0);
          const n = tris(m.meshes);
          expect(n).toBeGreaterThan(40);
          // the Blender models have one level of detail; the heaviest (tenement L2) is about 14.5k
          expect(n).toBeLessThan(16000);
          m.group.updateMatrixWorld(true);
          const box = new THREE.Box3();
          for (const mesh of m.meshes) box.union(new THREE.Box3().setFromObject(mesh));
          expect(box.max.y).toBeLessThan(1.8);
          expect(Math.max(Math.abs(box.min.x), box.max.x, Math.abs(box.min.z), box.max.z)).toBeLessThan(0.75);
          expect(box.min.y).toBeGreaterThanOrEqual(-0.02);
          m.tick?.(1.3);
          m.dispose();
        });

  it('level 2 is not smaller than level 1 for upgradeable kinds', () => {
    for (const id of TWO_LEVEL) {
      const a = createBuilding(id as BuildingKind, 1, { mats, puffGeom });
      const c = createBuilding(id as BuildingKind, 2, { mats, puffGeom });
      expect(tris(c.meshes), id).toBeGreaterThan(tris(a.meshes) * 0.9);
      a.dispose();
      c.dispose();
    }
  });

  it('logs triangle counts', () => {
    const out: string[] = [];
    for (const id of EXTRA_KINDS)
      for (const level of (TWO_LEVEL.includes(id) ? [1, 2] : [1]) as Level[]) {
        const m = createBuilding(id as BuildingKind, level, { mats, puffGeom });
        out.push(`${id}${level}=${tris(m.meshes)}`);
        m.dispose();
      }
    console.log(out.join(' '));
  });
});
