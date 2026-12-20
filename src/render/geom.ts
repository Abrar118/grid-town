import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash } from './hex';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Apply translate/rotate/scale to a geometry in place. */
export function xform(
  g: THREE.BufferGeometry,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = sx,
  sz = sx,
): THREE.BufferGeometry {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  g.applyMatrix4(_m);
  return g;
}

/** Non-indexed copy without uv, with a flat vertex colour and a subtle per-face brightness jitter. */
export function colored(
  src: THREE.BufferGeometry,
  color: THREE.ColorRepresentation,
  jitter = 0.05,
): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src;
  if (g !== src) src.dispose();
  g.deleteAttribute('uv');
  const pos = g.attributes.position;
  const n = pos.count;
  const c = new THREE.Color(color);
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) {
    const f =
      1 +
      (hash(Math.round(pos.getX(i) * 40), Math.round(pos.getY(i) * 40), Math.round(pos.getZ(i) * 40), i) - 0.5) *
        2 *
        jitter;
    for (let k = 0; k < 3; k++) {
      arr[(i + k) * 3] = c.r * f;
      arr[(i + k) * 3 + 1] = c.g * f;
      arr[(i + k) * 3 + 2] = c.b * f;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** Darken vertex colours near ground level (y = 0..yMax) for zero-cost contact ambient occlusion. */
export function applyContactAO(g: THREE.BufferGeometry, yMax = 0.14, strength = 0.22): THREE.BufferGeometry {
  const pos = g.attributes.position;
  const col = g.attributes.color;
  if (!pos || !col || yMax <= 0 || strength <= 0) return g;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y >= yMax) continue;
    const t = Math.min(1, Math.max(0, y) / yMax);
    const k = 1 - strength * Math.pow(1 - t, 1.5);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
  col.needsUpdate = true;
  return g;
}

export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = mergeGeometries(list, false);
  for (const g of list) g.dispose();
  return out ?? new THREE.BufferGeometry();
}

/** Beveled pointy-top hex slab (height 0..1) that catches crisp sunlight highlights on every tile rim. */
export function beveledHexTopGeom(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.97, 0),
    new THREE.Vector2(0.958, 0.72),
    new THREE.Vector2(0.935, 0.9),
    new THREE.Vector2(0.895, 1.0),
    new THREE.Vector2(0, 1.0),
  ];
  const raw = new THREE.LatheGeometry(pts, 6, 0, Math.PI * 2);
  const g = raw.toNonIndexed();
  raw.dispose();
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

/** Gable roof prism: ridge along local z, span along x, base at y=0. Optional ridge beam on higher detail. */
export function gableGeom(span: number, h: number, len: number, ridge = false): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, 1, 3, 1);
  g.rotateX(-Math.PI / 2); // apex up, axis along z
  g.scale(span / 1.732, h / 1.5, len);
  g.translate(0, (0.5 * h) / 1.5, 0);
  if (!ridge) return g;
  const a = g.toNonIndexed();
  g.dispose();
  a.deleteAttribute('uv');
  const rw = Math.min(0.042, span * 0.09);
  const rh = Math.min(0.028, h * 0.13);
  const rb = new THREE.BoxGeometry(rw, rh, len);
  rb.translate(0, h - rh * 0.15, 0);
  const b = rb.toNonIndexed();
  rb.dispose();
  b.deleteAttribute('uv');
  const out = mergeGeometries([a, b], false);
  a.dispose();
  b.dispose();
  if (out) out.computeVertexNormals();
  return out ?? new THREE.BufferGeometry();
}

/** Cone-like peak with deterministic jitter, alpine ridge harmonics and height-based rock/snow colours. */
export function peakGeom(
  rad: number,
  h: number,
  seed: number,
  snowLine = 0.66,
  radialSegs = 7,
  heightSegs = 3,
): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(rad, h, radialSegs, heightSegs, false);
  g.translate(0, h / 2, 0);
  const pos = g.attributes.position;
  const hiRes = radialSegs > 10;
  const jitterScale = hiRes ? 0.24 : 0.45;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = y / h;
    if (t > 0.98) continue;
    const kx = Math.round(x * 50);
    const ky = Math.round(y * 50);
    const kz = Math.round(z * 50);
    const k = 1 - t * 0.5;
    let dx = (hash(kx, ky, kz, seed) - 0.5) * rad * jitterScale * k;
    let dz = (hash(kx, ky, kz, seed + 7) - 0.5) * rad * jitterScale * k;
    if (hiRes) {
      const ang = Math.atan2(z, x);
      const ridge = (Math.cos(ang * 3 + seed * 0.7) * 0.65 + Math.sin(ang * 5 - seed * 1.1) * 0.35) * rad * 0.11 * k * (1 - t * 0.35);
      const rLen = Math.hypot(x, z) || 1;
      dx += (x / rLen) * ridge;
      dz += (z / rLen) * ridge;
    }
    const jy = t > 0.05 ? (hash(kx, ky, kz, seed + 13) - 0.5) * h * (hiRes ? 0.075 : 0.12) : 0;
    pos.setXYZ(i, x + dx, y + jy, z + dz);
  }
  const ng = g.toNonIndexed();
  g.dispose();
  ng.deleteAttribute('uv');
  ng.computeVertexNormals();
  const p = ng.attributes.position;
  const arr = new Float32Array(p.count * 3);
  const rock = new THREE.Color(0x8f8579);
  const rockLo = new THREE.Color(0x746c5c);
  const snow = new THREE.Color(0xf4f8fc);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 / h;
    const hv = hash(i, seed, Math.round(cy * 100));
    if (cy > snowLine + (hv - 0.5) * 0.08) c.copy(snow).multiplyScalar(0.95 + hv * 0.08);
    else c.copy(rockLo).lerp(rock, Math.min(1, cy / snowLine + (hv - 0.5) * (hiRes ? 0.24 : 0.35)));
    for (let k = 0; k < 3; k++) {
      arr[(i + k) * 3] = c.r;
      arr[(i + k) * 3 + 1] = c.g;
      arr[(i + k) * 3 + 2] = c.b;
    }
  }
  ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return applyContactAO(ng, 0.24, 0.24);
}
