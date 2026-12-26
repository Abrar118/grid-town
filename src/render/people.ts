// The little people: low-poly parts, their looks, and how they pose. Movement lives in walkers.ts.
import * as THREE from 'three';
import { colored, merge, xform } from './geom';
import { clamp, hash, lerp, smoothstep } from './hex';
import type { Hat, PersonLook, Tool } from './people-types';

// Joint heights in person units (about 0.19 tall); geometry and posing share them.
const HIP_Y = 0.056;
const HIP_X = 0.0165;
export const HEAD_Y = 0.149;
const SHOULDER_X = 0.0335;
const SHOULDER_Y = 0.104;
const ARM = 0.047;

export type Action = 'walk' | 'idle' | 'work' | 'guard';

// ---------------------------------------------------------------- looks

const SKINS = [0xf6d7b8, 0xf2c9a0, 0xe0b080, 0xc68a5c, 0x9c6b45, 0x7a4f34];
const HAIRS = [0x2b1d16, 0x5a3825, 0x8a5a2b, 0xd9a441, 0xb5472a, 0x1c1c22, 0x9a9aa2];
const SHIRTS = [0xe8574a, 0x3f8fd9, 0xf2c14e, 0x5bb86a, 0xb06bd6, 0xff8fb1, 0xf4efe2, 0xf29b4a];
const TROUSERS = [0x55463c, 0x3d4a66, 0x6b4e32, 0x4f6b4a, 0x7a3f3f, 0x5b5b66];

/** An ordinary resident: varied, mostly bare-headed and empty-handed. */
export function lookFor(seed: number): PersonLook {
  const h = (k: number): number => hash(seed, k, 91);
  const pick = <T>(list: readonly T[], k: number): T => list[Math.floor(h(k) * list.length)];
  const hat = h(5);
  const tool = h(6);
  return {
    skin: pick(SKINS, 1),
    hair: pick(HAIRS, 2),
    hairStyle: h(3) < 0.42 ? 0 : h(3) < 0.7 ? 1 : h(3) < 0.93 ? 2 : 3,
    shirt: pick(SHIRTS, 4),
    trousers: pick(TROUSERS, 7),
    hat: hat < 0.66 ? 'none' : hat < 0.83 ? 'straw' : hat < 0.97 ? 'cap' : 'hood',
    tool: tool < 0.82 ? 'none' : tool < 0.95 ? 'basket' : 'book',
  };
}

// ---------------------------------------------------------------- geometry

const WHITE = 0xffffff;
const box = (x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(x, y, z);
const tube = (top: number, bottom: number, h: number, seg: number, open = true): THREE.BufferGeometry =>
  new THREE.CylinderGeometry(top, bottom, h, seg, 1, open);
const gem = (r: number): THREE.BufferGeometry => new THREE.OctahedronGeometry(r, 0);
const nub = (r: number): THREE.BufferGeometry => new THREE.TetrahedronGeometry(r, 0);
const dome = (r: number, seg: number, rows: number, down = 0.5): THREE.BufferGeometry =>
  new THREE.SphereGeometry(r, seg, rows, 0, Math.PI * 2, 0, Math.PI * down);
const paint = (g: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry => colored(g, color, 0);

/** Tunic with a flare and a belt. White, so the instance colour is the shirt. */
function torsoGeom(): THREE.BufferGeometry {
  const profile = [[0.04, 0.047], [0.0305, 0.066], [0.0308, 0.075], [0.031, 0.1], [0.012, 0.119]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = paint(new THREE.LatheGeometry(profile, 7), WHITE);
  const pos = g.attributes.position;
  const col = g.attributes.color;
  const belt = new THREE.Color(0x6b5040);
  for (let i = 0; i < pos.count; i += 3) {
    const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    if (y > 0.066 && y < 0.075) for (let k = 0; k < 3; k++) col.setXYZ(i + k, belt.r, belt.g, belt.b);
  }
  return g;
}

/** One leg hanging from the hip; the shoe is a darker shade of the trousers. */
function legGeom(): THREE.BufferGeometry {
  return merge([
    paint(xform(tube(0.0132, 0.0112, 0.046, 5), 0, -0.022, 0), WHITE),
    paint(xform(box(0.024, 0.015, 0.033), 0, -HIP_Y + 0.0075, 0.005), 0x6a5a52),
  ]);
}

const armGeom = (): THREE.BufferGeometry => paint(xform(tube(0.0115, 0.0098, 0.044, 5), 0, -0.019, 0), WHITE);
const handGeom = (): THREE.BufferGeometry => paint(xform(gem(0.0115), 0, -ARM, 0), WHITE);

/** Head around its own centre, facing +z: two eyes, a nose and rosy cheeks. White = skin. */
function headGeom(): THREE.BufferGeometry {
  const r = 0.036;
  // a flat facet straight ahead carries the face
  const parts = [paint(new THREE.SphereGeometry(r, 7, 5, Math.PI / 2 - Math.PI / 7), WHITE)];
  for (const s of [-1, 1]) {
    parts.push(paint(xform(gem(0.0058), s * 0.0125, 0.001, 0.0317, 0, 0, 0, 0.95, 1.25, 0.55), 0x241a18));
    parts.push(paint(xform(new THREE.CircleGeometry(0.0062, 4), s * 0.0205, -0.0115, 0.0272, 0.25, s * 0.66, 0), 0xffa49a));
  }
  parts.push(paint(xform(nub(0.0062), 0, -0.0085, 0.0325), 0xf3c2ac));
  return merge(parts);
}

// Hair sits on the head; the cap tips back so the face stays clear. White = hair colour.
const hairCap = (): THREE.BufferGeometry => paint(xform(dome(0.0395, 7, 2), 0, 0.002, -0.002, -0.42), WHITE);
const HAIR_GEOMS: (() => THREE.BufferGeometry)[] = [
  hairCap,
  () =>
    merge([
      hairCap(),
      paint(xform(new THREE.CylinderGeometry(0.0385, 0.044, 0.05, 6, 1, true, Math.PI - 1.75, 3.5), 0, -0.018, -0.003), WHITE),
    ]),
  () => merge([hairCap(), paint(xform(gem(0.021), 0, 0.012, -0.043, 0, 0, 0, 1.1, 1, 0.9), WHITE)]),
];

export const HATS: readonly Exclude<Hat, 'none'>[] = ['straw', 'cap', 'helmet', 'hood', 'sailor', 'hardhat', 'scholar'];
/** Hats that take the shirt colour; the others have their own. */
const TINTED_HATS: ReadonlySet<Hat> = new Set<Hat>(['cap', 'hood']);

const HAT_GEOMS: Record<Exclude<Hat, 'none'>, () => THREE.BufferGeometry[]> = {
  straw: () => [
    // tipped back so the face shows under the brim
    paint(xform(tube(0.031, 0.056, 0.012, 8), 0, 0.028, -0.006, -0.3), 0xeec766),
    paint(xform(tube(0.0305, 0.0325, 0.01, 7), 0, 0.038, -0.009, -0.3), 0xc8503c),
    paint(xform(dome(0.031, 7, 2), 0, 0.042, -0.01, -0.3, 0, 0, 1, 0.68, 1), 0xf3d27c),
  ],
  cap: () => [
    paint(xform(dome(0.0425, 7, 2), 0, 0.012, -0.002, -0.2, 0, 0, 1, 0.82, 1), 0xd8d8d8),
    paint(xform(box(0.04, 0.006, 0.028), 0, 0.02, 0.043, 0.12), 0x9a9a9a),
    paint(xform(nub(0.007), 0, 0.048, -0.008), 0x9a9a9a),
  ],
  helmet: () => [
    paint(xform(dome(0.043, 7, 2), 0, 0.009, -0.002, -0.14), 0xb9c4d0),
    paint(xform(tube(0.0435, 0.0455, 0.009, 7), 0, 0.011, -0.002, -0.14), 0x76808e),
    paint(xform(tube(0, 0.01, 0.022, 4), 0, 0.06, -0.008), 0xe0503c),
  ],
  hood: () => [
    // a closed crown, then sides and back that leave the face open
    paint(xform(dome(0.045, 7, 1, 0.27), 0, 0.001, -0.003, -0.22), 0xc4c4c4),
    paint(xform(new THREE.SphereGeometry(0.045, 6, 2, Math.PI / 2 + 0.8, Math.PI * 2 - 1.6, Math.PI * 0.27, Math.PI * 0.45), 0, 0.001, -0.003, -0.22), 0xc4c4c4),
    paint(xform(tube(0, 0.022, 0.04, 4), 0, 0.02, -0.046, -2), 0xc4c4c4),
  ],
  sailor: () => [
    paint(xform(tube(0.04, 0.033, 0.02, 7, false), 0, 0.044, -0.004, -0.16), 0xfbfbf6),
    paint(xform(tube(0.0345, 0.0355, 0.01, 7), 0, 0.031, -0.002, -0.16), 0x2f5f9e),
    paint(xform(nub(0.012), 0, 0.062, -0.008), 0xd9483c),
  ],
  hardhat: () => [
    paint(xform(dome(0.0425, 7, 2), 0, 0.014, 0), 0xffcc33),
    paint(xform(tube(0.043, 0.054, 0.007, 7), 0, 0.015, 0.002), 0xf0b423),
    paint(xform(box(0.013, 0.008, 0.05), 0, 0.056, 0), 0xfff0b0),
  ],
  scholar: () => [
    paint(xform(tube(0.033, 0.036, 0.018, 7), 0, 0.033, -0.002), 0x33304a),
    paint(xform(box(0.06, 0.006, 0.06), 0, 0.045, -0.002, 0, Math.PI / 4, 0), 0x3c385a),
    paint(xform(box(0.007, 0.028, 0.007), 0.04, 0.033, -0.002), 0xf2c14e),
  ],
};

export const TOOLS: readonly Exclude<Tool, 'none'>[] = ['hoe', 'hammer', 'rod', 'basket', 'spear', 'book'];
const WOOD = 0x9a6a3c;
const STEEL = 0xaab4c0;

// Tools are held at the origin and point up (+y); posing tips them forward.
const TOOL_GEOMS: Record<Exclude<Tool, 'none'>, () => THREE.BufferGeometry[]> = {
  hoe: () => [
    paint(xform(tube(0.0045, 0.0045, 0.12, 4), 0, 0.038, 0), WOOD),
    paint(xform(box(0.034, 0.011, 0.028), 0, 0.094, 0.012), STEEL),
  ],
  hammer: () => [
    paint(xform(tube(0.0048, 0.0048, 0.064, 4), 0, 0.018, 0), WOOD),
    paint(xform(box(0.023, 0.023, 0.042), 0, 0.052, 0), 0x767f8c),
  ],
  rod: () => {
    // the line hangs straight down when the rod leans forward by one radian
    const c = Math.cos(1);
    const s = Math.sin(1);
    return [
      paint(xform(tube(0.0022, 0.0042, 0.17, 4), 0, 0.065, 0), WOOD),
      paint(xform(tube(0.0016, 0.0016, 0.09, 3), 0, 0.15 - 0.045 * c, 0.045 * s, -(Math.PI - 1)), 0xf2f2f2),
      paint(xform(gem(0.008), 0, 0.15 - 0.092 * c, 0.092 * s), 0xe8483c),
    ];
  },
  basket: () => [
    paint(xform(new THREE.TorusGeometry(0.019, 0.0032, 2, 4, Math.PI), 0, -0.019, 0), WOOD),
    paint(xform(tube(0.027, 0.019, 0.025, 7), 0, -0.031, 0), 0xc99650),
    paint(xform(nub(0.02), -0.008, -0.019, 0.003), 0xe25544),
    paint(xform(nub(0.019), 0.01, -0.018, -0.004, 0, 1.6, 0), 0x86c14e),
  ],
  spear: () => [
    paint(xform(tube(0.0042, 0.0042, 0.215, 4), 0, 0.045, 0), WOOD),
    paint(xform(tube(0, 0.012, 0.034, 4), 0, 0.168, 0), 0xdfe6ee),
  ],
  book: () => [
    paint(xform(box(0.027, 0.006, 0.036), 0.0125, 0.008, 0.004, 0, 0, 0.3), 0xb8433a),
    paint(xform(box(0.027, 0.006, 0.036), -0.0125, 0.008, 0.004, 0, 0, -0.3), 0xb8433a),
    paint(xform(new THREE.PlaneGeometry(0.023, 0.031), 0.012, 0.012, 0.004, -Math.PI / 2, 0.3, 0), 0xfdf6e3),
    paint(xform(new THREE.PlaneGeometry(0.023, 0.031), -0.012, 0.012, 0.004, -Math.PI / 2, -0.3, 0), 0xfdf6e3),
  ],
};

/** Round shield facing +z, in the colours of the shirt. */
function shieldGeom(): THREE.BufferGeometry {
  return merge([
    paint(xform(tube(0.033, 0.033, 0.009, 7, false), 0, 0, 0, Math.PI / 2), WHITE),
    paint(xform(nub(0.012), 0, 0, 0.008), 0xfff2b0),
  ]);
}

// ---------------------------------------------------------------- joints

interface Joints {
  /** Forward bend at the hips. */
  bend: number;
  breath: number;
  /** Weight shift from foot to foot. */
  sway: number;
  legL: number;
  legR: number;
  /** Shoulder swing; negative is forward and up. */
  armL: number;
  armR: number;
  /** Arms away from the body; negative brings the hands together. */
  splayL: number;
  splayR: number;
  headYaw: number;
  headPitch: number;
  /** Tool lean from upright, forward. */
  tool: number;
}

/** 0..1 swing of a repeating blow: wind up slowly, strike fast, hold. 1 is raised. */
const blow = (u: number): number => (u < 0.6 ? smoothstep(0, 0.6, u) : u < 0.74 ? 1 - (u - 0.6) / 0.14 : 0);

/** Where in a repeating job someone is, 0..1. */
const cycle = (t: number, rate: number, ph: number): number => (t * rate + ph) % 1;

/** How a tool is carried while walking or standing about; `s` is the arm swing of the stride. */
function carry(j: Joints, tool: Tool, s: number): void {
  switch (tool) {
    case 'hoe': j.armR = -0.55 + s * 0.12; j.tool = -0.7; break;
    case 'rod': j.armR = -0.6 + s * 0.12; j.tool = -0.55; break;
    case 'hammer': j.armR = s * 0.4; j.tool = 2.3; break;
    case 'basket': j.armR = -0.3 + s * 0.16; j.splayR = 0.42; break;
    case 'book': j.armR = -0.2 + s * 0.3; j.tool = 1.2; break;
    case 'spear': j.armR = -0.45 + s * 0.08; j.splayR = 0.34; j.tool = 0.04; break;
    default: break;
  }
}

function joints(j: Joints, action: Action, tool: Tool, step: number, t: number, ph: number): void {
  j.bend = j.breath = j.sway = j.legL = j.legR = j.armL = j.armR = j.headYaw = j.headPitch = j.tool = 0;
  j.splayL = j.splayR = 0.2;
  if (action === 'walk') {
    const s = Math.sin(step);
    j.legL = s * 0.75;
    j.legR = -s * 0.75;
    j.armL = -s * 0.65;
    j.armR = s * 0.65;
    carry(j, tool, s);
    return;
  }
  // the offset in radians, for the slow sines
  const q = ph * Math.PI * 2;
  j.breath = Math.sin(t * 2.3 + q) * 0.02;
  if (action === 'guard') {
    carry(j, tool, 0);
    j.sway = Math.sin(t * 0.8 + q) * 0.05;
    j.headYaw = Math.sin(t * 0.45 + q * 2) * 0.55;
    j.legL = -0.07;
    j.legR = 0.07;
    return;
  }
  if (action === 'idle') {
    carry(j, tool, 0);
    // now and then they look around
    j.headYaw = Math.sin(t * 1.1 + q) * 0.8 * smoothstep(0.15, 0.7, Math.sin(t * 0.37 + q * 1.7));
    return;
  }
  switch (tool) {
    case 'hoe': {
      const k = blow(cycle(t, 0.8, ph));
      j.armR = lerp(-0.45, -2.1, k);
      j.armL = lerp(-0.6, -2, k);
      j.splayL = -0.4;
      j.splayR = 0;
      j.tool = lerp(2.15, 0.15, k);
      j.bend = lerp(0.42, -0.04, k);
      break;
    }
    case 'hammer': {
      const k = blow(cycle(t, 1.35, ph));
      j.armR = lerp(-0.7, -2.3, k);
      j.armL = -0.55;
      j.splayL = -0.1;
      j.tool = lerp(1.85, -0.35, k);
      j.bend = lerp(0.25, 0.02, k);
      j.headPitch = 0.2;
      break;
    }
    case 'rod': {
      const v = cycle(t, 0.22, ph);
      const k = v < 0.1 ? smoothstep(0, 0.1, v) : 1 - smoothstep(0.1, 0.17, v);
      j.armR = lerp(-0.95, -2.5, k);
      j.armL = lerp(-0.85, -1.9, k);
      j.splayL = -0.35;
      j.splayR = 0;
      j.tool = lerp(1, -0.7, k) + Math.sin(t * 2.4 + q) * 0.05;
      break;
    }
    case 'basket': {
      const v = cycle(t, 0.35, ph);
      const k = smoothstep(0.1, 0.35, v) * (1 - smoothstep(0.55, 0.8, v));
      j.bend = 0.7 * k;
      j.armR = -0.55 - 0.3 * k;
      j.armL = -1.1 * k;
      j.splayR = 0.4;
      j.headPitch = 0.15 * k;
      break;
    }
    case 'book':
      j.armR = j.armL = -1.25;
      j.splayL = j.splayR = -0.42;
      j.tool = -0.5;
      j.headPitch = 0.24 + Math.sin(t * 1.7 + q) * 0.07;
      j.headYaw = Math.sin(t * 0.6 + q) * 0.14;
      break;
    case 'spear': {
      // drill: thrust and recover
      const k = blow(cycle(t, 0.7, ph));
      j.armR = lerp(-1.25, -0.4, k);
      j.tool = lerp(1.45, 0.2, k);
      j.bend = lerp(0.18, 0, k);
      break;
    }
    default:
      // busy hands
      j.armR = -0.8 + Math.sin(t * 3 + q) * 0.55;
      j.armL = -0.55 + Math.sin(t * 2.2 + q * 2) * 0.4;
      j.bend = 0.1 + Math.sin(t * 1.4 + q) * 0.08;
      j.headYaw = Math.sin(t * 0.8 + q) * 0.35;
  }
}

// ---------------------------------------------------------------- crowd

const _j = {} as Joints;
const _up = new THREE.Matrix4();
const _a = new THREE.Matrix4();
const _b = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001);

/** out = parent * (translate, rotate in `order`, scale y). */
function local(out: THREE.Matrix4, parent: THREE.Matrix4, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, order: THREE.EulerOrder = 'XYZ', sy = 1): THREE.Matrix4 {
  _q.setFromEuler(_e.set(rx, ry, rz, order));
  _b.compose(_p.set(x, y, z), _q, _s.set(1, sy, 1));
  return out.multiplyMatrices(parent, _b);
}

/**
 * All the people, one InstancedMesh per kind of part (legs, arms and hands hold two per person).
 * Call reset, dress every person 0..n-1, finish(n); then pose or hide each one per frame and commit.
 */
export class Crowd {
  /** Every mesh, torso and head first. */
  readonly meshes: THREE.InstancedMesh[] = [];
  /** Left hand of the last posed person, for their lantern. */
  readonly leftHand = new THREE.Vector3();
  private readonly torso: THREE.InstancedMesh;
  private readonly head: THREE.InstancedMesh;
  private readonly legs: THREE.InstancedMesh;
  private readonly arms: THREE.InstancedMesh;
  private readonly hands: THREE.InstancedMesh;
  private readonly hair: THREE.InstancedMesh[];
  private readonly hats: THREE.InstancedMesh[];
  private readonly tools: THREE.InstancedMesh[];
  private readonly shield: THREE.InstancedMesh;
  private readonly used = new Map<THREE.InstancedMesh, number>();
  /** Per person: which hair, hat, tool and shield mesh (-1 none) and the slot in it. */
  private readonly kind: Int16Array;
  private readonly slot: Int16Array;

  constructor(material: THREE.Material, capacity: number) {
    const make = (name: string, geo: THREE.BufferGeometry, n = capacity): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, material, n);
      m.name = name;
      m.count = 0;
      m.visible = false;
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.userData.rtShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, _c.set(WHITE));
      this.meshes.push(m);
      return m;
    };
    this.torso = make('torso', torsoGeom());
    this.head = make('head', headGeom());
    this.legs = make('legs', legGeom(), capacity * 2);
    this.arms = make('arms', armGeom(), capacity * 2);
    this.hands = make('hands', handGeom(), capacity * 2);
    this.hair = HAIR_GEOMS.map((g, i) => make(`hair${i}`, g()));
    this.hats = HATS.map((h) => make(h, merge(HAT_GEOMS[h]())));
    this.tools = TOOLS.map((t) => make(t, merge(TOOL_GEOMS[t]())));
    this.shield = make('shield', shieldGeom());
    this.kind = new Int16Array(capacity * 4).fill(-1);
    this.slot = new Int16Array(capacity * 4);
  }

  /** Only the parts that make the silhouette cast shadows, to keep draw calls down. */
  setCastShadow(on: boolean): void {
    for (const m of [this.torso, this.head, this.legs]) m.castShadow = on;
  }

  reset(): void {
    this.used.clear();
  }

  private take(i: number, part: number, kind: number, mesh: THREE.InstancedMesh, color: number): void {
    const n = this.used.get(mesh) ?? 0;
    this.used.set(mesh, n + 1);
    this.kind[i * 4 + part] = kind;
    this.slot[i * 4 + part] = n;
    mesh.setColorAt(n, _c.set(color));
  }

  /** Colours and belongings of person i. */
  dress(i: number, look: PersonLook, soldier: boolean): void {
    this.torso.setColorAt(i, _c.set(look.shirt));
    this.head.setColorAt(i, _c.set(look.skin));
    for (let k = 0; k < 2; k++) {
      this.legs.setColorAt(i * 2 + k, _c.set(look.trousers));
      this.arms.setColorAt(i * 2 + k, _c.set(look.shirt));
      this.hands.setColorAt(i * 2 + k, _c.set(look.skin));
    }
    this.kind.fill(-1, i * 4, i * 4 + 4);
    if (look.hairStyle < 3) this.take(i, 0, look.hairStyle, this.hair[look.hairStyle], look.hair);
    const hat = look.hat === 'none' ? -1 : HATS.indexOf(look.hat);
    if (hat >= 0) this.take(i, 1, hat, this.hats[hat], TINTED_HATS.has(look.hat) ? look.shirt : WHITE);
    const tool = look.tool === 'none' ? -1 : TOOLS.indexOf(look.tool);
    if (tool >= 0) this.take(i, 2, tool, this.tools[tool], WHITE);
    if (soldier) this.take(i, 3, 0, this.shield, look.shirt);
  }

  /** Set the instance counts for n dressed people. */
  finish(n: number): void {
    for (const m of this.meshes) m.count = this.used.get(m) ?? 0;
    this.torso.count = this.head.count = n;
    this.legs.count = this.arms.count = this.hands.count = n * 2;
    for (const m of this.meshes) {
      m.visible = m.count > 0;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  private mesh(i: number, part: number): THREE.InstancedMesh | null {
    const k = this.kind[i * 4 + part];
    if (k < 0) return null;
    return part === 0 ? this.hair[k] : part === 1 ? this.hats[k] : part === 2 ? this.tools[k] : this.shield;
  }

  private put(i: number, part: number, m: THREE.Matrix4): void {
    this.mesh(i, part)?.setMatrixAt(this.slot[i * 4 + part], m);
  }

  hide(i: number): void {
    this.torso.setMatrixAt(i, ZERO);
    this.head.setMatrixAt(i, ZERO);
    for (let k = 0; k < 2; k++) {
      this.legs.setMatrixAt(i * 2 + k, ZERO);
      this.arms.setMatrixAt(i * 2 + k, ZERO);
      this.hands.setMatrixAt(i * 2 + k, ZERO);
    }
    for (let part = 0; part < 4; part++) this.put(i, part, ZERO);
  }

  /**
   * Pose person i standing at `root` (feet, facing +z). `step` is the stride phase, `t` seconds and
   * `ph` a personal offset so no two move in time.
   */
  pose(i: number, root: THREE.Matrix4, action: Action, tool: Tool, step: number, t: number, ph: number): void {
    const j = _j;
    joints(j, action, tool, step, t, clamp(ph));
    const base = j.sway ? local(_up, root, 0, 0, 0, 0, 0, j.sway) : _up.copy(root);
    for (let k = 0; k < 2; k++) {
      this.legs.setMatrixAt(i * 2 + k, local(_a, base, k ? -HIP_X : HIP_X, HIP_Y, 0, k ? j.legR : j.legL));
    }
    // everything above the hips bends together
    local(_up, _a.copy(base), 0, HIP_Y - HIP_Y * Math.cos(j.bend), -HIP_Y * Math.sin(j.bend), j.bend);
    this.torso.setMatrixAt(i, local(_a, _up, 0, 0, 0, 0, 0, 0, 'XYZ', 1 + j.breath));
    local(_a, _up, 0, HEAD_Y + j.breath * 0.12, 0.002, j.headPitch, j.headYaw, 0, 'YXZ');
    this.head.setMatrixAt(i, _a);
    this.put(i, 0, _a);
    this.put(i, 1, _a);
    // left (+x) then right (-x)
    for (let k = 0; k < 2; k++) {
      const arm = k ? j.armR : j.armL;
      const splay = k ? -j.splayR : j.splayL;
      const x = k ? -SHOULDER_X : SHOULDER_X;
      local(_a, _up, x, SHOULDER_Y, 0, arm, 0, splay, 'ZXY');
      this.arms.setMatrixAt(i * 2 + k, _a);
      this.hands.setMatrixAt(i * 2 + k, _a);
      if (!k) this.leftHand.set(0, -ARM - 0.012, 0).applyMatrix4(_a);
      else if (this.kind[i * 4 + 2] >= 0) {
        const hx = x + ARM * Math.sin(splay) * Math.cos(arm);
        const hy = SHOULDER_Y - ARM * Math.cos(splay) * Math.cos(arm);
        this.put(i, 2, local(_a, _up, hx, hy, -ARM * Math.sin(arm), j.tool));
      }
    }
    if (this.kind[i * 4 + 3] >= 0) this.put(i, 3, local(_a, _up, SHOULDER_X + 0.019, 0.078, 0.02 - Math.sin(j.armL) * 0.02, 0, 0.55));
  }

  commit(): void {
    for (const m of this.meshes) if (m.count) m.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.dispose();
    }
  }
}
