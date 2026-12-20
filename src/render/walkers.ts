import * as THREE from 'three';
import type { BuildingKind } from '../core/types';
import { merge } from './geom';
import type { MeshDetail } from './graphics';
import { DIRS, clamp, easeOutCubic, hash, keyOf, smoothstep } from './hex';
import type { Mats } from './materials';

export const MAX_WALKERS = 40;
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

const SHIRTS = [0xe8574a, 0x3f8fd9, 0xf2c14e, 0x5bb86a, 0xb06bd6, 0xff8fb1, 0xf4efe2, 0xf29b4a];
const SKINS = [0xf2c9a0, 0xe0b080, 0xc68a5c, 0x9c6b45, 0xf6d7b8];
const DOOR = 0.62; // how far from the tile centre a resident steps out / stops
const VIA = 0.66; // how far from the tile centre the path swings when crossing a tile with a building
const STEP = 0.09; // spacing of the dense path samples
const BODY_H = 0.11;
/** People are drawn a little larger than true scale so they read at the default camera distance. */
const PERSON_SCALE = 1.35;
const HEAD_Y = 0.139;

type Phase = 0 | 1 | 2 | 3; // home (inside), out, at destination, back

interface Walker {
  id: string;
  hid: number;
  home: string;
  dest: string;
  sig: string;
  n: number;
  /** Hex keys of the route, home first. */
  cells: string[];
  /** Path distance at which the walker crosses the midpoint of edge i (cells[i] -> cells[i+1]). */
  edgeS: Float32Array;
  /** How many edge midpoints lie at or behind the walker (0..edgeS.length). */
  ei: number;
  px: Float32Array;
  py: Float32Array;
  pz: Float32Array;
  cum: Float32Array;
  len: number;
  lat: number;
  speed: number;
  rank: number;
  phase: Phase;
  s: number;
  timer: number;
  loops: number;
  born: number;
  step: number;
  hx: number;
  hz: number;
  shirt: number;
  skin: number;
}

const _m = new THREE.Matrix4();
const _qy = new THREE.Quaternion();
const _qp = new THREE.Quaternion();
const _qr = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _v = new THREE.Vector3();
const _sc = new THREE.Vector3();
const _col = new THREE.Color();
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_X = new THREE.Vector3(1, 0, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);
const _smp = { x: 0, y: 0, z: 0, tx: 0, tz: 1 };

function sampleAt(w: Walker, s: number): void {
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
  if (seg > 1e-6) {
    _smp.tx = (w.px[hi] - w.px[lo]) / seg;
    _smp.tz = (w.pz[hi] - w.pz[lo]) / seg;
  }
}

function catmull(p0: number, p1: number, p2: number, p3: number, u: number): number {
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
}

function makeWalkerGeos(detail: MeshDetail): {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  lantern: THREE.BufferGeometry;
} {
  const segW = detail === 'high' ? 18 : detail === 'medium' ? 10 : 6;
  const segH = detail === 'high' ? 12 : detail === 'medium' ? 8 : 5;
  let body: THREE.BufferGeometry;
  if (detail === 'high') {
    const tunic = new THREE.CylinderGeometry(0.022, 0.046, BODY_H, segW).toNonIndexed();
    tunic.translate(0, BODY_H / 2, 0);
    tunic.deleteAttribute('uv');
    const shoulders = new THREE.SphereGeometry(0.032, segW, 8).toNonIndexed();
    shoulders.scale(1.05, 0.55, 0.85);
    shoulders.translate(0, BODY_H - 0.015, 0);
    shoulders.deleteAttribute('uv');
    body = merge([tunic, shoulders]);
    body.computeVertexNormals();
  } else {
    body = new THREE.CylinderGeometry(0.02, 0.045, BODY_H, segW);
    body.translate(0, BODY_H / 2, 0);
  }
  const head = new THREE.SphereGeometry(0.032, segW, segH);
  const lantern = new THREE.IcosahedronGeometry(0.022, detail === 'high' ? 1 : 0);
  return { body, head, lantern };
}

/** Resident people: one InstancedMesh each for bodies, heads and the night lanterns. */
export class Walkers {
  readonly group = new THREE.Group();
  private bodyGeo: THREE.BufferGeometry;
  private headGeo: THREE.BufferGeometry;
  private lanternGeo: THREE.BufferGeometry;
  private readonly body: THREE.InstancedMesh;
  private readonly head: THREE.InstancedMesh;
  private readonly lantern: THREE.InstancedMesh;
  private detail: MeshDetail = 'low';
  private list: Walker[] = [];
  private dests = new Map<string, string>();
  /** Called each time a walker passes the midpoint of a hex edge (e.g. to wear footpaths). */
  onTraverse: ((fromKey: string, toKey: string, amount: number) => void) | null = null;

  constructor(mats: Mats, detail: MeshDetail = 'low', castShadow = false) {
    this.detail = detail;
    const geos = makeWalkerGeos(detail);
    this.bodyGeo = geos.body;
    this.headGeo = geos.head;
    this.lanternGeo = geos.lantern;
    this.body = new THREE.InstancedMesh(this.bodyGeo, mats.walker, MAX_WALKERS);
    this.head = new THREE.InstancedMesh(this.headGeo, mats.walker, MAX_WALKERS);
    this.lantern = new THREE.InstancedMesh(this.lanternGeo, mats.lantern, MAX_WALKERS);
    this.body.userData.rtShadow = true;
    this.head.userData.rtShadow = true;
    this.lantern.userData.pointLight = { kind: 'lantern' };
    for (const m of [this.body, this.head, this.lantern]) {
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = m !== this.lantern && castShadow;
      m.receiveShadow = m !== this.lantern;
      this.group.add(m);
    }
    this.body.setColorAt(0, _col.set(0xffffff));
    this.head.setColorAt(0, _col.set(0xffffff));
  }

  /** Update walker mesh detail and shadow casting in place without disturbing active trips. */
  setGraphics(detail: MeshDetail, castShadow: boolean): void {
    this.body.castShadow = castShadow;
    this.head.castShadow = castShadow;
    if (detail === this.detail) return;
    this.detail = detail;
    const geos = makeWalkerGeos(detail);
    const oldBody = this.bodyGeo;
    const oldHead = this.headGeo;
    const oldLantern = this.lanternGeo;
    this.bodyGeo = geos.body;
    this.headGeo = geos.head;
    this.lanternGeo = geos.lantern;
    this.body.geometry = this.bodyGeo;
    this.head.geometry = this.headGeo;
    this.lantern.geometry = this.lanternGeo;
    oldBody.dispose();
    oldHead.dispose();
    oldLantern.dispose();
  }

  /** id -> destination key of the current walkers (feed back into planWalkers to keep trips stable). */
  destinations(): ReadonlyMap<string, string> {
    return this.dests;
  }

  get count(): number {
    return this.list.length;
  }

  clear(): void {
    this.list = [];
    this.dests = new Map();
    this.body.count = this.head.count = this.lantern.count = 0;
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
      const w = this.makeWalker(plan, sig, cellAt, seed, time);
      if (w) next.push(w);
    }
    this.list = next;
    this.dests = dests;
    next.forEach((w, i) => {
      this.body.setColorAt(i, _col.set(w.shirt));
      this.head.setColorAt(i, _col.set(w.skin));
    });
    this.body.count = this.head.count = this.lantern.count = next.length;
    if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true;
    if (this.head.instanceColor) this.head.instanceColor.needsUpdate = true;
  }

  private makeWalker(plan: WalkPlan, sig: string, cellAt: (key: string) => WalkGeo | undefined, seed: number, time: number): Walker | null {
    const cs: WalkGeo[] = [];
    for (const k of plan.cells) {
      const c = cellAt(k);
      if (!c) return null;
      cs.push(c);
    }
    if (cs.length < 2) return null;
    let hid = 7;
    for (let i = 0; i < plan.id.length; i++) hid = (Math.imul(hid, 31) + plan.id.charCodeAt(i)) | 0;
    const h = (k: number): number => hash(hid, k, seed);
    const lat = (0.05 + h(1) * 0.06) * (h(2) < 0.5 ? -1 : 1);
    const side = lat < 0 ? -1 : 1;

    // waypoints: door of home -> edge midpoints (swinging out around tiles with buildings) -> spot beside the destination
    const W: number[][] = [];
    const n = cs.length;
    const dirTo = (a: WalkGeo, b: WalkGeo): [number, number] => {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      return [dx / l, dz / l];
    };
    {
      const [dx, dz] = dirTo(cs[0], cs[1]);
      W.push([cs[0].x + dx * DOOR, cs[0].y, cs[0].z + dz * DOOR]);
    }
    for (let i = 1; i < n; i++) {
      const a = cs[i - 1];
      const b = cs[i];
      W.push([(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2]);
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
      } else {
        const [ix, iz] = dirTo(b, a);
        W.push([b.x + ix * DOOR, b.y, b.z + iz * DOOR]);
      }
    }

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
    // W[2e + 1] is the midpoint of edge e
    const edgeS = new Float32Array(n - 1);
    for (let e = 0; e < n - 1; e++) edgeS[e] = cum[segStart[2 * e + 1]];
    const dx0 = m > 1 ? px[1] - px[0] : 0;
    const dz0 = m > 1 ? pz[1] - pz[0] : 1;
    const l0 = Math.hypot(dx0, dz0) || 1;
    return {
      id: plan.id,
      hid,
      home: plan.home,
      dest: plan.dest,
      sig,
      n: m,
      cells: plan.cells,
      edgeS,
      ei: 0,
      px,
      py,
      pz,
      cum,
      len: cum[m - 1],
      lat,
      speed: 0.5 + h(3) * 0.18,
      rank: h(4) * 0.92,
      phase: 0,
      s: 0,
      timer: 0.2 + h(5) * 1.5,
      loops: 0,
      born: time,
      step: h(6) * 6.28,
      hx: dx0 / l0,
      hz: dz0 / l0,
      shirt: SHIRTS[Math.floor(h(7) * SHIRTS.length)],
      skin: SKINS[Math.floor(h(8) * SKINS.length)],
    };
  }

  /** Advance every walker and write instance matrices. dt = 0 re-poses without moving (snapshots). */
  update(dt: number, time: number, night: number): void {
    const list = this.list;
    if (!list.length) return;
    const activeFrac = 1 - 0.7 * night;
    const lanternAmt = smoothstep(0.25, 0.7, night);
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      let moving = false;
      if (dt > 0) {
        switch (w.phase) {
          case 0:
            w.timer -= dt;
            if (w.timer <= 0) {
              w.phase = 1;
              w.s = 0;
            }
            break;
          case 1:
            w.s += w.speed * dt;
            moving = true;
            if (w.s >= w.len) {
              w.s = w.len;
              w.phase = 2;
              w.timer = 1 + hash(w.hid, w.loops, 11) * 2;
            }
            break;
          case 2:
            w.timer -= dt;
            if (w.timer <= 0) w.phase = 3;
            break;
          default:
            w.s -= w.speed * dt;
            moving = true;
            if (w.s <= 0) {
              w.s = 0;
              w.phase = 0;
              w.loops++;
              w.timer = 0.8 + hash(w.hid, w.loops, 12) * 1.2;
            }
        }
        if (moving) {
          w.step += dt * w.speed * 11;
          if (this.onTraverse) this.reportEdges(w);
        }
      }
      const dir = w.phase === 3 ? -1 : 1;
      let scale = 0;
      if (w.phase !== 0) {
        // step out of / back into the door, fade in after spawn, thin out at night
        const door = easeOutCubic(clamp(w.s / 0.3));
        const spawn = clamp((time - w.born) / 0.7);
        const vis = clamp((activeFrac - w.rank) / 0.08);
        scale = door * spawn * vis * PERSON_SCALE;
      }
      if (scale < 0.003) {
        _m.makeScale(0.0001, 0.0001, 0.0001);
        this.body.setMatrixAt(i, _m);
        this.head.setMatrixAt(i, _m);
        this.lantern.setMatrixAt(i, _m);
        continue;
      }
      sampleAt(w, w.s);
      if (w.phase === 1 || w.phase === 3) {
        const tx = _smp.tx * dir;
        const tz = _smp.tz * dir;
        const wantYaw = Math.atan2(tx, tz);
        if (dt <= 0) {
          w.hx = tx;
          w.hz = tz;
        } else {
          const curYaw = Math.atan2(w.hx, w.hz);
          const diff = Math.atan2(Math.sin(wantYaw - curYaw), Math.cos(wantYaw - curYaw));
          const yaw = curYaw + diff * Math.min(1, dt * 10);
          w.hx = Math.sin(yaw);
          w.hz = Math.cos(yaw);
        }
      }
      const endFade = smoothstep(0, 0.2, Math.min(w.s, w.len - w.s));
      const latOff = w.lat * dir * endFade;
      const bob = w.phase === 1 || w.phase === 3 ? Math.abs(Math.sin(w.step)) * 0.012 : Math.sin(time * 2 + w.step) * 0.002;
      const lean = w.phase === 1 || w.phase === 3 ? 0.1 : 0;
      const sway = w.phase === 1 || w.phase === 3 ? Math.sin(w.step) * 0.07 : 0;
      _pos.set(_smp.x + _smp.tz * latOff, _smp.y + bob, _smp.z - _smp.tx * latOff);
      _qy.setFromAxisAngle(AX_Y, Math.atan2(w.hx, w.hz));
      _qp.setFromAxisAngle(AX_X, lean);
      _qr.setFromAxisAngle(AX_Z, sway);
      _qy.multiply(_qp).multiply(_qr);
      _sc.setScalar(scale);
      _m.compose(_pos, _qy, _sc);
      this.body.setMatrixAt(i, _m);
      _v.set(0, HEAD_Y, 0.004).multiplyScalar(scale).applyQuaternion(_qy).add(_pos);
      _m.compose(_v, _qy, _sc);
      this.head.setMatrixAt(i, _m);
      const ls = scale * lanternAmt * (0.9 + 0.1 * Math.sin(time * 9 + w.step * 3));
      if (ls < 0.01) {
        _m.makeScale(0.0001, 0.0001, 0.0001);
      } else {
        _v.set(0.065, 0.07, 0.035).multiplyScalar(scale).applyQuaternion(_qy).add(_pos);
        _sc.setScalar(ls);
        _m.compose(_v, _qy, _sc);
      }
      this.lantern.setMatrixAt(i, _m);
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.head.instanceMatrix.needsUpdate = true;
    this.lantern.instanceMatrix.needsUpdate = true;
  }

  /** Report every edge midpoint the walker has crossed since the last call. */
  private reportEdges(w: Walker): void {
    const cb = this.onTraverse!;
    const E = w.edgeS.length;
    while (w.ei < E && w.edgeS[w.ei] <= w.s) {
      cb(w.cells[w.ei], w.cells[w.ei + 1], 1);
      w.ei++;
    }
    while (w.ei > 0 && w.edgeS[w.ei - 1] > w.s) {
      w.ei--;
      cb(w.cells[w.ei + 1], w.cells[w.ei], 1);
    }
  }

  dispose(): void {
    this.bodyGeo.dispose();
    this.headGeo.dispose();
    this.lanternGeo.dispose();
    this.body.dispose();
    this.head.dispose();
    this.lantern.dispose();
  }
}
