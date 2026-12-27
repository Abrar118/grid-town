import * as THREE from 'three';
import { hexLineBetween } from '../core/hex';
import type { Bridge, BridgeType, Cell, Hex, ShipRoute } from '../core/types';
import { DIRS, clamp, easeOutBack, hash, hexToWorld, keyOf } from './hex';
import type { Mats } from './materials';
import { materialFor, model, partMaterial } from './models';

/** Length of one deck section. */
const SEG = 0.8;
/** How far from the land hex centre the deck starts. */
export const END_INSET = 0.55;
const CAMBER = 0.12;
export const DECK_LIFT = 0.07;
/** The rail deck of a double bridge sits this far above its road deck. */
export const UPPER_DECK = 0.42;
const SEA_Y = -0.25;
const STEP_DELAY = 0.15;
const STEP_DUR = 0.4;
/** A bridge builds itself in at most this long, however long it is. */
const BUILD_MAX = 3;
/** One pier under every this many sections. */
const PIER_EVERY = 3;

const BRIDGE_MODEL: Record<BridgeType, string> = { timber: 'bridge0', stone: 'bridge1', steel: 'bridge2', road: 'bridge3', rail: 'bridge4', double: 'bridge5' };

/** The straight line a bridge's deck follows, from the centre of one land hex to the other. */
export interface DeckLine {
  ax: number;
  az: number;
  /** Unit direction from `from` to `to`. */
  ux: number;
  uz: number;
  dist: number;
  ya: number;
  yb: number;
}

export function deckLine(from: Hex, to: Hex, ya: number, yb: number): DeckLine {
  const a = hexToWorld(from.q, from.r);
  const b = hexToWorld(to.q, to.r);
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  return { ax: a.x, az: a.z, ux: (b.x - a.x) / dist, uz: (b.z - a.z) / dist, dist, ya, yb };
}

/** Deck top at distance `s` from the `from` hex centre. */
export function deckPoint(l: DeckLine, s: number): { x: number; y: number; z: number } {
  const t = s / l.dist;
  return { x: l.ax + l.ux * s, y: l.ya + (l.yb - l.ya) * t + DECK_LIFT + CAMBER * Math.sin(Math.PI * t), z: l.az + l.uz * s };
}

/** Where a crossed hex lies along the deck: its centre projected onto the line, kept on the deck. */
export function deckDistance(l: DeckLine, h: Hex): number {
  const p = hexToWorld(h.q, h.r);
  return clamp((p.x - l.ax) * l.ux + (p.z - l.az) * l.uz, END_INSET, l.dist - END_INSET);
}

/** Seconds between two sections appearing. */
export const stepDelay = (count: number): number => Math.min(STEP_DELAY, (BUILD_MAX - STEP_DUR) / Math.max(1, count - 1));

export { hexLineBetween };

/** Shortest hex path through open water between the sea hexes next to two harbor cells, or null when blocked. */
export function seaPath(cells: Record<string, Cell>, a: Hex, b: Hex, limit = 9): Hex[] | null {
  const open = (q: number, r: number): boolean => {
    if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) > limit) return false;
    const c = cells[keyOf(q, r)];
    return !c || c.terrain === 'water';
  };
  const goal = new Set<string>();
  for (const [dq, dr] of DIRS) if (open(b.q + dq, b.r + dr)) goal.add(keyOf(b.q + dq, b.r + dr));
  const parent = new Map<string, string | null>();
  const queue: Hex[] = [];
  for (const [dq, dr] of DIRS) {
    const h = { q: a.q + dq, r: a.r + dr };
    if (open(h.q, h.r)) {
      parent.set(keyOf(h.q, h.r), null);
      queue.push(h);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const h = queue[i];
    const k = keyOf(h.q, h.r);
    if (goal.has(k)) {
      const path: Hex[] = [];
      for (let c: string | null | undefined = k; c; c = parent.get(c)) {
        const [q, r] = c.split(',').map(Number);
        path.push({ q, r });
      }
      return path.reverse();
    }
    for (const [dq, dr] of DIRS) {
      const nk = keyOf(h.q + dq, h.r + dr);
      if (parent.has(nk) || !open(h.q + dq, h.r + dr)) continue;
      parent.set(nk, k);
      queue.push({ q: h.q + dq, r: h.r + dr });
    }
  }
  return null;
}

interface Piece {
  x: number;
  y: number;
  z: number;
  /** Stretch along the deck. */
  sx: number;
  slope: number;
  start: number;
}

interface PieceSet {
  meshes: THREE.InstancedMesh[];
  pieces: Piece[];
}

interface BridgeItem {
  id: string;
  type: BridgeType;
  group: THREE.Group;
  sets: PieceSet[];
  yaw: number;
  /** Time the build animation started; -1 once finished. */
  t0: number;
  /** Seconds until the last piece has landed. */
  dur: number;
  line: DeckLine;
  sea: Hex[];
}

interface Boat {
  id: string;
  mesh: THREE.Mesh;
  /** Polyline xz pairs and cumulative length. */
  pts: number[];
  cum: number[];
  len: number;
  phase: number;
  yaw: number;
}

const BOAT_SPEED = 1.15;
const BOAT_DWELL = 1.2;

const bridgeId = (b: Bridge): string => `${b.from.q},${b.from.r}>${b.to.q},${b.to.r}`;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Bridges, ship routes with their boats, and the bridge-targeting preview. Models are shared. */
export class SeaLinks {
  readonly group = new THREE.Group();
  private readonly bridgeGroup = new THREE.Group();
  private readonly boatGroup = new THREE.Group();
  private readonly bridges = new Map<string, BridgeItem>();
  private readonly deck = new Map<string, { x: number; y: number; z: number }>();
  private readonly boats = new Map<string, Boat>();
  private bridgeSig = '';
  private shipSig = '';

  // targeting preview
  private readonly ringGeo: THREE.BufferGeometry;
  private readonly fillGeo: THREE.BufferGeometry;
  private readonly previewMats = [
    ...[0x59f08a, 0xff5a4d].map((c) => [
      new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false }),
    ]),
  ];
  private readonly previewSlots: { group: THREE.Group; ring: THREE.Mesh; fill: THREE.Mesh }[] = [];

  constructor(private readonly mats: Mats) {
    this.group.add(this.bridgeGroup, this.boatGroup);
    const ring = new THREE.RingGeometry(0.62, 0.8, 6, 1, Math.PI / 6, Math.PI * 2);
    ring.rotateX(-Math.PI / 2);
    const fill = new THREE.CircleGeometry(0.8, 6, Math.PI / 6);
    fill.rotateX(-Math.PI / 2);
    this.ringGeo = ring;
    this.fillGeo = fill;
  }

  /** Drop everything (the map was rebuilt); the next setBridges / setShips starts from scratch. */
  reset(): void {
    for (const b of this.bridges.values()) this.removeBridge(b);
    for (const b of this.boats.values()) this.boatGroup.remove(b.mesh);
    this.bridges.clear();
    this.boats.clear();
    this.deck.clear();
    this.bridgeSig = this.shipSig = '';
    for (const s of this.previewSlots) s.group.visible = false;
  }

  // ------------------------------------------------------------ bridges

  /** Deck foot position over a crossed hex (only once its bridge is built; never on a rail bridge), for residents. */
  deckAt(key: string): { x: number; y: number; z: number } | undefined {
    return this.deck.get(key);
  }

  /** True while the bridge's build animation runs. */
  isBuilding(b: Bridge): boolean {
    return (this.bridges.get(bridgeId(b))?.t0 ?? -1) >= 0;
  }

  get animating(): boolean {
    for (const b of this.bridges.values()) if (b.t0 >= 0) return true;
    return false;
  }

  /**
   * Sync with state.bridges. `topY(key)` is the land tile top of a hex and `look` the type each bridge is drawn as.
   * New bridges animate in section by section (instant: appear at once, used on the first sync of a map).
   * A bridge whose type changed is swapped at once.
   */
  setBridges(bridges: readonly Bridge[], topY: (key: string) => number | undefined, look: (b: Bridge) => BridgeType, instant: boolean, time: number): void {
    const types = bridges.map(look);
    const sig = bridges.map((b, i) => `${bridgeId(b)}:${types[i]}`).join(';');
    if (sig === this.bridgeSig) return;
    this.bridgeSig = sig;
    const want = new Set(bridges.map(bridgeId));
    for (const [id, item] of this.bridges) {
      if (want.has(id)) continue;
      this.removeBridge(item);
      this.bridges.delete(id);
    }
    bridges.forEach((b, i) => {
      const id = bridgeId(b);
      const old = this.bridges.get(id);
      if (old && old.type === types[i]) return;
      if (old) {
        this.removeBridge(old);
        this.bridges.delete(id);
      }
      const item = this.makeBridge(b, id, topY, types[i]);
      if (!item) return;
      if (!instant && !old) {
        item.t0 = time;
        this.placeBridge(item, 0);
      }
      this.bridges.set(id, item);
      this.bridgeGroup.add(item.group);
    });
    this.rebuildDeck();
  }

  private removeBridge(item: BridgeItem): void {
    this.bridgeGroup.remove(item.group);
    for (const set of item.sets) for (const m of set.meshes) m.dispose();
  }

  private rebuildDeck(): void {
    this.deck.clear();
    for (const item of this.bridges.values()) {
      if (item.t0 >= 0 || item.type === 'rail') continue;
      for (const h of item.sea) this.deck.set(keyOf(h.q, h.r), deckPoint(item.line, deckDistance(item.line, h)));
    }
  }

  private makeBridge(b: Bridge, id: string, topY: (key: string) => number | undefined, type: BridgeType): BridgeItem | null {
    const ya = topY(keyOf(b.from.q, b.from.r));
    const yb = topY(keyOf(b.to.q, b.to.r));
    if (ya === undefined || yb === undefined) return null;
    const line = deckLine(b.from, b.to, ya, yb);
    const total = line.dist - 2 * END_INSET;
    const count = Math.max(2, Math.round(total / SEG));
    const segL = total / count;
    const delay = stepDelay(count);
    const name = BRIDGE_MODEL[type];
    const slopeAt = (s: number): number => (yb - ya) / line.dist + ((CAMBER * Math.PI) / line.dist) * Math.cos((Math.PI * s) / line.dist);
    const decks: Piece[] = [];
    for (let i = 0; i < count; i++) {
      const s = END_INSET + (i + 0.5) * segL;
      decks.push({ ...deckPoint(line, s), sx: segL / SEG, slope: Math.atan(slopeAt(s)), start: i * delay });
    }
    const group = new THREE.Group();
    const item: BridgeItem = { id, type, group, sets: [], yaw: -Math.atan2(line.uz, line.ux), t0: -1, dur: (count - 1) * delay + STEP_DUR, line, sea: b.sea };
    item.sets.push(this.pieceSet(name, decks, group));
    if (count > PIER_EVERY) {
      // a pier's cap meets the lowest part of the section it carries
      const geo = model(name).parts.lit;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const under = Math.min(-0.02, geo.boundingBox!.min.y + 0.02);
      const piers: Piece[] = [];
      for (let i = PIER_EVERY; i < count; i += PIER_EVERY) {
        const p = deckPoint(line, END_INSET + i * segL);
        piers.push({ x: p.x, y: p.y + under, z: p.z, sx: 1, slope: 0, start: i * delay });
      }
      item.sets.push(this.pieceSet('pier0', piers, group));
    }
    this.placeBridge(item, item.dur);
    // bounds of the finished bridge, so culling stays right while it builds
    for (const set of item.sets) for (const m of set.meshes) m.computeBoundingSphere();
    return item;
  }

  private pieceSet(name: string, pieces: Piece[], group: THREE.Group): PieceSet {
    const meshes = Object.entries(model(name).parts).map(([part, geo]) => {
      const m = new THREE.InstancedMesh(geo, partMaterial(name, part, this.mats), pieces.length);
      m.castShadow = part !== 'glow' && part !== 'glass' && part !== 'win';
      m.receiveShadow = true;
      group.add(m);
      return m;
    });
    return { meshes, pieces };
  }

  /** Poses every piece as it is `age` seconds into the build animation. */
  private placeBridge(item: BridgeItem, age: number): void {
    for (const set of item.sets) {
      for (let i = 0; i < set.pieces.length; i++) {
        const s = set.pieces[i];
        const u = age >= item.dur ? 1 : (age - s.start) / STEP_DUR;
        const k = u <= 0 ? 0 : u >= 1 ? 1 : easeOutBack(u);
        _e.set(0, item.yaw, s.slope, 'YZX');
        _m.compose(_p.set(s.x, s.y + (1 - clamp(u)) * 0.45, s.z), _q.setFromEuler(_e), _s.set(s.sx * k, k, k));
        for (const m of set.meshes) m.setMatrixAt(i, _m);
      }
      for (const m of set.meshes) m.instanceMatrix.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------ ships

  /** Sync boats with the active ship routes: one boat per route, sailing back and forth through open water. */
  setShips(routes: readonly ShipRoute[], cells: Record<string, Cell>): void {
    const sig = routes.map((r) => `${r.from.q},${r.from.r}-${r.to.q},${r.to.r}`).join(';');
    if (sig === this.shipSig) return;
    this.shipSig = sig;
    for (const boat of this.boats.values()) this.boatGroup.remove(boat.mesh);
    this.boats.clear();
    for (const r of routes) {
      const id = `${r.from.q},${r.from.r}-${r.to.q},${r.to.r}`;
      if (this.boats.has(id)) continue;
      const path = seaPath(cells, r.from, r.to);
      if (!path) continue;
      const raw = path.map((h) => hexToWorld(h.q, h.r));
      if (raw.length === 1) raw.push({ x: raw[0].x + 0.6, z: raw[0].z });
      // one round of corner cutting for gentle turns
      const pts: number[] = [raw[0].x, raw[0].z];
      for (let i = 0; i < raw.length - 1; i++) {
        const a = raw[i];
        const b = raw[i + 1];
        pts.push(a.x * 0.75 + b.x * 0.25, a.z * 0.75 + b.z * 0.25, a.x * 0.25 + b.x * 0.75, a.z * 0.25 + b.z * 0.75);
      }
      pts.push(raw[raw.length - 1].x, raw[raw.length - 1].z);
      const cum = [0];
      for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
      const mesh = new THREE.Mesh(model('tradeboat0').parts.lit, materialFor('tradeboat0', 'lit'));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.scale.setScalar(1.25);
      this.boatGroup.add(mesh);
      this.boats.set(id, { id, mesh, pts, cum, len: cum[cum.length - 1], phase: hash(r.from.q, r.from.r, r.to.q, r.to.r) * 5, yaw: 0 });
    }
  }

  // ------------------------------------------------------------ preview

  /** Green (valid) or red (invalid) hexes over the endpoints and the sea between. `from` or `to` null clears. */
  setPreview(from: Hex | null, to: Hex | null, valid: boolean, topY: (key: string) => number | undefined): void {
    if (!from || !to) return this.setPreviewHexes([], valid, topY);
    this.setPreviewHexes([from, ...hexLineBetween(from, to), to], valid, topY);
  }

  /** Highlights any set of hexes (green when valid, red when not); an empty list clears. Used for island footprints. */
  setPreviewHexes(hexes: Hex[], valid: boolean, topY: (key: string) => number | undefined): void {
    for (const s of this.previewSlots) s.group.visible = false;
    const m = this.previewMats[valid ? 0 : 1];
    hexes.forEach((h, i) => {
      let slot = this.previewSlots[i];
      if (!slot) {
        const group = new THREE.Group();
        const ring = new THREE.Mesh(this.ringGeo, m[0]);
        const fill = new THREE.Mesh(this.fillGeo, m[1]);
        ring.renderOrder = 7;
        fill.renderOrder = 6;
        fill.position.y = -0.005;
        group.add(fill, ring);
        this.group.add(group);
        slot = { group, ring, fill };
        this.previewSlots.push(slot);
      }
      slot.ring.material = m[0];
      slot.fill.material = m[1];
      const { x, z } = hexToWorld(h.q, h.r);
      const y = topY(keyOf(h.q, h.r));
      slot.group.position.set(x, y === undefined ? SEA_Y + 0.12 : y + 0.04, z);
      slot.group.visible = true;
    });
  }

  // ------------------------------------------------------------ per frame (no allocations)

  /** Returns true in the frame a bridge is finished. */
  update(dt: number, time: number): boolean {
    let finished = false;
    for (const b of this.bridges.values()) {
      if (b.t0 < 0) continue;
      const age = time - b.t0;
      this.placeBridge(b, age);
      if (age >= b.dur) {
        b.t0 = -1;
        finished = true;
        this.rebuildDeck();
      }
    }
    const k = Math.min(1, dt * 3);
    for (const boat of this.boats.values()) {
      const leg = boat.len / BOAT_SPEED;
      const cycle = 2 * (leg + BOAT_DWELL);
      const p = (((time + boat.phase) % cycle) + cycle) % cycle;
      let d: number;
      let dir = 1;
      if (p < leg) d = p * BOAT_SPEED;
      else if (p < leg + BOAT_DWELL) d = boat.len;
      else if (p < 2 * leg + BOAT_DWELL) {
        d = boat.len - (p - leg - BOAT_DWELL) * BOAT_SPEED;
        dir = -1;
      } else {
        d = 0;
        dir = 1;
      }
      if (p >= leg && p < leg + BOAT_DWELL) dir = -1; // turn around while docked
      let i = 1;
      while (i < boat.cum.length - 1 && boat.cum[i] < d) i++;
      const seg = boat.cum[i] - boat.cum[i - 1] || 1;
      const u = clamp((d - boat.cum[i - 1]) / seg);
      const x0 = boat.pts[(i - 1) * 2];
      const z0 = boat.pts[(i - 1) * 2 + 1];
      const x1 = boat.pts[i * 2];
      const z1 = boat.pts[i * 2 + 1];
      const target = -Math.atan2((z1 - z0) * dir, (x1 - x0) * dir);
      let diff = target - boat.yaw;
      diff -= Math.PI * 2 * Math.round(diff / (Math.PI * 2));
      boat.yaw += diff * k;
      const bob = Math.sin(time * 1.7 + boat.phase) * 0.025;
      boat.mesh.position.set(x0 + (x1 - x0) * u, SEA_Y + 0.07 + bob, z0 + (z1 - z0) * u);
      boat.mesh.rotation.set(Math.sin(time * 1.3 + boat.phase) * 0.04, boat.yaw, Math.sin(time * 1.1 + boat.phase * 2) * 0.03);
    }
    return finished;
  }

  dispose(): void {
    this.reset();
    this.ringGeo.dispose();
    this.fillGeo.dispose();
    for (const m of this.previewMats) for (const x of m) x.dispose();
  }
}
