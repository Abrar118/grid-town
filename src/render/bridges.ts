import * as THREE from 'three';
import type { Bridge, Cell, Hex, ShipRoute } from '../core/types';
import { colored, merge } from './geom';
import { DIRS, clamp, easeOutBack, hash, hexToWorld, keyOf } from './hex';
import type { Mats } from './materials';

/** Plank style by age: wood up to Medieval, stone arches-ish Industrial, steel Modern. */
export type BridgeStyle = 0 | 1 | 2;

const SEG = 0.8; // length of one deck section
const END_INSET = 0.55; // how far from the land hex centre the deck starts
const CAMBER = 0.12;
const DECK_LIFT = 0.07;
const SEA_Y = -0.25;
const STEP_DELAY = 0.15;
const STEP_DUR = 0.4;

const PALETTES: { plank: number; frame: number; post: number; pile: number }[] = [
  { plank: 0xb98a56, frame: 0x7d5a38, post: 0x8e6a42, pile: 0x5f4630 },
  { plank: 0xbdb7aa, frame: 0x8d887d, post: 0xa39e92, pile: 0x77736a },
  { plank: 0x7f8c96, frame: 0x56626b, post: 0x94a2ad, pile: 0x48535b },
];

function box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, jitter = 0.05): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return colored(g, color, jitter);
}

/** One deck section, local +X along the bridge, top of the deck at y = 0, centred on the origin. */
function sectionGeometry(style: BridgeStyle): THREE.BufferGeometry {
  const p = PALETTES[style];
  const h = SEG / 2;
  const parts: THREE.BufferGeometry[] = [box(SEG, 0.07, 0.56, 0, -0.035, 0, p.plank), box(SEG, 0.06, 0.07, 0, -0.1, 0.2, p.frame), box(SEG, 0.06, 0.07, 0, -0.1, -0.2, p.frame)];
  for (const sz of [-1, 1]) {
    parts.push(box(SEG, 0.04, 0.045, 0, 0.26, 0.3 * sz, p.frame, 0.03));
    for (const sx of [-1, 1]) parts.push(box(0.07, 0.3, 0.07, h * sx, 0.15, 0.3 * sz, p.post));
    parts.push(box(0.09, 0.9, 0.09, -h, -0.52, 0.22 * sz, p.pile));
  }
  return merge(parts);
}

function boatGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    box(0.62, 0.13, 0.3, -0.06, 0.04, 0, 0x8a5a36),
    box(0.64, 0.03, 0.34, -0.06, 0.12, 0, 0xc9a06a, 0.03),
    box(0.04, 0.62, 0.04, 0.02, 0.44, 0, 0x6b4a2c),
  ];
  const bow = new THREE.ConeGeometry(0.17, 0.3, 4);
  bow.rotateY(Math.PI / 4);
  bow.rotateZ(-Math.PI / 2);
  bow.scale(1, 0.8, 1);
  bow.translate(0.4, 0.06, 0);
  parts.push(colored(bow, 0x8a5a36));
  // sail: one triangle, both faces
  const sail = new THREE.BufferGeometry();
  const v = [0.04, 0.12, 0, 0.04, 0.72, 0, 0.42, 0.14, 0];
  sail.setAttribute('position', new THREE.Float32BufferAttribute([...v, ...v.slice(0, 3), ...v.slice(6, 9), ...v.slice(3, 6)], 3));
  sail.computeVertexNormals();
  parts.push(colored(sail, 0xf4ecd8, 0.02));
  return merge(parts);
}

/** Hexes strictly between two hexes on the straight line between them (cube lerp). */
export function hexLineBetween(a: Hex, b: Hex): Hex[] {
  const d = Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));
  const out: Hex[] = [];
  for (let i = 1; i < d; i++) {
    const t = i / d;
    const fq = a.q + (b.q - a.q) * t + 1e-6;
    const fr = a.r + (b.r - a.r) * t + 1e-6;
    const fs = -fq - fr;
    let rq = Math.round(fq);
    let rr = Math.round(fr);
    const rs = Math.round(fs);
    const dq = Math.abs(rq - fq);
    const dr = Math.abs(rr - fr);
    const ds = Math.abs(rs - fs);
    if (dq > dr && dq > ds) rq = -rr - rs;
    else if (dr > ds) rr = -rq - rs;
    out.push({ q: rq, r: rr });
  }
  return out;
}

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

interface Section {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  sx: number;
  start: number;
}

interface BridgeItem {
  id: string;
  group: THREE.Group;
  sections: Section[];
  /** Time the build animation started; -1 once finished. */
  t0: number;
  sea: string[];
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

/** Bridges, ship routes with their boats, and the bridge-targeting preview. All geometry is shared. */
export class SeaLinks {
  readonly group = new THREE.Group();
  private readonly bridgeGroup = new THREE.Group();
  private readonly boatGroup = new THREE.Group();
  private readonly bridges = new Map<string, BridgeItem>();
  private readonly deck = new Map<string, { x: number; y: number; z: number }>();
  private readonly boats = new Map<string, Boat>();
  private readonly secGeo: (THREE.BufferGeometry | null)[] = [null, null, null];
  private boatGeo: THREE.BufferGeometry | null = null;
  private style: BridgeStyle = 0;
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
    for (const b of this.bridges.values()) this.bridgeGroup.remove(b.group);
    for (const b of this.boats.values()) this.boatGroup.remove(b.mesh);
    this.bridges.clear();
    this.boats.clear();
    this.deck.clear();
    this.bridgeSig = this.shipSig = '';
    for (const s of this.previewSlots) s.group.visible = false;
  }

  // ------------------------------------------------------------ bridges

  /** Deck foot position over a bridge sea hex (only once its bridge is fully built), for residents. */
  deckAt(key: string): { x: number; y: number; z: number } | undefined {
    return this.deck.get(key);
  }

  get animating(): boolean {
    for (const b of this.bridges.values()) if (b.t0 >= 0) return true;
    return false;
  }

  /**
   * Sync with state.bridges. `topY(key)` is the land tile top of a hex. New bridges animate in section by section
   * (instant: appear at once, used on the first sync of a map). A changed `style` restyles all bridges instantly.
   */
  setBridges(bridges: readonly Bridge[], topY: (key: string) => number | undefined, style: BridgeStyle, instant: boolean, time: number): void {
    const sig = style + '|' + bridges.map(bridgeId).join(';');
    if (sig === this.bridgeSig) return;
    this.bridgeSig = sig;
    const restyle = style !== this.style;
    this.style = style;
    const want = new Set(bridges.map(bridgeId));
    for (const [id, item] of this.bridges) {
      if (want.has(id) && !restyle) continue;
      this.bridgeGroup.remove(item.group);
      this.bridges.delete(id);
    }
    for (const b of bridges) {
      const id = bridgeId(b);
      if (this.bridges.has(id)) continue;
      const item = this.makeBridge(b, id, topY, style);
      if (!item) continue;
      const anim = !instant && !restyle;
      item.t0 = anim ? time : -1;
      if (anim) for (const s of item.sections) s.mesh.visible = false;
      else for (const s of item.sections) this.placeSection(s, 1);
      this.bridges.set(id, item);
      this.bridgeGroup.add(item.group);
    }
    this.rebuildDeck();
  }

  private rebuildDeck(): void {
    this.deck.clear();
    for (const item of this.bridges.values()) {
      if (item.t0 >= 0) continue;
      const n = item.sea.length;
      const secs = item.sections;
      for (let i = 0; i < n; i++) {
        // the section nearest to the centre of sea hex i
        const f = ((i + 1) * Math.sqrt(3) - END_INSET) / (secs.length * SEG) ;
        const s = secs[clamp(Math.floor(f * secs.length), 0, secs.length - 1)];
        this.deck.set(item.sea[i], { x: s.x, y: s.y, z: s.z });
      }
    }
  }

  private makeBridge(b: Bridge, id: string, topY: (key: string) => number | undefined, style: BridgeStyle): BridgeItem | null {
    const ya = topY(keyOf(b.from.q, b.from.r));
    const yb = topY(keyOf(b.to.q, b.to.r));
    if (ya === undefined || yb === undefined) return null;
    const A = hexToWorld(b.from.q, b.from.r);
    const B = hexToWorld(b.to.q, b.to.r);
    const dx = B.x - A.x;
    const dz = B.z - A.z;
    const dist = Math.hypot(dx, dz);
    const ux = dx / dist;
    const uz = dz / dist;
    const total = dist - 2 * END_INSET;
    const count = Math.max(2, Math.round(total / SEG));
    const segL = total / count;
    let geo = this.secGeo[style];
    if (!geo) geo = this.secGeo[style] = sectionGeometry(style);
    const group = new THREE.Group();
    const sections: Section[] = [];
    const yaw = -Math.atan2(dz, dx);
    for (let i = 0; i < count; i++) {
      const sDist = END_INSET + (i + 0.5) * segL;
      const t = sDist / dist;
      const y = ya + (yb - ya) * t + DECK_LIFT + CAMBER * Math.sin(Math.PI * t);
      const slope = (yb - ya) / dist + ((CAMBER * Math.PI) / dist) * Math.cos(Math.PI * t);
      const mesh = new THREE.Mesh(geo, this.mats.lit);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.rotation.set(0, yaw, Math.atan(slope), 'YZX');
      sections.push({ mesh, x: A.x + ux * sDist, y, z: A.z + uz * sDist, sx: segL / SEG, start: i * STEP_DELAY });
      group.add(mesh);
    }
    return { id, group, sections, t0: -1, sea: b.sea.map((h) => keyOf(h.q, h.r)) };
  }

  private placeSection(s: Section, u: number): void {
    const k = u <= 0 ? 0.001 : u >= 1 ? 1 : easeOutBack(u);
    s.mesh.visible = u > 0;
    s.mesh.position.set(s.x, s.y + (1 - clamp(u)) * 0.45, s.z);
    s.mesh.scale.set(s.sx * k, k, k);
  }

  // ------------------------------------------------------------ ships

  /** Sync boats with the active ship routes: one boat per route, sailing back and forth through open water. */
  setShips(routes: readonly ShipRoute[], cells: Record<string, Cell>): void {
    const sig = routes.map((r) => `${r.from.q},${r.from.r}-${r.to.q},${r.to.r}`).join(';');
    if (sig === this.shipSig) return;
    this.shipSig = sig;
    for (const boat of this.boats.values()) this.boatGroup.remove(boat.mesh);
    this.boats.clear();
    if (!this.boatGeo) this.boatGeo = boatGeometry();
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
      const mesh = new THREE.Mesh(this.boatGeo, this.mats.lit);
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
    this.setPreviewHexes([from, ...hexLineBetween(from, to).slice(0, 6), to], valid, topY);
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

  update(dt: number, time: number): void {
    for (const b of this.bridges.values()) {
      if (b.t0 < 0) continue;
      let done = true;
      for (const s of b.sections) {
        const u = (time - b.t0 - s.start) / STEP_DUR;
        if (u < 1) done = false;
        this.placeSection(s, u);
      }
      if (done) {
        b.t0 = -1;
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
  }

  dispose(): void {
    for (const g of this.secGeo) g?.dispose();
    this.boatGeo?.dispose();
    this.ringGeo.dispose();
    this.fillGeo.dispose();
    for (const m of this.previewMats) for (const x of m) x.dispose();
  }
}
