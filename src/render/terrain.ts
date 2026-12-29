import * as THREE from 'three';
import type { GameState, Terrain } from '../core/types';
import { beveledHexTopGeom } from './geom';
import { DEFAULT_GRAPHICS, detailConfig, type GraphicsSettings } from './graphics';
import { DIRS, clamp, hash, hexToWorld, keyOf, mulberry32 } from './hex';
import { getLodChain, pickLodIndex, type LodLevel } from './lod';
import { LAYER, type Mats } from './materials';
import { contactShadow, materialFor, model } from './models';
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

function topColor(t: Terrain, v: number, q = 0, r = 0): THREE.Color {
  const c = (a: number, b: number): THREE.Color => new THREE.Color(a).lerp(new THREE.Color(b), v);
  // Subtle spatial hue/brightness drift so neighboring hexes feel organic rather than plastic.
  const drift = (hash(q, r, 17) - 0.5) * 0.05;
  const satDrift = (hash(q, r, 41) - 0.5) * 0.06;
  switch (t) {
    case 'grass': {
      const col = c(0x6c8c42, 0x849d4f);
      col.offsetHSL(drift * 0.35, satDrift, drift * 0.6);
      return col;
    }
    case 'sand': {
      const col = c(0xcbb88c, 0xd9c89f);
      col.offsetHSL(drift * 0.15, satDrift * 0.4, drift * 0.4);
      return col;
    }
    case 'forest': {
      const col = c(0x4a6c34, 0x5c7d40);
      col.offsetHSL(drift * 0.25, satDrift * 0.5, drift * 0.5);
      return col;
    }
    case 'mountain':
      return c(0x847b70, 0x978e80);
    case 'water':
      return c(0xbba87c, 0xcab78c);
  }
}

function skirtColor(t: Terrain, v: number, edge: boolean): THREE.Color {
  const c = (a: number, b: number): THREE.Color => new THREE.Color(a).lerp(new THREE.Color(b), v);
  if (edge) return c(0x746354, 0x847260);
  switch (t) {
    case 'sand':
      return c(0x9e845c, 0xab9068);
    case 'mountain':
      return c(0x6e675c, 0x7c7467);
    case 'water':
      return c(0x8f744f, 0x9d815a);
    default:
      return c(0x6f563c, 0x7e6346);
  }
}

const PINES = ['pine0', 'pine1', 'pine2'];
const BROADLEAF = ['tree0', 'tree1', 'tree2'];
const MOUNTAINS = ['mountain0', 'mountain1', 'mountain2'];
/** Height and radius the mountain models were built at. */
const PEAK_H = 1.4;
const PEAK_R = 0.8;

const groundLayer: Record<Terrain, number> = { grass: LAYER.grass, sand: LAYER.sand, forest: LAYER.forest, mountain: LAYER.rock, water: LAYER.sand };

const FLOWER_COLORS = [0xe88ba4, 0xe8c44c, 0xf2efe6, 0xb69ce0, 0xe39458, 0xdc686e];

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
  private headLod: readonly LodLevel[] = [];
  private headLodIdx = 0;
  private bounds = new THREE.Box3();

  addFlower(x: number, y: number, z: number, rot: number, s: number, th: number, key: string): void {
    this.fb.push({ x, y, z, rot, s, th, key });
  }
  addTuft(x: number, y: number, z: number, rot: number, s: number, key: string): void {
    this.tb.push({ x, y, z, rot, s, key });
  }

  finish(mats: Mats, group: THREE.Group, seed: number, castShadows: boolean): void {
    const parts = model('flower0').parts;
    const n = Math.max(1, this.fb.length);
    this.headLod = getLodChain(parts.head, 1.5, [16, 32]);
    this.headLodIdx = 0;
    this.heads = new THREE.InstancedMesh(parts.head, mats.lit, n);
    this.stems = new THREE.InstancedMesh(parts.stem, mats.foliage, n);
    this.tufts = new THREE.InstancedMesh(model('tuft0').parts.tuft, mats.foliage, Math.max(1, this.tb.length));
    const col = new THREE.Color();
    this.bounds.makeEmpty();
    this.fb.forEach((f, i) => {
      col.set(FLOWER_COLORS[Math.floor(hash(seed, i, 99) * FLOWER_COLORS.length)]);
      this.heads.setColorAt(i, col);
      this.bounds.expandByPoint(_p.set(f.x, f.y, f.z));
    });
    if (!this.bounds.isEmpty()) this.bounds.expandByScalar(0.2);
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

  updateLod(camera: THREE.PerspectiveCamera, viewportHeightPx: number, allowLod: boolean): void {
    if (!this.heads || this.headLod.length <= 1 || !this.fb.length) return;
    let next = 0;
    if (allowLod) {
      _m.copy(this.heads.matrixWorld).invert();
      _p.copy(camera.position).applyMatrix4(_m);
      const dist = Math.max(0.1, this.bounds.distanceToPoint(_p));
      next = pickLodIndex(this.headLod, this.headLodIdx, dist, viewportHeightPx, camera.fov);
    }
    if (next !== this.headLodIdx) {
      this.headLodIdx = next;
      this.heads.geometry = this.headLod[next].geo;
    }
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
      top0: topColor(c.terrain, c.variety, c.q, c.r),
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
  topGeo.setAttribute('aLayer', new THREE.InstancedBufferAttribute(new Float32Array(list.map((c) => groundLayer[c.terrain])), 1));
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
    soil.setColorAt(i, _c.setHex(0x827350));
  });
  group.add(soil);

  const pickables: THREE.Object3D[] = [tops];
  const ponds: { x: number; z: number }[] = [];

  // --- ponds ---
  const pondGeo = new THREE.CylinderGeometry(0.86, 0.86, 0.05, cfg.bevelTiles ? 18 : 6);
  const pondMats: THREE.Matrix4[] = [];
  const stones: THREE.Matrix4[] = [];
  for (const c of list) {
    if (c.terrain !== 'water') continue;
    pondMats.push(new THREE.Matrix4().makeTranslation(c.x, c.topY + 0.1, c.z));
    if (cfg.bevelTiles) {
      for (let k = 0; k < 11; k++) {
        const a = (k / 11) * Math.PI * 2 + hash(state.seed, c.q, c.r, k) * 0.3;
        const rr = 0.78 + hash(state.seed, k, c.q, c.r) * 0.08;
        const s = 0.55 + hash(c.q, k, c.r) * 0.45;
        stones.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(c.x + Math.cos(a) * rr, c.topY + 0.11, c.z + Math.sin(a) * rr),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a * 3, 0)),
            new THREE.Vector3(s, s, s),
          ),
        );
      }
    }
    ponds.push({ x: c.x, z: c.z });
  }
  const instanced = (geo: THREE.BufferGeometry, mat: THREE.Material, matrices: THREE.Matrix4[]): THREE.InstancedMesh => {
    const im = new THREE.InstancedMesh(geo, mat, matrices.length);
    matrices.forEach((mm, i) => im.setMatrixAt(i, mm));
    im.receiveShadow = true;
    im.frustumCulled = false;
    group.add(im);
    return im;
  };
  if (pondMats.length) instanced(pondGeo, mats.pond, pondMats);
  else pondGeo.dispose();
  if (stones.length) instanced(model('rock0').parts.lit, materialFor('rock0', 'lit'), stones);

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
  for (const [names, spots] of [
    [PINES, pines],
    [BROADLEAF, rounds],
  ] as const) {
    names.forEach((name, variant) => {
      const mine = spots.filter((_, i) => i % names.length === variant);
      if (!mine.length) return;
      const im = instanced(model(name).parts.leaf, materialFor(name, 'leaf'), mine);
      im.castShadow = true;
      mine.forEach((_, i) => {
        const t = hash(state.seed, i, mine.length, variant);
        im.setColorAt(i, treeCol.setRGB(0.88 + t * 0.22, 0.9 + hash(i, 4) * 0.2, 0.86 + t * 0.2));
      });
      // soft shade on the forest floor under each tree
      const decal = contactShadow(name);
      if (decal) {
        const lifted = new THREE.Matrix4().makeTranslation(0, decal.mat.userData.liftY as number, 0);
        instanced(decal.geo, decal.mat, mine.map((mm) => lifted.clone().multiply(mm))).renderOrder = 1;
      }
    });
  }

  // --- mountains ---
  const pickMat = new THREE.MeshBasicMaterial({ visible: false });
  const isMtn = (q: number, r: number): boolean => byKey.get(keyOf(q, r))?.terrain === 'mountain';
  const mtnBuckets: THREE.Matrix4[][] = MOUNTAINS.map(() => []);
  const heightOf = (c: CellInfo, neighbours: number): number => Math.min(2.3, 1.15 + c.variety * 0.45 + neighbours * 0.25);
  for (const c of list) {
    if (c.terrain !== 'mountain') continue;
    const nb = DIRS.filter(([dq, dr]) => isMtn(c.q + dq, c.r + dr)).length;
    const seed = Math.floor(hash(state.seed, c.q, c.r, 11) * 1e6);
    const H = heightOf(c, nb);
    mtnBuckets[seed % MOUNTAINS.length].push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(c.x, c.topY - 0.02, c.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, hash(seed, 3) * 6.28, 0)),
        new THREE.Vector3(1, H / PEAK_H, 1),
      ),
    );
    // a saddle between neighbouring peaks
    DIRS.forEach(([dq, dr], di) => {
      const o = byKey.get(keyOf(c.q + dq, c.r + dr));
      if (!o || o.terrain !== 'mountain' || o.key < c.key) return;
      const dx = o.x - c.x;
      const dz = o.z - c.z;
      const h = Math.min(H, heightOf(o, 1)) * 0.72;
      mtnBuckets[(seed + di + 1) % MOUNTAINS.length].push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(c.x + dx / 2, c.topY - 0.02 + (o.topY - c.topY) / 2, c.z + dz / 2),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.atan2(dz, dx), 0)),
          new THREE.Vector3((0.56 / PEAK_R) * 1.55, h / PEAK_H, 0.56 / PEAK_R),
        ),
      );
    });
    // Low-poly invisible pick collider so raycasting stays instant even with high-poly crags.
    const proxyGeo = new THREE.ConeGeometry(0.82, H, 6);
    proxyGeo.translate(0, H / 2, 0);
    const proxy = new THREE.Mesh(proxyGeo, pickMat);
    proxy.position.set(c.x, c.topY, c.z);
    proxy.userData.key = c.key;
    group.add(proxy);
    pickables.push(proxy);
  }
  MOUNTAINS.forEach((name, variant) => {
    const mine = mtnBuckets[variant];
    if (!mine.length) return;
    const im = instanced(model(name).parts.lit, materialFor(name, 'lit'), mine);
    im.castShadow = true;
  });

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
  decor.finish(mats, group, state.seed, cfg.decorShadows);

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
        // model geometry is shared between islands
        if (m.isMesh && !m.geometry.userData.shared) m.geometry.dispose();
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      });
      pickMat.dispose();
      land.dispose();
    },
  };
}
