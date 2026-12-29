import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

export interface LodLevel {
  geo: THREE.BufferGeometry;
  worldError: number;
  tris: number;
}

export const LOD_MIN_DIST = 14;
export const LOD_ENTER_PX = 0.45;
export const LOD_EXIT_PX = 0.5;

const REF_HEIGHT = 1080;
const REF_FOV = 38;
const MIN_TRIS = 80;
const MIN_REDUCTION = 0.85;
const WELD_NORMAL_DOT = 0.7;

let lodReady = false;
let readyPromise: Promise<void> | null = null;
const cache = new WeakMap<THREE.BufferGeometry, Map<string, LodLevel[]>>();

export function ensureLodReady(): Promise<void> {
  if (lodReady) return Promise.resolve();
  readyPromise ??= MeshoptSimplifier.ready.then(() => {
    lodReady = true;
  });
  return readyPromise;
}

export function isLodReady(): boolean {
  return lodReady;
}

export function pxPerUnit(dist: number, viewportHeightPx: number, fovDeg: number): number {
  const d = Math.max(0.1, dist);
  return viewportHeightPx / (2 * d * Math.tan((fovDeg * Math.PI) / 360));
}

export function pickLodIndex(
  levels: readonly { worldError: number }[],
  currentIndex: number,
  dist: number,
  viewportHeightPx: number,
  fovDeg: number,
): number {
  if (levels.length <= 1 || dist < LOD_MIN_DIST) return 0;
  const ppu = pxPerUnit(dist, viewportHeightPx, fovDeg);
  let chosen = 0;
  for (let i = 1; i < levels.length; i++) {
    const errPx = levels[i].worldError * ppu;
    const limit = i <= currentIndex ? LOD_EXIT_PX : LOD_ENTER_PX;
    if (errPx <= limit) chosen = i;
  }
  return chosen;
}

function indexAttr(indices: Uint32Array, vertexCount: number): THREE.BufferAttribute {
  if (vertexCount <= 65535) return new THREE.BufferAttribute(new Uint16Array(indices), 1);
  return new THREE.BufferAttribute(indices, 1);
}

function maxUvEdge(indices: Uint32Array, uv: Float32Array): number {
  let mx = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 2;
    const b = indices[t + 1] * 2;
    const c = indices[t + 2] * 2;
    const d1 = Math.hypot(uv[a] - uv[b], uv[a + 1] - uv[b + 1]);
    const d2 = Math.hypot(uv[b] - uv[c], uv[b + 1] - uv[c + 1]);
    const d3 = Math.hypot(uv[c] - uv[a], uv[c + 1] - uv[a + 1]);
    if (d1 > mx) mx = d1;
    if (d2 > mx) mx = d2;
    if (d3 > mx) mx = d3;
  }
  return mx;
}

function simplifyPlain(
  geo: THREE.BufferGeometry,
  pos: THREE.BufferAttribute,
  idx: Uint32Array,
  targetTris: number,
  targetLocalErr: number,
): { geo: THREE.BufferGeometry; localError: number; tris: number } | null {
  const posArr = new Float32Array(pos.array);
  const col = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
  let outIdx: Uint32Array;
  let localError: number;
  if (col && col.itemSize === 3) {
    const attr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      attr[i * 3] = col.getX(i);
      attr[i * 3 + 1] = col.getY(i);
      attr[i * 3 + 2] = col.getZ(i);
    }
    [outIdx, localError] = MeshoptSimplifier.simplifyWithAttributes(
      idx,
      posArr,
      3,
      attr,
      3,
      [1, 1, 1],
      null,
      Math.max(12, targetTris * 3),
      targetLocalErr,
      ['ErrorAbsolute'],
    );
  } else {
    [outIdx, localError] = MeshoptSimplifier.simplify(
      idx,
      posArr,
      3,
      Math.max(12, targetTris * 3),
      targetLocalErr,
      ['ErrorAbsolute'],
    );
  }
  if (!outIdx.length) return null;
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(geo.attributes)) out.setAttribute(name, geo.getAttribute(name));
  out.setIndex(indexAttr(outIdx, pos.count));
  out.boundingBox = geo.boundingBox;
  out.boundingSphere = geo.boundingSphere;
  out.userData.shared = true;
  return { geo: out, localError, tris: outIdx.length / 3 };
}

interface WeldedUv {
  pos: Float32Array;
  nrm: Float32Array;
  uv: Float32Array;
  attrs: Float32Array;
  idx: Uint32Array;
  origUvEdge: number;
}

function weldUvSmooth(
  pos: THREE.BufferAttribute,
  nrm: THREE.BufferAttribute,
  uv: THREE.BufferAttribute,
  idx: Uint32Array,
): WeldedUv {
  const buckets = new Map<string, number[]>();
  const remap = new Uint32Array(pos.count);
  const outPos: number[] = [];
  const outUv: number[] = [];
  const outNrm: number[] = [];
  let count = 0;

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const u = uv.getX(i);
    const v = uv.getY(i);
    const k = `${Math.round(px * 1e4)},${Math.round(py * 1e4)},${Math.round(pz * 1e4)}|${Math.round(u * 1e4)},${Math.round(v * 1e4)}`;
    let list = buckets.get(k);
    if (!list) buckets.set(k, (list = []));
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const nz = nrm.getZ(i);
    let hit = -1;
    for (const id of list) {
      const ox = outNrm[id * 3];
      const oy = outNrm[id * 3 + 1];
      const oz = outNrm[id * 3 + 2];
      const len = Math.hypot(ox, oy, oz) || 1;
      if ((ox * nx + oy * ny + oz * nz) / len >= WELD_NORMAL_DOT) {
        hit = id;
        break;
      }
    }
    if (hit === -1) {
      hit = count++;
      list.push(hit);
      outPos.push(px, py, pz);
      outUv.push(u, v);
      outNrm.push(nx, ny, nz);
    } else {
      outNrm[hit * 3] += nx;
      outNrm[hit * 3 + 1] += ny;
      outNrm[hit * 3 + 2] += nz;
    }
    remap[i] = hit;
  }

  const posArr = new Float32Array(outPos);
  const uvArr = new Float32Array(outUv);
  const nrmArr = new Float32Array(count * 3);
  const attrs = new Float32Array(count * 5);
  for (let i = 0; i < count; i++) {
    const ox = outNrm[i * 3];
    const oy = outNrm[i * 3 + 1];
    const oz = outNrm[i * 3 + 2];
    const len = Math.hypot(ox, oy, oz) || 1;
    const nx = ox / len;
    const ny = oy / len;
    const nz = oz / len;
    nrmArr[i * 3] = nx;
    nrmArr[i * 3 + 1] = ny;
    nrmArr[i * 3 + 2] = nz;
    attrs[i * 5] = uvArr[i * 2];
    attrs[i * 5 + 1] = uvArr[i * 2 + 1];
    attrs[i * 5 + 2] = nx;
    attrs[i * 5 + 3] = ny;
    attrs[i * 5 + 4] = nz;
  }
  const wIdx = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) wIdx[i] = remap[idx[i]];
  return { pos: posArr, nrm: nrmArr, uv: uvArr, attrs, idx: wIdx, origUvEdge: maxUvEdge(wIdx, uvArr) };
}

function buildCompactGeometry(welded: WeldedUv, outIdx: Uint32Array, src: THREE.BufferGeometry): THREE.BufferGeometry {
  const used = new Int32Array(welded.pos.length / 3).fill(-1);
  let next = 0;
  for (let i = 0; i < outIdx.length; i++) {
    const v = outIdx[i];
    if (used[v] === -1) used[v] = next++;
  }
  const pos = new Float32Array(next * 3);
  const nrm = new Float32Array(next * 3);
  const uv = new Float32Array(next * 2);
  for (let v = 0; v < used.length; v++) {
    const nv = used[v];
    if (nv === -1) continue;
    pos[nv * 3] = welded.pos[v * 3];
    pos[nv * 3 + 1] = welded.pos[v * 3 + 1];
    pos[nv * 3 + 2] = welded.pos[v * 3 + 2];
    nrm[nv * 3] = welded.nrm[v * 3];
    nrm[nv * 3 + 1] = welded.nrm[v * 3 + 1];
    nrm[nv * 3 + 2] = welded.nrm[v * 3 + 2];
    uv[nv * 2] = welded.uv[v * 2];
    uv[nv * 2 + 1] = welded.uv[v * 2 + 1];
  }
  const remapped = new Uint32Array(outIdx.length);
  for (let i = 0; i < outIdx.length; i++) remapped[i] = used[outIdx[i]];
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(indexAttr(remapped, next));
  out.boundingBox = src.boundingBox;
  out.boundingSphere = src.boundingSphere;
  out.userData.shared = true;
  return out;
}

export function getLodChain(
  geo: THREE.BufferGeometry,
  maxScale: number,
  targetDists: readonly number[] = [18, 34],
): readonly LodLevel[] {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  const origTris = pos ? Math.floor((geo.index ? geo.index.count : pos.count) / 3) : 0;
  const base: LodLevel = { geo, worldError: 0, tris: origTris };
  if (!lodReady || !pos || origTris < MIN_TRIS) return [base];

  const key = `${maxScale.toFixed(3)}:${targetDists.join(',')}`;
  let byKey = cache.get(geo);
  if (!byKey) cache.set(geo, (byKey = new Map()));
  const hit = byKey.get(key);
  if (hit) return hit;

  const idx = geo.index ? new Uint32Array(geo.index.array) : Uint32Array.from({ length: pos.count }, (_, i) => i);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const levels: LodLevel[] = [base];
  let prevTris = origTris;
  let welded: WeldedUv | null = null;

  for (const dist of targetDists) {
    const targetWorldErr = LOD_ENTER_PX / pxPerUnit(dist, REF_HEIGHT, REF_FOV);
    const targetLocalErr = targetWorldErr / maxScale;
    const targetTris = Math.max(12, Math.floor(origTris * 0.15));

    if (uv && nrm) {
      if (origTris < 1000) break;
      welded ??= weldUvSmooth(pos, nrm, uv, idx);
      const [outIdx, localErr] = MeshoptSimplifier.simplifyWithAttributes(
        welded.idx,
        welded.pos,
        3,
        welded.attrs,
        5,
        [1.5, 1.5, 0.35, 0.35, 0.35],
        null,
        targetTris * 3,
        targetLocalErr,
        ['ErrorAbsolute'],
      );
      const tris = outIdx.length / 3;
      const worldErr = localErr * maxScale;
      if (
        tris > 0 &&
        tris <= prevTris * MIN_REDUCTION &&
        worldErr <= targetWorldErr * 1.15 &&
        maxUvEdge(outIdx, welded.uv) <= welded.origUvEdge + 0.02
      ) {
        levels.push({ geo: buildCompactGeometry(welded, outIdx, geo), worldError: worldErr, tris });
        prevTris = tris;
      }
    } else {
      const res = simplifyPlain(geo, pos, idx, targetTris, targetLocalErr);
      if (!res) continue;
      const worldErr = res.localError * maxScale;
      if (res.tris <= prevTris * MIN_REDUCTION && worldErr <= targetWorldErr * 1.15) {
        levels.push({ geo: res.geo, worldError: worldErr, tris: res.tris });
        prevTris = res.tris;
      }
    }
  }

  byKey.set(key, levels);
  return levels;
}
