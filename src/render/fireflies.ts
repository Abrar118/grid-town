import * as THREE from 'three';
import { hash } from './hex';
import type { Mats } from './materials';

const MAX_FLIES = 40;

interface Fly {
  x: number;
  y: number;
  z: number;
  r: number;
  a: number;
  w: number;
  ph: number;
  bob: number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** A few glowing specks drifting over gardens and groves at night (one InstancedMesh). */
export class Fireflies {
  readonly mesh: THREE.InstancedMesh;
  private readonly geo = new THREE.IcosahedronGeometry(0.03, 0);
  private flies: Fly[] = [];

  constructor(mats: Mats) {
    this.mesh = new THREE.InstancedMesh(this.geo, mats.firefly, MAX_FLIES);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
  }

  /** Spread flies over the given spots (garden tile tops). */
  setSources(spots: { x: number; y: number; z: number; weight: number }[], seed: number): void {
    const flies: Fly[] = [];
    for (const s of spots) {
      const n = 2 + s.weight;
      for (let i = 0; i < n && flies.length < MAX_FLIES; i++) {
        const k = Math.round(s.x * 100) + i * 13;
        flies.push({
          x: s.x,
          y: s.y,
          z: s.z,
          r: 0.25 + hash(seed, k, 1) * 0.45,
          a: hash(seed, k, 2) * 6.28,
          w: (0.25 + hash(seed, k, 3) * 0.35) * (hash(seed, k, 4) < 0.5 ? -1 : 1),
          ph: hash(seed, k, 5) * 6.28,
          bob: 0.18 + hash(seed, k, 6) * 0.3,
        });
      }
    }
    this.flies = flies;
    this.mesh.count = flies.length;
  }

  /** amount 0..1 (night strength after weather); hidden when ~0. */
  update(time: number, amount: number): void {
    const n = this.flies.length;
    this.mesh.visible = n > 0 && amount > 0.02;
    if (!this.mesh.visible) return;
    for (let i = 0; i < n; i++) {
      const f = this.flies[i];
      const a = f.a + time * f.w;
      _p.set(f.x + Math.cos(a) * f.r + Math.sin(time * 0.9 + f.ph) * 0.06, f.y + 0.22 + f.bob * (0.5 + 0.5 * Math.sin(time * 0.7 + f.ph)), f.z + Math.sin(a * 1.3) * f.r);
      const blink = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(time * 2.4 + f.ph * 3), 2);
      _s.setScalar(Math.max(0.0001, amount * blink));
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mesh.dispose();
  }
}
