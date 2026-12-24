import * as THREE from 'three';
import type { BuildingKind, Level } from '../core/types';
import { applyContactAO, colored, gableGeom, merge, xform } from './geom';
import type { MeshDetail } from './graphics';
import { smoothstep } from './hex';
import { buildExtra } from './buildings2';
import { U, type Mats } from './materials';
import { PBR_TEST, pbrMaterial } from './pbrtest';

export interface BuildCtx {
  mats: Mats;
  puffGeom: THREE.BufferGeometry;
  /** 0..1 per building: how late (after dusk) its windows switch on. */
  winDelay?: number;
  /** Geometry subdivision level ('low' | 'medium' | 'high'). */
  detail?: MeshDetail;
}

export interface BuildingModel {
  group: THREE.Group;
  /** Meshes that belong in the pick list (not puffs). */
  meshes: THREE.Mesh[];
  tick?(t: number): void;
  dispose(): void;
}

type Bucket = 'lit' | 'glow' | 'win' | 'leaf' | 'glass';
type Rot = [number, number, number];

// Palette
const CREAM = 0xf6ead2;
const PEACH = 0xf0d0a8;
const SAND2 = 0xf3ddc0;
const WHITE = 0xfaf5ea;
const ROOF1 = 0xd9663c;
const ROOF2 = 0xc9553a;
const ROOF3 = 0x9d4a45;
const BRICK = 0xa8584a;
const STONE = 0xc4bfb0;
const STONE_D = 0x8f8b80;
const WOOD = 0x93603c;
const WOOD_D = 0x6f4529;
const GLASS = 0x9fd0e6;
const LAWN = 0x9bd36a;
const LEAF = 0x6bb04a;
const LEAF_D = 0x4f9a44;
const LEAF_L = 0x86c95a;
const PINK = 0xff8fb1;
const YELLOW = 0xffd84d;
const PURPLE = 0xb99aff;
const ORANGE = 0xff9f5a;
const RED = 0xd9534f;
const WATER = 0x7dd7ec;
const SOIL = 0x8b6a45;
const SLATE = 0x5b6475;
const GOLD = 0xf2c14e;
const TEAL = 0x3fa7a0;
const BRICK_L = 0xb9695a;
const WARM = 0xffe0a0;

export class Builder {
  lit: THREE.BufferGeometry[] = [];
  glow: THREE.BufferGeometry[] = [];
  win: THREE.BufferGeometry[] = [];
  leaf: THREE.BufferGeometry[] = [];
  glass: THREE.BufferGeometry[] = [];
  private frame: THREE.Matrix4 | null = null;
  private readonly detail: MeshDetail;
  private readonly icoSeg: number;
  private readonly jitScale: number;

  constructor(detail: MeshDetail = 'low') {
    this.detail = detail;
    this.icoSeg = detail === 'high' ? 2 : detail === 'medium' ? 1 : 0;
    this.jitScale = detail === 'high' ? 0.55 : detail === 'medium' ? 0.75 : 1;
  }

  private roundSeg(seg: number, r = 0): number {
    // Keep triangles (flags), squares (pyramid roofs / crops) and hex ground pads exact.
    if (seg <= 4 || (seg === 6 && r >= 0.6)) return seg;
    if (this.detail === 'high') return Math.max(16, Math.round(seg * 2.4));
    if (this.detail === 'medium') return Math.max(10, Math.round(seg * 1.5));
    return seg;
  }

  at(x: number, z: number, ry: number, fn: () => void): void {
    const prev = this.frame;
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z);
    this.frame = prev ? prev.clone().multiply(m) : m;
    fn();
    this.frame = prev;
  }

  private put(g: THREE.BufferGeometry, color: number, bucket: Bucket, jit = 0.05): void {
    const c = colored(g, color, jit * this.jitScale);
    if (this.frame) c.applyMatrix4(this.frame);
    this[bucket].push(c);
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, ry = 0, bucket: Bucket = 'lit'): void {
    this.put(xform(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, 0, ry, 0), color, bucket);
  }
  /** Centered, arbitrarily rotated box. */
  slab(w: number, h: number, d: number, x: number, y: number, z: number, color: number, rot: Rot = [0, 0, 0], bucket: Bucket = 'lit'): void {
    this.put(xform(new THREE.BoxGeometry(w, h, d), x, y, z, rot[0], rot[1], rot[2]), color, bucket);
  }
  cyl(rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, color: number, bucket: Bucket = 'lit'): void {
    this.put(xform(new THREE.CylinderGeometry(rt, rb, h, this.roundSeg(seg, Math.max(rt, rb))), x, y + h / 2, z), color, bucket);
  }
  /** Centered cylinder lying along x (log). */
  log(r: number, len: number, x: number, y: number, z: number, color: number, ry = 0): void {
    this.put(xform(new THREE.CylinderGeometry(r, r, len, this.roundSeg(6, r)), x, y, z, 0, ry, Math.PI / 2), color, 'lit');
  }
  cone(r: number, h: number, seg: number, x: number, y: number, z: number, color: number, bucket: Bucket = 'lit', rot: Rot = [0, 0, 0]): void {
    this.put(xform(new THREE.ConeGeometry(r, h, this.roundSeg(seg, r)), x, y + h / 2, z, rot[0], rot[1], rot[2]), color, bucket);
  }
  /** Icosahedron centered at y. */
  ico(r: number, x: number, y: number, z: number, color: number, bucket: Bucket = 'lit', sy = 1): void {
    this.put(xform(new THREE.IcosahedronGeometry(r, this.icoSeg), x, y, z, 0, 0, 0, 1, sy, 1), color, bucket, 0.08);
  }
  roof(span: number, h: number, len: number, x: number, y: number, z: number, color: number, ry = 0): void {
    this.put(xform(gableGeom(span, h, len, this.detail !== 'low'), x, y, z, 0, ry, 0), color, 'lit');
  }
  /** Half sphere (dome) centred on x,z with its base at y. */
  dome(r: number, x: number, y: number, z: number, color: number, sy = 1, bucket: Bucket = 'lit'): void {
    const ws = this.detail === 'high' ? 24 : this.detail === 'medium' ? 16 : 10;
    const hs = this.detail === 'high' ? 12 : this.detail === 'medium' ? 8 : 5;
    this.put(xform(new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, Math.PI / 2), x, y, z, 0, 0, 0, 1, sy, 1), color, bucket);
  }
  glassBox(w: number, h: number, d: number, x: number, y: number, z: number, color = GLASS): void {
    this.put(xform(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z), color, 'glass', 0.02);
  }
  glassRoof(span: number, h: number, len: number, x: number, y: number, z: number, ry = 0): void {
    this.put(xform(gableGeom(span, h, len, this.detail !== 'low'), x, y, z, 0, ry, 0), GLASS, 'glass', 0.02);
  }
  /** Flat disc facing +z (clock face). */
  disc(r: number, x: number, y: number, z: number, color: number): void {
    this.put(xform(new THREE.CylinderGeometry(r, r, 0.025, this.roundSeg(12, r)), x, y, z, Math.PI / 2, 0, 0), color, 'lit', 0.02);
  }
  glowBox(w: number, h: number, d: number, x: number, y: number, z: number): void {
    this.put(xform(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z), WARM, 'win', 0);
  }
  /** Lantern bulb: pale by day, glows at night. */
  glowIco(r: number, x: number, y: number, z: number): void {
    this.put(xform(new THREE.IcosahedronGeometry(r, Math.min(1, this.icoSeg)), x, y, z), WARM, 'win', 0);
  }

  /** Framed window; the pane glows at night (lit=true is a warmer pane by day). */
  window(x: number, y: number, z: number, lit: boolean, ry = 0): void {
    this.at(x, z, ry, () => {
      this.box(0.115, 0.125, 0.015, 0, y, 0, WHITE);
      this.box(0.085, 0.095, 0.02, 0, y + 0.015, 0, lit ? WARM : GLASS, 0, 'win');
    });
  }

  tree(x: number, z: number, s: number, color: number): void {
    this.cyl(0.035 * s, 0.05 * s, 0.2 * s, 5, x, 0.04, z, WOOD);
    this.ico(0.2 * s, x, 0.04 + 0.4 * s, z, color, 'leaf', 0.95);
    this.ico(0.13 * s, x + 0.09 * s, 0.04 + 0.52 * s, z - 0.04 * s, LEAF_L, 'leaf');
  }

  build(ctx: BuildCtx): { group: THREE.Group; meshes: THREE.Mesh[] } {
    const group = new THREE.Group();
    const meshes: THREE.Mesh[] = [];
    const add = (list: THREE.BufferGeometry[], mat: THREE.Material, kind: Bucket, shadow: boolean): void => {
      if (!list.length) return;
      const geo = merge(list);
      if (kind === 'lit') applyContactAO(geo, 0.15, 0.22);
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.userData.bucket = kind;
      group.add(m);
      meshes.push(m);
    };
    add(this.lit, ctx.mats.lit, 'lit', true);
    add(this.leaf, ctx.mats.foliage, 'leaf', true);
    add(this.glow, ctx.mats.glow, 'glow', false);
    add(this.win, ctx.mats.win, 'win', false);
    add(this.glass, ctx.mats.glass, 'glass', false);
    return { group, meshes };
  }
}

// ---------- Cottage family ----------
function cottage(b: Builder): void {
  b.box(0.56, 0.04, 0.44, 0, 0, 0, STONE);
  b.box(0.52, 0.3, 0.4, 0, 0.02, 0, CREAM);
  b.roof(0.54, 0.26, 0.68, 0, 0.32, 0, ROOF1, Math.PI / 2);
  b.box(0.09, 0.26, 0.09, 0.16, 0.36, -0.07, BRICK);
  b.box(0.11, 0.03, 0.11, 0.16, 0.62, -0.07, STONE_D);
  b.box(0.09, 0.16, 0.02, 0, 0.02, 0.205, WOOD_D);
  b.window(-0.17, 0.12, 0.2, false);
  b.window(0.17, 0.12, 0.2, false);
  for (const sx of [-0.2, -0.17, -0.14]) b.ico(0.022, sx, 0.1, 0.235, PINK);
  b.ico(0.085, -0.3, 0.07, 0.2, LEAF, 'leaf');
  b.ico(0.06, 0.32, 0.05, 0.18, LEAF_L, 'leaf');
}

function house(b: Builder): void {
  b.box(0.7, 0.05, 0.52, 0, 0, 0, STONE);
  b.box(0.64, 0.38, 0.48, 0, 0.03, 0, PEACH);
  b.roof(0.66, 0.32, 0.8, 0, 0.41, 0, ROOF2, Math.PI / 2);
  b.box(0.1, 0.3, 0.1, 0.22, 0.46, -0.1, BRICK);
  b.box(0.12, 0.03, 0.12, 0.22, 0.76, -0.1, STONE_D);
  b.box(0.1, 0.19, 0.02, 0, 0.03, 0.241, WOOD_D);
  b.window(-0.21, 0.15, 0.24, true);
  b.window(0.21, 0.15, 0.24, true);
  b.window(0.321, 0.2, 0, true, Math.PI / 2);
  b.window(-0.321, 0.2, 0, true, -Math.PI / 2);
  // dormer
  b.box(0.18, 0.14, 0.14, 0, 0.41, 0.13, PEACH);
  b.roof(0.22, 0.1, 0.18, 0, 0.55, 0.13, ROOF2, 0);
  b.window(0, 0.43, 0.205, true);
  // porch
  b.box(0.26, 0.03, 0.14, 0, 0.0, 0.31, STONE);
  for (const sx of [-0.11, 0.11]) b.box(0.025, 0.17, 0.025, sx, 0.03, 0.36, WOOD);
  b.slab(0.3, 0.025, 0.18, 0, 0.215, 0.32, ROOF2, [0.12, 0, 0]);
  b.ico(0.09, -0.32, 0.08, 0.26, LEAF, 'leaf');
  b.ico(0.07, 0.34, 0.06, 0.24, LEAF_D, 'leaf');
  b.ico(0.025, -0.35, 0.12, 0.3, YELLOW);
}

function townhouse(b: Builder): void {
  b.box(0.72, 0.05, 0.52, 0, 0, 0, STONE);
  b.box(0.62, 0.36, 0.46, 0, 0.03, 0, CREAM);
  b.box(0.66, 0.03, 0.5, 0, 0.385, 0, WHITE);
  b.box(0.62, 0.34, 0.46, 0, 0.415, 0, SAND2);
  b.roof(0.68, 0.3, 0.72, 0, 0.755, 0, ROOF3, Math.PI / 2);
  for (const sx of [-0.2, 0.2]) {
    b.box(0.09, 0.3, 0.09, sx, 0.8, -0.1, BRICK);
    b.box(0.11, 0.03, 0.11, sx, 1.1, -0.1, STONE_D);
  }
  // ground floor
  b.box(0.12, 0.2, 0.02, 0, 0.03, 0.231, WOOD_D);
  b.slab(0.2, 0.02, 0.12, 0, 0.255, 0.28, ROOF3, [0.35, 0, 0]);
  b.window(-0.2, 0.16, 0.23, true);
  b.window(0.2, 0.16, 0.23, true);
  // upper floor
  b.window(-0.21, 0.54, 0.23, true);
  b.window(0.21, 0.54, 0.23, true);
  b.glowBox(0.1, 0.19, 0.02, 0, 0.44, 0.232);
  // balcony
  b.box(0.34, 0.03, 0.13, 0, 0.385, 0.3, WHITE);
  for (let i = 0; i < 5; i++) b.box(0.02, 0.1, 0.02, -0.15 + i * 0.075, 0.415, 0.355, WHITE);
  b.box(0.34, 0.02, 0.025, 0, 0.515, 0.355, WHITE);
  b.ico(0.035, -0.1, 0.55, 0.36, PINK, 'leaf');
  b.ico(0.035, 0.1, 0.55, 0.36, YELLOW, 'leaf');
  // side windows
  for (const y of [0.18, 0.56]) {
    b.window(0.311, y, 0, true, Math.PI / 2);
    b.window(-0.311, y, 0, true, -Math.PI / 2);
  }
  b.ico(0.09, -0.36, 0.07, 0.24, LEAF, 'leaf');
  b.ico(0.075, 0.37, 0.06, 0.22, LEAF_D, 'leaf');
}

// ---------- Garden family ----------
function lawn(b: Builder, color = LAWN, r = 0.66): void {
  b.cyl(r, r, 0.05, 6, 0, 0, 0, color, 'leaf');
}

function garden(b: Builder): void {
  lawn(b);
  const H = 0.13;
  b.box(0.52, H, 0.07, 0, 0.05, -0.32, LEAF_D, 0, 'leaf');
  b.box(0.07, H, 0.5, -0.29, 0.05, 0, LEAF_D, 0, 'leaf');
  b.box(0.07, H, 0.5, 0.29, 0.05, 0, LEAF_D, 0, 'leaf');
  b.box(0.17, H, 0.07, -0.18, 0.05, 0.32, LEAF_D, 0, 'leaf');
  b.box(0.17, H, 0.07, 0.18, 0.05, 0.32, LEAF_D, 0, 'leaf');
  const beds: [number, number, number][] = [
    [-0.12, -0.16, PINK],
    [0.14, -0.14, YELLOW],
    [-0.1, 0.12, PURPLE],
    [0.15, 0.14, ORANGE],
  ];
  beds.forEach(([x, z, c], i) => {
    b.box(0.17, 0.03, 0.12, x, 0.05, z, SOIL);
    for (let k = 0; k < 4; k++) b.ico(0.032, x - 0.06 + k * 0.04, 0.115 + (k % 2) * 0.015, z + ((k + i) % 2) * 0.03 - 0.015, c);
  });
  b.box(0.2, 0.03, 0.07, 0, 0.11, 0.0 + 0.0, WOOD);
  b.box(0.02, 0.06, 0.06, -0.08, 0.05, 0, WOOD_D);
  b.box(0.02, 0.06, 0.06, 0.08, 0.05, 0, WOOD_D);
  b.tree(0.0, -0.18, 0.7, LEAF);
}

function grove(b: Builder): void {
  lawn(b, 0x92cf62);
  b.tree(-0.33, -0.2, 1, LEAF);
  b.tree(0.34, -0.22, 1.1, LEAF_D);
  b.tree(-0.34, 0.2, 0.95, LEAF_D);
  b.tree(0.32, 0.24, 0.9, LEAF);
  b.ico(0.03, -0.28, 0.62, -0.12, PINK);
  b.ico(0.03, 0.4, 0.66, -0.15, PINK);
  // fountain
  b.cyl(0.24, 0.26, 0.1, 10, 0, 0.05, 0, STONE);
  b.cyl(0.26, 0.26, 0.03, 10, 0, 0.14, 0, WHITE);
  b.cyl(0.2, 0.2, 0.02, 10, 0, 0.16, 0, WATER);
  b.cyl(0.035, 0.05, 0.2, 6, 0, 0.16, 0, STONE);
  b.cyl(0.11, 0.07, 0.04, 8, 0, 0.34, 0, STONE);
  b.cyl(0.09, 0.09, 0.012, 8, 0, 0.38, 0, WATER);
  b.cone(0.022, 0.12, 5, 0, 0.38, 0, WATER);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const c = [PINK, YELLOW, WHITE, PURPLE][i % 4];
    b.ico(0.03, Math.cos(a) * 0.34, 0.08, Math.sin(a) * 0.34, c);
  }
}

// ---------- Market family ----------
function plaza(b: Builder): void {
  b.cyl(0.66, 0.66, 0.04, 6, 0, 0, 0, 0xdccba5);
}

function stall(b: Builder, colA: number, colB: number, lit: boolean): void {
  b.box(0.34, 0.12, 0.16, 0, 0.04, 0, WOOD);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) b.box(0.025, 0.3, 0.025, sx * 0.16, 0.04, sz * 0.09, WOOD_D);
  for (let i = 0; i < 5; i++) b.slab(0.078, 0.02, 0.27, -0.156 + i * 0.078, 0.36, 0, i % 2 ? colB : colA, [0.3, 0, 0]);
  const goods = [RED, ORANGE, LEAF_L, YELLOW];
  goods.forEach((c, i) => b.ico(0.036, -0.12 + i * 0.08, 0.2, 0.0 + (i % 2) * 0.03, c));
  if (lit) for (const sx of [-1, 1]) b.glowIco(0.032, sx * 0.17, 0.27, 0.12);
}

function market(b: Builder): void {
  plaza(b);
  b.at(-0.22, -0.08, 0.25, () => stall(b, RED, CREAM, true));
  b.at(0.24, 0.12, -0.3, () => stall(b, 0x3fa7a0, CREAM, true));
  b.box(0.11, 0.1, 0.11, 0.4, 0.04, -0.26, WOOD, 0.3);
  b.box(0.1, 0.08, 0.1, 0.34, 0.14, -0.24, WOOD_D, 0.6);
  b.ico(0.045, -0.4, 0.09, 0.3, ORANGE);
  b.ico(0.045, -0.34, 0.09, 0.34, YELLOW);
}

function bazaar(b: Builder): void {
  plaza(b);
  const spots: [number, number, number, number][] = [
    [-0.3, -0.26, RED, CREAM],
    [0.3, -0.26, 0x3fa7a0, CREAM],
    [-0.3, 0.3, ORANGE, CREAM],
    [0.3, 0.3, 0x7a5fc4, CREAM],
  ];
  const tops: THREE.Vector3[] = [];
  for (const [x, z, ca, cb] of spots) {
    b.at(x, z, Math.atan2(-x, -z), () => stall(b, ca, cb, true));
    tops.push(new THREE.Vector3(x * 0.8, 0.4, z * 0.8));
  }
  b.cyl(0.022, 0.03, 0.62, 6, 0, 0.04, 0, WOOD_D);
  b.glowIco(0.05, 0, 0.7, 0);
  const flagCols = [RED, YELLOW, 0x3fa7a0, ORANGE, PINK];
  const p0 = new THREE.Vector3(0, 0.64, 0);
  tops.forEach((p1, si) => {
    for (let i = 1; i <= 6; i++) {
      const t = i / 7;
      const p = p0.clone().lerp(p1, t);
      p.y -= Math.sin(t * Math.PI) * 0.06;
      b.cone(0.032, 0.07, 3, p.x, p.y - 0.07, p.z, flagCols[(i + si) % flagCols.length], 'lit', [Math.PI, 0, 0]);
    }
  });
}

// ---------- Farm family ----------
function farm(b: Builder): void {
  b.cyl(0.66, 0.66, 0.05, 6, 0, 0, 0, SOIL);
  const rows = [-0.1, 0.1, 0.3, 0.5];
  const cols = [0x7cc652, 0xd9c24a, 0x7cc652, 0xd9c24a];
  rows.forEach((z, ri) => {
    const len = 2 * Math.min(0.5, (0.66 - Math.abs(z)) * 1.73 - 0.12);
    b.box(len, 0.04, 0.09, 0, 0.05, z, 0x6e5034);
    const n = Math.max(2, Math.floor(len / 0.085));
    for (let i = 0; i < n; i++) b.cone(0.035, 0.1, 4, -len / 2 + 0.05 + i * (len - 0.1) / (n - 1), 0.08, z, cols[ri], 'leaf');
  });
  // barn
  b.box(0.3, 0.2, 0.22, -0.02, 0.04, -0.4, RED);
  b.roof(0.34, 0.15, 0.26, -0.02, 0.24, -0.4, 0x7d5a44, Math.PI / 2);
  b.box(0.08, 0.12, 0.02, -0.02, 0.04, -0.285, CREAM);
  // scarecrow
  b.cyl(0.012, 0.012, 0.26, 4, 0.38, 0.05, 0.08, WOOD_D);
  b.box(0.2, 0.015, 0.015, 0.38, 0.2, 0.08, WOOD_D);
  b.ico(0.035, 0.38, 0.33, 0.08, 0xe9cf8a);
  b.cone(0.05, 0.05, 6, 0.38, 0.35, 0.08, WOOD);
  // haystack
  b.cyl(0.08, 0.1, 0.12, 7, -0.4, 0.04, 0.12, 0xe2c15e);
  b.cone(0.08, 0.08, 7, -0.4, 0.16, 0.12, 0xe2c15e);
}

function orchard(b: Builder): void {
  b.cyl(0.66, 0.66, 0.05, 6, 0, 0, 0, 0x9ccf62, 'leaf');
  const spots: [number, number][] = [
    [-0.32, -0.22],
    [0.08, -0.34],
    [0.34, -0.04],
    [-0.2, 0.26],
    [0.2, 0.34],
  ];
  spots.forEach(([x, z], i) => {
    b.cyl(0.035, 0.05, 0.18, 5, x, 0.04, z, WOOD);
    b.ico(0.19, x, 0.38, z, i % 2 ? LEAF : LEAF_D, 'leaf', 0.92);
    b.ico(0.12, x + 0.07, 0.5, z - 0.03, LEAF_L, 'leaf');
    for (let k = 0; k < 4; k++) {
      const a = k * 1.7 + i;
      b.ico(0.028, x + Math.cos(a) * 0.17, 0.36 + (k % 2) * 0.08, z + Math.sin(a) * 0.17, i % 2 ? RED : ORANGE);
    }
  });
  b.cyl(0.07, 0.06, 0.07, 7, 0.0, 0.05, 0.05, WOOD);
  for (let k = 0; k < 3; k++) b.ico(0.03, -0.03 + k * 0.03, 0.14, 0.05, RED);
}

// ---------- Workshop family ----------
function workshopBody(b: Builder): void {
  b.box(0.6, 0.06, 0.48, 0, 0, 0, STONE_D);
  b.box(0.54, 0.34, 0.42, 0, 0.04, 0, STONE);
  b.roof(0.56, 0.2, 0.68, 0, 0.38, 0, 0x5b6475, Math.PI / 2);
  b.box(0.2, 0.22, 0.02, 0, 0.04, 0.211, WOOD_D);
  b.glowBox(0.08, 0.07, 0.02, -0.2, 0.18, 0.212);
  b.cyl(0.06, 0.075, 0.5, 6, -0.2, 0.3, -0.1, STONE_D);
  b.cyl(0.075, 0.075, 0.04, 6, -0.2, 0.74, -0.1, BRICK);
  // logs, anvil
  b.log(0.04, 0.2, 0.34, 0.05, 0.18, WOOD, 0.1);
  b.log(0.04, 0.2, 0.34, 0.05, 0.28, WOOD, 0.1);
  b.log(0.04, 0.2, 0.34, 0.12, 0.23, WOOD, 0.1);
  b.box(0.1, 0.05, 0.06, -0.36, 0.04, 0.22, 0x4a4a52);
  b.box(0.05, 0.05, 0.05, -0.36, 0.0, 0.22, 0x3b3b42);
}

function workshop(b: Builder): void {
  workshopBody(b);
}

function mill(b: Builder): { sails: THREE.BufferGeometry[]; pivot: THREE.Vector3 } {
  b.cyl(0.33, 0.35, 0.08, 8, 0, 0, 0, STONE_D);
  b.cyl(0.2, 0.3, 0.62, 8, 0, 0.06, 0, 0xeadfc6);
  b.cyl(0.215, 0.215, 0.03, 8, 0, 0.5, 0, WOOD);
  b.cone(0.26, 0.3, 8, 0, 0.68, 0, ROOF2);
  b.box(0.11, 0.17, 0.02, 0, 0.06, 0.29, WOOD_D);
  b.glowBox(0.07, 0.09, 0.02, 0.0, 0.42, 0.215);
  // sacks
  b.box(0.1, 0.1, 0.08, 0.34, 0.04, 0.2, CREAM, 0.3);
  b.box(0.1, 0.1, 0.08, 0.4, 0.04, 0.1, 0xe9dcc0, -0.2);
  b.box(0.1, 0.1, 0.08, 0.36, 0.14, 0.16, CREAM, 0.1);
  b.cyl(0.06, 0.06, 0.04, 6, 0, 0.55, 0.2, WOOD_D);
  // sails (built around origin, placed at pivot)
  const sails: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    const ang = (k * Math.PI) / 2;
    const arm = new THREE.BoxGeometry(0.04, 0.54, 0.025);
    arm.translate(0, 0.29, 0);
    xform(arm, 0, 0, 0, 0, 0, ang);
    sails.push(colored(arm, WOOD_D));
    const cloth = new THREE.BoxGeometry(0.14, 0.32, 0.012);
    cloth.translate(0.09, 0.32, 0.012);
    xform(cloth, 0, 0, 0, 0, 0, ang);
    sails.push(colored(cloth, 0xf3ead4, 0.03));
  }
  const hub = new THREE.CylinderGeometry(0.055, 0.055, 0.07, 8);
  hub.rotateX(Math.PI / 2);
  sails.push(colored(hub, WOOD));
  return { sails, pivot: new THREE.Vector3(0, 0.52, 0.28) };
}

// ---------- Level 3 ----------
function botanic(b: Builder): void {
  lawn(b, 0x92cf62);
  b.box(0.14, 0.02, 0.3, 0, 0.04, 0.32, STONE);
  // greenhouse
  b.box(0.62, 0.05, 0.4, 0, 0.04, -0.12, STONE_D);
  b.glassBox(0.56, 0.26, 0.34, 0, 0.09, -0.12);
  b.glassRoof(0.4, 0.2, 0.6, 0, 0.35, -0.12, Math.PI / 2);
  for (const sx of [-0.28, -0.09, 0.09, 0.28])
    for (const sz of [-0.29, 0.05]) b.box(0.025, 0.26, 0.025, sx, 0.09, sz, WHITE);
  for (const sz of [-0.29, 0.05]) b.box(0.58, 0.02, 0.02, 0, 0.34, sz, WHITE);
  b.box(0.62, 0.02, 0.02, 0, 0.55, -0.12, WHITE);
  b.ico(0.03, 0.32, 0.56, -0.12, GOLD);
  // plants inside
  b.cyl(0.02, 0.03, 0.26, 5, -0.15, 0.09, -0.16, WOOD);
  b.ico(0.11, -0.15, 0.4, -0.16, LEAF, 'leaf', 0.8);
  b.ico(0.08, -0.08, 0.34, -0.12, LEAF_L, 'leaf');
  b.ico(0.1, 0.12, 0.2, -0.2, LEAF_D, 'leaf', 0.8);
  b.ico(0.045, 0.1, 0.28, -0.14, PINK);
  b.ico(0.045, 0.17, 0.26, -0.22, YELLOW);
  b.ico(0.045, 0.05, 0.24, -0.1, ORANGE);
  b.box(0.2, 0.03, 0.08, 0.0, 0.09, -0.02, SOIL);
  for (let k = 0; k < 4; k++) b.ico(0.028, -0.07 + k * 0.047, 0.15, -0.02, [PINK, YELLOW, PURPLE, ORANGE][k]);
  // door glow
  b.glowBox(0.06, 0.1, 0.02, 0, 0.1, 0.055);
  // front beds
  const beds: [number, number, number][] = [
    [-0.27, 0.3, PINK],
    [0.27, 0.3, YELLOW],
  ];
  beds.forEach(([x, z, c], i) => {
    b.box(0.2, 0.03, 0.14, x, 0.05, z, SOIL);
    for (let k = 0; k < 6; k++) b.ico(0.032, x - 0.075 + k * 0.03, 0.115 + (k % 2) * 0.015, z + ((k + i) % 2) * 0.04 - 0.02, k % 3 === 0 ? PURPLE : c);
  });
  // flower arch
  for (const sx of [-0.08, 0.08]) b.box(0.022, 0.2, 0.022, sx, 0.05, 0.2, WOOD);
  b.box(0.19, 0.022, 0.03, 0, 0.25, 0.2, WOOD);
  for (let k = 0; k < 5; k++) b.ico(0.028, -0.07 + k * 0.035, 0.27, 0.2, k % 2 ? PINK : WHITE, 'leaf');
  // hedge + trees
  b.box(0.5, 0.1, 0.06, 0, 0.05, -0.4, LEAF_D, 0, 'leaf');
  b.tree(0.42, -0.08, 0.8, LEAF);
  b.tree(-0.42, -0.04, 0.7, PINK);
}

function grandBazaar(b: Builder): void {
  plaza(b);
  const spots: [number, number, number][] = [
    [-0.36, -0.3, RED],
    [0.36, -0.3, TEAL],
    [-0.36, 0.32, ORANGE],
    [0.36, 0.32, 0x7a5fc4],
  ];
  const tops: THREE.Vector3[] = [];
  for (const [x, z, c] of spots) {
    b.at(x, z, Math.atan2(-x, -z), () => stall(b, c, CREAM, true));
    tops.push(new THREE.Vector3(x * 0.55, 0.4, z * 0.55));
  }
  // hall
  b.cyl(0.3, 0.32, 0.05, 8, 0, 0.04, 0, STONE_D);
  b.cyl(0.24, 0.26, 0.28, 8, 0, 0.09, 0, CREAM);
  for (let k = 0; k < 4; k++)
    b.at(0, 0, Math.PI / 8 + (k * Math.PI) / 2, () => {
      b.box(0.1, 0.17, 0.02, 0, 0.09, 0.235, WOOD_D);
      b.glowBox(0.05, 0.05, 0.02, 0, 0.27, 0.235);
    });
  b.cyl(0.265, 0.265, 0.025, 8, 0, 0.34, 0, GOLD);
  b.cyl(0.2, 0.22, 0.1, 8, 0, 0.365, 0, 0xeadfc6);
  for (let k = 0; k < 8; k++) b.at(0, 0, k * (Math.PI / 4) + Math.PI / 8, () => b.glowBox(0.04, 0.05, 0.02, 0, 0.39, 0.205));
  b.dome(0.21, 0, 0.465, 0, TEAL, 0.95);
  b.cyl(0.012, 0.02, 0.12, 5, 0, 0.64, 0, GOLD);
  b.glowIco(0.035, 0, 0.78, 0);
  // bunting
  const flagCols = [RED, YELLOW, TEAL, ORANGE, PINK];
  const p0 = new THREE.Vector3(0, 0.76, 0);
  tops.forEach((p1, si) => {
    for (let i = 1; i <= 5; i++) {
      const t = i / 6;
      const p = p0.clone().lerp(p1, t);
      p.y -= Math.sin(t * Math.PI) * 0.1;
      b.cone(0.03, 0.065, 3, p.x, p.y - 0.065, p.z, flagCols[(i + si) % flagCols.length], 'lit', [Math.PI, 0, 0]);
    }
  });
  // lantern posts
  for (const sx of [-0.1, 0.1]) {
    b.cyl(0.012, 0.016, 0.2, 5, sx, 0.04, 0.52, WOOD_D);
    b.glowIco(0.032, sx, 0.27, 0.52);
  }
}

function homestead(b: Builder): void {
  b.cyl(0.66, 0.66, 0.05, 6, 0, 0, 0, 0x9ccf62, 'leaf');
  // fields
  b.box(0.52, 0.03, 0.3, 0.0, 0.05, 0.36, SOIL);
  [0.27, 0.36, 0.45].forEach((z, ri) => {
    for (let i = 0; i < 6; i++) b.cone(0.034, 0.1, 4, -0.21 + i * 0.084, 0.08, z, ri % 2 ? 0xd9c24a : 0x7cc652, 'leaf');
  });
  // farmhouse
  b.box(0.32, 0.2, 0.24, -0.22, 0.05, -0.1, CREAM);
  b.roof(0.3, 0.17, 0.38, -0.22, 0.25, -0.1, ROOF2, Math.PI / 2);
  b.box(0.07, 0.18, 0.07, -0.12, 0.3, -0.16, BRICK);
  b.box(0.09, 0.025, 0.09, -0.12, 0.48, -0.16, STONE_D);
  b.box(0.08, 0.13, 0.02, -0.22, 0.05, 0.021, WOOD_D);
  b.window(-0.33, 0.12, 0.022, true);
  b.window(-0.11, 0.12, 0.022, true);
  b.slab(0.14, 0.02, 0.07, -0.22, 0.2, 0.06, ROOF2, [0.3, 0, 0]);
  // barn
  b.box(0.3, 0.22, 0.26, 0.24, 0.05, -0.2, RED);
  b.roof(0.34, 0.17, 0.32, 0.24, 0.27, -0.2, 0x7d5a44, Math.PI / 2);
  b.box(0.12, 0.14, 0.02, 0.24, 0.05, -0.068, CREAM);
  b.slab(0.14, 0.015, 0.02, 0.24, 0.12, -0.066, RED, [0, 0, 0.8]);
  b.slab(0.14, 0.015, 0.02, 0.24, 0.12, -0.066, RED, [0, 0, -0.8]);
  // silo
  b.cyl(0.07, 0.075, 0.38, 8, 0.44, 0.05, -0.02, 0xdcd6c8);
  b.dome(0.07, 0.44, 0.43, -0.02, 0x8a93a0);
  // props
  b.cyl(0.07, 0.07, 0.07, 7, 0.42, 0.05, 0.2, 0xe2c15e);
  b.cyl(0.07, 0.07, 0.07, 7, 0.36, 0.05, 0.3, 0xe2c15e);
  b.box(0.16, 0.05, 0.07, -0.02, 0.05, 0.1, WOOD);
  b.box(0.14, 0.02, 0.05, -0.02, 0.1, 0.1, WATER);
  for (let i = 0; i < 4; i++) {
    b.box(0.02, 0.09, 0.02, -0.4 + i * 0.07, 0.05, 0.22 + i * 0.1, WOOD);
  }
  b.slab(0.24, 0.015, 0.02, -0.33, 0.12, 0.32, WOOD, [0, -1.15, 0]);
  b.ico(0.03, -0.44, 0.07, -0.02, WHITE);
  b.ico(0.025, -0.4, 0.07, 0.03, WHITE);
  b.tree(0.0, -0.4, 0.8, LEAF_D);
}

function guildhall(b: Builder): void {
  b.box(0.72, 0.06, 0.52, 0, 0, 0, STONE_D);
  b.box(0.62, 0.3, 0.4, 0, 0.05, -0.04, STONE);
  b.box(0.66, 0.03, 0.44, 0, 0.35, -0.04, STONE_D);
  b.roof(0.52, 0.22, 0.7, 0, 0.38, -0.04, SLATE, Math.PI / 2);
  for (const sx of [-0.32, 0.32]) for (const sz of [-0.24, 0.16]) b.box(0.06, 0.3, 0.05, sx, 0.05, sz, STONE_D);
  b.box(0.08, 0.24, 0.08, -0.22, 0.4, -0.14, BRICK);
  b.box(0.1, 0.025, 0.1, -0.22, 0.64, -0.14, STONE_D);
  // clock tower
  b.box(0.26, 0.9, 0.22, 0, 0.05, 0.14, STONE);
  b.box(0.3, 0.03, 0.26, 0, 0.5, 0.14, STONE_D);
  b.box(0.3, 0.03, 0.26, 0, 0.92, 0.14, STONE_D);
  b.at(0, 0.254, 0, () => {
    b.disc(0.085, 0, 0.72, 0, WHITE);
    b.box(0.012, 0.06, 0.012, 0, 0.72, 0.016, 0x3b3b42);
    b.slab(0.045, 0.012, 0.012, 0.02, 0.72, 0.016, 0x3b3b42);
  });
  b.box(0.2, 0.1, 0.2, 0, 0.95, 0.14, 0xeadfc6);
  b.box(0.06, 0.07, 0.205, 0, 0.965, 0.14, 0x3a2a22);
  b.box(0.205, 0.07, 0.06, 0, 0.965, 0.14, 0x3a2a22);
  b.cone(0.17, 0.26, 4, 0, 1.05, 0.14, 0x9d4a45, 'lit', [0, Math.PI / 4, 0]);
  b.cyl(0.008, 0.008, 0.14, 4, 0, 1.31, 0.14, GOLD);
  b.slab(0.07, 0.04, 0.01, 0.04, 1.4, 0.14, RED);
  // door + windows
  b.box(0.11, 0.2, 0.02, 0, 0.05, 0.25, WOOD_D);
  b.box(0.15, 0.03, 0.03, 0, 0.25, 0.252, STONE_D);
  b.glowBox(0.06, 0.09, 0.02, 0, 0.34, 0.254);
  for (const sx of [-0.2, 0.2]) {
    b.window(sx, 0.17, 0.16, true);
    b.window(sx, 0.17, -0.245, true, Math.PI);
  }
  for (const sx of [-0.1, 0.1]) {
    b.cyl(0.012, 0.012, 0.2, 5, sx * 2.0, 0.06, 0.3, WOOD_D);
    b.glowIco(0.03, sx * 2.0, 0.28, 0.3);
  }
  // banners
  for (const sx of [-0.13, 0.13]) b.box(0.05, 0.2, 0.01, sx, 0.52, 0.255, sx < 0 ? RED : GOLD);
  // anvil + logs
  b.box(0.1, 0.05, 0.06, 0.4, 0.06, 0.2, 0x4a4a52);
  b.box(0.05, 0.05, 0.05, 0.4, 0.02, 0.2, 0x3b3b42);
  b.log(0.035, 0.18, -0.38, 0.09, 0.3, WOOD, 0.4);
  b.log(0.035, 0.18, -0.4, 0.09, 0.24, WOOD, 0.4);
}

// ---------- New kinds ----------
function teahouse(b: Builder): void {
  b.cyl(0.66, 0.66, 0.05, 6, 0, 0, 0, 0xa6d474, 'leaf');
  [[0.1, 0.55], [0.04, 0.47], [-0.04, 0.4], [0.02, 0.33]].forEach(([x, z]) => b.cyl(0.06, 0.07, 0.03, 6, x, 0.04, z, STONE));
  b.cyl(0.36, 0.38, 0.06, 8, 0, 0.04, 0, WOOD);
  b.box(0.36, 0.01, 0.36, 0, 0.1, 0, 0xcfd9a0);
  const post = 0xc0483a;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.035, 0.27, 0.035, sx * 0.21, 0.1, sz * 0.21, post);
  b.box(0.38, 0.17, 0.015, 0, 0.12, -0.21, 0xf6efe0);
  b.box(0.015, 0.17, 0.38, -0.21, 0.12, 0, 0xf6efe0);
  b.glowBox(0.1, 0.07, 0.02, 0, 0.18, -0.2);
  b.box(0.46, 0.025, 0.025, 0, 0.35, 0.21, post);
  b.box(0.025, 0.025, 0.46, 0.21, 0.35, 0, post);
  // roof
  b.cone(0.52, 0.2, 4, 0, 0.37, 0, 0x4f8f86, 'lit', [0, Math.PI / 4, 0]);
  b.cone(0.3, 0.14, 4, 0, 0.53, 0, 0x5aa398, 'lit', [0, Math.PI / 4, 0]);
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]])
    b.cone(0.05, 0.1, 4, sx * 0.37, 0.4, sz * 0.37, 0x6fb8ab, 'lit', [sz * 0.5, 0, -sx * 0.5]);
  b.ico(0.03, 0, 0.7, 0, GOLD);
  // table + teapot
  b.box(0.14, 0.04, 0.14, 0, 0.11, 0.02, WOOD_D);
  b.ico(0.036, 0, 0.19, 0.02, 0xdde8f0);
  b.ico(0.02, 0.07, 0.17, 0.05, WHITE);
  b.ico(0.02, -0.07, 0.17, -0.01, WHITE);
  b.cyl(0.01, 0.01, 0.07, 4, 0.2, 0.28, 0.2, WOOD_D);
  b.glowIco(0.035, 0.2, 0.26, 0.2);
  // garden
  b.cyl(0.03, 0.045, 0.2, 5, -0.44, 0.04, -0.2, WOOD);
  b.ico(0.17, -0.44, 0.38, -0.2, PINK, 'leaf', 0.85);
  b.ico(0.11, -0.38, 0.46, -0.16, 0xffc0d4, 'leaf');
  b.ico(0.06, 0.44, 0.07, 0.24, STONE_D);
  b.ico(0.04, 0.4, 0.06, 0.32, STONE);
  b.ico(0.07, 0.4, 0.08, -0.28, LEAF, 'leaf');
}

function school(b: Builder): void {
  lawn(b);
  b.box(0.12, 0.02, 0.24, 0, 0.04, 0.42, STONE);
  b.box(0.6, 0.04, 0.36, 0, 0.04, -0.05, STONE_D);
  b.box(0.56, 0.26, 0.32, 0, 0.08, -0.05, BRICK_L);
  b.roof(0.42, 0.2, 0.62, 0, 0.34, -0.05, SLATE, Math.PI / 2);
  // bell tower
  b.box(0.17, 0.2, 0.17, 0, 0.4, -0.05, BRICK_L);
  b.box(0.07, 0.1, 0.18, 0, 0.45, -0.05, 0x3a2a22);
  b.box(0.18, 0.1, 0.07, 0, 0.45, -0.05, 0x3a2a22);
  b.ico(0.032, 0, 0.5, -0.05, GOLD);
  b.cone(0.14, 0.2, 4, 0, 0.6, -0.05, ROOF2, 'lit', [0, Math.PI / 4, 0]);
  b.cyl(0.008, 0.008, 0.2, 4, 0, 0.78, -0.05, WOOD_D);
  b.slab(0.1, 0.06, 0.01, 0.055, 0.94, -0.05, RED);
  // door, windows
  b.box(0.13, 0.17, 0.02, 0, 0.08, 0.111, WOOD_D);
  b.box(0.16, 0.025, 0.025, 0, 0.25, 0.112, WHITE);
  b.box(0.2, 0.03, 0.08, 0, 0.04, 0.16, STONE);
  for (const sx of [-0.2, 0.2]) b.window(sx, 0.16, 0.11, true);
  b.window(0.281, 0.16, -0.05, true, Math.PI / 2);
  b.window(-0.281, 0.16, -0.05, true, -Math.PI / 2);
  // yard
  b.slab(0.2, 0.02, 0.04, 0.4, 0.16, 0.3, WOOD, [0, 0.5, 0.15]);
  b.box(0.03, 0.1, 0.03, 0.4, 0.05, 0.3, WOOD_D, 0.5);
  b.ico(0.035, -0.36, 0.09, 0.36, RED);
  b.tree(-0.42, 0.08, 0.9, LEAF);
  for (let i = 0; i < 4; i++) b.box(0.02, 0.07, 0.02, 0.2 + i * 0.07, 0.05, 0.5 - i * 0.05, WHITE);
}

function lighthouse(b: Builder): THREE.Vector3 {
  b.cyl(0.66, 0.66, 0.05, 6, 0, 0, 0, 0xecd69a);
  b.cyl(0.4, 0.46, 0.08, 7, 0.06, 0.04, -0.04, STONE_D);
  for (const [x, z, r] of [[0.34, 0.2, 0.1], [-0.3, -0.18, 0.09], [0.28, -0.3, 0.07], [-0.26, 0.3, 0.08]] as const) b.ico(r, x, 0.07, z, STONE_D, 'lit', 0.7);
  const x0 = 0.06;
  const z0 = -0.04;
  const y0 = 0.12;
  const H = 0.84;
  const rb = 0.17;
  const rt = 0.105;
  const n = 4;
  for (let i = 0; i < n; i++) {
    const ra = rb + (rt - rb) * (i / n);
    const rbb = rb + (rt - rb) * ((i + 1) / n);
    b.cyl(rbb, ra, H / n, 10, x0, y0 + (i * H) / n, z0, i % 2 ? RED : WHITE);
  }
  const yt = y0 + H;
  b.cyl(0.17, 0.14, 0.04, 10, x0, yt, z0, STONE_D);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    b.box(0.014, 0.06, 0.014, x0 + Math.cos(a) * 0.155, yt + 0.04, z0 + Math.sin(a) * 0.155, WHITE);
  }
  b.cyl(0.075, 0.075, 0.14, 8, x0, yt + 0.04, z0, 0xffffff, 'glow');
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    b.box(0.012, 0.15, 0.012, x0 + Math.cos(a) * 0.078, yt + 0.04, z0 + Math.sin(a) * 0.078, WHITE);
  }
  b.cone(0.12, 0.11, 8, x0, yt + 0.18, z0, RED);
  b.ico(0.025, x0, yt + 0.32, z0, GOLD);
  // keeper's hut
  b.box(0.2, 0.12, 0.16, -0.27, 0.05, 0.2, WHITE);
  b.roof(0.2, 0.1, 0.26, -0.27, 0.17, 0.2, RED, Math.PI / 2);
  b.box(0.05, 0.08, 0.02, -0.27, 0.05, 0.281, WOOD_D);
  b.glowBox(0.045, 0.04, 0.02, -0.19, 0.1, 0.281);
  for (const [x, z] of [[0.4, 0.1], [0.42, -0.1], [-0.38, -0.02]] as const) b.ico(0.045, x, 0.06, z, WHITE, 'lit', 0.5);
  return new THREE.Vector3(x0, yt + 0.11, z0);
}

// ---------- Factory ----------
type Puff = { x: number; y: number; z: number; s: number; a: number };

/** Soft puffs rising from a spot (smoke, steam). */
function addPuffs(group: THREE.Group, ctx: BuildCtx, mats: THREE.Material[], n: number, speed: number, place: (i: number, ph: number, o: Puff) => void): (t: number) => void {
  const puffs: THREE.Mesh[] = [];
  for (let i = 0; i < n; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xeeeeee, transparent: true, depthWrite: false });
    mats.push(mat);
    const p = new THREE.Mesh(ctx.puffGeom, mat);
    p.userData.noGhost = true;
    group.add(p);
    puffs.push(p);
  }
  const o: Puff = { x: 0, y: 0, z: 0, s: 1, a: 1 };
  return (t) => {
    puffs.forEach((p, i) => {
      const ph = (t * speed + i / n) % 1;
      place(i, ph, o);
      p.position.set(o.x, o.y, o.z);
      p.scale.setScalar(o.s);
      (p.material as THREE.MeshBasicMaterial).opacity = o.a;
    });
  };
}

function lightBeam(group: THREE.Group, pivotPos: THREE.Vector3, geoms: THREE.BufferGeometry[], mats: THREE.Material[]): (t: number) => void {
  const g = new THREE.ConeGeometry(0.2, 1.7, 18, 1, true);
  g.translate(0, -0.85, 0);
  g.rotateZ(Math.PI / 2);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const f = Math.max(0, 1 - p.getX(i) / 1.7);
    col[i * 3] = f;
    col[i * 3 + 1] = f * 0.93;
    col[i * 3 + 2] = f * 0.62;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geoms.push(g);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: 0 });
  mats.push(mat);
  const pivot = new THREE.Group();
  pivot.position.copy(pivotPos);
  pivot.visible = false;
  for (const ry of [0, Math.PI]) {
    const m = new THREE.Mesh(g, mat);
    m.rotation.y = ry;
    m.userData.noGhost = true;
    m.renderOrder = 4;
    pivot.add(m);
  }
  group.add(pivot);
  return (t) => {
    const k = U.beam.value;
    pivot.visible = k > 0.02;
    pivot.rotation.y = t * 1.1;
    mat.opacity = k * 0.5;
  };
}

export function createBuilding(kind: BuildingKind, level: Level, ctx: BuildCtx): BuildingModel {
  const b = new Builder(ctx.detail ?? 'low');
  const extraGeoms: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  let tick: ((t: number) => void) | undefined;
  let sailsInfo: { sails: THREE.BufferGeometry[]; pivot: THREE.Vector3 } | null = null;
  let beamAt: THREE.Vector3 | null = null;

  const extra = buildExtra(kind, level, b);
  if (extra?.sails) sailsInfo = extra.sails;

  switch (extra ? '' : kind) {
    case 'cottage':
      (level === 1 ? cottage : level === 2 ? house : townhouse)(b);
      break;
    case 'garden':
      (level === 1 ? garden : level === 2 ? grove : botanic)(b);
      break;
    case 'market':
      (level === 1 ? market : level === 2 ? bazaar : grandBazaar)(b);
      break;
    case 'farm':
      (level === 1 ? farm : level === 2 ? orchard : homestead)(b);
      break;
    case 'workshop':
      if (level === 1) workshop(b);
      else if (level === 2) sailsInfo = mill(b);
      else guildhall(b);
      break;
    case 'teahouse':
      teahouse(b);
      break;
    case 'school':
      school(b);
      break;
    case 'lighthouse':
      beamAt = lighthouse(b);
      break;
  }

  const { group, meshes } = b.build(ctx);

  // ?pbr side-by-side test: cottages use the realistic material, lit by the HDR sky.
  if (PBR_TEST && kind === 'cottage') {
    for (const m of meshes) if (m.userData.bucket === 'lit' || m.userData.bucket === 'glass') m.material = pbrMaterial();
  }

  // Window panes get their own material so each building can switch its lights on at a slightly different time.
  const winMesh = meshes.find((m) => m.userData.bucket === 'win');
  let winMat: THREE.MeshLambertMaterial | null = null;
  if (winMesh) {
    winMat = ctx.mats.win.clone();
    winMesh.material = winMat;
    extraMats.push(winMat);
  }

  if (kind === 'workshop' && level === 1) {
    tick = addPuffs(group, ctx, extraMats, 3, 0.3, (i, ph, o) => {
      o.x = -0.2 + ph * 0.18 + Math.sin(ph * 7 + i) * 0.015;
      o.y = 0.8 + ph * 0.65;
      o.z = -0.1;
      o.s = 0.5 + ph * 1.5;
      o.a = (1 - ph) * 0.6 * Math.min(1, ph * 6);
    });
  }
  if (kind === 'teahouse') {
    tick = addPuffs(group, ctx, extraMats, 2, 0.35, (i, ph, o) => {
      o.x = Math.sin(ph * 6 + i * 2) * 0.02;
      o.y = 0.24 + ph * 0.3;
      o.z = 0.02;
      o.s = 0.35 + ph * 0.9;
      o.a = (1 - ph) * 0.5 * Math.min(1, ph * 6);
    });
  }
  if (extra?.puffs?.length) {
    const ticks = extra.puffs.map((p) => addPuffs(group, ctx, extraMats, p.n, p.speed, p.place));
    tick = (t) => {
      for (const f of ticks) f(t);
    };
  }
  if (beamAt) tick = lightBeam(group, beamAt, extraGeoms, extraMats);

  if (sailsInfo) {
    const g = merge(sailsInfo.sails);
    extraGeoms.push(g);
    const sm = new THREE.Mesh(g, ctx.mats.lit);
    sm.castShadow = true;
    sm.userData.bucket = 'lit';
    const pivot = new THREE.Group();
    pivot.position.copy(sailsInfo.pivot);
    pivot.add(sm);
    group.add(pivot);
    meshes.push(sm);
    tick = (t) => {
      pivot.rotation.z = -t * 0.7;
    };
  }

  if (winMat) {
    const wm = winMat;
    const d = ctx.winDelay ?? 0.5;
    const inner = tick;
    tick = (t) => {
      inner?.(t);
      wm.emissiveIntensity = smoothstep(0.14 + d * 0.3, 0.42 + d * 0.3, U.night.value) * 2.4;
    };
  }

  return {
    group,
    meshes,
    tick,
    dispose: () => {
      for (const m of meshes) m.geometry.dispose();
      for (const g of extraGeoms) g.dispose();
      for (const m of extraMats) m.dispose();
    },
  };
}
