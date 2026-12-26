/**
 * Campaign ships: traders and warships sailing through open water between islands. Everything moves by
 * transforms only (no vertex updates), so the ray tracer sees it too.
 */
import * as THREE from 'three';
import type { Cell, Hex } from '../core/types';
import { seaPath } from './bridges';
import { colored, merge, xform } from './geom';
import { DIRS, clamp, easeOutBack, hash, hexToWorld, keyOf, lerp, smoothstep } from './hex';
import type { Mats } from './materials';
import { materialFor, model } from './models';
import type { BoatView } from './people-types';

const SEA_Y = -0.25;
/** Land reaches 14 hexes out, so the sea search needs more room than the arcade one. */
const SEA_LIMIT = 18;
const SPEED = 1.15;
const DWELL = 1.2;
const GLIDE = 1.4;
const CONVOY_GAP = 1.7;
/** Boats keep this far to their right, so two going opposite ways pass each other. */
const LANE = 0.2;
/** How far past its sea hex centre a boat noses in toward land (hulls have different lengths). */
const DOCK_IN: Record<BoatView['kind'], number> = { trader: 0.2, warship: -0.04 };

const WOOD_DARK = 0x4a2b1c;
const WOOD = 0x77492a;
const DECK = 0xb98a58;
const BRONZE = 0xd19a45;
const CREAM = 0xfff1d2;

// ---------------------------------------------------------------- paths

/** The hex under a world point. */
export function hexAt(x: number, z: number): Hex {
  const fq = (Math.sqrt(3) * x - z) / 3;
  const fr = (z * 2) / 3;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(-fq - fr);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s + fq + fr);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  // + 0 turns -0 into 0
  return { q: q + 0, r: r + 0 };
}

const isWater = (cells: Record<string, Cell>, q: number, r: number): boolean => {
  const c = cells[keyOf(q, r)];
  return !c || c.terrain === 'water';
};

/** `h` itself when it touches water, else the nearest land hex that does (a Town Hall may sit inland). */
function shore(cells: Record<string, Cell>, h: Hex): Hex {
  const queue = [h];
  const seen = new Set([keyOf(h.q, h.r)]);
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i];
    if (DIRS.some(([dq, dr]) => isWater(cells, c.q + dq, c.r + dr))) return c;
    for (const [dq, dr] of DIRS) {
      const k = keyOf(c.q + dq, c.r + dr);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push({ q: c.q + dq, r: c.r + dr });
    }
  }
  return h;
}

export interface BoatPath {
  /** xz pairs. */
  pts: number[];
  /** Length up to each point. */
  cum: number[];
  len: number;
}

type P = { x: number; z: number };

/** True when a hull can go straight from a to b with room on both sides. */
function clearLine(cells: Record<string, Cell>, a: P, b: P): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  const n = Math.ceil(len / 0.15);
  for (let i = 0; i <= n; i++) {
    for (const side of [-0.45, 0, 0.45]) {
      const h = hexAt(a.x + (dx * i) / n - (dz / len) * side, a.z + (dz * i) / n + (dx / len) * side);
      if (!isWater(cells, h.q, h.r)) return false;
    }
  }
  return true;
}

/** A smooth sailing line from just off `from` to just off `to`, never over land. Null when the sea is closed. */
export function boatPath(cells: Record<string, Cell>, from: Hex, to: Hex, kind: BoatView['kind']): BoatPath | null {
  const a = shore(cells, from);
  const b = shore(cells, to);
  const sea = seaPath(cells, a, b, SEA_LIMIT);
  if (!sea) return null;
  const raw = sea.map((h) => hexToWorld(h.q, h.r));
  if (raw.length === 1) raw.push({ ...raw[0] });
  // skip hex centres we can sail straight past, which removes the zigzag of the hex grid
  const way = [raw[0]];
  for (let i = 0; i < raw.length - 1; ) {
    let j = raw.length - 1;
    while (j > i + 1 && !clearLine(cells, raw[i], raw[j])) j--;
    way.push(raw[j]);
    i = j;
  }
  // nose in toward the two shores
  const dock = (p: P, land: Hex): P => {
    const l = hexToWorld(land.q, land.r);
    const k = DOCK_IN[kind] / (Math.hypot(l.x - p.x, l.z - p.z) || 1);
    return { x: p.x + (l.x - p.x) * k, z: p.z + (l.z - p.z) * k };
  };
  way[0] = dock(way[0], a);
  way[way.length - 1] = dock(way[way.length - 1], b);
  if (Math.hypot(way[1].x - way[0].x, way[1].z - way[0].z) < 0.05 && way.length === 2) way[1] = { x: way[1].x + 0.1, z: way[1].z };

  // round the corners with small curves
  const pts = [way[0].x, way[0].z];
  for (let i = 1; i < way.length - 1; i++) {
    const p = way[i];
    const cut = (o: P): P => {
      const d = Math.hypot(o.x - p.x, o.z - p.z) || 1;
      const k = Math.min(0.8, d / 2) / d;
      return { x: p.x + (o.x - p.x) * k, z: p.z + (o.z - p.z) * k };
    };
    const s = cut(way[i - 1]);
    const e = cut(way[i + 1]);
    for (let j = 0; j <= 6; j++) {
      const t = j / 6;
      const u = 1 - t;
      pts.push(u * u * s.x + 2 * u * t * p.x + t * t * e.x, u * u * s.z + 2 * u * t * p.z + t * t * e.z);
    }
  }
  pts.push(way[way.length - 1].x, way[way.length - 1].z);
  const cum = [0];
  for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
  return { pts, cum, len: cum[cum.length - 1] };
}

/** Point `d` along the path, written into `out`. */
export function alongPath(path: BoatPath, d: number, out: P): P {
  const { pts, cum } = path;
  let i = 1;
  while (i < cum.length - 1 && cum[i] < d) i++;
  const u = clamp((d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1));
  out.x = lerp(pts[(i - 1) * 2], pts[i * 2], u);
  out.z = lerp(pts[(i - 1) * 2 + 1], pts[i * 2 + 1], u);
  return out;
}

/** Where a loop boat is after `time` seconds: distance along the path, heading (1 out, -1 home) and if it moves. */
export function loopAt(len: number, time: number, out = { d: 0, dir: 1, moving: false }): { d: number; dir: number; moving: boolean } {
  const leg = len / SPEED;
  const cycle = 2 * (leg + DWELL);
  const p = ((time % cycle) + cycle) % cycle;
  // it turns around while docked
  out.dir = p < leg || p >= 2 * leg + DWELL ? 1 : -1;
  out.moving = p < leg || (p >= leg + DWELL && p < 2 * leg + DWELL);
  out.d = p < leg ? p * SPEED : p < leg + DWELL ? len : p < 2 * leg + DWELL ? len - (p - leg - DWELL) * SPEED : 0;
  return out;
}

// ---------------------------------------------------------------- meshes

interface Geoms {
  hull: THREE.BufferGeometry;
  tint: THREE.BufferGeometry;
  oarsL: THREE.BufferGeometry;
  oarsR: THREE.BufferGeometry;
  pennant: THREE.BufferGeometry;
  wake: THREE.BufferGeometry;
}
let geoms: Geoms | null = null;
let wakeMat: THREE.MeshBasicMaterial | null = null;
const tints = new Map<number, THREE.MeshStandardMaterial>();

/** Cloth and paint in a faction colour. Shared by every ship of that colour. */
function tintMat(color: number): THREE.MeshStandardMaterial {
  let m = tints.get(color);
  if (!m) tints.set(color, (m = new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, flatShading: true, roughness: 0.8 })));
  return m;
}

function tris(points: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.computeVertexNormals();
  return g;
}

// hull cross-sections: x, half beam, keel height, gunwale height
const STATIONS = [
  [-0.72, 0.05, 0.12, 0.4],
  [-0.55, 0.18, -0.03, 0.27],
  [-0.25, 0.26, -0.09, 0.2],
  [0.22, 0.26, -0.09, 0.2],
  [0.52, 0.18, -0.06, 0.22],
  [0.7, 0.04, 0.02, 0.33],
];

const beamAt = (x: number): number => {
  let i = 1;
  while (i < STATIONS.length - 1 && STATIONS[i][0] < x) i++;
  const [a, b] = [STATIONS[i - 1], STATIONS[i]];
  return lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0])));
};

function hullGeom(): THREE.BufferGeometry[] {
  const sides: number[] = [];
  const deck: number[] = [];
  const quad = (out: number[], a: number[], b: number[], c: number[], d: number[]): void => void out.push(...a, ...b, ...c, ...a, ...c, ...d);
  // corners: gunwale left, keel left, keel right, gunwale right
  const ring = ([x, b, y0, y1]: number[]): number[][] => [
    [x, y1, -b],
    [x, y0, -b * 0.45],
    [x, y0, b * 0.45],
    [x, y1, b],
  ];
  for (let i = 0; i < STATIONS.length - 1; i++) {
    const p = ring(STATIONS[i]);
    const n = ring(STATIONS[i + 1]);
    quad(sides, p[0], n[0], n[1], p[1]);
    quad(sides, p[1], n[1], n[2], p[2]);
    quad(sides, p[2], n[2], n[3], p[3]);
    quad(deck, p[3], n[3], n[0], p[0]);
  }
  const back = ring(STATIONS[0]);
  const front = ring(STATIONS[STATIONS.length - 1]);
  quad(sides, back[0], back[1], back[2], back[3]);
  quad(sides, front[3], front[2], front[1], front[0]);
  return [colored(tris(sides), WOOD_DARK, 0.08), colored(tris(deck), DECK, 0.1)];
}

/** The square sail bellies forward; the yard is braced a little so the cloth shows from most angles. */
const SAIL_W = 0.82;
const SAIL_Y0 = 0.46;
const SAIL_Y1 = 1.08;
const BRACE = 0.42;
const bulge = (y: number, z: number): number =>
  0.05 + 0.14 * Math.cos((z / SAIL_W) * Math.PI) * Math.sin(clamp((y - SAIL_Y0) / (SAIL_Y1 - SAIL_Y0), 0.08, 1) * Math.PI * 0.85);

/** Lays a flat shape drawn in the yz plane onto the sail, `lift` in front of the cloth. */
function onSail(g: THREE.BufferGeometry, lift: number): THREE.BufferGeometry {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, bulge(p.getY(i), p.getZ(i)) + lift);
  g.computeVertexNormals();
  return xform(g, 0, 0, 0, 0, BRACE, 0);
}

function makeGeoms(): Geoms {
  const hull = hullGeom();
  const tint: THREE.BufferGeometry[] = [];
  // bronze ram and the curled stern
  hull.push(colored(xform(new THREE.ConeGeometry(0.07, 0.32, 5), 0.76, 0.01, 0, 0, 0, -Math.PI / 2), BRONZE, 0.05));
  hull.push(colored(xform(new THREE.TorusGeometry(0.09, 0.028, 4, 6, Math.PI * 1.25), -0.66, 0.46, 0, 0, 0, -0.1), WOOD, 0.08));
  hull.push(colored(xform(new THREE.OctahedronGeometry(0.045), 0.71, 0.37, 0), BRONZE, 0.03));
  // mast and yard
  hull.push(colored(xform(new THREE.CylinderGeometry(0.018, 0.028, 1.06, 6), 0, 0.68, 0), WOOD, 0.05));
  hull.push(colored(xform(new THREE.CylinderGeometry(0.018, 0.018, SAIL_W + 0.08, 5), 0.06 * Math.cos(BRACE), SAIL_Y1, -0.06 * Math.sin(BRACE), Math.PI / 2, BRACE, 0), WOOD, 0.05));
  const sail = new THREE.PlaneGeometry(SAIL_W, SAIL_Y1 - SAIL_Y0, 6, 4).rotateY(Math.PI / 2).translate(0, (SAIL_Y0 + SAIL_Y1) / 2, 0);
  const flat = sail.toNonIndexed();
  sail.dispose();
  flat.deleteAttribute('uv');
  tint.push(onSail(flat, 0));
  // emblem, on both faces: a pale sun with a dark heart
  const mid = (SAIL_Y0 + SAIL_Y1) / 2;
  for (const side of [-1, 1]) {
    const disc = new THREE.CircleGeometry(0.15, 10).rotateY((side * Math.PI) / 2).translate(0, mid, 0);
    const heart = new THREE.CircleGeometry(0.075, 4).rotateY((side * Math.PI) / 2).translate(0, mid, 0);
    hull.push(colored(onSail(disc, side * 0.016), CREAM, 0));
    hull.push(colored(onSail(heart, side * 0.028), WOOD_DARK, 0));
  }
  // masthead pennant
  tint.push(tris([0, 1.22, 0, 0, 1.1, 0, -0.3, 1.16, 0.02]));
  // shields along both sides
  for (let i = 0; i < 5; i++) {
    const x = -0.42 + i * 0.21;
    for (const s of [-1, 1]) {
      const z = s * (beamAt(x) + 0.018);
      const cone = new THREE.ConeGeometry(0.098, 0.035, 8).toNonIndexed().rotateX((s * Math.PI) / 2).translate(x, 0.19, z);
      cone.deleteAttribute('uv');
      tint.push(cone);
      hull.push(colored(xform(new THREE.OctahedronGeometry(0.028), x, 0.19, z + s * 0.022), CREAM, 0));
    }
  }
  const oars = (s: number): THREE.BufferGeometry => {
    const list: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const x = -0.37 + i * 0.185;
      const z = s * beamAt(x);
      list.push(colored(xform(new THREE.BoxGeometry(0.022, 0.022, 0.42), x, 0.035, z + s * 0.16, s * 0.6, 0, 0), WOOD, 0.08));
      list.push(colored(xform(new THREE.BoxGeometry(0.055, 0.018, 0.14), x, -0.1, z + s * 0.37, s * 0.6, 0, 0), CREAM, 0.05));
    }
    return merge(list);
  };
  // sail and shields are plain colour: drop uv and keep one attribute set for merging
  for (const g of tint) g.deleteAttribute('uv');
  const wake = tris([-0.45, 0, 0.12, -1.9, 0, 0.5, -1.9, 0, 0.12, -0.45, 0, 0.12, -1.9, 0, 0.12, -0.45, 0, -0.12, -0.45, 0, -0.12, -1.9, 0, 0.12, -1.9, 0, -0.12, -0.45, 0, -0.12, -1.9, 0, -0.12, -1.9, 0, -0.5]);
  const p = wake.attributes.position;
  const rgba = new Float32Array(p.count * 4).fill(1);
  for (let i = 0; i < p.count; i++) rgba[i * 4 + 3] = p.getX(i) > -1 ? 0.65 : 0;
  wake.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
  return {
    hull: merge(hull),
    tint: merge(tint),
    oarsL: oars(-1),
    oarsR: oars(1),
    // for the trader model: flies from its masthead
    pennant: tris([0.02, 0.92, 0, 0.02, 0.72, 0, -0.42, 0.82, 0.03]),
    wake,
  };
}

function shared(): Geoms {
  return (geoms ??= makeGeoms());
}

export interface ShipModel {
  object: THREE.Group;
  /** Move the oars; `amount` 0 (resting) to 1 (full stroke). */
  row(time: number, amount: number): void;
}

/** The warship: bow towards +x, waterline at y 0, about 1.6 long. Geometry and materials are shared. */
export function makeWarship(mats: Mats, color: number): ShipModel {
  const g = shared();
  const object = new THREE.Group();
  const meshes = [new THREE.Mesh(g.hull, mats.lit), new THREE.Mesh(g.tint, tintMat(color)), new THREE.Mesh(g.oarsL, mats.lit), new THREE.Mesh(g.oarsR, mats.lit)];
  for (const m of meshes) {
    m.castShadow = true;
    m.receiveShadow = true;
    object.add(m);
  }
  const [, , left, right] = meshes;
  left.matrixAutoUpdate = right.matrixAutoUpdate = false;
  const row = (time: number, amount: number): void => {
    // shear along x sweeps every oar about its own rowlock; the dip turns about the gunwale
    const sweep = Math.sin(time * 5) * 0.55 * amount;
    const lift = Math.max(0, Math.cos(time * 5)) * 0.22 * amount;
    stroke(left, -1, sweep, lift);
    stroke(right, 1, sweep, lift);
  };
  const stroke = (mesh: THREE.Mesh, s: number, sweep: number, lift: number): void => {
    const c = Math.cos(-s * lift);
    const n = Math.sin(-s * lift);
    const y = 0.15;
    const z = s * 0.25;
    mesh.matrix.set(1, 0, s * sweep, -s * sweep * z, 0, c, -n, y - c * y + n * z, 0, n, c, z - n * y - c * z, 0, 0, 0, 1);
    mesh.matrixWorldNeedsUpdate = true;
  };
  row(0, 0);
  return { object, row };
}

/** Free the shared ship geometry and materials; they are made again if needed. */
export function disposeShips(): void {
  if (geoms) for (const g of Object.values(geoms)) g.dispose();
  for (const m of tints.values()) m.dispose();
  wakeMat?.dispose();
  geoms = null;
  wakeMat = null;
  tints.clear();
}

// ---------------------------------------------------------------- fleet

interface Boat {
  view: BoatView;
  /** kind, from and to: the path changes only when these do. */
  route: string;
  path: BoatPath | null;
  group: THREE.Group;
  wake: THREE.Mesh;
  ship: ShipModel | null;
  pennant: THREE.Mesh | null;
  /** Place among the boats that share a route, so they do not sit on each other. */
  slot: number;
  slots: number;
  /** Convoy spacing for numeric boats, eased so no boat jumps when the list changes. */
  span: number;
  behind: number;
  /** Numeric `at`: shown value, and the glide toward the newest one. */
  cur: number;
  start: number;
  goal: number;
  glide: number;
  age: number;
  /** Seconds since removal, -1 while alive. */
  dying: number;
  phase: number;
  yaw: number;
  fresh: boolean;
}

const _p = { x: 0, z: 0 };
const _a = { x: 0, z: 0 };
const _b = { x: 0, z: 0 };
const _loop = { d: 0, dir: 1, moving: false };

/** Seconds for a loop boat to go out and come back. */
const loopTime = (len: number): number => 2 * (len / SPEED + DWELL);

export class Fleet {
  readonly group = new THREE.Group();
  private readonly boats = new Map<string, Boat>();
  private readonly gone: Boat[] = [];
  private readonly paths = new Map<string, BoatPath | null>();
  private land = 0;

  constructor(private readonly mats: Mats) {
    this.group.visible = false;
  }

  /** Sync with the campaign's boats. Boats are matched by id and keep their place. */
  setBoats(list: readonly BoatView[], cells: Record<string, Cell>): void {
    // claimed land can close a route, so cached paths live only as long as the coastline
    let land = 0;
    for (const c of Object.values(cells)) if (c.terrain !== 'water') land += 1 + hash(c.q, c.r);
    if (land !== this.land) this.paths.clear();
    this.land = land;

    const want = new Set(list.map((v) => v.id));
    for (const [id, b] of this.boats) {
      if (want.has(id)) continue;
      b.dying = 0;
      this.gone.push(b);
      this.boats.delete(id);
    }
    const slots = new Map<string, number>();
    for (const view of list) {
      const route = `${view.kind}:${keyOf(view.from.q, view.from.r)}:${keyOf(view.to.q, view.to.r)}`;
      let path = this.paths.get(route);
      if (path === undefined) this.paths.set(route, (path = boatPath(cells, view.from, view.to, view.kind)));
      let b = this.boats.get(view.id);
      if (b && (b.view.color !== view.color || b.view.kind !== view.kind)) {
        this.group.remove(b.group);
        this.boats.delete(view.id);
        b = undefined;
      }
      const at = view.at === 'loop' ? 0 : clamp(view.at);
      if (!b) {
        b = this.make(view, route);
        b.cur = b.start = b.goal = at;
        this.boats.set(view.id, b);
      } else if (b.route !== route) {
        b.cur = b.start = b.goal = at;
        b.fresh = true;
      } else if (at !== b.goal) {
        b.start = b.cur;
        b.goal = at;
        b.glide = 0;
      }
      b.view = view;
      b.route = route;
      b.path = path;
      const lane = `${route}|${view.at === 'loop'}`;
      b.slot = slots.get(lane) ?? 0;
      slots.set(lane, b.slot + 1);
      // set once, so a loop boat stays where it is when others come and go
      if (b.fresh) b.phase = hash(view.from.q, view.from.r, view.to.q, view.to.r) * 20 + b.slot * 0.618 * loopTime(path?.len ?? 0);
    }
    // place new boats now, so positionOf is right before the first frame
    for (const b of this.boats.values()) {
      b.slots = slots.get(`${b.route}|${b.view.at === 'loop'}`) ?? 1;
      if (b.fresh) this.sail(b, 0, 0);
    }
    this.group.visible = this.boats.size + this.gone.length > 0;
  }

  private make(view: BoatView, route: string): Boat {
    const g = shared();
    const group = new THREE.Group();
    let ship: ShipModel | null = null;
    let pennant: THREE.Mesh | null = null;
    if (view.kind === 'warship') {
      ship = makeWarship(this.mats, view.color);
      group.add(ship.object);
    } else {
      const hull = new THREE.Mesh(model('tradeboat0').parts.lit, materialFor('tradeboat0', 'lit'));
      hull.castShadow = true;
      hull.receiveShadow = true;
      pennant = new THREE.Mesh(g.pennant, tintMat(view.color));
      pennant.castShadow = true;
      const body = new THREE.Group();
      body.scale.setScalar(1.25);
      body.add(hull, pennant);
      group.add(body);
    }
    wakeMat ??= new THREE.MeshBasicMaterial({ color: 0xe8fbff, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const wake = new THREE.Mesh(g.wake, wakeMat);
    wake.position.y = -0.03;
    wake.renderOrder = 1;
    wake.visible = false;
    group.add(wake);
    group.scale.setScalar(0.001);
    group.visible = false;
    this.group.add(group);
    return { view, route, path: null, group, wake, ship, pennant, slot: 0, slots: 1, span: 0, behind: 0, cur: 0, start: 0, goal: 0, glide: 1, age: 0, dying: -1, phase: 0, yaw: 0, fresh: true };
  }

  /** Where a boat is now (for labels and camera). False when there is no such boat on the water. */
  positionOf(id: string, out: THREE.Vector3): boolean {
    const b = this.boats.get(id);
    if (!b?.path) return false;
    out.copy(b.group.position);
    return true;
  }

  update(dt: number, time: number): void {
    if (!this.group.visible) return;
    for (const b of this.boats.values()) this.sail(b, dt, time);
    for (let i = this.gone.length - 1; i >= 0; i--) {
      const b = this.gone[i];
      b.dying += dt;
      const k = 1 - b.dying / 0.5;
      if (k <= 0) {
        this.group.remove(b.group);
        this.gone.splice(i, 1);
        if (!this.boats.size && !this.gone.length) this.group.visible = false;
      } else {
        b.group.scale.setScalar(k);
        b.group.position.y -= dt * 0.3;
      }
    }
  }

  private sail(b: Boat, dt: number, time: number): void {
    const path = b.path;
    b.group.visible = path !== null;
    if (!path) return;
    let d: number;
    let dir: number;
    let speed: number;
    if (b.view.at === 'loop') {
      const l = loopAt(path.len, time + b.phase, _loop);
      d = l.d;
      dir = l.dir;
      speed = l.moving ? 1 : 0;
    } else {
      const before = b.cur;
      if (b.glide < 1) {
        b.glide = Math.min(1, b.glide + dt / GLIDE);
        b.cur = lerp(b.start, b.goal, smoothstep(0, 1, b.glide));
      }
      const gap = Math.min(CONVOY_GAP, path.len / b.slots);
      const ease = b.fresh ? 1 : Math.min(1, dt * 2);
      b.span += (gap * (b.slots - 1) - b.span) * ease;
      b.behind += (gap * (b.slots - 1 - b.slot) - b.behind) * ease;
      d = b.cur * (path.len - b.span) + b.behind;
      dir = b.view.back ? -1 : 1;
      speed = dt > 0 ? clamp((Math.abs(b.cur - before) * path.len) / dt / SPEED, 0, 1.4) : 0;
    }
    alongPath(path, d, _p);
    alongPath(path, Math.max(0, d - 0.3), _a);
    alongPath(path, Math.min(path.len, d + 0.3), _b);
    const target = -Math.atan2((_b.z - _a.z) * dir, (_b.x - _a.x) * dir);
    let diff = target - b.yaw;
    diff -= Math.PI * 2 * Math.round(diff / (Math.PI * 2));
    b.yaw = b.fresh ? target : b.yaw + diff * Math.min(1, dt * 3);
    b.fresh = false;
    // keep right of the line, meeting it again at the docks
    const lane = LANE * clamp(Math.min(d, path.len - d));
    const x = _p.x + Math.sin(b.yaw) * lane;
    const z = _p.z + Math.cos(b.yaw) * lane;
    b.group.position.set(x, SEA_Y + 0.07 + Math.sin(time * 1.7 + b.phase) * 0.025, z);
    b.group.rotation.set(Math.sin(time * 1.3 + b.phase) * 0.045, b.yaw, Math.sin(time * 1.1 + b.phase * 2) * 0.03);
    b.age += dt;
    b.group.scale.setScalar(b.age < 0.5 ? Math.max(0.001, easeOutBack(b.age / 0.5)) : 1);
    b.wake.visible = speed > 0.08;
    b.wake.scale.set(0.3 + 0.7 * Math.min(1, speed), 1, 0.8 + 0.2 * Math.sin(time * 6 + b.phase));
    b.ship?.row(time + b.phase, Math.min(1, speed));
    if (b.pennant) b.pennant.rotation.y = Math.sin(time * 4 + b.phase) * 0.25;
  }

  /** Drop every boat at once (the map was rebuilt). */
  reset(): void {
    this.group.clear();
    this.boats.clear();
    this.gone.length = 0;
    this.paths.clear();
    this.land = 0;
    this.group.visible = false;
  }

  dispose(): void {
    this.reset();
    disposeShips();
  }
}
