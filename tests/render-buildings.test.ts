import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { BuildingKind, Level } from '../src/core/types';
import { createBuilding } from '../src/render/buildings';
import { makeMats } from '../src/render/materials';

const KINDS: [BuildingKind, Level[]][] = [
  ['cottage', [1, 2, 3]],
  ['garden', [1, 2, 3]],
  ['market', [1, 2, 3]],
  ['farm', [1, 2, 3]],
  ['workshop', [1, 2, 3]],
  ['teahouse', [1]],
  ['school', [1]],
  ['lighthouse', [1]],
];

describe('buildings', () => {
  const ctx = { mats: makeMats(), puffGeom: new THREE.IcosahedronGeometry(0.06, 1) };
  for (const [kind, levels] of KINDS)
    for (const level of levels)
      it(`builds ${kind} L${level}`, () => {
        const m = createBuilding(kind, level, ctx);
        expect(m.meshes.length).toBeGreaterThan(0);
        for (const mesh of m.meshes) expect(mesh.geometry.attributes.position.count).toBeGreaterThan(0);
        const box = new THREE.Box3();
        for (const mesh of m.meshes) box.union(new THREE.Box3().setFromObject(mesh));
        expect(box.max.y).toBeLessThan(1.8);
        expect(Math.max(Math.abs(box.min.x), box.max.x, Math.abs(box.min.z), box.max.z)).toBeLessThan(0.75);
        m.tick?.(1.3);
        m.dispose();
      });
});
