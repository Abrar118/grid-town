import * as THREE from 'three';
import type { BuildingKind } from '../core/types';
import type { MeshDetail } from './graphics';
import { DIRS, clamp, easeOutCubic, hash, keyOf, smoothstep } from './hex';
import type { Mats } from './materials';
import { Crowd, HEAD_Y, lookFor, type Action } from './people';
import type { PersonLook, PersonView } from './people-types';

export const MAX_WALKERS = 40;
/** Named people in Campaign mode. */
export const MAX_PEOPLE = 160;
const CAPACITY = Math.max(MAX_WALKERS, MAX_PEOPLE);
/** Longest trip (in hexes) a resident will make to a destination. */
const MAX_TRIP = 14;
const DEST_KINDS: ReadonlySet<BuildingKind> = new Set<BuildingKind>(['market', 'garden', 'teahouse', 'school', 'workshop', 'lighthouse']);

// ---------------------------------------------------------------- planning (pure, no three.js objects)

export interface PlanCell {
  q: number;
  r: number;
  /** Unlocked grass or sand: the only cells a resident may step on. */
  walkable: boolean;
  kind?: BuildingKind;
  level?: number;
  /** A bridge deck: it can only be stepped on to or off from these neighbours. */
  only?: readonly string[];
}

export interface WalkPlan {
  /** `${homeKey}#${slot}` */
  id: string;
  home: string;
  dest: string;
  /** Hex keys from home to destination, both included; consecutive cells are neighbours. */
  cells: string[];
}

export interface BfsTree {
  parent: Map<string, string | null>;
  dist: Map<string, number>;
  /** Reached cells in order of distance. */
  order: string[];
}

/** Breadth-first flood over walkable hexes (buildings are passable). Returns nothing useful when `start` is not walkable. */
export function bfsTree(byKey: ReadonlyMap<string, PlanCell>, start: string, maxDist = Infinity): BfsTree {
  const parent = new Map<string, string | null>();
  const dist = new Map<string, number>();
  const order: string[] = [];
  if (!byKey.get(start)?.walkable) return { parent, dist, order };
  parent.set(start, null);
  dist.set(start, 0);
  order.push(start);
  for (let i = 0; i < order.length; i++) {
    const k = order[i];
    const c = byKey.get(k)!;
    const d = dist.get(k)!;
    if (d >= maxDist) continue;
    for (const [dq, dr] of DIRS) {
      const nk = keyOf(c.q + dq, c.r + dr);
      if (parent.has(nk)) continue;
      const n = byKey.get(nk);
      if (!n || !n.walkable) continue;
      if ((c.only && !c.only.includes(nk)) || (n.only && !n.only.includes(k))) continue;
      parent.set(nk, k);
      dist.set(nk, d + 1);
      order.push(nk);
    }
  }
  return { parent, dist, order };
}

export function pathTo(parent: ReadonlyMap<string, string | null>, goal: string): string[] {
  const out: string[] = [];
  for (let k: string | null | undefined = goal; k; k = parent.get(k)) out.push(k);
  return out.reverse();
}

/**
 * One walker per cottage-family level plus one (cottage 2, house 3, townhouse 4), at most MAX_WALKERS.
 * Each walks from its home to a destination building and back. `prevDest` (id -> dest) keeps old
 * destinations stable when the town changes.
 */
export function planWalkers(cells: readonly PlanCell[], seed: number, prevDest?: ReadonlyMap<string, string>): WalkPlan[] {
  const byKey = new Map<string, PlanCell>();
  for (const c of cells) byKey.set(keyOf(c.q, c.r), c);
  const homes: { key: string; c: PlanCell; level: number }[] = [];
  for (const c of cells) if (c.kind === 'cottage' && c.walkable) homes.push({ key: keyOf(c.q, c.r), c, level: c.level ?? 1 });
  homes.sort((a, b) => (a.key < b.key ? -1 : 1));

  // one walker per home level, spread so every home gets its first walker before any gets a second
  const slots: { home: (typeof homes)[number]; idx: number }[] = [];
  for (let idx = 0; idx < 4; idx++) for (const h of homes) if (h.level >= idx) slots.push({ home: h, idx });
  slots.length = Math.min(slots.length, MAX_WALKERS);

  const trees = new Map<string, BfsTree>();
  const chosen = new Map<string, Set<string>>();
  const plans: WalkPlan[] = [];
  for (const { home, idx } of slots) {
    let tree = trees.get(home.key);
    if (!tree) trees.set(home.key, (tree = bfsTree(byKey, home.key, MAX_TRIP)));
    // prefer places at least two hexes away: a trip next door is over before it can be seen
    const far = tree.order.filter((k) => (tree.dist.get(k) ?? 0) >= 2);
    const near = tree.order.filter((k) => k !== home.key);
    const isDest = (k: string) => DEST_KINDS.has(byKey.get(k)!.kind as BuildingKind);
    const isHome = (k: string) => byKey.get(k)!.kind === 'cottage';
    let pool = far.filter(isDest);
    if (!pool.length) pool = far.filter(isHome);
    if (!pool.length) pool = far.filter((k) => (tree.dist.get(k) ?? 0) <= 5); // a stroll across open land
    if (!pool.length) pool = near.filter(isDest);
    if (!pool.length) pool = near.filter(isHome);
    if (!pool.length) continue;
    const id = `${home.key}#${idx}`;
    let taken = chosen.get(home.key);
    if (!taken) chosen.set(home.key, (taken = new Set()));
    const prev = prevDest?.get(id);
    let dest: string | undefined = prev && pool.includes(prev) ? prev : undefined;
    if (!dest) {
      pool = pool.slice(0, 6);
      const start = Math.floor(hash(seed, home.c.q, home.c.r, idx * 7 + 1) * pool.length);
      for (let j = 0; j < pool.length && !dest; j++) {
        const k = pool[(start + j) % pool.length];
        if (!taken.has(k)) dest = k;
      }
      dest ??= pool[start];
    }
    taken.add(dest);
    plans.push({ id, home: home.key, dest, cells: pathTo(tree.parent, dest) });
  }
  return plans;
}

// ---------------------------------------------------------------- runtime

export interface WalkGeo {
  x: number;
  y: number;
  z: number;
  building: boolean;
}

const DOOR = 0.62; // how far from the tile centre a resident steps out / stops
const VIA = 0.66; // how far from the tile centre the path swings when crossing a tile with a building
const STEP = 0.09; // spacing of the dense path samples
/** People are drawn a little larger than true scale so they read at the default camera distance. */
const PERSON_SCALE = 1.6;
/** A click this close to someone picks them. */
const PICK = 0.22;
/** Where people stand around a hex, as angles from the side facing the default camera (azimuth 0.45). */
const FAN = [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI];

type Phase = 0 | 1 | 2 | 3; // home, out, at destination, back
type Point = readonly [x: number, z: number];

interface Route {
  /** Hex keys, start first. */
  cells: string[];
  n: number;
  /** Path distance at which the walker crosses the midpoint of edge i (cells[i] -> cells[i+1]). */
  edgeS: Float32Array;
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  cum: Float32Array;
  len: number;
}

interface Walker {
  id: string;
  /** Person id in Campaign mode, -1 for ordinary residents. */
  pid: number;
  look: PersonLook;
  /** What makes this walker's trip; unchanged means they carry on where they are. */
  sig: string;
  /** Home, work and guard duty of a person. */
  job: string;
  /** The round trip on show, one of `routes` (a stroller has a few). */
  route: Route;
  routes: Route[];
  /** One-way walk from where a person stood when they were given something new to do. */
  lead: Route | null;
  /** How many edge midpoints lie at or behind the walker on the current route. */
  ei: number;
  /** Stands at the destination for good (guards, and places with no way home). */
  stay: boolean;
  guard: boolean;
  atDest: Action;
  /** Slots taken around the home and work hexes. */
  homeSlot: number;
  workSlot: number;
  lat: number;
  speed: number;
  rank: number;
  /** 0..1 personal offset for timers and motion. */
  ph: number;
  phase: Phase;
  s: number;
  timer: number;
  loops: number;
  born: number;
  step: number;
  /** Heading now, and where to face while standing at the destination or at home (0,0 keeps the heading). */
  hx: number;
  hz: number;
  fx: number;
  fz: number;
  rx: number;
  rz: number;
  /** Ground position of the last update, and whether they were out to be seen. */
  x: number;
  y: number;
  z: number;
  shown: boolean;
}

const _m = new THREE.Matrix4();
const _qy = new THREE.Quaternion();
const _qp = new THREE.Quaternion();
const _qr = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _v = new THREE.Vector3();
const _sc = new THREE.Vector3();
const _inv = new THREE.Matrix4();
const _ray = new THREE.Ray();
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_X = new THREE.Vector3(1, 0, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);
const _smp = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };

function sampleAt(w: Route, s: number): void {
  const cum = w.cum;
  let lo = 0;
  let hi = w.n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const seg = cum[hi] - cum[lo];
  const u = seg > 1e-6 ? clamp((s - cum[lo]) / seg) : 0;
  _smp.x = w.px[lo] + (w.px[hi] - w.px[lo]) * u;
  _smp.y = w.py[lo] + (w.py[hi] - w.py[lo]) * u;
  _smp.z = w.pz[lo] + (w.pz[hi] - w.pz[lo]) * u;
  _smp.tx = seg > 1e-6 ? (w.px[hi] - w.px[lo]) / seg : 0;
  _smp.tz = seg > 1e-6 ? (w.pz[hi] - w.pz[lo]) / seg : 0;
}

function catmull(p0: number, p1: number, p2: number, p3: number, u: number): number {
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
}

function dirTo(a: WalkGeo, b: WalkGeo): [number, number] {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}

/** The doorstep of `a` on the side of `b`. */
function door(a: WalkGeo, b: WalkGeo): Point {
  const [dx, dz] = dirTo(a, b);
  return [a.x + dx * DOOR, a.z + dz * DOOR];
}

/** Standing place number `slot` around a hex, so people sharing it do not overlap. */
function spot(c: WalkGeo, slot: number, guard: boolean): Point {
  const ring = Math.floor(slot / FAN.length);
  const a = Math.PI / 2 - 0.45 + FAN[slot % FAN.length] + ring * 0.4;
  const r = guard ? 0.8 - (ring % 2) * 0.12 : c.building ? 0.7 + (ring % 2) * 0.12 : 0.34 + ((slot % 2) + ring) * 0.16;
  return [c.x + Math.cos(a) * r, c.z + Math.sin(a) * r];
}

/**
 * Smooth path: `start` -> edge midpoints (swinging out around tiles with buildings) -> `end`.
 * `cs` are the hexes of `cells`; `side` picks which way to swing when going straight through.
 */
function makeRoute(cells: string[], cs: readonly WalkGeo[], start: Point, end: Point, side: number): Route {
  const n = cs.length;
  const W: number[][] = [[start[0], cs[0].y, start[1]]];
  const mids: number[] = [];
  // go round a building rather than through it
  const arc = (c: WalkGeo, fromX: number, fromZ: number, toX: number, toZ: number): void => {
    if (!c.building) return;
    const a0 = Math.atan2(fromZ - c.z, fromX - c.x);
    const a1 = Math.atan2(toZ - c.z, toX - c.x);
    const d = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
    if (Math.abs(d) <= 1.2) return;
    const m = Math.ceil(Math.abs(d) / 0.9);
    for (let k = 1; k < m; k++) W.push([c.x + Math.cos(a0 + (d * k) / m) * 0.72, c.y, c.z + Math.sin(a0 + (d * k) / m) * 0.72]);
  };
  if (n === 1) arc(cs[0], start[0], start[1], end[0], end[1]);
  else arc(cs[0], start[0], start[1], (cs[0].x + cs[1].x) / 2, (cs[0].z + cs[1].z) / 2);
  for (let i = 1; i < n; i++) {
    const a = cs[i - 1];
    const b = cs[i];
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    mids.push(W.length);
    W.push([mx, (a.y + b.y) / 2, mz]);
    if (i < n - 1) {
      const [ix, iz] = dirTo(b, a);
      const [ox, oz] = dirTo(b, cs[i + 1]);
      let sx = ix + ox;
      let sz = iz + oz;
      let sl = Math.hypot(sx, sz);
      const straight = sl < 0.35;
      if (straight) {
        sx = -iz * side;
        sz = ix * side;
        sl = 1;
      }
      const via = b.building ? VIA : straight ? 0.06 : 0.16;
      W.push([b.x + (sx / sl) * via, b.y, b.z + (sz / sl) * via]);
    } else arc(b, mx, mz, end[0], end[1]);
  }
  W.push([end[0], cs[n - 1].y, end[1]]);

  // dense Catmull-Rom samples
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  const segStart: number[] = [];
  for (let i = 0; i < W.length - 1; i++) {
    segStart.push(xs.length);
    const p0 = W[Math.max(0, i - 1)];
    const p1 = W[i];
    const p2 = W[i + 1];
    const p3 = W[Math.min(W.length - 1, i + 2)];
    const steps = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[2] - p1[2]) / STEP));
    for (let j = 0; j < steps; j++) {
      const u = j / steps;
      xs.push(catmull(p0[0], p1[0], p2[0], p3[0], u));
      ys.push(catmull(p0[1], p1[1], p2[1], p3[1], u));
      zs.push(catmull(p0[2], p1[2], p2[2], p3[2], u));
    }
  }
  const last = W[W.length - 1];
  xs.push(last[0]);
  ys.push(last[1]);
  zs.push(last[2]);

  const m = xs.length;
  const px = new Float32Array(m);
  const py = new Float32Array(m);
  const pz = new Float32Array(m);
  const cum = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    let y = ys[i];
    // plazas, lawns and slabs under a building are a few cm above the tile
    for (const c of cs) if (c.building) y += 0.065 * smoothstep(0.9, 0.78, Math.hypot(xs[i] - c.x, zs[i] - c.z));
    px[i] = xs[i];
    py[i] = y;
    pz[i] = zs[i];
    if (i) cum[i] = cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
  }
  const edgeS = new Float32Array(n - 1);
  for (let e = 0; e < n - 1; e++) edgeS[e] = cum[segStart[mids[e]]];
  return { cells, n: m, edgeS, px, py, pz, cum, len: cum[m - 1] };
}

/** A walker at the start of its route; the caller sets where in the trip they are. */
function newWalker(id: string, seed: number, time: number, routes: Route[], look: PersonLook): Walker {
  let hid = 7;
  for (let i = 0; i < id.length; i++) hid = (Math.imul(hid, 31) + id.charCodeAt(i)) | 0;
  const h = (k: number): number => hash(hid, k, seed);
  const r = routes[0];
  const dx = r.px[1] - r.px[0];
  const dz = r.pz[1] - r.pz[0];
  const l = Math.hypot(dx, dz) || 1;
  return {
    id,
    pid: -1,
    look,
    sig: '',
    job: '',
    route: r,
    routes,
    lead: null,
    ei: 0,
    stay: false,
    guard: false,
    atDest: 'idle',
    homeSlot: -1,
    workSlot: -1,
    lat: (0.05 + h(1) * 0.06) * (h(2) < 0.5 ? -1 : 1),
    speed: 0.5 + h(3) * 0.18,
    rank: h(4) * 0.92,
    ph: h(9),
    phase: 0,
    s: 0,
    timer: 0.2 + h(5) * 1.5,
    loops: 0,
    born: time,
    step: h(6) * 6.28,
    hx: dx / l,
    hz: dz / l,
    fx: 0,
    fz: 0,
    rx: 0,
    rz: 0,
    x: r.px[0],
    y: r.py[0],
    z: r.pz[0],
    shown: false,
  };
}

/** Put a walker part way through their trip. */
function place(w: Walker, phase: Phase, s: number): void {
  w.phase = phase;
  w.s = s;
  w.ei = 0;
  while (w.ei < w.route.edgeS.length && w.route.edgeS[w.ei] <= s) w.ei++;
  if (phase === 2 && (w.fx || w.fz)) {
    w.hx = w.fx;
    w.hz = w.fz;
  }
}

/** 0..1 that changes with every trip, without allocating. */
const vary = (w: Walker): number => (w.ph + w.loops * 0.618) % 1;

function lanternGeom(detail: MeshDetail): THREE.BufferGeometry {
  return new THREE.IcosahedronGeometry(0.022, detail === 'high' ? 1 : 0);
}

/** Soft ring: a faint disc with a bright band that fades out. */
function ringGeom(): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(0.04, 0.12, 28, 4);
  g.deleteAttribute('uv');
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 4).fill(1);
  // alpha by rim, inner to outer
  const alpha = [0.15, 0.35, 1, 0.9, 0];
  for (let i = 0; i < pos.count; i++) col[i * 4 + 3] = alpha[Math.round((Math.hypot(pos.getX(i), pos.getZ(i)) - 0.04) / 0.02)];
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  return g;
}

/** The people: ordinary residents, or in Campaign mode the named ones. Parts are drawn by `Crowd`. */
export class Walkers {
  readonly group = new THREE.Group();
  private readonly crowd: Crowd;
  private readonly lantern: THREE.InstancedMesh;
  private readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private detail: MeshDetail = 'low';
  private list: Walker[] = [];
  private byPid = new Map<number, Walker>();
  private dests = new Map<string, string>();
  private selected: number | null = null;
  private lastNight = 0;
  /** Called each time a walker passes the midpoint of a hex edge (e.g. to wear footpaths). */
  onTraverse: ((fromKey: string, toKey: string, amount: number) => void) | null = null;

  constructor(mats: Mats, detail: MeshDetail = 'low', castShadow = false) {
    this.detail = detail;
    this.crowd = new Crowd(mats.walker, CAPACITY);
    this.crowd.setCastShadow(castShadow);
    this.lantern = new THREE.InstancedMesh(lanternGeom(detail), mats.lantern, CAPACITY);
    this.lantern.userData.pointLight = { kind: 'lantern' };
    this.lantern.count = 0;
    this.lantern.frustumCulled = false;
    this.ring = new THREE.Mesh(
      ringGeom(),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.ring.visible = false;
    this.group.add(...this.crowd.meshes, this.lantern, this.ring);
  }

  /** Update walker mesh detail and shadow casting in place without disturbing active trips. */
  setGraphics(detail: MeshDetail, castShadow: boolean): void {
    this.crowd.setCastShadow(castShadow);
    if (detail === this.detail) return;
    this.detail = detail;
    this.lantern.geometry.dispose();
    this.lantern.geometry = lanternGeom(detail);
  }

  /** id -> destination key of the current walkers (feed back into planWalkers to keep trips stable). */
  destinations(): ReadonlyMap<string, string> {
    return this.dests;
  }

  get count(): number {
    return this.list.length;
  }

  clear(): void {
    this.selected = null;
    this.ring.visible = false;
    this.dests = new Map();
    this.show([]);
  }

  /** Swap in a new list and dress everyone. */
  private show(list: Walker[]): void {
    this.list = list;
    this.byPid = new Map();
    this.crowd.reset();
    list.forEach((w, i) => {
      if (w.pid >= 0) this.byPid.set(w.pid, w);
      this.crowd.dress(i, w.look, w.guard || w.look.tool === 'spear');
    });
    this.crowd.finish(list.length);
    this.lantern.count = list.length;
  }

  /** Keep walkers whose route is unchanged, build paths for new or re-routed ones. */
  rebuild(plans: readonly WalkPlan[], cellAt: (key: string) => WalkGeo | undefined, seed: number, time: number): void {
    const old = new Map(this.list.map((w) => [w.id, w]));
    const next: Walker[] = [];
    const dests = new Map<string, string>();
    for (const plan of plans) {
      const sig = plan.cells.join('>');
      const prev = old.get(plan.id);
      dests.set(plan.id, plan.dest);
      if (prev && prev.sig === sig) {
        next.push(prev);
        continue;
      }
      const w = this.makeResident(plan, sig, cellAt, seed, time);
      if (w) next.push(w);
    }
    this.dests = dests;
    this.show(next);
  }

  private makeResident(plan: WalkPlan, sig: string, cellAt: (key: string) => WalkGeo | undefined, seed: number, time: number): Walker | null {
    const cs: WalkGeo[] = [];
    for (const k of plan.cells) {
      const c = cellAt(k);
      if (!c) return null;
      cs.push(c);
    }
    const n = cs.length;
    if (n < 2) return null;
    let hid = 7;
    for (let i = 0; i < plan.id.length; i++) hid = (Math.imul(hid, 31) + plan.id.charCodeAt(i)) | 0;
    const side = hash(hid, 2, seed) < 0.5 ? -1 : 1;
    const route = makeRoute(plan.cells, cs, door(cs[0], cs[1]), door(cs[n - 1], cs[n - 2]), side);
    const w = newWalker(plan.id, seed, time, [route], lookFor(hash(hid, 13, seed) * 0x7fffffff));
    w.sig = sig;
    if (w.look.tool !== 'none') w.atDest = 'work';
    return w;
  }

  /**
   * Campaign mode: these named people replace the residents. Each commutes to `work`, strolls when
   * they have none, or stands guard. `null` goes back to ordinary residents.
   */
  setPeople(list: PersonView[] | null, cells: readonly PlanCell[], cellAt: (key: string) => WalkGeo | undefined, seed: number, time: number): void {
    if (!list) {
      this.rebuild(planWalkers(cells, seed, this.dests), cellAt, seed, time);
      return;
    }
    const byKey = new Map<string, PlanCell>();
    for (const c of cells) byKey.set(keyOf(c.q, c.r), c);
    const geos = new Map<string, WalkGeo | undefined>();
    const geo = (k: string): WalkGeo | undefined => {
      if (!geos.has(k)) geos.set(k, cellAt(k));
      return geos.get(k);
    };
    const old = new Map(this.byPid);
    const people = list.slice(0, MAX_PEOPLE).map((p) => {
      const home = keyOf(p.home.q, p.home.r);
      const work = p.work ? keyOf(p.work.q, p.work.r) : null;
      const guard = !!p.guard;
      return { p, home, work, guard, post: work ?? (guard ? home : null), job: `${home}>${work}>${guard}`, homeSlot: -1, workSlot: -1 };
    });

    // standing places: whoever stays keeps theirs, the others take the lowest free one
    const taken = new Map<string, Set<number>>();
    const claim = (key: string, want: number): number => {
      let set = taken.get(key);
      if (!set) taken.set(key, (set = new Set()));
      let slot = want;
      if (slot < 0) for (slot = 0; set.has(slot); ) slot++;
      set.add(slot);
      return slot;
    };
    for (const a of people) {
      const prev = old.get(a.p.id);
      if (!prev || prev.job !== a.job) continue;
      if (prev.homeSlot >= 0) a.homeSlot = claim(a.home, prev.homeSlot);
      if (prev.workSlot >= 0) a.workSlot = claim(a.post!, prev.workSlot);
    }
    for (const a of people) {
      // a guard only needs the post
      if (a.homeSlot < 0 && !(a.guard && a.post)) a.homeSlot = claim(a.home, -1);
      if (a.workSlot < 0 && a.post) a.workSlot = claim(a.post, -1);
    }

    const next: Walker[] = [];
    const trees = new Map<string, BfsTree>();
    for (const { p, home, guard, post, job, homeSlot, workSlot } of people) {
      const h = (k: number): number => hash(p.id, k, seed);
      const hc = geo(home);
      if (!hc) continue;
      const side = h(2) < 0.5 ? -1 : 1;
      let tree = trees.get(home);
      if (!tree) trees.set(home, (tree = bfsTree(byKey, home, MAX_TRIP)));
      const geosOf = (keys: string[]): WalkGeo[] => keys.map((k) => geo(k)!);
      const known = (keys: string[]): boolean => keys.every((k) => !!geo(k));
      const routes: Route[] = [];
      let stay = guard;
      let dc = hc;
      const workAt = post ? geo(post) : undefined;
      if (post && workAt) {
        dc = workAt;
        let path = post === home ? [home] : tree.dist.has(post) ? pathTo(tree.parent, post) : [post];
        if (!known(path)) path = [post];
        // no way between home and work: they stay at work
        if (path[0] !== home) stay = true;
        const start = path[0] === home ? spot(hc, Math.max(0, homeSlot), false) : spot(workAt, workSlot, guard);
        routes.push(makeRoute(path, geosOf(path), start, spot(workAt, workSlot, guard), side));
      } else {
        const near = bfsTree(byKey, home, 3);
        const from = spot(hc, Math.max(0, homeSlot), false);
        const goals = near.order.filter((k) => k !== home && geo(k));
        for (let j = 0; j < 3 && goals.length; j++) {
          const goal = goals.splice(Math.floor(h(20 + j) * goals.length), 1)[0];
          const path = pathTo(near.parent, goal);
          if (known(path)) routes.push(makeRoute(path, geosOf(path), from, spot(geo(goal)!, Math.floor(h(30 + j) * FAN.length), false), side));
        }
        if (!routes.length) routes.push(makeRoute([home], [hc], from, from, side));
      }

      // the same trip through the same hexes and buildings, from the same places
      const sig = `${job}|${homeSlot},${workSlot}|${routes.map((r) => r.cells.map((k) => (geo(k)!.building ? `${k}*` : k)).join(' ')).join('|')}`;
      const prev = old.get(p.id);
      if (prev && prev.sig === sig) {
        prev.look = p.look;
        next.push(prev);
        continue;
      }
      const w = newWalker(`p${p.id}`, seed, time, routes, p.look);
      w.pid = p.id;
      w.sig = sig;
      w.job = job;
      w.guard = guard;
      w.stay = stay;
      w.homeSlot = homeSlot;
      w.workSlot = workSlot;
      w.atDest = post ? 'work' : 'idle';
      // face the building, except anglers and soldiers who look out from it
      const end = w.route.n - 1;
      const out = guard || p.look.tool === 'rod' || p.look.tool === 'spear' ? -1 : 1;
      if (post) {
        const dx = dc.x - w.route.px[end];
        const dz = dc.z - w.route.pz[end];
        const l = Math.hypot(dx, dz) || 1;
        w.fx = (out * dx) / l;
        w.fz = (out * dz) / l;
      }
      const hl = Math.hypot(w.route.px[0] - hc.x, w.route.pz[0] - hc.z) || 1;
      w.rx = (w.route.px[0] - hc.x) / hl;
      w.rz = (w.route.pz[0] - hc.z) / hl;

      const len = w.route.len;
      if (prev) {
        w.born = prev.born;
        w.hx = prev.hx;
        w.hz = prev.hz;
        w.step = prev.step;
        w.loops = prev.loops;
        w.route = w.routes[w.loops % w.routes.length];
        w.x = prev.x;
        w.y = prev.y;
        w.z = prev.z;
        if (prev.job === job && !prev.lead && prev.route.cells.join() === w.route.cells.join()) {
          // only the ground changed: carry on from the same part of the trip
          w.timer = prev.timer;
          const now = w.route.len;
          place(w, prev.phase, prev.phase === 2 || !prev.route.len ? now : (prev.s / prev.route.len) * now);
        } else {
          const goal = post ? w.route.cells[w.route.cells.length - 1] : home;
          const at = post ? end : 0;
          w.lead = this.transfer(prev, goal, [w.route.px[at], w.route.pz[at]], cells, byKey, geo, side);
          if (w.lead) w.phase = 1;
          else place(w, post ? 2 : 0, post ? len : 0);
        }
      } else if (stay) place(w, 2, len);
      else if (!old.size) {
        // a town already at work when first shown
        const r = h(10);
        place(w, r < 0.4 ? 2 : r < 0.65 ? 1 : r < 0.9 ? 3 : 0, r < 0.4 ? len : r < 0.9 ? h(11) * len : 0);
        if (w.phase === 2) w.timer = 1 + h(12) * 7;
      }
      next.push(w);
    }
    this.dests = new Map();
    this.show(next);
    // pose at once, so picking and positions work before the next frame
    this.update(0, time, this.lastNight);
  }

  /** A walk from where `from` stands to the spot `end` on hex `goal`, or null when there is no way on foot. */
  private transfer(
    from: Walker,
    goal: string,
    end: Point,
    cells: readonly PlanCell[],
    byKey: ReadonlyMap<string, PlanCell>,
    geo: (k: string) => WalkGeo | undefined,
    side: number,
  ): Route | null {
    let start = '';
    let best = 1.5;
    for (const c of cells) {
      if (!c.walkable) continue;
      const k = keyOf(c.q, c.r);
      const g = geo(k);
      const d = g ? Math.hypot(g.x - from.x, g.z - from.z) : Infinity;
      if (d < best) {
        best = d;
        start = k;
      }
    }
    if (!start) return null;
    const tree = bfsTree(byKey, start, MAX_TRIP * 2);
    if (!tree.dist.has(goal)) return null;
    const path = pathTo(tree.parent, goal);
    const cs = path.map((k) => geo(k));
    if (cs.some((c) => !c)) return null;
    return makeRoute(path, cs as WalkGeo[], [from.x, from.z], end, side);
  }

  /** Id of the person the ray points at, or null. The one in front wins when two are close. */
  personAt(ray: THREE.Raycaster): number | null {
    this.group.updateWorldMatrix(true, false);
    _ray.copy(ray.ray).applyMatrix4(_inv.copy(this.group.matrixWorld).invert());
    let id: number | null = null;
    let best = Infinity;
    for (const w of this.list) {
      if (w.pid < 0 || !w.shown) continue;
      _v.set(w.x, w.y + 0.1 * PERSON_SCALE, w.z);
      const d2 = _ray.distanceSqToPoint(_v);
      if (d2 > PICK * PICK) continue;
      const score = _v.sub(_ray.origin).dot(_ray.direction) + Math.sqrt(d2) * 2;
      if (score < best) {
        best = score;
        id = w.pid;
      }
    }
    return id;
  }

  /** Head position of a person in the group's space; false when they are not out to be seen. */
  positionOf(id: number, out: THREE.Vector3): boolean {
    const w = this.byPid.get(id);
    if (!w?.shown) return false;
    out.set(w.x, w.y + HEAD_Y * PERSON_SCALE, w.z);
    return true;
  }

  /** Gold ring under this person's feet; it follows them. */
  select(id: number | null): void {
    this.selected = id;
    if (id === null) this.ring.visible = false;
  }

  /** Advance every walker and write instance matrices. dt = 0 re-poses without moving (snapshots). */
  update(dt: number, time: number, night: number): void {
    this.lastNight = night;
    this.ring.visible = false;
    const list = this.list;
    if (!list.length) return;
    const activeFrac = 1 - 0.7 * night;
    const lanternAmt = smoothstep(0.25, 0.7, night);
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      const person = w.pid >= 0;
      if (dt > 0) this.advance(w, dt);
      const walking = w.phase === 1 || w.phase === 3;
      const route = w.lead ?? w.route;
      const dir = w.phase === 3 ? -1 : 1;
      sampleAt(route, w.s);
      const endFade = smoothstep(0, 0.2, Math.min(w.s, route.len - w.s));
      const latOff = w.lat * dir * endFade;
      w.x = _smp.x + _smp.tz * latOff;
      w.y = _smp.y;
      w.z = _smp.z - _smp.tx * latOff;

      // turn smoothly towards the way they walk, or what they stand facing
      let tx = walking ? _smp.tx * dir : w.phase === 2 ? w.fx : w.rx;
      let tz = walking ? _smp.tz * dir : w.phase === 2 ? w.fz : w.rz;
      if (tx || tz) {
        if (dt > 0) {
          const curYaw = Math.atan2(w.hx, w.hz);
          const want = Math.atan2(tx, tz);
          const yaw = curYaw + Math.atan2(Math.sin(want - curYaw), Math.cos(want - curYaw)) * Math.min(1, dt * 10);
          tx = Math.sin(yaw);
          tz = Math.cos(yaw);
        }
        w.hx = tx;
        w.hz = tz;
      }

      // thin out at night, except guards and whoever is being watched
      const chosen = person && w.pid === this.selected;
      const vis = w.guard || chosen ? 1 : clamp((activeFrac - w.rank) / 0.08);
      // residents are indoors at home; named people wait on the doorstep
      const inside = !person && w.phase === 0;
      w.shown = !inside && vis > 0.05;
      // step out of / back into the door, fade in after spawn
      const stepOut = person ? 1 : easeOutCubic(clamp(w.s / 0.3));
      const scale = inside ? 0 : stepOut * clamp((time - w.born) / 0.7) * vis * PERSON_SCALE;
      if (chosen && w.shown) {
        this.ring.visible = true;
        this.ring.position.set(w.x, w.y + 0.012, w.z);
        this.ring.scale.setScalar(PERSON_SCALE * (1 + 0.06 * Math.sin(time * 3)));
      }
      if (scale < 0.003) {
        this.crowd.hide(i);
        this.lantern.setMatrixAt(i, _m.makeScale(0.0001, 0.0001, 0.0001));
        continue;
      }
      const bob = walking ? Math.abs(Math.sin(w.step)) * 0.012 : 0;
      _pos.set(w.x, w.y + bob, w.z);
      _qy.setFromAxisAngle(AX_Y, Math.atan2(w.hx, w.hz));
      _qp.setFromAxisAngle(AX_X, walking ? 0.1 : 0);
      _qr.setFromAxisAngle(AX_Z, walking ? Math.sin(w.step) * 0.07 : 0);
      _qy.multiply(_qp).multiply(_qr);
      _m.compose(_pos, _qy, _sc.setScalar(scale));
      const action: Action = walking ? 'walk' : w.guard ? 'guard' : w.phase === 2 ? w.atDest : 'idle';
      this.crowd.pose(i, _m, action, w.look.tool, w.step, time, w.ph);

      const ls = scale * lanternAmt * (0.9 + 0.1 * Math.sin(time * 9 + w.step * 3));
      if (ls < 0.01) _m.makeScale(0.0001, 0.0001, 0.0001);
      else _m.compose(this.crowd.leftHand, _qy, _sc.setScalar(ls));
      this.lantern.setMatrixAt(i, _m);
    }
    this.crowd.commit();
    this.lantern.instanceMatrix.needsUpdate = true;
  }

  /** Move one walker along their day. */
  private advance(w: Walker, dt: number): void {
    switch (w.phase) {
      case 0:
        w.timer -= dt;
        if (w.timer <= 0 && !w.stay) {
          w.phase = 1;
          w.s = 0;
          w.ei = 0;
        }
        return;
      case 2:
        w.timer -= dt;
        if (w.timer <= 0 && !w.stay) w.phase = 3;
        return;
    }
    const route = w.lead ?? w.route;
    w.s += (w.phase === 1 ? w.speed : -w.speed) * dt;
    w.step += dt * w.speed * 15;
    const arrived = w.phase === 1 ? w.s >= route.len : w.s <= 0;
    if (arrived) w.s = w.phase === 1 ? route.len : 0;
    if (this.onTraverse) this.reportEdges(w, route);
    if (!arrived) return;
    const person = w.pid >= 0;
    if (w.lead) {
      // a transfer ends at the new workplace, or at home for someone with none
      w.lead = null;
      if (w.atDest === 'work') {
        place(w, 2, w.route.len);
        w.timer = 4 + vary(w) * 5;
      } else {
        place(w, 0, 0);
        w.timer = 0.8 + vary(w);
      }
    } else if (w.phase === 1) {
      w.phase = 2;
      w.timer = person ? 4 + vary(w) * 5 : 1 + vary(w) * 2;
    } else {
      w.phase = 0;
      w.loops++;
      w.timer = 0.8 + vary(w) * 1.2;
      w.route = w.routes[w.loops % w.routes.length];
      w.ei = 0;
    }
  }

  /** Report every edge midpoint the walker has crossed since the last call. */
  private reportEdges(w: Walker, route: Route): void {
    const cb = this.onTraverse!;
    const E = route.edgeS.length;
    while (w.ei < E && route.edgeS[w.ei] <= w.s) {
      cb(route.cells[w.ei], route.cells[w.ei + 1], 1);
      w.ei++;
    }
    while (w.ei > 0 && route.edgeS[w.ei - 1] > w.s) {
      w.ei--;
      cb(route.cells[w.ei + 1], route.cells[w.ei], 1);
    }
  }

  dispose(): void {
    this.crowd.dispose();
    this.lantern.geometry.dispose();
    this.lantern.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
  }
}
