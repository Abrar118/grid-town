/**
 * Roads, railways, maglevs and fenced-off ground, plus the cars and trains that use them (docs/nuclear-age.md).
 * The graph, path-following and maglev-curve parts are pure and exported for tests.
 */
import * as THREE from 'three';
import type { BridgeType, BuildingKind, Hex, Way } from '../core/types';
import { DECK_LIFT, END_INSET, UPPER_DECK, deckLine, deckPoint } from './bridges';
import { BUILD_SCALE } from './buildings';
import type { MeshDetail, ShadowQuality } from './graphics';
import { DIRS, clamp, hexToWorld, keyOf, mulberry32 } from './hex';
import type { Mats } from './materials';
import { model, partMaterial } from './models';

const SEA_Y = -0.25;
/** Distance from a hex centre to the middle of an edge. */
const EDGE = Math.sqrt(3) / 2;
/** Height of the driving surface above the ground, per way (the models' tops are at 0, the rail ballast 0.058 deep). */
const SURF: Record<Way, number> = { road: 0.03, rail: 0.058 };
/** How far along a double bridge the train has climbed to the upper deck. */
const RAMP = 1.1;
/** A train stops this far short of the end of a dead-end track, so its nose stays on the rails. */
const BUFFER = 0.3;
/** How far before a node a vehicle starts to turn; the rest of the way it follows the straight track. */
const TURN = 0.4;
/** Cars keep this far right of the middle of the road. */
const LANE = 0.1;

// ------------------------------------------------------------------ the network

export interface NetNode {
  id: string;
  x: number;
  y: number;
  z: number;
  links: number[];
  /** Trains wait when they pass. */
  station: boolean;
  /** Which connected part of the network this node belongs to. */
  comp: number;
}

/** A strip of road or rail from a hex centre towards one neighbour (or up onto a bridge). */
export interface Stub {
  key: string;
  /** Direction on the ground, atan2(dz, dx). */
  angle: number;
  reach: number;
  /** Height gained by the far end. */
  rise: number;
  /** Height of the near end above the ground surface, for track raised over a double bridge's end. */
  base?: number;
  /** Stacking slot, so strips that overlap at the centre never share a height. */
  slot: number;
}

export interface Network {
  nodes: NetNode[];
  stubs: Stub[];
  /** Hex keys that get a junction piece. */
  hubs: string[];
  /** Total track length of each connected part. */
  comps: number[];
}

export interface NetBridge {
  from: Hex;
  to: Hex;
  type: BridgeType;
}

const carries = (type: BridgeType, way: Way): boolean => type === 'double' || type === way;

/**
 * The ends of double bridges that both a road and a railway reach (on the end hex or beside it). There the road uses
 * the hex on the ground and the railway flies over it, so both get onto the bridge.
 */
export function flyoverEnds(bridges: readonly NetBridge[], roads: readonly Hex[], rails: readonly Hex[], blocked: (key: string) => boolean = () => false): Hex[] {
  const sets = [roads, rails].map((list) => new Set(list.map((h) => keyOf(h.q, h.r))));
  const found = new Map<string, Hex>();
  for (const b of bridges) {
    if (b.type !== 'double') continue;
    for (const h of [b.from, b.to]) {
      const k = keyOf(h.q, h.r);
      const near = [k, ...DIRS.map(([dq, dr]) => keyOf(h.q + dq, h.r + dr))];
      if (!blocked(k) && sets.every((set) => near.some((n) => set.has(n)))) found.set(k, h);
    }
  }
  return [...found.values()];
}

/**
 * The graph vehicles drive on: way hexes joined to every touching hex of the same way, and every bridge that carries
 * this kind of traffic (a double bridge carries trains on its upper deck). `topY` is the ground height of a hex and
 * `over` the hexes from flyoverEnds, which both kinds use: the road on the ground, the railway at upper-deck height.
 */
export function buildNetwork(way: Way, hexes: readonly Hex[], bridges: readonly NetBridge[], topY: (key: string) => number | undefined, stations: ReadonlySet<string> = new Set(), over: readonly Hex[] = []): Network {
  const net: Network = { nodes: [], stubs: [], hubs: [], comps: [] };
  const index = new Map<string, number>();
  const own = new Set(hexes.map((h) => keyOf(h.q, h.r)));
  const extra = over.filter((h) => !own.has(keyOf(h.q, h.r)));
  const ways = new Set([...own, ...extra.map((h) => keyOf(h.q, h.r))]);
  /** Height of the flyover above the ground surface, per raised hex. */
  const lifts = new Map(way === 'rail' ? over.map((h) => [keyOf(h.q, h.r), DECK_LIFT + UPPER_DECK - SURF.rail]) : []);
  const node = (id: string, x: number, y: number, z: number): number => {
    let i = index.get(id);
    if (i === undefined) {
      i = net.nodes.push({ id, x, y, z, links: [], station: false, comp: -1 }) - 1;
      index.set(id, i);
    }
    return i;
  };
  const hexNode = (h: Hex): number => {
    const k = keyOf(h.q, h.r);
    const known = index.get(k);
    if (known !== undefined) return known;
    const p = hexToWorld(h.q, h.r);
    const i = node(k, p.x, (topY(k) ?? 0) + SURF[way] + (lifts.get(k) ?? 0), p.z);
    net.nodes[i].station = way === 'rail' && !lifts.has(k) && DIRS.some(([dq, dr]) => stations.has(keyOf(h.q + dq, h.r + dr)));
    net.hubs.push(k);
    return i;
  };
  const link = (a: number, b: number): void => {
    if (a === b || net.nodes[a].links.includes(b)) return;
    net.nodes[a].links.push(b);
    net.nodes[b].links.push(a);
  };

  for (const h of [...hexes, ...extra]) {
    const k = keyOf(h.q, h.r);
    const y = topY(k);
    if (y === undefined) continue;
    const a = hexNode(h);
    const lift = lifts.get(k) ?? 0;
    const spur = !DIRS.some(([dq, dr]) => ways.has(keyOf(h.q + dq, h.r + dr)));
    DIRS.forEach(([dq, dr], d) => {
      const n = { q: h.q + dq, r: h.r + dr };
      const nk = keyOf(n.q, n.r);
      const joined = ways.has(nk) && topY(nk) !== undefined;
      // a station's edge gets track only from a hex that is itself a railway
      if (!joined && !(way === 'rail' && stations.has(nk) && own.has(k))) return;
      const p = hexToWorld(dq, dr);
      const stub: Stub = { key: k, angle: Math.atan2(p.z, p.x), reach: EDGE, rise: joined ? Math.max(0, topY(nk)! - y) : 0, slot: d };
      net.stubs.push(stub);
      const other = lifts.get(nk) ?? 0;
      if (lift || (joined && other)) {
        // a ramp: straight from one hex's height to the other's, met half way at the edge; down to the station's edge
        stub.base = lift;
        stub.rise = joined ? (topY(nk)! + other - y - lift) / 2 : -lift;
      }
      if (joined) link(a, hexNode(n));
      // with no railway beside it, the ramp to the station is where trains end up
      else if (lift && spur) link(a, node(`${k}|${d}`, net.nodes[a].x + p.x / 2, y + SURF.rail, net.nodes[a].z + p.z / 2));
    });
  }

  const mine = bridges.filter((b) => carries(b.type, way));
  const ends = new Map<string, number>();
  for (const b of mine) for (const h of [b.from, b.to]) ends.set(keyOf(h.q, h.r), (ends.get(keyOf(h.q, h.r)) ?? 0) + 1);
  mine.forEach((b) => {
    const fk = keyOf(b.from.q, b.from.r);
    const tk = keyOf(b.to.q, b.to.r);
    const ya = topY(fk);
    const yb = topY(tk);
    if (ya === undefined || yb === undefined) return;
    const line = deckLine(b.from, b.to, ya, yb);
    const upper = way === 'rail' && b.type === 'double' ? UPPER_DECK : 0;
    // a land end joins the ground network when something else is there; a lone end just stops at the deck's start
    const joinA = ways.has(fk) || ends.get(fk)! > 1;
    const joinB = ways.has(tk) || ends.get(tk)! > 1;
    const liftA = lifts.get(fk) ?? 0;
    const liftB = lifts.get(tk) ?? 0;
    const climb = upper ? Math.min(RAMP, line.dist / 2 - 0.2) : END_INSET;
    // a flyover is already at the upper deck's height, so there is no climb along the bridge
    const first = joinA && !liftA ? climb : END_INSET;
    const last = line.dist - (joinB && !liftB ? climb : END_INSET);
    const n = Math.max(1, Math.ceil((last - first) / 1.6));
    const chain: number[] = [];
    if (joinA) chain.push(hexNode(b.from));
    for (let i = 0; i <= n; i++) {
      const p = deckPoint(line, first + ((last - first) * i) / n);
      chain.push(node(`${fk}>${tk}@${i}/${n}`, p.x, p.y + upper, p.z));
    }
    if (joinB) chain.push(hexNode(b.to));
    for (let i = 1; i < chain.length; i++) link(chain[i - 1], chain[i]);
    const angle = Math.atan2(line.uz, line.ux);
    const end = (key: string, angle: number, reach: number, y: number, lift: number): Stub =>
      ({ key, angle, reach, rise: y + upper - SURF[way] - lift, slot: 6, ...(lift ? { base: lift } : {}) });
    if (joinA) net.stubs.push(end(fk, angle, first + 0.02, deckPoint(line, first).y - ya, liftA));
    if (joinB) net.stubs.push(end(tk, angle + Math.PI, line.dist - last + 0.02, deckPoint(line, last).y - yb, liftB));
  });

  // a single hex on its own still looks like a piece of road or track
  for (const k of net.hubs) {
    if (net.stubs.some((s) => s.key === k)) continue;
    net.stubs.push({ key: k, angle: 0, reach: EDGE * 0.7, rise: 0, slot: 0 }, { key: k, angle: Math.PI, reach: EDGE * 0.7, rise: 0, slot: 3 });
  }

  // no junction disc in the middle of a straight run: its two strips already meet end to end
  net.hubs = net.hubs.filter((k) => {
    const mine = net.stubs.filter((s) => s.key === k);
    return mine.length !== 2 || Math.cos(mine[0].angle - mine[1].angle) > -0.99;
  });

  for (let s = 0; s < net.nodes.length; s++) {
    if (net.nodes[s].comp >= 0) continue;
    const c = net.comps.length;
    let length = 0;
    const queue = [s];
    net.nodes[s].comp = c;
    for (let i = 0; i < queue.length; i++) {
      const a = net.nodes[queue[i]];
      for (const j of a.links) {
        const b = net.nodes[j];
        length += Math.hypot(b.x - a.x, b.z - a.z) / 2;
        if (b.comp < 0) {
          b.comp = c;
          queue.push(j);
        }
      }
    }
    net.comps.push(length);
  }
  return net;
}

// ------------------------------------------------------------------ path following

const STEPS = 8;
const CAP = 160;
const SEGS = 40;

export interface Point {
  x: number;
  y: number;
  z: number;
}

/**
 * The stretch of path a vehicle is on: a polyline with running length, grown node by node at the head and dropped at
 * the tail. Each piece is a curve from one edge's middle to the next, bent towards the node between them, so turns are
 * smooth. `seq` holds the nodes passed, newest last.
 */
export class Trail {
  private readonly p = new Float32Array(CAP * 4);
  private n = 0;
  private readonly count = new Uint8Array(SEGS);
  /** A dead-end tip: a half piece that passes no new node. */
  private readonly tip = new Uint8Array(SEGS);
  private segs = 0;
  readonly seq = new Int32Array(SEGS + 2);
  seqN = 0;
  /** The head is at a dead end (tracks without a turning circle). */
  atEnd = false;

  get total(): number {
    return this.n ? this.p[(this.n - 1) * 4 + 3] : 0;
  }

  start(net: Network, a: number, b: number, lane: number): void {
    this.n = this.segs = 0;
    this.atEnd = false;
    this.seq[0] = a;
    this.seq[1] = b;
    this.seqN = 2;
    const A = net.nodes[a];
    const B = net.nodes[b];
    const dx = B.x - A.x;
    const dz = B.z - A.z;
    const l = Math.hypot(dx, dz) || 1;
    this.push((A.x + B.x) / 2 - (dz / l) * lane, (A.y + B.y) / 2, (A.z + B.z) / 2 + (dx / l) * lane);
  }

  private push(x: number, y: number, z: number): void {
    const i = this.n * 4;
    const q = this.p;
    q[i + 3] = this.n ? q[i - 1] + Math.hypot(x - q[i - 4], y - q[i - 3], z - q[i - 2]) : 0;
    q[i] = x;
    q[i + 1] = y;
    q[i + 2] = z;
    this.n++;
  }

  /** Running length at the end of the oldest piece, or Infinity when there is only one. */
  get firstEnd(): number {
    return this.segs > 1 ? this.p[this.count[0] * 4 + 3] : Infinity;
  }

  /** Drops the oldest piece and returns how much every running length moved down. */
  drop(): number {
    const c = this.count[0];
    const shift = this.p[c * 4 + 3];
    this.p.copyWithin(0, c * 4, this.n * 4);
    this.n -= c;
    for (let i = 0; i < this.n; i++) this.p[i * 4 + 3] -= shift;
    if (!this.tip[0]) {
      this.seq.copyWithin(0, 1, this.seqN);
      this.seqN--;
    }
    this.count.copyWithin(0, 1, this.segs);
    this.tip.copyWithin(0, 1, this.segs);
    this.segs--;
    return shift;
  }

  /**
   * Adds the next piece, choosing a way on at random (straight ahead is likelier). At a dead end, a lane makes a
   * U-turn; without a lane (trains) the path stops short of the end and `atEnd` is set.
   * Returns the node passed, or -1. Call `drop` when `full`.
   */
  extend(net: Network, lane: number, rng: () => number): number {
    const a = this.seq[this.seqN - 2];
    const b = this.seq[this.seqN - 1];
    const A = net.nodes[a];
    const B = net.nodes[b];
    const inx = B.x - A.x;
    const inz = B.z - A.z;
    const inl = Math.hypot(inx, inz) || 1;
    let sum = 0;
    for (const j of B.links) if (j !== a) sum += weight(net, a, b, j);
    let c = -1;
    let pick = rng() * sum;
    for (const j of B.links) {
      if (j === a) continue;
      c = j;
      if ((pick -= weight(net, a, b, j)) <= 0) break;
    }
    const mx = (A.x + B.x) / 2;
    const my = (A.y + B.y) / 2;
    const mz = (A.z + B.z) / 2;
    const dx = inx / inl;
    const dz = inz / inl;
    if (c < 0 && lane <= 0) {
      const back = Math.min(BUFFER, inl / 4);
      this.push(B.x - dx * back, B.y, B.z - dz * back);
      this.tip[this.segs] = 1;
      this.count[this.segs++] = 1;
      this.atEnd = true;
      return b;
    }
    if (c < 0) {
      // into the node, half a circle to the other lane, and back out
      const cx = B.x - dx * lane;
      const cz = B.z - dz * lane;
      for (let i = 0; i <= 5; i++) {
        const t = (i / 5) * Math.PI;
        const side = Math.cos(t) * lane;
        const fwd = Math.sin(t) * lane;
        this.push(cx - dz * side + dx * fwd, B.y, cz + dx * side + dz * fwd);
      }
      this.push(cx + dz * lane, B.y, cz - dx * lane);
      this.push(mx + dz * lane, my, mz - dx * lane);
      this.tip[this.segs] = 0;
      this.count[this.segs++] = 8;
      this.seq[this.seqN++] = a;
      return b;
    }
    const C = net.nodes[c];
    const px = (B.x + C.x) / 2;
    const py = (B.y + C.y) / 2;
    const pz = (B.z + C.z) / 2;
    // the turn starts and ends TURN from the node (or half way, on short edges)
    const ka = Math.min(1, TURN / (Math.hypot(B.x - mx, B.z - mz) || 1));
    const kc = Math.min(1, TURN / (Math.hypot(px - B.x, pz - B.z) || 1));
    const sx = B.x + (mx - B.x) * ka;
    const sy = B.y + (my - B.y) * ka;
    const sz = B.z + (mz - B.z) * ka;
    const ex = B.x + (px - B.x) * kc;
    const ey = B.y + (py - B.y) * kc;
    const ez = B.z + (pz - B.z) * kc;
    for (let i = 0; i <= STEPS - 2; i++) {
      const t = i / (STEPS - 2);
      const u = 1 - t;
      let tx = u * (B.x - sx) + t * (ex - B.x);
      let tz = u * (B.z - sz) + t * (ez - B.z);
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      this.push(u * u * sx + 2 * u * t * B.x + t * t * ex - tz * lane, u * u * sy + 2 * u * t * B.y + t * t * ey, u * u * sz + 2 * u * t * B.z + t * t * ez + tx * lane);
    }
    const ol = Math.hypot(px - B.x, pz - B.z) || 1;
    this.push(px - ((pz - B.z) / ol) * lane, py, pz + ((px - B.x) / ol) * lane);
    this.tip[this.segs] = 0;
    this.count[this.segs++] = STEPS;
    this.seq[this.seqN++] = c;
    return b;
  }

  get full(): boolean {
    return this.segs >= SEGS - 1 || this.n + STEPS >= CAP;
  }

  /** Turns the path around, so the old tail leads. */
  reverse(): void {
    const q = this.p;
    const total = this.total;
    for (let i = 0, j = this.n - 1; i <= j; i++, j--) {
      for (let k = 0; k < 3; k++) {
        const v = q[i * 4 + k];
        q[i * 4 + k] = q[j * 4 + k];
        q[j * 4 + k] = v;
      }
      const ci = q[i * 4 + 3];
      q[i * 4 + 3] = total - q[j * 4 + 3];
      q[j * 4 + 3] = total - ci;
    }
    this.seq.subarray(0, this.seqN).reverse();
    this.count.subarray(0, this.segs).reverse();
    this.tip.subarray(0, this.segs).reverse();
    this.atEnd = false;
  }

  /** The point at running length `d` (kept within the trail), written into `out`. */
  at(d: number, out: Point): Point {
    const q = this.p;
    let i = this.n - 1;
    while (i > 1 && q[(i - 1) * 4 + 3] > d) i--;
    const a = Math.max(0, i - 1) * 4;
    const b = Math.max(0, i) * 4;
    const u = clamp((d - q[a + 3]) / (q[b + 3] - q[a + 3] || 1));
    out.x = q[a] + (q[b] - q[a]) * u;
    out.y = q[a + 1] + (q[b + 1] - q[a + 1]) * u;
    out.z = q[a + 2] + (q[b + 2] - q[a + 2]) * u;
    return out;
  }

  /** Renumbers the nodes after the network was rebuilt; false when one of them is gone. */
  remap(to: (old: number) => number, net: Network): boolean {
    for (let i = 0; i < this.seqN; i++) {
      const j = to(this.seq[i]);
      if (j < 0) return false;
      this.seq[i] = j;
    }
    return net.nodes[this.seq[this.seqN - 1]].links.includes(this.seq[this.seqN - 2]);
  }
}

function weight(net: Network, a: number, b: number, c: number): number {
  const A = net.nodes[a];
  const B = net.nodes[b];
  const C = net.nodes[c];
  const d = ((B.x - A.x) * (C.x - B.x) + (B.z - A.z) * (C.z - B.z)) / (Math.hypot(B.x - A.x, B.z - A.z) * Math.hypot(C.x - B.x, C.z - B.z) || 1);
  return 1 + 3 * Math.max(0, d);
}

export interface Rider {
  trail: Trail;
  /** Where the leading part is, as running length on the trail. */
  s: number;
  v: number;
  speed: number;
  lane: number;
  /** Centre distance from the first to the last part of a train; 0 for a car. */
  length: number;
  wait: number;
  /** Running length at which to stop for a station. */
  stopAt: number;
  /** The train is running backwards: its engine pushes from the end. */
  flip: boolean;
}

const ACCEL = 0.9;

function grow(net: Network, r: Rider, rng: () => number): void {
  const t = r.trail;
  if (t.full) shift(r);
  const passed = t.extend(net, r.lane, rng);
  if (!r.lane && !t.atEnd && r.stopAt === Infinity && net.nodes[passed].station) r.stopAt = t.total - 0.7;
}

function shift(r: Rider): void {
  const d = r.trail.drop();
  r.s -= d;
  r.stopAt -= d;
}

function turnBack(r: Rider): void {
  const total = r.trail.total;
  r.trail.reverse();
  r.s = total - r.s + r.length;
  r.stopAt = Infinity;
  r.flip = !r.flip;
}

/** Puts a new vehicle on the edge from node `a` to node `b`, with its whole length already on the path. */
export function spawnRider(net: Network, a: number, b: number, o: { lane: number; length: number; speed: number }, rng: () => number): Rider {
  const r: Rider = { trail: new Trail(), s: 0, v: 0, speed: o.speed, lane: o.lane, length: o.length, wait: 0, stopAt: Infinity, flip: false };
  r.trail.start(net, a, b, o.lane);
  for (let i = 0; i < 24 && r.trail.total < o.length + 0.1; i++) {
    if (r.trail.atEnd) r.trail.reverse();
    grow(net, r, rng);
  }
  r.s = Math.min(o.length, r.trail.total);
  r.stopAt = Infinity;
  return r;
}

/** Moves a vehicle on by `dt` seconds: speeds up and brakes softly, waits at stations, turns back at dead ends. */
export function advance(net: Network, r: Rider, dt: number, rng: () => number, limit = Infinity): void {
  if (r.wait > 0) {
    r.wait -= dt;
    return;
  }
  const t = r.trail;
  for (let i = 0; i < 4 && !t.atEnd && r.s + 0.9 > t.total; i++) grow(net, r, rng);
  let target = Math.min(r.speed, limit);
  const end = Math.min(r.stopAt, t.atEnd ? t.total : Infinity);
  if (end < Infinity) target = Math.min(target, Math.sqrt(2 * ACCEL * Math.max(0, end - r.s)) + 0.04);
  r.v += clamp(target - r.v, -ACCEL * 3 * dt, ACCEL * dt);
  r.s = Math.min(r.s + r.v * dt, t.total);
  if (r.s >= r.stopAt) {
    r.s = r.stopAt;
    r.v = 0;
    r.wait = 2.5;
    r.stopAt = Infinity;
  } else if (t.atEnd && r.s >= t.total - 1e-4) {
    r.v = 0;
    r.wait = 1.2;
    turnBack(r);
  }
  while (t.firstEnd < r.s - r.length - 0.6) shift(r);
}

// ------------------------------------------------------------------ maglev curve

export interface Track {
  /** Evenly spaced points, xyz. */
  pts: Float32Array;
  /** Distance between two points. */
  step: number;
  length: number;
}

/** The direction a maglev leaves the building on hex `k`: that of the first line ending there (0 when none does). */
export function lineHeading(lines: readonly { from: Hex; to: Hex; path: readonly Hex[] }[], k: string): number {
  for (const l of lines) {
    const fromHere = keyOf(l.from.q, l.from.r) === k;
    if ((!fromHere && keyOf(l.to.q, l.to.r) !== k) || l.path.length < 2) continue;
    const a = hexToWorld(l.path[fromHere ? 0 : l.path.length - 1].q, l.path[fromHere ? 0 : l.path.length - 1].r);
    const next = l.path[fromHere ? 1 : l.path.length - 2];
    const b = hexToWorld(next.q, next.r);
    return Math.atan2(b.z - a.z, b.x - a.x);
  }
  return 0;
}

/** Height of a maglev track above the ground at an end building drawn at `scale`. */
export const maglevHeight = (scale: number): number => 1.35 * scale;

/**
 * A smooth curve through the hexes of a maglev line, 1.35 (times the building scale) above ground or sea. It starts and
 * ends `inset` away from the end buildings' centres, at the height their docking arches have.
 */
export function maglevTrack(path: readonly Hex[], topY: (key: string) => number | undefined, ends: { inset: number; scale: number; dock?: boolean }[]): Track {
  const ground = (h: Hex): number => Math.max(SEA_Y, topY(keyOf(h.q, h.r)) ?? SEA_Y);
  const high = maglevHeight(BUILD_SCALE);
  const pts = path.map((h) => {
    const p = hexToWorld(h.q, h.r);
    return new THREE.Vector3(p.x, ground(h) + high, p.z);
  });
  // hex lines zigzag: pull each point towards its neighbours, so the track sweeps instead
  for (let pass = 0; pass < 3; pass++) {
    let before = pts[0].clone();
    for (let i = 1; i < pts.length - 1; i++) {
      const here = pts[i].clone();
      pts[i].x = (before.x + 2 * here.x + pts[i + 1].x) / 4;
      pts[i].z = (before.z + 2 * here.z + pts[i + 1].z) / 4;
      before = here;
    }
  }
  let span = 0;
  for (let i = 1; i < pts.length; i++) span += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  // cut the first and last `inset` off the line, then hang the new ends at their building's height
  const trim = (list: THREE.Vector3[], end: { inset: number; scale: number; dock?: boolean }, h: Hex): THREE.Vector3[] => {
    const inset = Math.min(end.inset, span * 0.4);
    const centre = list[0];
    let i = 1;
    while (i < list.length - 1 && Math.hypot(list[i].x - centre.x, list[i].z - centre.z) <= inset + 0.2) i++;
    const dir = list[i].clone().sub(centre).setY(0).normalize();
    // docks face the six neighbours, so come in to the nearest one
    if (end.dock) {
      const a = Math.round(Math.atan2(dir.z, dir.x) / (Math.PI / 3)) * (Math.PI / 3);
      dir.set(Math.cos(a), 0, Math.sin(a));
    }
    const at = centre.clone().addScaledVector(dir, inset);
    at.y = ground(h) + maglevHeight(end.scale);
    return [at, ...list.slice(i)];
  };
  const a = trim(pts, ends[0], path[0]);
  const b = trim(a.slice().reverse(), ends[1], path[path.length - 1]).reverse();
  if (b.length === 2) b.splice(1, 0, b[0].clone().lerp(b[1], 0.5));
  const curve = new THREE.CatmullRomCurve3(b, false, 'centripetal');
  const length = curve.getLength();
  const n = Math.max(2, Math.ceil(length / 0.2));
  const out = new Float32Array((n + 1) * 3);
  curve.getSpacedPoints(n).forEach((p, i) => p.toArray(out, i * 3));
  return { pts: out, step: length / n, length };
}

export function trackPoint(t: Track, d: number, out: Point): Point {
  const f = clamp(d / t.step, 0, t.pts.length / 3 - 1);
  const i = Math.min(Math.floor(f), t.pts.length / 3 - 2);
  const u = f - i;
  const a = i * 3;
  out.x = t.pts[a] + (t.pts[a + 3] - t.pts[a]) * u;
  out.y = t.pts[a + 1] + (t.pts[a + 4] - t.pts[a + 1]) * u;
  out.z = t.pts[a + 2] + (t.pts[a + 5] - t.pts[a + 2]) * u;
  return out;
}

// ------------------------------------------------------------------ drawing

/** What the renderer knows about a land hex; `lift` and `sink` follow hovering and locked land. */
export interface GroundCell {
  x: number;
  z: number;
  topY: number;
  lift: number;
  sink: number;
}

export interface TransitScene {
  roads: readonly Hex[];
  rails: readonly Hex[];
  tainted: readonly Hex[];
  bridges: readonly NetBridge[];
  maglevs: readonly { id: number; from: Hex; to: Hex; path: readonly Hex[]; powered: boolean }[];
  /** Building on a hex: stations, maglev ends and places a pylon can't stand. */
  building(key: string): BuildingKind | undefined;
  cell(key: string): GroundCell | undefined;
}

interface TransitQuality {
  meshDetail: MeshDetail;
  shadows: ShadowQuality;
}

const caps = (q: TransitQuality): { cars: number; trains: number } =>
  q.meshDetail === 'low' ? { cars: 10, trains: 2 } : q.meshDetail === 'medium' ? { cars: 20, trains: 4 } : q.shadows === 'ultra' ? { cars: 44, trains: 8 } : { cars: 32, trains: 6 };

const CARS = ['car0', 'car1', 'truck0'] as const;
const PAINT = [0xe2574c, 0x3f8fd2, 0xf2c14e, 0x5aa66a, 0xf4efe4, 0x9a6fc4];
/** Lengths of the parts as built, before scaling. */
const PART_LEN: Record<string, number> = { train0: 0.5, traincar0: 0.46, trainwagon0: 0.46, maglevnose0: 0.62, maglevcar0: 0.5 };
const GAP = 0.03;
const MAX_TRAIN_CARS = 4;

interface Vehicle {
  rider: Rider;
  /** Model of each part; a car has one. */
  parts: string[];
  /** Distance of each part behind the engine. */
  offs: number[];
  paint: number;
  /** 0..1: cars leave the road at night by shrinking away. */
  shown: number;
  x: number;
  z: number;
  hx: number;
  hz: number;
}

interface Line {
  id: number;
  track: Track;
  powered: boolean;
  /** Centre of the train, its speed and direction along the track. */
  d: number;
  v: number;
  dir: number;
  wait: number;
  scale: number;
  cars: number;
}

interface Laid {
  mesh: THREE.InstancedMesh[];
  index: number;
  cell: GroundCell;
  y: number;
  last: number;
}

const _m = new THREE.Matrix4();
const _o = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _a: Point = { x: 0, y: 0, z: 0 };
const _b: Point = { x: 0, y: 0, z: 0 };
const _at: Point = { x: 0, y: 0, z: 0 };

/** A matrix at (x, y, z) heading along (dx, dy, dz), with model x as the length. */
function pose(x: number, y: number, z: number, dx: number, dy: number, dz: number, sx: number, sy: number, sz: number): THREE.Matrix4 {
  _e.set(0, -Math.atan2(dz, dx), Math.atan2(dy, Math.hypot(dx, dz)), 'YZX');
  return _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
}

export class Transit {
  readonly group = new THREE.Group();
  private readonly statics = new THREE.Group();
  private readonly movers = new THREE.Group();
  private laid: Laid[] = [];
  private nets: Record<Way, Network> = { road: emptyNet(), rail: emptyNet() };
  private vehicles: Record<Way, Vehicle[]> = { road: [], rail: [] };
  private lines: Line[] = [];
  private readonly pool = new Map<string, THREE.InstancedMesh[]>();
  private readonly used = new Map<string, number>();
  private rng = mulberry32(7);
  private sig = '';
  private quality: TransitQuality = { meshDetail: 'high', shadows: 'high' };
  private disposed = false;

  constructor(private readonly mats: Mats) {
    this.group.add(this.statics, this.movers);
  }

  /** Vehicles on the move, for tests. */
  get traffic(): { cars: number; trains: number; maglevs: number } {
    return { cars: this.vehicles.road.length, trains: this.vehicles.rail.length, maglevs: this.lines.length };
  }

  setGraphics(q: TransitQuality): void {
    this.quality = { meshDetail: q.meshDetail, shadows: q.shadows };
    this.populate();
  }

  /** Forget everything (the map was rebuilt). */
  reset(): void {
    this.clearStatics();
    this.nets = { road: emptyNet(), rail: emptyNet() };
    this.vehicles = { road: [], rail: [] };
    this.lines = [];
    this.sig = '';
    this.hideMovers();
  }

  dispose(): void {
    this.reset();
    for (const meshes of this.pool.values()) for (const m of meshes) m.dispose();
    this.movers.clear();
    this.pool.clear();
    this.disposed = true;
  }

  /** Follow the state: rebuilds only when something that is drawn has changed. */
  sync(scene: TransitScene): void {
    if (this.disposed) return;
    for (const m of scene.maglevs) {
      const line = this.lines.find((l) => l.id === m.id);
      if (line) line.powered = m.powered;
    }
    const hk = (h: Hex): string => keyOf(h.q, h.r);
    const stations = new Set<string>();
    for (const h of scene.rails) for (const [dq, dr] of DIRS) if (scene.building(keyOf(h.q + dq, h.r + dr)) === 'railstation') stations.add(keyOf(h.q + dq, h.r + dr));
    // a Megacity's own six hexes hold no building of their own
    const built = (k: string): boolean => {
      const [q, r] = k.split(',').map(Number);
      return !!scene.building(k) || DIRS.some(([dq, dr]) => scene.building(keyOf(q + dq, r + dr)) === 'megacity');
    };
    const over = flyoverEnds(scene.bridges, scene.roads, scene.rails, built);
    const sig = [
      scene.roads.map(hk).join(' '),
      scene.rails.map(hk).join(' '),
      [...stations].join(' '),
      scene.tainted.map(hk).join(' '),
      scene.bridges.map((b) => `${hk(b.from)}>${hk(b.to)}${b.type}`).join(' '),
      over.map(hk).join(' '),
      scene.maglevs.map((m) => `${m.id}:${m.path.map((h) => hk(h) + (scene.building(hk(h)) ?? '')).join('/')}`).join(' '),
    ].join('|');
    if (sig === this.sig) return;
    this.sig = sig;
    this.clearStatics();
    const topY = (k: string): number | undefined => scene.cell(k)?.topY;
    for (const way of ['road', 'rail'] as const) {
      const old = this.nets[way];
      const net = buildNetwork(way, way === 'road' ? scene.roads : scene.rails, scene.bridges, topY, stations, over);
      this.nets[way] = net;
      this.layWays(way, net, scene);
      // vehicles whose stretch of road survived keep going
      const index = new Map(net.nodes.map((n, i) => [n.id, i]));
      this.vehicles[way] = this.vehicles[way].filter((v) => v.rider.trail.remap((i) => index.get(old.nodes[i].id) ?? -1, net));
    }
    this.layTaint(scene);
    this.layMaglevs(scene);
    this.populate();
  }

  // ------------------------------------------------------------ static pieces

  private clearStatics(): void {
    for (const m of this.statics.children) (m as THREE.InstancedMesh).dispose();
    this.statics.clear();
    this.laid = [];
  }

  /** One instanced mesh per part of a model, holding the given matrices. */
  private stamp(name: string, matrices: THREE.Matrix4[]): THREE.InstancedMesh[] {
    return Object.entries(model(name).parts).map(([part, geo]) => {
      const m = new THREE.InstancedMesh(geo, partMaterial(name, part, this.mats), matrices.length);
      matrices.forEach((mm, i) => m.setMatrixAt(i, mm));
      m.castShadow = part !== 'glow' && part !== 'glass' && part !== 'win';
      m.receiveShadow = true;
      m.computeBoundingSphere();
      this.statics.add(m);
      return m;
    });
  }

  private layOnGround(name: string, list: { matrix: THREE.Matrix4; cell: GroundCell }[]): void {
    if (!list.length) return;
    const mesh = this.stamp(
      name,
      list.map((l) => l.matrix),
    );
    list.forEach((l, index) => this.laid.push({ mesh, index, cell: l.cell, y: l.matrix.elements[13] - l.cell.topY, last: 0 }));
  }

  private layWays(way: Way, net: Network, scene: TransitScene): void {
    const stubName = `${way}stub0`;
    const lit = model(stubName).parts.lit;
    if (!lit.boundingBox) lit.computeBoundingBox();
    const { min, max } = lit.boundingBox!;
    const length = max.x - min.x;
    const stubs: { matrix: THREE.Matrix4; cell: GroundCell }[] = [];
    const pillars: { matrix: THREE.Matrix4; cell: GroundCell }[] = [];
    for (const s of net.stubs) {
      const cell = scene.cell(s.key);
      if (!cell) continue;
      const stretch = Math.hypot(s.reach, s.rise) / length;
      // each direction sits a hair higher than the last, so overlapping strips never flicker
      const base = s.base ?? 0;
      const m = pose(cell.x, cell.topY + SURF[way] + base - 0.009 + s.slot * 0.0015, cell.z, Math.cos(s.angle) * s.reach, s.rise, Math.sin(s.angle) * s.reach, stretch, 1, 1).clone();
      // the model's near end sits on the hex centre, wherever its origin is
      stubs.push({ matrix: m.multiply(_o.makeTranslation(-min.x, 0, 0)), cell });
      // a pillar under each ramp down from a flyover, far enough out to stand clear of the road
      if (base && s.rise < -0.05) {
        const at = Math.min(0.55, s.reach * 0.6);
        const height = SURF[way] + base + (s.rise * at) / s.reach - 0.06;
        const x = cell.x + Math.cos(s.angle) * at;
        const z = cell.z + Math.sin(s.angle) * at;
        // the pier model hangs 1.6 below its top
        pillars.push({ matrix: pose(x, cell.topY + height, z, Math.cos(s.angle), 0, Math.sin(s.angle), 0.45, height / 1.6, 0.3).clone(), cell });
      }
    }
    this.layOnGround(stubName, stubs);
    this.layOnGround('pier0', pillars);
    const hubs: { matrix: THREE.Matrix4; cell: GroundCell }[] = [];
    const heights = new Map(net.nodes.map((n) => [n.id, n.y]));
    for (const k of net.hubs) {
      const cell = scene.cell(k);
      if (cell) hubs.push({ matrix: new THREE.Matrix4().makeTranslation(cell.x, heights.get(k)! + 0.002, cell.z), cell });
    }
    this.layOnGround(`${way}hub0`, hubs);
  }

  private layTaint(scene: TransitScene): void {
    const list: { matrix: THREE.Matrix4; cell: GroundCell }[] = [];
    for (const h of scene.tainted) {
      const cell = scene.cell(keyOf(h.q, h.r));
      if (cell) list.push({ matrix: new THREE.Matrix4().makeRotationY(((h.q * 7 + h.r * 13) % 6) * (Math.PI / 3)).setPosition(cell.x, cell.topY + 0.004, cell.z), cell });
    }
    this.layOnGround('hotground0', list);
  }

  private layMaglevs(scene: TransitScene): void {
    const beams: THREE.Matrix4[] = [];
    const pylons: THREE.Matrix4[] = [];
    const stops = new Map<string, THREE.Matrix4>();
    const old = this.lines;
    this.lines = [];
    const topY = (k: string): number | undefined => scene.cell(k)?.topY;
    for (const m of scene.maglevs) {
      if (m.path.length < 2) continue;
      // a Megacity's docks are on its rim; a Maglev Hub turned this way takes the train into its hall
      const ends = [m.from, m.to].map((h) => {
        const k = keyOf(h.q, h.r);
        const kind = scene.building(k);
        if (kind === 'megacity') return { inset: 1.98, scale: 1, stop: false, dock: true };
        const heading = lineHeading([m], k);
        const through = kind === 'maglevhub' && Math.abs(Math.sin(heading - lineHeading(scene.maglevs, k))) < 0.25;
        return { inset: through ? 0.15 : 0.85, scale: BUILD_SCALE, stop: !through };
      });
      const track = maglevTrack(m.path, topY, ends);
      const n = Math.max(1, Math.round(track.length / 0.8));
      const seg = track.length / n;
      for (let i = 0; i < n; i++) {
        trackPoint(track, i * seg, _a);
        trackPoint(track, (i + 1) * seg, _b);
        const dx = _b.x - _a.x;
        const dy = _b.y - _a.y;
        const dz = _b.z - _a.z;
        beams.push(pose((_a.x + _b.x) / 2, (_a.y + _b.y) / 2, (_a.z + _b.z) / 2, dx, dy, dz, (Math.hypot(dx, dy, dz) / 0.8) * 1.03, 1, 1).clone());
      }
      // a pylon about every two hexes, nudged along the line off buildings
      for (let d = 1.4; d < track.length - 1; d += 3.2) {
        for (const nudge of [0, 0.5, -0.5, 0.9, -0.9]) {
          trackPoint(track, d + nudge, _a);
          const k = hexKeyAt(_a.x, _a.z);
          if (scene.building(k)) continue;
          const land = topY(k);
          const base = land !== undefined && land > 0.12 ? land : SEA_Y - 0.3;
          trackPoint(track, d + nudge + 0.2, _b);
          pylons.push(pose(_a.x, _a.y, _a.z, _b.x - _a.x, 0, _b.z - _a.z, 1, (_a.y - base) / 1.35, 1).clone());
          break;
        }
      }
      [0.06, track.length - 0.06].forEach((d, i) => {
        if (!ends[i].stop) return;
        trackPoint(track, d, _a);
        trackPoint(track, d + (i ? -0.3 : 0.3), _b);
        stops.set(`${keyOf((i ? m.to : m.from).q, (i ? m.to : m.from).r)}:${Math.atan2(_b.z - _a.z, _b.x - _a.x).toFixed(1)}`, pose(_a.x, _a.y, _a.z, _b.x - _a.x, 0, _b.z - _a.z, ends[i].scale, ends[i].scale, ends[i].scale).clone());
      });
      // as long a train as the track holds: two noses and a car, or less on a very short hop
      const full = (PART_LEN.maglevnose0 * 2 + PART_LEN.maglevcar0) * BUILD_SCALE;
      const cars = track.length > full + 0.4 ? 1 : 0;
      const size = cars ? full : PART_LEN.maglevnose0 * 2 * BUILD_SCALE;
      const scale = BUILD_SCALE * Math.min(1, (track.length - 0.1) / size);
      const was = old.find((l) => l.id === m.id);
      const half = (size * scale) / BUILD_SCALE / 2;
      this.lines.push({ id: m.id, track, powered: m.powered, d: was ? clamp(was.d, half, track.length - half) : half, v: was?.v ?? 0, dir: was?.dir ?? 1, wait: was?.wait ?? 1, scale, cars });
    }
    if (beams.length) this.stamp('maglevtrack0', beams);
    if (pylons.length) this.stamp('maglevpylon0', pylons);
    if (stops.size) this.stamp('maglevstop0', [...stops.values()]);
  }

  // ------------------------------------------------------------ vehicles

  /** Adds and removes cars and trains until each network has the right number for its size. */
  private populate(): void {
    const cap = caps(this.quality);
    const road = this.nets.road;
    const linked = (net: Network, comp = -1): number[] => net.nodes.flatMap((n, i) => (n.links.length && (comp < 0 || n.comp === comp) ? [i] : []));
    const startOn = (net: Network, nodes: number[]): [number, number] => {
      const a = nodes[Math.floor(this.rng() * nodes.length)];
      const l = net.nodes[a].links;
      return [a, l[Math.floor(this.rng() * l.length)]];
    };
    const roadNodes = linked(road);
    const wanted = roadNodes.length ? Math.min(cap.cars, Math.ceil(road.comps.reduce((a, b) => a + b, 0) / 2.6)) : 0;
    const cars = this.vehicles.road;
    cars.length = Math.min(cars.length, wanted);
    while (cars.length < wanted) {
      const i = cars.length;
      const [a, b] = startOn(road, roadNodes);
      const rider = spawnRider(road, a, b, { lane: LANE, length: 0, speed: 0.55 + this.rng() * 0.3 }, this.rng);
      cars.push({ rider, parts: [CARS[i % 5 === 4 ? 2 : i % 2]], offs: [0], paint: PAINT[Math.floor(this.rng() * PAINT.length)], shown: 1, x: 0, z: 0, hx: 1, hz: 0 });
    }

    const rail = this.nets.rail;
    const trains = this.vehicles.rail;
    let left = cap.trains;
    const keep: Vehicle[] = [];
    rail.comps.forEach((length, comp) => {
      if (length < 0.8 || left <= 0) return;
      const n = Math.min(left, 1 + Math.floor(length / 18));
      left -= n;
      const mine = trains.filter((t) => rail.nodes[t.rider.trail.seq[0]].comp === comp).slice(0, n);
      while (mine.length < n) mine.push(this.makeTrain(rail, startOn(rail, linked(rail, comp)), length));
      keep.push(...mine);
    });
    this.vehicles.rail = keep;
  }

  private makeTrain(net: Network, [a, b]: [number, number], room: number): Vehicle {
    // as many cars as the track has room for, up to four
    const wantCars = 2 + Math.floor(this.rng() * (MAX_TRAIN_CARS - 1));
    const parts = ['train0'];
    const offs = [0];
    let off = 0;
    for (let i = 0; i < wantCars; i++) {
      const name = i === 0 || this.rng() < 0.5 ? 'traincar0' : 'trainwagon0';
      const next = off + ((PART_LEN[parts[i]] + PART_LEN[name]) / 2 + GAP) * BUILD_SCALE;
      if (next > room - 0.9) break;
      parts.push(name);
      offs.push((off = next));
    }
    const rider = spawnRider(net, a, b, { lane: 0, length: off, speed: 1.1 }, this.rng);
    return { rider, parts, offs, paint: 0xffffff, shown: 1, x: 0, z: 0, hx: 1, hz: 0 };
  }

  // ------------------------------------------------------------ per frame (no allocations)

  update(dt: number, _time: number, night: number): void {
    if (this.disposed) return;
    for (let i = 0; i < this.laid.length; i++) {
      const l = this.laid[i];
      const h = l.cell.lift + l.cell.sink;
      if (h === l.last) continue;
      l.last = h;
      for (let k = 0; k < l.mesh.length; k++) {
        const m = l.mesh[k];
        m.getMatrixAt(l.index, _m);
        _m.elements[13] = l.cell.topY + h + l.y;
        m.setMatrixAt(l.index, _m);
        m.instanceMatrix.needsUpdate = true;
      }
    }
    for (const name of this.pool.keys()) this.used.set(name, 0);

    const cars = this.vehicles.road;
    const active = night > 0.6 ? Math.ceil(cars.length * 0.35) : cars.length;
    for (let i = 0; i < cars.length; i++) {
      const v = cars[i];
      // brake for a car just ahead in the same lane, never to a standstill (a ring of cars must not lock up)
      let limit = Infinity;
      for (let j = 0; j < cars.length; j++) {
        const o = cars[j];
        if (o === v || o.shown < 0.5) continue;
        const dx = o.x - v.x;
        const dz = o.z - v.z;
        const ahead = dx * v.hx + dz * v.hz;
        if (ahead > 0 && ahead < 0.34 && Math.abs(dz * v.hx - dx * v.hz) < 0.09 && v.hx * o.hx + v.hz * o.hz > 0.6) limit = Math.max(v.rider.speed * 0.4, o.rider.v * 0.8);
      }
      advance(this.nets.road, v.rider, dt, this.rng, limit);
      v.shown = clamp(v.shown + (i < active ? dt : -dt) * 2);
      this.place(v, 0, v.rider.s);
    }

    const trains = this.vehicles.rail;
    for (let i = 0; i < trains.length; i++) {
      const v = trains[i];
      const r = v.rider;
      advance(this.nets.rail, r, dt, this.rng);
      for (let k = 0; k < v.parts.length; k++) this.place(v, k, r.s - (r.flip ? r.length - v.offs[k] : v.offs[k]));
    }

    for (let i = 0; i < this.lines.length; i++) this.glide(this.lines[i], dt);

    for (const [name, meshes] of this.pool) {
      for (let k = 0; k < meshes.length; k++) {
        meshes[k].count = this.used.get(name)!;
        meshes[k].instanceMatrix.needsUpdate = true;
        if (meshes[k].instanceColor) meshes[k].instanceColor!.needsUpdate = true;
      }
    }
  }

  private place(v: Vehicle, part: number, d: number): void {
    const trail = v.rider.trail;
    trail.at(d, _at);
    trail.at(d - 0.13, _a);
    trail.at(d + 0.13, _b);
    const flip = v.rider.flip ? -1 : 1;
    let dx = (_b.x - _a.x) * flip;
    let dz = (_b.z - _a.z) * flip;
    const dy = (_b.y - _a.y) * flip;
    const l = Math.hypot(dx, dz);
    if (l < 1e-5) {
      dx = v.hx;
      dz = v.hz;
    } else if (part === 0) {
      v.hx = dx / l;
      v.hz = dz / l;
    }
    if (part === 0) {
      v.x = _at.x;
      v.z = _at.z;
    }
    const s = BUILD_SCALE * v.shown;
    this.emit(v.parts[part], pose(_at.x, _at.y, _at.z, dx, dy, dz, s, s, s), v.paint);
  }

  private glide(line: Line, dt: number): void {
    const t = line.track;
    const half = ((line.cars ? PART_LEN.maglevcar0 : 0) / 2 + PART_LEN.maglevnose0) * line.scale;
    const lo = Math.min(half, t.length / 2);
    const hi = t.length - lo;
    let target = 0;
    if (line.wait > 0) line.wait -= dt;
    else if (line.powered) target = Math.min(2.6, Math.sqrt(2 * 1.1 * Math.max(0, line.dir > 0 ? hi - line.d : line.d - lo)) + 0.05);
    line.v += clamp(target - line.v, -2.2 * dt, 1.1 * dt);
    line.d += line.dir * line.v * dt;
    if (line.wait <= 0 && line.powered && (line.dir > 0 ? line.d >= hi - 0.004 : line.d <= lo + 0.004)) {
      line.d = line.dir > 0 ? hi : lo;
      line.v = 0;
      line.wait = 1.6;
      line.dir = -line.dir;
    }
    line.d = clamp(line.d, lo, hi);
    const step = ((PART_LEN.maglevcar0 + PART_LEN.maglevnose0) / 2) * line.scale;
    if (line.cars) this.car('maglevcar0', t, line.d, 1, line.scale);
    const nose = line.cars ? step : (PART_LEN.maglevnose0 / 2) * line.scale;
    this.car('maglevnose0', t, line.d + nose, 1, line.scale);
    this.car('maglevnose0', t, line.d - nose, -1, line.scale);
  }

  private car(name: string, t: Track, d: number, facing: number, scale: number): void {
    trackPoint(t, d, _at);
    trackPoint(t, d - 0.2, _a);
    trackPoint(t, d + 0.2, _b);
    this.emit(name, pose(_at.x, _at.y, _at.z, (_b.x - _a.x) * facing, (_b.y - _a.y) * facing, (_b.z - _a.z) * facing, scale, scale, scale), 0xffffff);
  }

  /** Adds one moving model to this frame's instanced meshes (made on first use). */
  private emit(name: string, matrix: THREE.Matrix4, paint: number): void {
    let meshes = this.pool.get(name);
    if (!meshes) {
      const capacity = name.startsWith('maglev') ? 128 : 48;
      meshes = Object.entries(model(name).parts).map(([part, geo]) => {
        const m = new THREE.InstancedMesh(geo, partMaterial(name, part, this.mats), capacity);
        m.userData.paint = part === 'body';
        m.castShadow = part !== 'glow' && part !== 'win';
        m.receiveShadow = true;
        m.frustumCulled = false;
        this.movers.add(m);
        return m;
      });
      this.pool.set(name, meshes);
      this.used.set(name, 0);
    }
    const i = this.used.get(name) ?? 0;
    for (let k = 0; k < meshes.length; k++) {
      const m = meshes[k];
      if (i >= m.instanceMatrix.count) return;
      m.setMatrixAt(i, matrix);
      if (m.userData.paint) m.setColorAt(i, _c.setHex(paint));
    }
    this.used.set(name, i + 1);
  }

  private hideMovers(): void {
    for (const meshes of this.pool.values()) for (const m of meshes) m.count = 0;
  }
}

const emptyNet = (): Network => ({ nodes: [], stubs: [], hubs: [], comps: [] });

/** The hex under a world position (pointy-top axial, cube rounding). */
function hexKeyAt(x: number, z: number): string {
  const fq = (Math.sqrt(3) / 3) * x - z / 3;
  const fr = (2 / 3) * z;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(-fq - fr);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s + fq + fr);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return keyOf(q, r);
}
