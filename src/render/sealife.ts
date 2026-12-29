import * as THREE from 'three';
import { materialFor, model } from './models';
import { clamp, smoothstep } from './hex';

const BOATS = 4;
const GULLS = 7;
const SEA_Y = -0.25;
const SAIL_COLORS = [0xfff6e2, 0xf2b8a0, 0xbfe3e0, 0xf6dc8e];

/** Same swell as the sea vertex shader (water.ts), so hulls ride the waves. */
const swell = (x: number, z: number, t: number): number =>
  (Math.sin(x * 0.35 + t * 0.9) * 0.5 + Math.sin(z * 0.45 - t * 0.7) * 0.5) * 0.05 + Math.sin((x + z) * 0.8 + t * 1.3) * 0.015;

function tri(points: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  return g;
}

const _m = new THREE.Matrix4();
const _mw = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/** Little sailboats circling the islands with a foam wake, and a loose flock of gulls overhead. Purely decorative. */
export class SeaLife {
  readonly group = new THREE.Group();
  private readonly boats: { ang: number; lane: number; speed: number }[] = [];
  private readonly gulls: { phase: number; rad: number; y: number }[] = [];
  private readonly boatHull: THREE.InstancedMesh;
  private readonly boatMain: THREE.InstancedMesh;
  private readonly boatJib: THREE.InstancedMesh;
  private readonly boatWake: THREE.InstancedMesh;
  private readonly gullBody: THREE.InstancedMesh;
  private readonly gullL: THREE.InstancedMesh;
  private readonly gullR: THREE.InstancedMesh;
  private readonly owned: { dispose(): void }[] = [];
  private reach = 9;

  constructor() {
    const own = <T extends { dispose(): void }>(x: T): T => {
      this.owned.push(x);
      return x;
    };
    const makeInst = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, castShadow: boolean, renderOrder = 0): THREE.InstancedMesh => {
      const m = own(new THREE.InstancedMesh(geo, mat, n));
      m.castShadow = castShadow;
      m.frustumCulled = false;
      m.renderOrder = renderOrder;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
      return m;
    };

    // boat model (bow towards +x) with cloth sails in four colours
    const hull = model('sailboat0').parts.lit;
    const main = own(tri([0.04, 1.24, 0, 0.04, 0.32, 0, -0.52, 0.34, 0.09]));
    const jib = own(tri([0.12, 1.12, 0, 0.6, 0.27, 0, 0.12, 0.32, 0.07]));
    const wake = own(tri([-0.3, 0.02, 0.1, -0.3, 0.02, -0.1, -2.3, 0.02, 0.42, -0.3, 0.02, -0.1, -2.3, 0.02, -0.42, -2.3, 0.02, 0.42]));
    wake.setAttribute('color', new THREE.Float32BufferAttribute([1, 0.5, 1, 0.5, 1, 0, 1, 0.5, 1, 0, 1, 0].flatMap((v, i) => (i % 2 ? [v * 0.7] : [1, 1, 1])), 4));
    const wakeMat = own(new THREE.MeshBasicMaterial({ color: 0xe8fbff, vertexColors: true, transparent: true, depthWrite: false }));
    const mainMat = own(new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, flatShading: true, roughness: 0.85 }));
    const jibMat = own(new THREE.MeshStandardMaterial({ color: SAIL_COLORS[0], side: THREE.DoubleSide, flatShading: true, roughness: 0.85 }));

    this.boatHull = makeInst(hull, materialFor('sailboat0', 'lit'), BOATS, true);
    this.boatMain = makeInst(main, mainMat, BOATS, true);
    this.boatJib = makeInst(jib, jibMat, BOATS, true);
    this.boatWake = makeInst(wake, wakeMat, BOATS, false, 1);

    for (let i = 0; i < BOATS; i++) {
      this.boatMain.setColorAt(i, _c.setHex(SAIL_COLORS[i % SAIL_COLORS.length]));
      this.boats.push({ ang: (i / BOATS) * Math.PI * 2 + 0.6, lane: 2.6 + (i % 3) * 1.5, speed: 0.34 + (i % 2) * 0.12 });
    }
    if (this.boatMain.instanceColor) this.boatMain.instanceColor.needsUpdate = true;

    // gull: a slim body and two flapping wings, flying towards +x
    const body = own(new THREE.ConeGeometry(0.05, 0.34, 6).rotateZ(-Math.PI / 2));
    const wing = own(tri([0.09, 0, 0, -0.07, 0, 0, -0.08, 0.02, 0.42]));
    const wingR = own(tri([0.09, 0, 0, -0.08, 0.02, -0.42, -0.07, 0, 0]));
    const white = own(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x39424c, side: THREE.DoubleSide, flatShading: true, roughness: 0.7 }));

    this.gullBody = makeInst(body, white, GULLS, false);
    this.gullL = makeInst(wing, white, GULLS, true);
    this.gullR = makeInst(wingR, white, GULLS, true);

    for (let i = 0; i < GULLS; i++) {
      this.gulls.push({ phase: i * 0.19 + (i % 3) * 0.05, rad: 0.72 + (i % 4) * 0.09, y: 3.6 + (i % 3) * 0.45 });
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
    for (let i = 0; i < this.boats.length; i++) {
      const b = this.boats[i];
      const R = this.reach + b.lane;
      b.ang += (dt * b.speed) / R;
      const x = Math.cos(b.ang) * R;
      const z = Math.sin(b.ang) * R;
      _e.set(Math.sin(t * 1.1 + b.lane) * 0.05, -b.ang - Math.PI / 2, Math.sin(t * 0.9 + b.ang) * 0.04);
      _m.compose(_p.set(x, SEA_Y + swell(x, z, t) - 0.02, z), _q.setFromEuler(_e), _s.set(1, 1, 1));
      this.boatHull.setMatrixAt(i, _m);
      this.boatMain.setMatrixAt(i, _m);
      this.boatJib.setMatrixAt(i, _m);
      this.boatWake.setMatrixAt(i, _m);
    }
    this.boatHull.instanceMatrix.needsUpdate = true;
    this.boatMain.instanceMatrix.needsUpdate = true;
    this.boatJib.instanceMatrix.needsUpdate = true;
    this.boatWake.instanceMatrix.needsUpdate = true;

    // gulls roost at night and in heavy rain: they climb out of view and fade by scale
    const awake = 1 - smoothstep(0.25, 0.7, Math.max(night, clamp(rain)));
    const showGulls = awake > 0.02;
    this.gullBody.visible = showGulls;
    this.gullL.visible = showGulls;
    this.gullR.visible = showGulls;
    if (!showGulls) return;

    for (let i = 0; i < this.gulls.length; i++) {
      const u = this.gulls[i];
      const a = t * 0.13 + u.phase;
      const R = this.reach * u.rad;
      _e.set(-0.25, -a - Math.PI / 2, 0);
      _m.compose(_p.set(Math.cos(a) * R, u.y + Math.sin(t * 0.7 + i) * 0.25, Math.sin(a) * R), _q.setFromEuler(_e), _s.setScalar(awake * 0.8));
      this.gullBody.setMatrixAt(i, _m);
      // flap in bursts, glide in between
      const flap = Math.sin(t * 8 + i * 1.7) * (0.15 + 0.45 * smoothstep(-0.2, 0.5, Math.sin(t * 0.6 + i * 2.1)));
      _mw.makeRotationX(-0.12 - flap).premultiply(_m);
      this.gullL.setMatrixAt(i, _mw);
      _mw.makeRotationX(0.12 + flap).premultiply(_m);
      this.gullR.setMatrixAt(i, _mw);
    }
    this.gullBody.instanceMatrix.needsUpdate = true;
    this.gullL.instanceMatrix.needsUpdate = true;
    this.gullR.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
  }
}
