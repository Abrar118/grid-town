import * as THREE from 'three';
import { clamp, smoothstep } from './hex';

const BOATS = 4;
const GULLS = 7;
const SEA_Y = -0.25;

/** Same swell as the sea vertex shader (water.ts), so hulls ride the waves. */
const swell = (x: number, z: number, t: number): number =>
  (Math.sin(x * 0.35 + t * 0.9) * 0.5 + Math.sin(z * 0.45 - t * 0.7) * 0.5) * 0.05 + Math.sin((x + z) * 0.8 + t * 1.3) * 0.015;

function tri(points: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  return g;
}

/** Little sailboats circling the islands with a foam wake, and a loose flock of gulls overhead. Purely decorative. */
export class SeaLife {
  readonly group = new THREE.Group();
  private readonly boats: { g: THREE.Group; ang: number; lane: number; speed: number }[] = [];
  private readonly gulls: { g: THREE.Group; l: THREE.Mesh; r: THREE.Mesh; phase: number; rad: number; y: number }[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private reach = 9;

  constructor() {
    const own = <T extends { dispose(): void }>(x: T): T => {
      this.owned.push(x);
      return x;
    };
    // boat, bow towards +x
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-0.5, -0.17).lineTo(0.15, -0.2).quadraticCurveTo(0.5, -0.12, 0.68, 0).quadraticCurveTo(0.5, 0.12, 0.15, 0.2).lineTo(-0.5, 0.17);
    const hull = own(new THREE.ExtrudeGeometry(hullShape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 }));
    hull.rotateX(-Math.PI / 2);
    const mast = own(new THREE.CylinderGeometry(0.018, 0.024, 1.15, 6).translate(0.08, 0.72, 0));
    const main = own(tri([0.04, 1.24, 0, 0.04, 0.32, 0, -0.52, 0.34, 0.09]));
    const jib = own(tri([0.12, 1.12, 0, 0.6, 0.27, 0, 0.12, 0.32, 0.07]));
    const wake = own(tri([-0.3, 0.02, 0.1, -0.3, 0.02, -0.1, -2.3, 0.02, 0.42, -0.3, 0.02, -0.1, -2.3, 0.02, -0.42, -2.3, 0.02, 0.42]));
    wake.setAttribute('color', new THREE.Float32BufferAttribute([1, 0.5, 1, 0.5, 1, 0, 1, 0.5, 1, 0, 1, 0].flatMap((v, i) => (i % 2 ? [v * 0.7] : [1, 1, 1])), 4));
    const wood = own(new THREE.MeshLambertMaterial({ color: 0x9a5f36, flatShading: true }));
    const wakeMat = own(new THREE.MeshBasicMaterial({ color: 0xe8fbff, vertexColors: true, transparent: true, depthWrite: false }));
    const sails = [0xfff6e2, 0xf2b8a0, 0xbfe3e0, 0xf6dc8e].map((c) =>
      own(new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, flatShading: true })),
    );
    for (let i = 0; i < BOATS; i++) {
      const g = new THREE.Group();
      const parts = [new THREE.Mesh(hull, wood), new THREE.Mesh(mast, wood), new THREE.Mesh(main, sails[i % sails.length]), new THREE.Mesh(jib, sails[0])];
      for (const m of parts) m.castShadow = true;
      const w = new THREE.Mesh(wake, wakeMat);
      w.renderOrder = 1;
      g.add(...parts, w);
      this.boats.push({ g, ang: (i / BOATS) * Math.PI * 2 + 0.6, lane: 2.6 + (i % 3) * 1.5, speed: 0.34 + (i % 2) * 0.12 });
      this.group.add(g);
    }
    // gull: a slim body and two flapping wings, flying towards +x
    const body = own(new THREE.ConeGeometry(0.05, 0.34, 6).rotateZ(-Math.PI / 2));
    const wing = own(tri([0.09, 0, 0, -0.07, 0, 0, -0.08, 0.02, 0.42]));
    const wingR = own(tri([0.09, 0, 0, -0.08, 0.02, -0.42, -0.07, 0, 0]));
    const white = own(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x39424c, side: THREE.DoubleSide, flatShading: true }));
    for (let i = 0; i < GULLS; i++) {
      const g = new THREE.Group();
      const l = new THREE.Mesh(wing, white);
      const r = new THREE.Mesh(wingR, white);
      l.castShadow = r.castShadow = true;
      g.add(new THREE.Mesh(body, white), l, r);
      this.gulls.push({ g, l, r, phase: i * 0.19 + (i % 3) * 0.05, rad: 0.72 + (i % 4) * 0.09, y: 3.6 + (i % 3) * 0.45 });
      this.group.add(g);
    }
  }

  /** Distance from the map centre to the farthest land; everything sails outside it. */
  setReach(reach: number): void {
    this.reach = reach;
  }

  setEnabled(on: boolean): void {
    this.group.visible = on;
  }

  update(dt: number, t: number, night: number, rain: number): void {
    if (!this.group.visible) return;
    for (const b of this.boats) {
      const R = this.reach + b.lane;
      b.ang += (dt * b.speed) / R;
      const x = Math.cos(b.ang) * R;
      const z = Math.sin(b.ang) * R;
      b.g.position.set(x, SEA_Y + swell(x, z, t) - 0.02, z);
      b.g.rotation.set(Math.sin(t * 1.1 + b.lane) * 0.05, -b.ang - Math.PI / 2, Math.sin(t * 0.9 + b.ang) * 0.04);
    }
    // gulls roost at night and in heavy rain: they climb out of view and fade by scale
    const awake = 1 - smoothstep(0.25, 0.7, Math.max(night, clamp(rain)));
    for (const [i, u] of this.gulls.entries()) {
      u.g.visible = awake > 0.02;
      if (!u.g.visible) continue;
      const a = t * 0.13 + u.phase;
      const R = this.reach * u.rad;
      u.g.position.set(Math.cos(a) * R, u.y + Math.sin(t * 0.7 + i) * 0.25, Math.sin(a) * R);
      u.g.rotation.set(-0.25, -a - Math.PI / 2, 0);
      u.g.scale.setScalar(awake * 0.8);
      // flap in bursts, glide in between
      const flap = Math.sin(t * 8 + i * 1.7) * (0.15 + 0.45 * smoothstep(-0.2, 0.5, Math.sin(t * 0.6 + i * 2.1)));
      u.l.rotation.x = -0.12 - flap;
      u.r.rotation.x = 0.12 + flap;
    }
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
  }
}
