import * as THREE from 'three';
import type { BuildingKind, Level } from '../core/types';
import type { MeshDetail } from './graphics';
import { smoothstep } from './hex';
import { U, type Mats } from './materials';
import { BUILDING_MODELS, contactShadow, materialFor, model } from './models';

export interface BuildCtx {
  mats: Mats;
  puffGeom: THREE.BufferGeometry;
  /** 0..1 per building: how late (after dusk) its windows switch on. */
  winDelay?: number;
  /** Geometry detail of the generated scenery; the building models have one level of detail. */
  detail?: MeshDetail;
}

/** Buildings are drawn this much larger than they were modelled. */
export const BUILD_SCALE = 1.25;

export interface BuildingModel {
  group: THREE.Group;
  /** Short of power: the window lights stay dark. */
  setPowered(on: boolean): void;
  /** Meshes that belong in the pick list (not puffs). */
  meshes: THREE.Mesh[];
  tick?(t: number): void;
  dispose(): void;
}

// ---------- Factory ----------
export type Puff = { x: number; y: number; z: number; s: number; a: number };

/** Soft puffs rising from a spot (smoke, steam). */
function addPuffs(group: THREE.Group, ctx: BuildCtx, mats: THREE.Material[], n: number, speed: number, place: (i: number, ph: number, o: Puff) => void): (t: number) => void {
  const puffs: THREE.Mesh[] = [];
  for (let i = 0; i < n; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xeeeeee, transparent: true, depthWrite: false });
    mats.push(mat);
    const p = new THREE.Mesh(ctx.puffGeom, mat);
    p.userData.noGhost = true;
    group.add(p);
    puffs.push(p);
  }
  const o: Puff = { x: 0, y: 0, z: 0, s: 1, a: 1 };
  return (t) => {
    puffs.forEach((p, i) => {
      const ph = (t * speed + i / n) % 1;
      place(i, ph, o);
      p.position.set(o.x, o.y, o.z);
      p.scale.setScalar(o.s);
      (p.material as THREE.MeshBasicMaterial).opacity = o.a;
    });
  };
}

export function lightBeam(group: THREE.Group, pivotPos: THREE.Vector3, geoms: THREE.BufferGeometry[], mats: THREE.Material[]): (t: number) => void {
  const g = new THREE.ConeGeometry(0.2, 1.7, 18, 1, true);
  g.translate(0, -0.85, 0);
  g.rotateZ(Math.PI / 2);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const f = Math.max(0, 1 - p.getX(i) / 1.7);
    col[i * 3] = f;
    col[i * 3 + 1] = f * 0.93;
    col[i * 3 + 2] = f * 0.62;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geoms.push(g);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: 0 });
  mats.push(mat);
  const pivot = new THREE.Group();
  pivot.position.copy(pivotPos);
  pivot.visible = false;
  for (const ry of [0, Math.PI]) {
    const m = new THREE.Mesh(g, mat);
    m.rotation.y = ry;
    m.userData.noGhost = true;
    m.renderOrder = 4;
    pivot.add(m);
  }
  group.add(pivot);
  return (t) => {
    const k = U.beam.value;
    pivot.visible = k > 0.02;
    pivot.rotation.y = t * 1.1;
    mat.opacity = k * 0.5;
  };
}

type Place = (i: number, ph: number, o: Puff) => void;
export interface PuffSpec {
  n: number;
  speed: number;
  place: Place;
}

/** Chimney smoke: rises from (x, y, z), drifting along x. */
const smoke = (x: number, y: number, z: number, speed = 0.3, size = 1.4, alpha = 0.6): PuffSpec => ({
  n: 3,
  speed,
  place: (i, ph, o) => {
    o.x = x + ph * 0.13 + Math.sin(ph * 7 + i) * 0.017;
    o.y = y + ph * 0.58;
    o.z = z;
    o.s = 0.45 + ph * size;
    o.a = (1 - ph) * alpha * Math.min(1, ph * 6);
  },
});

export const PUFFS: Record<string, PuffSpec[]> = {
  workshop1: [smoke(-0.2, 0.8, -0.1)],
  teahouse1: [
    {
      n: 2,
      speed: 0.35,
      place: (i, ph, o) => {
        o.x = Math.sin(ph * 6 + i * 2) * 0.02;
        o.y = 0.24 + ph * 0.3;
        o.z = 0.02;
        o.s = 0.35 + ph * 0.9;
        o.a = (1 - ph) * 0.5 * Math.min(1, ph * 6);
      },
    },
  ],
  potter1: [smoke(0.28, 0.58, -0.12, 0.3, 1.3, 0.55)],
  smithy1: [smoke(0, 0.66, -0.18)],
  smithy2: [smoke(-0.18, 1.12, -0.22, 0.28, 1.6, 0.65), smoke(0.18, 1.12, -0.22, 0.32, 1.6, 0.65)],
  factory1: [smoke(-0.22, 1.05, -0.2, 0.26, 1.7), smoke(-0.08, 1.05, -0.22, 0.31, 1.7)],
  factory2: [smoke(-0.26, 1.05, -0.22, 0.26, 1.7), smoke(-0.12, 1.05, -0.24, 0.31, 1.7), smoke(0.44, 0.56, -0.22, 0.22, 1.8, 0.5)],
  coalplant1: [smoke(-0.33, 1.33, -0.3, 0.24, 1.9, 0.7), smoke(-0.07, 1.2, -0.37, 0.29, 1.7, 0.65)],
  // steam rolling out of the cooling tower
  reactor2: [
    {
      n: 7,
      speed: 0.13,
      place: (i, ph, o) => {
        o.x = ph * 0.3 + Math.sin(ph * 5 + i * 2.4) * 0.05;
        o.y = 1.64 + ph * 0.75;
        o.z = -0.27 + Math.cos(i * 2.1) * 0.05;
        o.s = 2.3 + ph * 3;
        o.a = (1 - ph) * 0.75 * Math.min(1, ph * 7);
      },
    },
  ],
  // spray at the foot of the three spillways
  hydro1: [-0.27, 0, 0.27].map((x, s) => ({
    n: 3,
    speed: 0.75,
    place: (i: number, ph: number, o: Puff) => {
      o.x = x + Math.sin(i * 2.6 + s) * 0.04;
      o.y = 0.07 + Math.sin(ph * Math.PI) * 0.07;
      o.z = 0.12 + 0.5 * x * x + ph * 0.07;
      o.s = 0.25 + ph * 0.45;
      o.a = (1 - ph) * 0.75;
    },
  })),
};

/** Where the windmill sails turn. */
export const SAIL_HUBS: Record<string, [number, number, number]> = { workshop2: [0, 0.52, 0.28], windmill1: [0, 0.78, 0.2] };
export const BEAMS: Record<string, [number, number, number]> = { lighthouse1: [0.06, 1.07, -0.04] };

const KNOWN = new Set(BUILDING_MODELS);

/** Model for a kind at a level; kinds with fewer looks reuse their highest one. */
export function modelName(kind: BuildingKind, level: Level): string {
  for (let l: number = level; l >= 1; l--) if (KNOWN.has(`${kind}${l}`)) return `${kind}${l}`;
  throw new Error(`no model for ${kind}`);
}

export function createBuilding(kind: BuildingKind, level: Level, ctx: BuildCtx): BuildingModel {
  const name = modelName(kind, level);
  const { parts } = model(name);
  const extraGeoms: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const group = new THREE.Group();
  const meshes: THREE.Mesh[] = [];
  let tick: ((t: number) => void) | undefined;
  let winMat: THREE.MeshLambertMaterial | null = null;
  let powered = true;

  const add = (geo: THREE.BufferGeometry | undefined, mat: THREE.Material, bucket: string, shadow: boolean, into: THREE.Object3D = group): void => {
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.userData.bucket = bucket;
    into.add(m);
    meshes.push(m);
  };

  if (parts.lit) add(parts.lit, materialFor(name, 'lit'), 'lit', true);
  if (parts.leaf) add(parts.leaf, materialFor(name, 'leaf'), 'leaf', true);
  // glow parts carry their own colour (warm lamps, teal light lines)
  add(parts.glow, parts.glow?.getAttribute('color') ? ctx.mats.neon : ctx.mats.glow, 'glow', false);
  add(parts.glass, name.startsWith('maglevhub') ? ctx.mats.dome : ctx.mats.glass, 'glass', false);
  if (parts.win) {
    // Window panes get their own material so each building can switch its lights on at a slightly different time.
    winMat = ctx.mats.win.clone();
    extraMats.push(winMat);
    add(parts.win, winMat, 'win', false);
  }

  const decal = contactShadow(name);
  if (decal) {
    const m = new THREE.Mesh(decal.geo, decal.mat);
    m.position.y = decal.mat.userData.liftY as number;
    m.renderOrder = 1;
    m.userData.noGhost = true;
    group.add(m);
  }

  const puffs = PUFFS[name];
  if (puffs) {
    const ticks = puffs.map((p) => addPuffs(group, ctx, extraMats, p.n, p.speed, p.place));
    tick = (t) => {
      for (const f of ticks) f(t);
    };
  }
  const beam = BEAMS[name];
  if (beam) tick = lightBeam(group, new THREE.Vector3(...beam), extraGeoms, extraMats);

  const hub = SAIL_HUBS[name];
  if (hub && parts.sails) {
    const pivot = new THREE.Group();
    pivot.position.set(...hub);
    group.add(pivot);
    add(parts.sails, materialFor(name, 'lit'), 'lit', true, pivot);
    tick = (t) => {
      pivot.rotation.z = -t * 0.7;
    };
  }

  if (winMat) {
    const wm = winMat;
    const d = ctx.winDelay ?? 0.5;
    const inner = tick;
    tick = (t) => {
      inner?.(t);
      wm.emissiveIntensity = powered ? smoothstep(0.14 + d * 0.3, 0.42 + d * 0.3, U.night.value) * 1.55 : 0;
    };
  }

  return {
    group,
    meshes,
    tick,
    setPowered: (on) => {
      powered = on;
    },
    dispose: () => {
      // model geometry and textures are shared between all buildings of a kind
      for (const g of extraGeoms) g.dispose();
      for (const m of extraMats) m.dispose();
    },
  };
}
