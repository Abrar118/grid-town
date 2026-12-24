import * as THREE from 'three';
import type { GameState, Terrain } from '../core/types';
import { applyContactAO, beveledHexTopGeom, colored, merge, peakGeom, xform } from './geom';
import { DEFAULT_GRAPHICS, detailConfig, type GraphicsSettings } from './graphics';
import { DIRS, clamp, hash, hexToWorld, keyOf, mulberry32 } from './hex';
import type { Mats } from './materials';
import { buildLandField, type LandField } from './water';

export interface CellInfo {
  key: string;
  q: number;
  r: number;
  x: number;
  z: number;
  terrain: Terrain;
  variety: number;
  topY: number;
  idx: number;
  lift: number;
  liftTarget: number;
  // v2 cell state (renderer diffs these against GameState and animates the amounts)
  locked: boolean;
  polluted: boolean;
  flood: boolean;
  /** 0..1 how misty/desaturated/low the tile is (1 = fully locked). */
  lockAmt: number;
  polAmt: number;
  floodAmt: number;
  /** Vertical offset of the tile (negative while locked). */
  sink: number;
  /** How far this terrain type may sink when locked. */
  sinkMax: number;
  /** Time the unlock animation started, -1 when idle. */
  reveal: number;
  top0: THREE.Color;
  skirt0: THREE.Color;
}

const SLAB = 0.2;
const SKIRT_BOTTOM = -1.4;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _g = new THREE.Color();
const POLLUTION = new THREE.Color(0x8a7a60);

function tileHeight(terrain: Terrain, variety: number): number {
  switch (terrain) {
    case 'sand':
      return 0.2 + variety * 0.05;
    case 'grass':
      return 0.34 + variety * 0.1;
    case 'forest':
      return 0.38 + variety * 0.08;
    case 'mountain':
      return 0.42 + variety * 0.06;
    case 'water':
      return 0.1;
  }
}

function topColor(t: Terrain, v: number): THREE.Color {
  const c = (a: number, b: number): THREE.Color => new THREE.Color(a).lerp(new THREE.Color(b), v);
  switch (t) {
    case 'grass':
      return c(0x78be4e, 0x96d262);
    case 'sand':
      return c(0xecd69a, 0xf6e5b0);
    case 'forest':
      return c(0x4f9a44, 0x62a94d);
    case 'mountain':
      return c(0x8e867a, 0xa39a8b);
    case 'water':
      return c(0xd8c48e, 0xe6d3a0);
  }
}

function skirtColor(t: Terrain, v: number, edge: boolean): THREE.Color {
  const c = (a: number, b: number): THREE.Color => new THREE.Color(a).lerp(new THREE.Color(b), v);
  if (edge) return c(0x857468, 0x93826f);
  switch (t) {
    case 'sand':
      return c(0xb89a6a, 0xc4a775);
    case 'mountain':
      return c(0x7b7468, 0x8a8174);
    case 'water':
      return c(0xa8895c, 0xb69668);
    default:
      return c(0x8a6b4a, 0x9a7852);
  }
}

// ---------- tree / flora geometries ----------
function pineGeom(layers: number, segs: number): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  const trunkSegs = Math.max(5, Math.min(12, Math.round(segs * 0.75)));
  g.push(colored(xform(new THREE.CylinderGeometry(0.038, 0.06, 0.22, trunkSegs), 0, 0.11, 0), 0x6f4a2e));
  const palette = [0x3b8443, 0x428f4b, 0x4a9b53, 0x52a65b, 0x5cb164];
  const jit = segs > 10 ? 0.04 : 0.07;
  for (let i = 0; i < layers; i++) {
    const t = layers > 1 ? i / (layers - 1) : 0;
    const r = 0.33 - t * 0.17;
    const h = 0.38 - t * 0.1;
    const y = 0.14 + t * 0.42;
    const col = palette[Math.min(palette.length - 1, Math.round(t * (palette.length - 1)))];
    g.push(colored(xform(new THREE.ConeGeometry(r, h, segs), 0, y + h / 2, 0, 0, i * 0.45, 0), col, jit));
  }
  return applyContactAO(merge(g), 0.18, 0.24);
}

function roundGeom(icoDetail: 0 | 1 | 2, segs: number): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  const trunkSegs = Math.max(5, Math.min(12, Math.round(segs * 0.75)));
  const jit = icoDetail >= 2 ? 0.045 : 0.09;
  g.push(colored(xform(new THREE.CylinderGeometry(0.04, 0.058, 0.25, trunkSegs), 0, 0.125, 0), 0x7a5132));
  g.push(colored(xform(new THREE.IcosahedronGeometry(0.27, icoDetail), 0, 0.41, 0, 0, 0.4, 0, 1, 0.92, 1), 0x5eab4c, jit));
  g.push(colored(xform(new THREE.IcosahedronGeometry(0.17, icoDetail), 0.13, 0.56, 0.04), 0x75bf58, jit));
  if (icoDetail >= 2) {
    g.push(colored(xform(new THREE.IcosahedronGeometry(0.16, icoDetail), -0.14, 0.49, -0.07, 0, 0, 0, 1, 0.88, 1), 0x529c45, jit));
    g.push(colored(xform(new THREE.IcosahedronGeometry(0.13, icoDetail), -0.03, 0.54, 0.13, 0, 0, 0, 1, 0.9, 1), 0x6ab852, jit));
  }
  return applyContactAO(merge(g), 0.18, 0.24);
}

function tuftGeom(icoDetail: 0 | 1 | 2): THREE.BufferGeometry {
  const g: THREE.BufferGeometry[] = [];
  const bl: [number, number, number, number, number][] =
    icoDetail >= 1
      ? [
          [0, 0.135, 0.0, 0.0, 0.0],
          [0.032, 0.11, 0.28, 0.06, 0.015],
          [-0.032, 0.1, -0.28, 0.14, -0.012],
          [0.012, 0.095, 0.12, -0.26, -0.025],
          [-0.018, 0.09, -0.15, -0.22, 0.025],
        ]
      : [
          [0, 0.13, 0.0, 0.0, 0],
          [0.03, 0.1, 0.25, 0.0, 0],
          [-0.03, 0.09, -0.25, 0.15, 0],
        ];
  for (const [x, h, rz, rx, z] of bl) g.push(colored(xform(new THREE.ConeGeometry(0.017, h, 3), x, h / 2, z, rx, 0, rz), 0x5da843, 0.09));
  return merge(g);
}

function flowerParts(petal: boolean): { stem: THREE.BufferGeometry; head: THREE.BufferGeometry } {
  const stem = colored(xform(new THREE.CylinderGeometry(0.007, 0.009, 0.1, petal ? 6 : 4), 0, 0.05, 0), 0x4f9a44, 0);
  if (!petal) {
    return {
      stem,
      head: colored(xform(new THREE.IcosahedronGeometry(0.04, 0), 0, 0.11, 0), 0xffffff, 0.04),
    };
  }
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push(
      colored(
        xform(new THREE.IcosahedronGeometry(0.021, 1), Math.cos(a) * 0.024, 0.108, Math.sin(a) * 0.024, 0, -a, 0.28, 1.15, 0.45, 0.85),
        0xffffff,
        0.03,
      ),
    );
  }
  parts.push(colored(xform(new THREE.IcosahedronGeometry(0.015, 1), 0, 0.115, 0, 0, 0, 0, 1, 0.7, 1), 0xfff0a8, 0.02));
  return { stem, head: merge(parts) };
}

const FLOWER_COLORS = [0xff8fb1, 0xffd84d, 0xffffff, 0xc9a7ff, 0xff9f5a, 0xff6f7a];

/** Instanced flowers and grass tufts, hideable per cell and scalable per season. */
class Decor {
  private fb: { x: number; y: number; z: number; rot: number; s: number; th: number; key: string }[] = [];
  private tb: { x: number; y: number; z: number; rot: number; s: number; key: string }[] = [];
  heads!: THREE.InstancedMesh;
  stems!: THREE.InstancedMesh;
  tufts!: THREE.InstancedMesh;
  private hidden = new Set<string>();
  private locked = new Set<string>();
  private amount = 1;
  private dirty = false;

  addFlower(x: number, y: number, z: number, rot: number, s: number, th: number, key: string): void {
    this.fb.push({ x, y, z, rot, s, th, key });
  }
  addTuft(x: number, y: number, z: number, rot: number, s: number, key: string): void {
    this.tb.push({ x, y, z, rot, s, key });
  }

  finish(mats: Mats, group: THREE.Group, seed: number, petalFlowers: boolean, icoDetail: 0 | 1 | 2, castShadows: boolean): void {
    const parts = flowerParts(petalFlowers);
    const n = Math.max(1, this.fb.length);
    this.heads = new THREE.InstancedMesh(parts.head, mats.lit, n);
    this.stems = new THREE.InstancedMesh(parts.stem, mats.foliage, n);
    this.tufts = new THREE.InstancedMesh(tuftGeom(icoDetail), mats.foliage, Math.max(1, this.tb.length));
    const col = new THREE.Color();
    this.fb.forEach((_f, i) => {
      col.set(FLOWER_COLORS[Math.floor(hash(seed, i, 99) * FLOWER_COLORS.length)]);
      this.heads.setColorAt(i, col);
    });
    for (const m of [this.heads, this.stems, this.tufts]) {
      m.frustumCulled = false;
      m.receiveShadow = true;
      group.add(m);
    }
    this.setShadows(castShadows);
    this.heads.count = this.fb.length;
    this.stems.count = this.fb.length;
    this.tufts.count = this.tb.length;
    this.refresh();
  }

  setShadows(cast: boolean): void {
    if (!this.stems || !this.tufts) return;
    this.stems.castShadow = cast;
    this.tufts.castShadow = cast;
  }

  setHidden(key: string, hide: boolean): void {
    if (hide === this.hidden.has(key)) return;
    if (hide) this.hidden.add(key);
    else this.hidden.delete(key);
    this.refresh();
  }

  /** Locked (unbought) cells show no flowers. Call commit() after a batch. */
  setLocked(key: string, lock: boolean): void {
    if (lock === this.locked.has(key)) return;
    if (lock) this.locked.add(key);
    else this.locked.delete(key);
    this.dirty = true;
  }

  commit(): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.refresh();
  }

  setFlowerAmount(a: number): void {
    if (Math.abs(a - this.amount) < 0.002) return;
    this.amount = a;
    this.refresh();
  }

  private refresh(): void {
    this.fb.forEach((f, i) => {
      const vis = this.hidden.has(f.key) || this.locked.has(f.key) ? 0 : clamp((this.amount - f.th) / 0.15);
      _e.set(0, f.rot, 0);
      _m.compose(_p.set(f.x, f.y, f.z), _q.setFromEuler(_e), _s.setScalar(Math.max(0.0001, f.s * vis)));
      this.heads.setMatrixAt(i, _m);
      this.stems.setMatrixAt(i, _m);
    });
    this.tb.forEach((t, i) => {
      const vis = this.hidden.has(t.key) || this.locked.has(t.key) ? 0 : 1;
      _e.set(0, t.rot, 0);
      _m.compose(_p.set(t.x, t.y, t.z), _q.setFromEuler(_e), _s.setScalar(Math.max(0.0001, t.s * vis)));
      this.tufts.setMatrixAt(i, _m);
    });
    this.heads.instanceMatrix.needsUpdate = true;
    this.stems.instanceMatrix.needsUpdate = true;
    this.tufts.instanceMatrix.needsUpdate = true;
  }
}

export interface TerrainScene {
  group: THREE.Group;
  list: CellInfo[];
  byKey: Map<string, CellInfo>;
  tops: THREE.InstancedMesh;
  /** tops + mountain meshes (userData.key on the latter). */
  pickables: THREE.Object3D[];
  land: LandField;
  decor: Decor;
  ponds: { x: number; z: number }[];
  /** Re-write the matrix of one top slab (after lift or sink changed). */
  writeTop(c: CellInfo): void;
  /** Re-write colours of one cell (after lock/pollution amounts changed). */
  writeColor(c: CellInfo): void;
  flushTops(): void;
  dispose(): void;
}

/**
 * Water cells joined to the map edge are open sea: they get no tile, so the sea shader shows
 * through and the coastline looks ragged. Only enclosed water stays as a pond tile.
 */
function withoutOpenSea(state: GameState): GameState['cells'][string][] {
  const all = state.cells;
  const sea = new Set<string>();
  const queue = Object.values(all).filter(
    (c) => c.terrain === 'water' && DIRS.some(([dq, dr]) => !all[keyOf(c.q + dq, c.r + dr)]),
  );
  for (const c of queue) sea.add(keyOf(c.q, c.r));
  while (queue.length) {
    const c = queue.pop()!;
    for (const [dq, dr] of DIRS) {
      const n = all[keyOf(c.q + dq, c.r + dr)];
      if (n && n.terrain === 'water' && !sea.has(keyOf(n.q, n.r))) {
        sea.add(keyOf(n.q, n.r));
        queue.push(n);
      }
    }
  }
  return Object.values(all).filter((c) => !sea.has(keyOf(c.q, c.r)));
}

export function buildTerrain(state: GameState, mats: Mats, settings: GraphicsSettings = DEFAULT_GRAPHICS): TerrainScene {
  const cfg = detailConfig(settings);
  const group = new THREE.Group();
  const cells = withoutOpenSea(state);
  const list: CellInfo[] = [];
  const byKey = new Map<string, CellInfo>();
  for (const c of cells) {
    const { x, z } = hexToWorld(c.q, c.r);
    const info: CellInfo = {
      key: keyOf(c.q, c.r),
      q: c.q,
      r: c.r,
      x,
      z,
      terrain: c.terrain,
      variety: c.variety,
      topY: tileHeight(c.terrain, c.variety),
      idx: list.length,
      lift: 0,
      liftTarget: 0,
      locked: false,
      polluted: false,
      flood: false,
      lockAmt: 0,
      polAmt: 0,
      floodAmt: 0,
      sink: 0,
      sinkMax: c.terrain === 'grass' || c.terrain === 'sand' ? 0.07 : 0,
      reveal: -1,
      top0: topColor(c.terrain, c.variety),
      skirt0: new THREE.Color(),
    };
    list.push(info);
    byKey.set(info.key, info);
  }
  const n = list.length;

  // --- tile tops and skirts ---
  const topGeo = cfg.bevelTiles ? beveledHexTopGeom() : new THREE.CylinderGeometry(0.94, 0.97, 1, 6, 1).translate(0, 0.5, 0);
  const skirtGeo = new THREE.CylinderGeometry(0.92, 0.86, 1, 6, 1);
  skirtGeo.translate(0, 0.5, 0);
  {
    const p = skirtGeo.attributes.position;
    const arr = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const f = 0.42 + 0.58 * p.getY(i);
      arr[i * 3] = arr[i * 3 + 1] = arr[i * 3 + 2] = f;
    }
    skirtGeo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  const tops = new THREE.InstancedMesh(topGeo, mats.top, n);
  const skirts = new THREE.InstancedMesh(skirtGeo, mats.skirt, n);
  for (const m of [tops, skirts]) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
  }
  const col = new THREE.Color();
  for (const c of list) {
    const edge = DIRS.some(([dq, dr]) => !byKey.has(keyOf(c.q + dq, c.r + dr)));
    tops.setColorAt(c.idx, col.copy(c.top0));
    c.skirt0.copy(skirtColor(c.terrain, c.variety, edge));
    skirts.setColorAt(c.idx, col.copy(c.skirt0));
  }
  const writeTop = (c: CellInfo): void => {
    _m.compose(_p.set(c.x, c.topY - SLAB + c.lift + c.sink, c.z), _q.identity(), _s.set(1, SLAB, 1));
    tops.setMatrixAt(c.idx, _m);
    _m.compose(_p.set(c.x, SKIRT_BOTTOM, c.z), _q.identity(), _s.set(1, c.topY + c.sink - SLAB / 2 - SKIRT_BOTTOM, 1));
    skirts.setMatrixAt(c.idx, _m);
  };
  let colorsDirty = false;
  const writeColor = (c: CellInfo): void => {
    _c.copy(c.top0);
    if (c.lockAmt > 0.001) {
      const l = _c.r * 0.3 + _c.g * 0.59 + _c.b * 0.11;
      _c.lerp(_g.setRGB(l * 0.98, l * 1.02, l * 0.94), 0.72 * c.lockAmt);
      _c.multiplyScalar(1 - 0.04 * c.lockAmt);
    }
    if (c.polAmt > 0.001) _c.lerp(POLLUTION, 0.5 * c.polAmt);
    tops.setColorAt(c.idx, _c);
    _c.copy(c.skirt0);
    if (c.lockAmt > 0.001) {
      const l = _c.r * 0.3 + _c.g * 0.59 + _c.b * 0.11;
      _c.lerp(_g.setRGB(l, l, l), 0.45 * c.lockAmt);
    }
    skirts.setColorAt(c.idx, _c);
    colorsDirty = true;
  };
  list.forEach(writeTop);
  tops.instanceMatrix.needsUpdate = true;
  if (tops.instanceColor) tops.instanceColor.needsUpdate = true;
  if (skirts.instanceColor) skirts.instanceColor.needsUpdate = true;
  group.add(skirts, tops);
  // Packed soil just above the waves, so the narrow gaps between tiles show earth instead of white surf.
  const soilGeo = new THREE.CylinderGeometry(1, 1, 0.08, 6);
  soilGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(soilGeo.attributes.position.count * 3).fill(1), 3));
  const inner = list.filter((c) => c.terrain !== 'water');
  const soil = new THREE.InstancedMesh(soilGeo, mats.skirt, inner.length);
  soil.receiveShadow = true;
  soil.frustumCulled = false;
  inner.forEach((c, i) => {
    soil.setMatrixAt(i, _m.makeTranslation(c.x, -0.16, c.z));
    soil.setColorAt(i, _c.setHex(0x7a5f42));
  });
  group.add(soil);

  const pickables: THREE.Object3D[] = [tops];
  const ponds: { x: number; z: number }[] = [];

  // --- ponds ---
  const pondGeo = new THREE.CylinderGeometry(0.86, 0.86, 0.05, cfg.bevelTiles ? 18 : 6);
  const rimGeos: THREE.BufferGeometry[] = [];
  for (const c of list) {
    if (c.terrain !== 'water') continue;
    const m = new THREE.Mesh(pondGeo, mats.pond);
    m.position.set(c.x, c.topY + 0.1, c.z);
    m.receiveShadow = true;
    group.add(m);
    if (cfg.bevelTiles) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + hash(state.seed, c.q, c.r, k) * 0.35;
        const rr = 0.78 + hash(state.seed, k, c.q, c.r) * 0.08;
        const pr = 0.055 + hash(c.q, k, c.r) * 0.04;
        rimGeos.push(colored(xform(new THREE.IcosahedronGeometry(pr, 1), c.x + Math.cos(a) * rr, c.topY + 0.12, c.z + Math.sin(a) * rr, 0, a, 0, 1.2, 0.55, 0.9), 0xb7aa92, 0.06));
      }
    }
    ponds.push({ x: c.x, z: c.z });
  }
  if (rimGeos.length) {
    const rim = new THREE.Mesh(merge(rimGeos), mats.rock);
    rim.receiveShadow = true;
    group.add(rim);
  }

  // --- trees (forest) ---
  const pines: THREE.Matrix4[] = [];
  const rounds: THREE.Matrix4[] = [];
  for (const c of list) {
    if (c.terrain !== 'forest') continue;
    const rnd = mulberry32(Math.floor(hash(state.seed, c.q, c.r, 5) * 1e9));
    const count = 4 + Math.floor(c.variety * 3);
    const placed: [number, number][] = [];
    for (let tries = 0; tries < 60 && placed.length < count; tries++) {
      const a = rnd() * Math.PI * 2;
      const rr = Math.sqrt(rnd()) * 0.68;
      const px = Math.cos(a) * rr;
      const pz = Math.sin(a) * rr;
      if (placed.some(([x, z]) => (x - px) ** 2 + (z - pz) ** 2 < 0.1)) continue;
      placed.push([px, pz]);
      const s = 0.85 + rnd() * 0.5;
      const mat = new THREE.Matrix4().compose(
        new THREE.Vector3(c.x + px, c.topY, c.z + pz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rnd() * 6.28, 0)),
        new THREE.Vector3(s, s * (0.9 + rnd() * 0.3), s),
      );
      (rnd() < 0.6 ? pines : rounds).push(mat);
    }
  }
  const treeCol = new THREE.Color();
  for (const [geo, mats_] of [
    [pineGeom(cfg.pineLayers, cfg.pineSegs), pines],
    [roundGeom(cfg.icoDetail, cfg.pineSegs), rounds],
  ] as const) {
    if (!mats_.length) {
      geo.dispose();
      continue;
    }
    const im = new THREE.InstancedMesh(geo, mats.foliage, mats_.length);
    mats_.forEach((mm, i) => {
      im.setMatrixAt(i, mm);
      const t = hash(state.seed, i, mats_.length);
      im.setColorAt(i, treeCol.setRGB(0.88 + t * 0.22, 0.9 + hash(i, 4) * 0.2, 0.86 + t * 0.2));
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    group.add(im);
  }

  // --- mountains ---
  const [mRadSeg, mHSeg] = cfg.mountainSegs;
  const pickMat = new THREE.MeshBasicMaterial({ visible: false });
  const isMtn = (q: number, r: number): boolean => byKey.get(keyOf(q, r))?.terrain === 'mountain';
  for (const c of list) {
    if (c.terrain !== 'mountain') continue;
    const nb = DIRS.filter(([dq, dr]) => isMtn(c.q + dq, c.r + dr)).length;
    const seed = Math.floor(hash(state.seed, c.q, c.r, 11) * 1e6);
    const H = Math.min(2.3, 1.15 + c.variety * 0.45 + nb * 0.25);
    const geos: THREE.BufferGeometry[] = [];
    const main = peakGeom(0.78, H, seed, 0.66, mRadSeg, mHSeg);
    geos.push(xform(main, (hash(seed, 1) - 0.5) * 0.12, 0, (hash(seed, 2) - 0.5) * 0.12, 0, hash(seed, 3) * 6.28));
    const minors = 1 + Math.floor(hash(seed, 4) * 2);
    for (let k = 0; k < minors; k++) {
      const a = hash(seed, 20 + k) * 6.28;
      geos.push(
        xform(
          peakGeom(0.42, H * (0.45 + hash(seed, 30 + k) * 0.2), seed + k + 1, 0.66, Math.max(7, Math.round(mRadSeg * 0.7)), Math.max(3, Math.round(mHSeg * 0.65))),
          Math.cos(a) * 0.5,
          0,
          Math.sin(a) * 0.5,
          0,
          hash(seed, 40 + k) * 6.28,
        ),
      );
    }
    DIRS.forEach(([dq, dr], di) => {
      const o = byKey.get(keyOf(c.q + dq, c.r + dr));
      if (!o || o.terrain !== 'mountain' || o.key < c.key) return;
      const dx = o.x - c.x;
      const dz = o.z - c.z;
      const oh = Math.min(2.3, 1.15 + o.variety * 0.45 + 0.25);
      const g = peakGeom(0.56, Math.min(H, oh) * 0.72, seed + di + 50, 0.66, Math.max(7, Math.round(mRadSeg * 0.75)), Math.max(3, Math.round(mHSeg * 0.7)));
      geos.push(xform(g, dx / 2, o.topY - c.topY, dz / 2, 0, -Math.atan2(dz, dx), 0, 1.7, 1, 1));
    });
    const mesh = new THREE.Mesh(merge(geos), mats.rock);
    mesh.position.set(c.x, c.topY, c.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.key = c.key;
    group.add(mesh);
    // Low-poly invisible pick collider so raycasting stays instant even with high-poly crags.
    const proxyGeo = new THREE.ConeGeometry(0.82, H, 6);
    proxyGeo.translate(0, H / 2, 0);
    const proxy = new THREE.Mesh(proxyGeo, pickMat);
    proxy.position.set(c.x, c.topY, c.z);
    proxy.userData.key = c.key;
    group.add(proxy);
    pickables.push(proxy);
  }

  // --- flowers and tufts ---
  const decor = new Decor();
  for (const c of list) {
    if (c.terrain !== 'grass') continue;
    const nf = cfg.flowersPerHex;
    for (let i = 0; i < nf; i++) {
      const a = hash(state.seed, c.q, c.r, 100 + i) * 6.28;
      const rr = Math.sqrt(hash(state.seed, c.q, c.r, 200 + i)) * 0.78;
      decor.addFlower(
        c.x + Math.cos(a) * rr,
        c.topY,
        c.z + Math.sin(a) * rr,
        hash(i, c.q, c.r) * 6.28,
        0.9 + hash(i, c.r, c.q, 3) * 0.6,
        hash(state.seed, c.q, c.r, 300 + i) * 0.9,
        c.key,
      );
    }
    for (let i = 0; i < cfg.tuftsPerHex; i++) {
      const a = hash(state.seed, c.q, c.r, 400 + i) * 6.28;
      const rr = Math.sqrt(hash(state.seed, c.q, c.r, 500 + i)) * 0.8;
      decor.addTuft(c.x + Math.cos(a) * rr, c.topY, c.z + Math.sin(a) * rr, hash(i, c.q, c.r, 8) * 6.28, 0.8 + hash(i, c.q, c.r, 9) * 0.7, c.key);
    }
  }
  decor.finish(mats, group, state.seed, cfg.petalFlowers, cfg.icoDetail, cfg.decorShadows);

  const land = buildLandField(list.filter((c) => c.terrain !== 'water'));
  // ensure instance bounds exist for raycasting
  tops.computeBoundingSphere();

  return {
    group,
    list,
    byKey,
    tops,
    pickables,
    land,
    decor,
    ponds,
    writeTop,
    writeColor,
    flushTops: () => {
      tops.instanceMatrix.needsUpdate = true;
      skirts.instanceMatrix.needsUpdate = true;
      if (colorsDirty) {
        colorsDirty = false;
        if (tops.instanceColor) tops.instanceColor.needsUpdate = true;
        if (skirts.instanceColor) skirts.instanceColor.needsUpdate = true;
      }
    },
    dispose: () => {
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      });
      pickMat.dispose();
      land.dispose();
    },
  };
}
