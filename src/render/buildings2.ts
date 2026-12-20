import * as THREE from 'three';
import { colored, xform } from './geom';
import type { Builder } from './buildings';

/**
 * Procedural models for the expansion building kinds. Same conventions as buildings.ts:
 * everything goes through Builder (merged per bucket: lit / leaf / glow / win / glass), windows and
 * lanterns use the 'win' bucket so they light up at night, foliage uses 'leaf'.
 * This module only needs Builder as a type, so there is no runtime import cycle.
 */

type Puff = { x: number; y: number; z: number; s: number; a: number };
export interface PuffSpec {
  n: number;
  speed: number;
  place: (i: number, ph: number, o: Puff) => void;
}
export interface Extras {
  /** Rotating sails built around the origin; the group is placed at `pivot` and spins around z. */
  sails?: { sails: THREE.BufferGeometry[]; pivot: THREE.Vector3 };
  puffs?: PuffSpec[];
}

// Palette (mirrors buildings.ts)
const CREAM = 0xf6ead2;
const PEACH = 0xf0d0a8;
const WHITE = 0xfaf5ea;
const ROOF1 = 0xd9663c;
const ROOF3 = 0x9d4a45;
const BRICK = 0xa8584a;
const BRICK_L = 0xb9695a;
const STONE = 0xc4bfb0;
const STONE_D = 0x8f8b80;
const WOOD = 0x93603c;
const WOOD_D = 0x6f4529;
const LAWN = 0x9bd36a;
const LEAF = 0x6bb04a;
const LEAF_D = 0x4f9a44;
const PINK = 0xff8fb1;
const YELLOW = 0xffd84d;
const ORANGE = 0xff9f5a;
const RED = 0xd9534f;
const WATER = 0x7dd7ec;
const SLATE = 0x5b6475;
const GOLD = 0xf2c14e;
const THATCH = 0xd8b860;
const SAND = 0xe6d6a2;
const IRON = 0x4a4a52;
const IRON_D = 0x3b3b42;
const CLAY = 0xd9a77a;
const HAY = 0xe2c15e;

const pad = (b: Builder, color: number, bucket: 'lit' | 'leaf' = 'lit', r = 0.66): void => b.cyl(r, r, 0.05, 6, 0, 0, 0, color, bucket);

function fence(b: Builder, x1: number, z1: number, x2: number, z2: number, color = WOOD): void {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const ry = -Math.atan2(dz, dx);
  b.at((x1 + x2) / 2, (z1 + z2) / 2, ry, () => {
    b.box(len, 0.025, 0.02, 0, 0.12, 0, color);
    b.box(len, 0.025, 0.02, 0, 0.07, 0, color);
  });
  b.box(0.03, 0.12, 0.03, x1, 0.05, z1, WOOD_D);
}

function sheep(b: Builder, x: number, z: number, ry = 0): void {
  b.at(x, z, ry, () => {
    b.ico(0.045, 0, 0.1, 0, WHITE, 'lit', 0.8);
    b.ico(0.022, 0.05, 0.11, 0, IRON_D);
  });
}

function cow(b: Builder, x: number, z: number, ry = 0): void {
  b.at(x, z, ry, () => {
    b.box(0.13, 0.07, 0.06, 0, 0.1, 0, WHITE);
    b.box(0.04, 0.045, 0.045, 0.085, 0.13, 0, 0x8a5a3c);
    b.box(0.045, 0.04, 0.062, -0.02, 0.12, 0, 0x6b4a36);
    for (const lx of [-0.045, 0.045]) for (const lz of [-0.02, 0.02]) b.box(0.015, 0.06, 0.015, lx, 0.05, lz, IRON_D);
  });
}

function barrel(b: Builder, x: number, z: number, c = WOOD): void {
  b.cyl(0.035, 0.035, 0.07, 6, x, 0.05, z, c);
  b.cyl(0.037, 0.037, 0.012, 6, x, 0.075, z, IRON_D);
}

function crate(b: Builder, x: number, y: number, z: number, s = 0.07, ry = 0): void {
  b.box(s, s, s, x, y, z, WOOD, ry);
}

function lamp(b: Builder, x: number, z: number, h = 0.2): void {
  b.cyl(0.01, 0.012, h, 4, x, 0.05, z, IRON_D);
  b.glowIco(0.03, x, 0.05 + h + 0.02, z);
}

function winRow(b: Builder, xs: number[], y: number, z: number, ry = 0, lit = true): void {
  for (const x of xs) b.window(x, y, z, lit, ry);
}

// ---------- Fishing Hut -> Fishery ----------
function fishinghut(b: Builder, L: number): void {
  pad(b, SAND);
  b.box(0.52, 0.014, 0.34, 0.34, 0.05, 0.3, WATER);
  if (L === 1) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.04, 0.2, 0.04, sx * 0.15, 0.05, sz * 0.12 - 0.02, WOOD_D);
    b.box(0.4, 0.035, 0.32, 0, 0.2, -0.02, WOOD);
    b.box(0.3, 0.2, 0.24, 0, 0.235, -0.04, WOOD);
    b.roof(0.36, 0.17, 0.42, 0, 0.435, -0.04, THATCH, Math.PI / 2);
    b.box(0.07, 0.12, 0.02, -0.07, 0.235, 0.08, WOOD_D);
    b.window(0.08, 0.28, 0.08, true);
    b.box(0.4, 0.03, 0.18, 0, 0.2, 0.24, WOOD);
    for (const sx of [-0.17, 0.17]) b.box(0.035, 0.2, 0.035, sx, 0.05, 0.31, WOOD_D);
    b.glowIco(0.028, 0.17, 0.3, 0.31);
    b.slab(0.07, 0.3, 0.02, -0.24, 0.17, 0.3, WOOD_D, [0.35, 0, 0]);
    // drying net
    for (const x of [-0.5, -0.24]) b.box(0.03, 0.34, 0.03, x, 0.05, -0.3, WOOD_D);
    b.slab(0.26, 0.2, 0.01, -0.37, 0.26, -0.3, 0xcfc6a8, [0.15, 0, 0]);
    // boat
    b.at(0.36, 0.3, 0.35, () => {
      b.box(0.3, 0.06, 0.11, 0, 0.06, 0, WOOD);
      b.cone(0.055, 0.1, 4, 0.2, 0.03, 0, WOOD, 'lit', [0, 0, -Math.PI / 2]);
      b.box(0.28, 0.02, 0.09, 0, 0.115, 0, 0xe8d8b8);
    });
    for (const [x, z] of [[0.04, 0.35], [-0.06, 0.37]] as const) b.ico(0.022, x, 0.24, z, 0xc8d4dc, 'lit', 0.6);
  } else {
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) b.box(0.04, 0.2, 0.04, sx * 0.24, 0.05, sz * 0.14 - 0.05, WOOD_D);
    b.box(0.62, 0.035, 0.4, 0, 0.2, -0.05, WOOD);
    b.box(0.46, 0.24, 0.28, -0.04, 0.235, -0.1, 0xb98558);
    b.box(0.46, 0.015, 0.3, -0.04, 0.35, -0.1, WOOD_D);
    b.roof(0.36, 0.2, 0.52, -0.04, 0.475, -0.1, ROOF1, Math.PI / 2);
    b.box(0.07, 0.13, 0.02, -0.2, 0.235, 0.041, WOOD_D);
    winRow(b, [-0.02, 0.15], 0.3, 0.04);
    b.box(0.08, 0.2, 0.08, 0.12, 0.45, -0.18, BRICK);
    b.box(0.62, 0.03, 0.2, 0, 0.2, 0.25, WOOD);
    for (const sx of [-0.28, 0, 0.28]) b.box(0.035, 0.2, 0.035, sx, 0.05, 0.33, WOOD_D);
    crate(b, 0.2, 0.23, 0.24, 0.07);
    crate(b, 0.27, 0.23, 0.26, 0.06, 0.4);
    b.ico(0.03, 0.2, 0.31, 0.24, 0xc8d4dc, 'lit', 0.6);
    barrel(b, -0.22, 0.25, WOOD_D);
    b.glowIco(0.03, -0.28, 0.36, 0.33);
    // drying racks with fish
    for (const x of [-0.5, -0.2]) b.box(0.025, 0.28, 0.025, x, 0.05, -0.42, WOOD_D);
    b.box(0.34, 0.02, 0.02, -0.35, 0.3, -0.42, WOOD_D);
    for (let i = 0; i < 5; i++) b.ico(0.018, -0.48 + i * 0.06, 0.26, -0.42, i % 2 ? 0xc8d4dc : ORANGE, 'lit', 1.4);
    // boats
    b.at(0.4, 0.36, 0.2, () => {
      b.box(0.34, 0.06, 0.12, 0, 0.06, 0, WOOD_D);
      b.cone(0.06, 0.1, 4, 0.22, 0.03, 0, WOOD_D, 'lit', [0, 0, -Math.PI / 2]);
      b.box(0.012, 0.3, 0.012, 0, 0.12, 0, WOOD);
      b.slab(0.14, 0.24, 0.006, -0.02, 0.28, 0.01, WHITE, [0, 0, 0]);
    });
    b.at(0.52, -0.1, 1.2, () => {
      b.box(0.24, 0.05, 0.09, 0, 0.06, 0, WOOD);
      b.cone(0.045, 0.08, 4, 0.16, 0.03, 0, WOOD, 'lit', [0, 0, -Math.PI / 2]);
    });
    b.box(0.42, 0.014, 0.3, 0.46, 0.05, -0.1, WATER);
  }
}

// ---------- Well ----------
function well(b: Builder): void {
  pad(b, LAWN, 'leaf');
  b.cyl(0.22, 0.24, 0.2, 10, 0, 0.04, 0, STONE);
  b.cyl(0.235, 0.235, 0.03, 10, 0, 0.24, 0, STONE_D);
  b.cyl(0.17, 0.17, 0.012, 10, 0, 0.255, 0, WATER);
  for (const sx of [-1, 1]) b.box(0.03, 0.34, 0.03, sx * 0.2, 0.24, 0, WOOD_D);
  b.roof(0.5, 0.15, 0.34, 0, 0.58, 0, ROOF1, 0);
  b.log(0.016, 0.42, 0, 0.5, 0, WOOD);
  b.box(0.01, 0.17, 0.01, 0.02, 0.33, 0, WOOD_D);
  b.cyl(0.035, 0.03, 0.05, 6, 0.02, 0.29, 0, WOOD);
  b.glowIco(0.025, 0, 0.45, 0.18);
  b.cyl(0.03, 0.03, 0.05, 5, 0.32, 0.05, 0.22, WOOD);
  b.cyl(0.03, 0.03, 0.05, 5, -0.3, 0.05, 0.26, WOOD_D);
  for (const [x, z, c] of [[0.3, -0.2, STONE_D], [-0.34, -0.1, STONE], [-0.28, 0.34, STONE_D]] as const) b.ico(0.055, x, 0.07, z, c, 'lit', 0.7);
  for (const [x, z, c] of [[0.38, 0.02, PINK], [-0.38, 0.12, YELLOW], [0.1, 0.4, 0xb99aff]] as const) b.ico(0.03, x, 0.08, z, c, 'leaf');
}

// ---------- Shrine -> Temple ----------
function shrine(b: Builder, L: number): void {
  pad(b, LAWN, 'leaf');
  if (L === 1) {
    b.cyl(0.4, 0.42, 0.04, 8, 0, 0.04, 0, STONE);
    b.box(0.26, 0.1, 0.18, 0, 0.08, 0, STONE);
    b.box(0.3, 0.03, 0.22, 0, 0.18, 0, STONE_D);
    b.glowIco(0.04, 0, 0.25, 0);
    b.cone(0.035, 0.05, 5, 0, 0.21, 0, ORANGE);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const h = 0.3 + (i % 3) * 0.07;
      b.box(0.08, h, 0.06, Math.cos(a) * 0.36, 0.06, Math.sin(a) * 0.36, i % 2 ? STONE_D : STONE, -a);
    }
    b.box(0.2, 0.025, 0.07, 0.17, 0.36, -0.31, STONE_D, 0.5);
    b.tree(0.4, 0.26, 0.8, LEAF_D);
    for (const [x, z] of [[-0.12, 0.3], [0.1, 0.34]] as const) b.ico(0.025, x, 0.08, z, PINK, 'leaf');
  } else {
    b.cyl(0.62, 0.64, 0.05, 6, 0, 0.0, 0, STONE_D);
    b.box(0.64, 0.05, 0.5, 0, 0.05, 0, STONE);
    b.box(0.58, 0.05, 0.44, 0, 0.1, 0, STONE);
    b.box(0.46, 0.3, 0.3, 0, 0.15, -0.02, 0xece4cf);
    for (let i = 0; i < 4; i++) {
      const x = -0.2 + i * 0.133;
      b.cyl(0.032, 0.036, 0.3, 8, x, 0.15, 0.17, WHITE);
      b.cyl(0.045, 0.045, 0.02, 8, x, 0.45, 0.17, STONE);
    }
    for (const sx of [-1, 1]) for (const z of [-0.16, 0.0]) b.cyl(0.03, 0.034, 0.3, 8, sx * 0.25, 0.15, z, WHITE);
    b.box(0.58, 0.04, 0.42, 0, 0.45, 0.0, STONE);
    b.roof(0.56, 0.22, 0.6, 0, 0.49, 0, ROOF3, Math.PI / 2);
    b.box(0.5, 0.1, 0.02, 0, 0.49, 0.3, 0xece4cf);
    b.box(0.09, 0.17, 0.02, 0, 0.15, 0.131, WOOD_D);
    b.glowBox(0.08, 0.08, 0.02, 0, 0.35, 0.131);
    b.ico(0.03, 0, 0.74, 0, GOLD);
    b.cyl(0.04, 0.05, 0.07, 6, 0.4, 0.1, 0.34, STONE);
    b.glowIco(0.04, 0.4, 0.2, 0.34);
    b.cyl(0.04, 0.05, 0.07, 6, -0.4, 0.1, 0.34, STONE);
    b.glowIco(0.04, -0.4, 0.2, 0.34);
    b.tree(-0.52, -0.3, 0.8, LEAF);
    b.tree(0.52, -0.3, 0.8, LEAF_D);
  }
}

// ---------- Granary -> Storehouse ----------
function granary(b: Builder, L: number): void {
  pad(b, 0xb8d880, 'leaf');
  if (L === 1) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.box(0.04, 0.16, 0.04, Math.cos(a) * 0.15, 0.05, Math.sin(a) * 0.15, WOOD_D);
    }
    b.cyl(0.2, 0.2, 0.03, 10, 0, 0.19, 0, WOOD_D);
    b.cyl(0.19, 0.19, 0.22, 10, 0, 0.22, 0, 0xc29a62);
    b.cyl(0.2, 0.2, 0.02, 10, 0, 0.3, 0, WOOD_D);
    b.cone(0.3, 0.26, 10, 0, 0.44, 0, THATCH);
    b.ico(0.02, 0, 0.72, 0, WOOD_D);
    b.box(0.08, 0.1, 0.02, 0, 0.25, 0.185, WOOD_D);
    b.glowIco(0.025, 0.14, 0.32, 0.2);
    b.slab(0.05, 0.3, 0.02, 0.0, 0.15, 0.27, WOOD, [0.45, 0, 0]);
    for (const [x, z, c] of [[-0.36, 0.2, CREAM], [-0.3, 0.3, CREAM], [0.34, 0.26, 0xe9dcc0]] as const) b.ico(0.06, x, 0.09, z, c, 'lit', 0.9);
    b.ico(0.1, 0.36, 0.1, -0.22, HAY, 'lit', 0.8);
    b.ico(0.08, 0.32, 0.08, -0.34, HAY);
  } else {
    b.box(0.62, 0.05, 0.46, -0.02, 0.0, -0.06, STONE_D);
    b.box(0.54, 0.26, 0.38, -0.02, 0.05, -0.06, 0xb8503e);
    b.box(0.54, 0.014, 0.4, -0.02, 0.31, -0.06, WHITE);
    b.roof(0.48, 0.22, 0.62, -0.02, 0.32, -0.06, 0x7d5a44, Math.PI / 2);
    b.box(0.2, 0.2, 0.02, -0.02, 0.05, 0.134, CREAM);
    b.slab(0.22, 0.016, 0.02, -0.02, 0.15, 0.136, WOOD_D, [0, 0, 0.8]);
    b.slab(0.22, 0.016, 0.02, -0.02, 0.15, 0.136, WOOD_D, [0, 0, -0.8]);
    b.glowBox(0.1, 0.07, 0.02, -0.02, 0.37, 0.14);
    b.box(0.04, 0.26, 0.02, -0.29, 0.05, 0.136, WOOD_D);
    b.box(0.04, 0.26, 0.02, 0.25, 0.05, 0.136, WOOD_D);
    b.box(0.1, 0.02, 0.1, -0.02, 0.55, -0.06, WOOD_D);
    b.box(0.015, 0.08, 0.02, -0.02, 0.5, 0.0, WOOD_D);
    // small round store
    b.cyl(0.11, 0.11, 0.16, 8, 0.4, 0.1, 0.3, 0xc29a62);
    b.cone(0.15, 0.13, 8, 0.4, 0.26, 0.3, THATCH);
    for (const [x, z] of [[-0.4, 0.4], [-0.3, 0.36]] as const) b.ico(0.06, x, 0.09, z, CREAM, 'lit', 0.9);
    b.cyl(0.07, 0.07, 0.07, 7, 0.46, 0.05, -0.28, HAY);
    b.cyl(0.07, 0.07, 0.07, 7, 0.4, 0.05, -0.38, HAY);
    crate(b, -0.44, 0.05, 0.3, 0.08);
    crate(b, -0.38, 0.05, 0.38, 0.07, 0.5);
    barrel(b, 0.3, 0.42);
    b.box(0.14, 0.05, 0.08, 0.1, 0.11, 0.3, WOOD);
    b.cyl(0.03, 0.03, 0.02, 6, 0.06, 0.07, 0.35, IRON_D);
    b.cyl(0.03, 0.03, 0.02, 6, 0.14, 0.07, 0.35, IRON_D);
    for (const x of [-0.44, -0.36]) b.ico(0.045, x, 0.09, 0.2, CREAM, 'lit', 0.9);
    lamp(b, -0.4, 0.14, 0.14);
  }
}

// ---------- Potter ----------
function potter(b: Builder): Extras {
  pad(b, 0xd9b98a);
  b.box(0.36, 0.2, 0.3, -0.16, 0.05, -0.1, CLAY);
  b.roof(0.4, 0.16, 0.42, -0.16, 0.25, -0.1, THATCH, Math.PI / 2);
  b.box(0.08, 0.13, 0.02, -0.26, 0.05, 0.051, WOOD_D);
  b.window(-0.08, 0.13, 0.05, true);
  // kiln
  b.cyl(0.13, 0.16, 0.22, 8, 0.28, 0.05, -0.12, 0xc06a48);
  b.dome(0.13, 0.28, 0.27, -0.12, 0xc06a48);
  b.glowBox(0.07, 0.07, 0.02, 0.28, 0.1, 0.045);
  b.cyl(0.035, 0.04, 0.2, 6, 0.28, 0.37, -0.12, STONE_D);
  // shelf + pots
  b.box(0.36, 0.02, 0.1, 0.0, 0.14, 0.3, WOOD);
  for (const sx of [-0.16, 0.16]) b.box(0.02, 0.14, 0.02, sx, 0.05, 0.3, WOOD_D);
  const potCols = [0xd9663c, 0x6a9fb5, 0xe2c15e, 0xb06a8a, 0xd9663c];
  potCols.forEach((c, i) => {
    b.ico(0.04, -0.15 + i * 0.075, 0.2, 0.3, c, 'lit', 1.1);
    b.cyl(0.03, 0.04, 0.06, 6, -0.12 + i * 0.06, 0.05, 0.4 + (i % 2) * 0.05, potCols[(i + 2) % 5]);
  });
  // wheel + clay
  b.cyl(0.07, 0.07, 0.03, 8, -0.38, 0.05, 0.12, WOOD_D);
  b.ico(0.035, -0.38, 0.12, 0.12, CLAY, 'lit', 1.1);
  b.ico(0.06, 0.4, 0.09, 0.26, 0x9a6a48, 'lit', 0.7);
  b.ico(0.045, 0.34, 0.08, 0.34, 0xd9663c, 'lit', 1.1);
  b.box(0.1, 0.06, 0.08, -0.4, 0.05, -0.26, 0x9a6a48);
  return {
    puffs: [
      {
        n: 3,
        speed: 0.3,
        place: (i, ph, o) => {
          o.x = 0.28 + Math.sin(ph * 6 + i) * 0.02;
          o.y = 0.58 + ph * 0.5;
          o.z = -0.12;
          o.s = 0.4 + ph * 1.3;
          o.a = (1 - ph) * 0.55 * Math.min(1, ph * 6);
        },
      },
    ],
  };
}

// ---------- Pasture -> Ranch ----------
function pasture(b: Builder, L: number): void {
  pad(b, 0x8fcf5e, 'leaf');
  const n = 8;
  const R = L === 1 ? 0.52 : 0.58;
  for (let i = 0; i < n; i++) {
    if (L === 2 && i === 6) continue; // gap for the barn
    const a1 = (i / n) * Math.PI * 2 + Math.PI / 8;
    const a2 = ((i + 1) / n) * Math.PI * 2 + Math.PI / 8;
    if (i === 2) continue; // gate gap
    fence(b, Math.cos(a1) * R, Math.sin(a1) * R, Math.cos(a2) * R, Math.sin(a2) * R);
  }
  if (L === 1) {
    sheep(b, -0.12, -0.1, 0.4);
    sheep(b, 0.14, -0.2, 2.5);
    sheep(b, 0.1, 0.12, 1.2);
    sheep(b, -0.25, 0.2, 3.4);
    b.cyl(0.14, 0.14, 0.012, 8, 0.0, 0.05, 0.0, 0x7fc0d6);
    b.box(0.16, 0.05, 0.08, -0.32, 0.05, -0.28, WOOD);
    b.ico(0.1, 0.0, 0.1, -0.4, HAY, 'lit', 0.8);
    b.tree(0.34, 0.1, 0.8, LEAF);
    b.ico(0.025, -0.1, 0.07, 0.34, YELLOW, 'leaf');
    b.ico(0.025, 0.0, 0.07, 0.38, PINK, 'leaf');
  } else {
    b.box(0.34, 0.22, 0.28, -0.2, 0.05, -0.32, RED);
    b.roof(0.38, 0.17, 0.36, -0.2, 0.27, -0.32, 0x7d5a44, Math.PI / 2);
    b.box(0.12, 0.14, 0.02, -0.2, 0.05, -0.17, CREAM);
    b.slab(0.14, 0.015, 0.02, -0.2, 0.12, -0.168, RED, [0, 0, 0.8]);
    b.slab(0.14, 0.015, 0.02, -0.2, 0.12, -0.168, RED, [0, 0, -0.8]);
    b.glowBox(0.06, 0.05, 0.02, -0.2, 0.34, -0.17);
    b.cyl(0.06, 0.065, 0.3, 8, 0.12, 0.05, -0.4, 0xdcd6c8);
    b.dome(0.06, 0.12, 0.35, -0.4, 0x8a93a0);
    cow(b, 0.14, 0.05, 0.3);
    cow(b, -0.2, 0.1, 3.0);
    sheep(b, 0.0, 0.3, 1.5);
    sheep(b, 0.28, 0.22, 4.0);
    sheep(b, -0.05, -0.04, 0.9);
    b.ico(0.1, 0.34, 0.1, -0.14, HAY, 'lit', 0.8);
    b.box(0.16, 0.05, 0.07, 0.34, 0.05, 0.38, WOOD);
    b.box(0.14, 0.012, 0.05, 0.34, 0.1, 0.38, WATER);
    lamp(b, -0.46, 0.0, 0.16);
  }
}

// ---------- Quarry ----------
function quarry(b: Builder): void {
  pad(b, 0xcfc4a8);
  // stepped pit walls
  b.box(0.7, 0.12, 0.34, 0.0, 0.05, -0.34, 0xaaa392);
  b.box(0.5, 0.1, 0.22, -0.05, 0.17, -0.38, STONE);
  b.box(0.3, 0.1, 0.14, -0.1, 0.27, -0.4, STONE_D);
  b.box(0.2, 0.12, 0.3, -0.45, 0.05, -0.1, 0xaaa392);
  // cut blocks
  b.box(0.16, 0.08, 0.1, 0.3, 0.05, 0.05, STONE, 0.2);
  b.box(0.16, 0.08, 0.1, 0.34, 0.13, 0.07, 0xd5d0c2, 0.1);
  b.box(0.12, 0.07, 0.1, 0.18, 0.05, 0.2, STONE_D, -0.3);
  b.box(0.14, 0.07, 0.09, -0.12, 0.05, 0.3, STONE, 0.5);
  b.box(0.14, 0.07, 0.09, -0.1, 0.12, 0.3, 0xd5d0c2, 0.4);
  b.ico(0.045, -0.3, 0.07, 0.32, STONE_D, 'lit', 0.7);
  b.ico(0.04, 0.0, 0.07, 0.1, STONE, 'lit', 0.7);
  // crane
  b.box(0.08, 0.04, 0.08, 0.32, 0.05, -0.3, IRON_D);
  b.box(0.04, 0.72, 0.04, 0.32, 0.09, -0.3, WOOD_D);
  b.slab(0.5, 0.03, 0.03, 0.06, 0.78, -0.3, WOOD);
  b.slab(0.34, 0.02, 0.02, 0.2, 0.62, -0.3, WOOD_D, [0, 0, -0.55]);
  b.box(0.008, 0.38, 0.008, -0.12, 0.38, -0.3, 0x2a2a30);
  b.box(0.12, 0.09, 0.09, -0.12, 0.3, -0.3, STONE, 0.2);
  b.glowIco(0.025, 0.32, 0.84, -0.3);
  // wheelbarrow + shed
  b.box(0.1, 0.04, 0.07, 0.4, 0.09, 0.3, WOOD);
  b.cyl(0.035, 0.035, 0.02, 6, 0.4, 0.075, 0.3, IRON_D);
  b.box(0.22, 0.18, 0.18, -0.36, 0.05, -0.38, WOOD);
  b.slab(0.28, 0.02, 0.24, -0.36, 0.26, -0.38, WOOD_D, [0, 0, 0.1]);
  b.window(-0.36, 0.1, -0.29, true);
}

// ---------- Smithy -> Foundry ----------
function smithy(b: Builder, L: number): Extras {
  pad(b, 0xc9bfa6);
  if (L === 1) {
    b.box(0.4, 0.22, 0.32, -0.1, 0.05, -0.1, STONE);
    b.box(0.08, 0.2, 0.34, -0.3, 0.05, -0.1, STONE_D);
    b.roof(0.4, 0.15, 0.46, -0.1, 0.27, -0.1, SLATE, Math.PI / 2);
    b.box(0.1, 0.34, 0.1, 0.0, 0.3, -0.18, BRICK);
    b.box(0.12, 0.03, 0.12, 0.0, 0.62, -0.18, STONE_D);
    b.glowBox(0.14, 0.1, 0.02, -0.1, 0.1, 0.061);
    b.box(0.16, 0.03, 0.03, -0.1, 0.2, 0.062, IRON_D);
    b.window(0.08, 0.14, 0.06, true);
    // anvil, tools
    b.box(0.1, 0.05, 0.06, 0.28, 0.08, 0.22, IRON);
    b.box(0.05, 0.06, 0.05, 0.28, 0.05, 0.22, IRON_D);
    b.cyl(0.05, 0.05, 0.07, 6, -0.18, 0.05, 0.28, WOOD_D);
    b.cyl(0.04, 0.04, 0.05, 6, -0.18, 0.12, 0.28, WATER);
    barrel(b, 0.38, -0.2);
    barrel(b, 0.3, -0.3, WOOD_D);
    b.log(0.03, 0.16, -0.38, 0.08, 0.3, WOOD, 0.4);
    b.log(0.03, 0.16, -0.4, 0.08, 0.24, WOOD, 0.4);
    lamp(b, 0.12, 0.34, 0.14);
    return {
      puffs: [
        {
          n: 3,
          speed: 0.3,
          place: (i, ph, o) => {
            o.x = 0 + ph * 0.1 + Math.sin(ph * 7 + i) * 0.015;
            o.y = 0.66 + ph * 0.6;
            o.z = -0.18;
            o.s = 0.4 + ph * 1.4;
            o.a = (1 - ph) * 0.6 * Math.min(1, ph * 6);
          },
        },
      ],
    };
  }
  b.box(0.62, 0.05, 0.46, 0, 0.05, -0.08, STONE_D);
  b.box(0.54, 0.34, 0.4, 0, 0.08, -0.08, BRICK);
  b.box(0.58, 0.03, 0.44, 0, 0.42, -0.08, STONE_D);
  b.roof(0.44, 0.2, 0.56, 0.0, 0.45, -0.08, SLATE, Math.PI / 2);
  for (const sx of [-0.18, 0.18]) {
    b.cyl(0.05, 0.065, 0.62, 6, sx, 0.45, -0.22, BRICK_L);
    b.cyl(0.065, 0.065, 0.025, 6, sx, 1.07, -0.22, STONE_D);
  }
  b.glowBox(0.18, 0.14, 0.02, 0, 0.12, 0.125);
  b.box(0.22, 0.03, 0.03, 0, 0.27, 0.126, IRON_D);
  winRow(b, [-0.2, 0.2], 0.2, 0.12);
  winRow(b, [-0.2, 0.2], 0.33, 0.12);
  b.window(0.272, 0.22, -0.08, true, Math.PI / 2);
  b.window(-0.272, 0.22, -0.08, true, -Math.PI / 2);
  // gantry + ingots
  b.box(0.03, 0.34, 0.03, 0.38, 0.05, 0.22, IRON);
  b.box(0.03, 0.34, 0.03, 0.18, 0.05, 0.22, IRON);
  b.box(0.26, 0.03, 0.04, 0.28, 0.39, 0.22, IRON);
  b.box(0.1, 0.07, 0.07, 0.28, 0.2, 0.22, 0xe9a050);
  for (let i = 0; i < 3; i++) b.box(0.1, 0.03, 0.05, -0.36, 0.05 + i * 0.03, 0.28, i % 2 ? 0xb0b4bd : 0x8a8f9a);
  barrel(b, -0.4, 0.14);
  b.cyl(0.05, 0.05, 0.05, 6, -0.28, 0.05, 0.4, IRON_D);
  lamp(b, 0.42, 0.4, 0.14);
  return {
    puffs: [-0.18, 0.18].map((sx, k) => ({
      n: 3,
      speed: 0.28 + k * 0.04,
      place: (i, ph, o) => {
        o.x = sx + ph * 0.12 + Math.sin(ph * 7 + i) * 0.02;
        o.y = 1.12 + ph * 0.55;
        o.z = -0.22;
        o.s = 0.45 + ph * 1.6;
        o.a = (1 - ph) * 0.65 * Math.min(1, ph * 6);
      },
    })),
  };
}

// ---------- Watchtower ----------
function watchtower(b: Builder): void {
  pad(b, 0x9ccf6a, 'leaf');
  b.cyl(0.26, 0.28, 0.06, 6, 0, 0.04, 0, STONE_D);
  const W = 0.15;
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      b.slab(0.045, 0.92, 0.045, sx * W, 0.52, sz * W, WOOD_D, [sz * 0.06, 0, -sx * 0.06]);
    }
  for (const y of [0.3, 0.55]) {
    const w = W + 0.03 - (y - 0.3) * 0.2;
    b.box(w * 2, 0.025, 0.025, 0, y, w, WOOD);
    b.box(w * 2, 0.025, 0.025, 0, y, -w, WOOD);
    b.box(0.025, 0.025, w * 2, w, y, 0, WOOD);
    b.box(0.025, 0.025, w * 2, -w, y, 0, WOOD);
  }
  b.slab(0.4, 0.02, 0.02, 0, 0.42, W, WOOD, [0, 0, 0.8]);
  b.slab(0.4, 0.02, 0.02, 0, 0.42, W, WOOD, [0, 0, -0.8]);
  b.slab(0.02, 0.02, 0.4, W, 0.42, 0, WOOD, [0.8, 0, 0]);
  b.slab(0.02, 0.02, 0.4, -W, 0.42, 0, WOOD, [-0.8, 0, 0]);
  // platform + cabin
  b.box(0.4, 0.04, 0.4, 0, 0.94, 0, WOOD);
  b.box(0.26, 0.2, 0.26, 0, 0.98, 0, 0xb98558);
  b.cone(0.26, 0.2, 4, 0, 1.18, 0, ROOF1, 'lit', [0, Math.PI / 4, 0]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.025, 0.12, 0.025, sx * 0.19, 0.98, sz * 0.19, WOOD_D);
  b.box(0.4, 0.02, 0.02, 0, 1.08, 0.19, WOOD);
  b.box(0.4, 0.02, 0.02, 0, 1.08, -0.19, WOOD);
  b.box(0.02, 0.02, 0.4, 0.19, 1.08, 0, WOOD);
  b.box(0.02, 0.02, 0.4, -0.19, 1.08, 0, WOOD);
  b.glowBox(0.1, 0.09, 0.02, 0, 1.03, 0.131);
  b.glowBox(0.02, 0.09, 0.1, 0.131, 1.03, 0);
  b.cyl(0.008, 0.008, 0.16, 4, 0, 1.36, 0, WOOD_D);
  b.slab(0.1, 0.06, 0.01, 0.05, 1.5, 0, RED);
  b.glowIco(0.035, 0.22, 1.1, 0.22);
  // ladder + base props
  b.slab(0.06, 0.95, 0.02, 0.0, 0.5, 0.25, WOOD, [0.22, 0, 0]);
  b.box(0.12, 0.08, 0.1, 0.4, 0.05, 0.1, WOOD_D);
  b.ico(0.07, -0.4, 0.09, 0.2, LEAF_D, 'leaf', 0.8);
  b.ico(0.05, 0.38, 0.07, -0.3, STONE_D, 'lit', 0.7);
}

// ---------- Inn -> Guildhouse ----------
function inn(b: Builder, L: number): void {
  if (L === 1) {
    b.box(0.72, 0.05, 0.54, 0, 0, 0, STONE);
    b.box(0.56, 0.24, 0.4, -0.02, 0.04, -0.04, CREAM);
    b.box(0.62, 0.22, 0.44, -0.02, 0.28, -0.04, PEACH);
    for (const sx of [-0.3, -0.1, 0.1, 0.26]) b.box(0.025, 0.22, 0.02, sx, 0.28, 0.186, WOOD_D);
    b.box(0.62, 0.025, 0.02, -0.02, 0.28, 0.186, WOOD_D);
    b.roof(0.56, 0.3, 0.7, -0.02, 0.5, -0.04, ROOF1, Math.PI / 2);
    b.box(0.09, 0.26, 0.09, 0.2, 0.54, -0.12, BRICK);
    b.box(0.11, 0.03, 0.11, 0.2, 0.8, -0.12, STONE_D);
    b.box(0.1, 0.17, 0.02, -0.02, 0.04, 0.161, WOOD_D);
    winRow(b, [-0.22, 0.18], 0.1, 0.16);
    winRow(b, [-0.22, -0.02, 0.2], 0.34, 0.186);
    b.window(0.29, 0.1, -0.04, true, Math.PI / 2);
    b.window(0.31, 0.34, -0.04, true, Math.PI / 2);
    // hanging sign
    b.box(0.02, 0.26, 0.02, -0.34, 0.04, 0.24, WOOD_D);
    b.box(0.12, 0.02, 0.02, -0.28, 0.28, 0.24, WOOD_D);
    b.box(0.09, 0.07, 0.015, -0.27, 0.19, 0.24, WOOD);
    b.ico(0.022, -0.27, 0.225, 0.252, GOLD);
    barrel(b, 0.3, 0.26);
    barrel(b, 0.38, 0.2, WOOD_D);
    b.box(0.14, 0.02, 0.06, 0.1, 0.1, 0.28, WOOD);
    b.glowIco(0.03, -0.1, 0.22, 0.2);
    b.ico(0.08, -0.44, 0.09, 0.1, LEAF, 'leaf');
  } else {
    b.box(0.74, 0.06, 0.56, 0, 0, 0, STONE_D);
    b.box(0.66, 0.26, 0.44, 0, 0.05, -0.04, STONE);
    b.box(0.7, 0.025, 0.48, 0, 0.31, -0.04, WOOD_D);
    b.box(0.64, 0.26, 0.42, 0, 0.335, -0.04, PEACH);
    for (const sx of [-0.3, -0.15, 0.0, 0.15, 0.3]) b.box(0.025, 0.26, 0.02, sx, 0.335, 0.176, WOOD_D);
    b.roof(0.62, 0.3, 0.76, 0, 0.6, -0.04, SLATE, Math.PI / 2);
    // central gable tower
    b.box(0.24, 0.36, 0.24, 0, 0.6, 0.06, PEACH);
    b.roof(0.28, 0.2, 0.26, 0, 0.96, 0.06, SLATE, 0);
    b.window(0, 0.72, 0.181, true);
    b.cyl(0.008, 0.008, 0.16, 4, 0, 1.14, 0.06, WOOD_D);
    b.slab(0.09, 0.05, 0.01, 0.045, 1.24, 0.06, GOLD);
    for (const sx of [-0.22, 0.22]) {
      b.box(0.09, 0.3, 0.09, sx, 0.62, -0.18, BRICK);
      b.box(0.11, 0.03, 0.11, sx, 0.92, -0.18, STONE_D);
    }
    // door with arch + stairs
    b.box(0.13, 0.19, 0.02, 0, 0.05, 0.171, WOOD_D);
    b.box(0.2, 0.03, 0.06, 0, 0.03, 0.22, STONE);
    b.glowBox(0.08, 0.04, 0.02, 0, 0.25, 0.176);
    winRow(b, [-0.26, -0.13, 0.13, 0.26], 0.13, 0.171);
    winRow(b, [-0.26, -0.13, 0.13, 0.26], 0.4, 0.176);
    for (const z of [-0.2, 0.1]) {
      b.window(0.331, 0.13, z, true, Math.PI / 2);
      b.window(-0.331, 0.13, z, true, -Math.PI / 2);
    }
    // banners + sign
    for (const [sx, c] of [[-0.18, RED], [0.18, GOLD]] as const) b.box(0.05, 0.2, 0.01, sx, 0.4, 0.19, c);
    for (const sx of [-0.4, 0.4]) lamp(b, sx, 0.32, 0.2);
    barrel(b, 0.46, 0.1);
    barrel(b, -0.46, 0.12, WOOD_D);
    b.ico(0.07, 0.46, 0.07, -0.26, LEAF, 'leaf');
  }
}

// ---------- Chapel -> Cathedral ----------
function chapel(b: Builder, L: number): void {
  pad(b, LAWN, 'leaf');
  if (L === 1) {
    b.box(0.5, 0.05, 0.62, 0, 0.04, 0, STONE_D);
    b.box(0.3, 0.3, 0.44, 0, 0.09, -0.06, 0xece4cf);
    b.roof(0.36, 0.2, 0.5, 0, 0.39, -0.06, SLATE, 0);
    b.box(0.17, 0.3, 0.17, 0, 0.09, 0.26, 0xece4cf);
    b.box(0.19, 0.03, 0.19, 0, 0.39, 0.26, STONE_D);
    b.box(0.07, 0.1, 0.18, 0, 0.42, 0.26, IRON_D);
    b.box(0.18, 0.1, 0.07, 0, 0.42, 0.26, IRON_D);
    b.ico(0.03, 0, 0.47, 0.26, GOLD);
    b.cone(0.14, 0.28, 4, 0, 0.52, 0.26, 0x4f6a9a, 'lit', [0, Math.PI / 4, 0]);
    b.cyl(0.008, 0.008, 0.12, 4, 0, 0.8, 0.26, GOLD);
    b.box(0.045, 0.012, 0.012, 0, 0.88, 0.26, GOLD);
    b.box(0.09, 0.16, 0.02, 0, 0.09, 0.351, WOOD_D);
    b.glowBox(0.07, 0.1, 0.02, 0, 0.2, -0.281);
    for (const z of [-0.14, 0.0]) {
      b.glowBox(0.02, 0.12, 0.05, 0.151, 0.2, z);
      b.glowBox(0.02, 0.12, 0.05, -0.151, 0.2, z);
    }
    lamp(b, 0.14, 0.42, 0.14);
    lamp(b, -0.14, 0.42, 0.14);
    for (const [x, z] of [[0.36, -0.2], [0.4, -0.1]] as const) b.box(0.06, 0.1, 0.02, x, 0.05, z, STONE, 0.3);
    b.tree(-0.42, -0.1, 0.9, LEAF_D);
  } else {
    b.cyl(0.64, 0.64, 0.05, 6, 0, 0.0, 0, STONE_D, 'lit');
    // nave + transept
    b.box(0.34, 0.4, 0.82, 0, 0.05, -0.05, 0xe3dbc6);
    b.roof(0.4, 0.22, 0.86, 0, 0.45, -0.05, SLATE, 0);
    b.box(0.7, 0.34, 0.26, 0, 0.05, -0.1, 0xe3dbc6);
    b.roof(0.3, 0.18, 0.74, 0, 0.39, -0.1, SLATE, Math.PI / 2);
    // west towers
    for (const sx of [-0.2, 0.2]) {
      b.box(0.14, 0.62, 0.14, sx, 0.05, 0.4, 0xe3dbc6);
      b.box(0.16, 0.03, 0.16, sx, 0.67, 0.4, STONE_D);
      b.cone(0.1, 0.4, 4, sx, 0.7, 0.4, 0x4f6a9a, 'lit', [0, Math.PI / 4, 0]);
      b.glowBox(0.04, 0.12, 0.02, sx, 0.4, 0.471);
      b.glowBox(0.04, 0.12, 0.02, sx, 0.5, 0.471);
    }
    // crossing spire
    b.box(0.16, 0.2, 0.16, 0, 0.5, -0.1, 0xe3dbc6);
    b.cone(0.12, 0.5, 4, 0, 0.7, -0.1, 0x4f6a9a, 'lit', [0, Math.PI / 4, 0]);
    b.cyl(0.008, 0.008, 0.14, 4, 0, 1.2, -0.1, GOLD);
    b.box(0.05, 0.012, 0.012, 0, 1.29, -0.1, GOLD);
    // portal + rose window
    b.box(0.1, 0.2, 0.02, 0, 0.05, 0.372, WOOD_D);
    b.cyl(0.07, 0.07, 0.02, 8, 0, 0.45, 0.37, 0xffd890, 'win');
    b.box(0.012, 0.15, 0.012, 0, 0.38, 0.382, STONE_D);
    b.box(0.15, 0.012, 0.012, 0, 0.45, 0.382, STONE_D);
    // buttresses + side windows
    for (const sx of [-1, 1]) {
      for (const z of [-0.3, -0.15, 0.0, 0.15]) {
        b.box(0.05, 0.34, 0.05, sx * 0.2, 0.05, z, STONE);
        b.glowBox(0.02, 0.18, 0.06, sx * 0.171, 0.12, z + 0.075);
      }
    }
    b.glowBox(0.02, 0.14, 0.06, 0.351, 0.12, -0.1);
    b.glowBox(0.02, 0.14, 0.06, -0.351, 0.12, -0.1);
    lamp(b, 0.0, 0.55, 0.14);
    b.tree(-0.5, -0.3, 0.8, LEAF);
    b.tree(0.5, -0.34, 0.8, LEAF_D);
  }
}

// ---------- Windmill ----------
function windmill(b: Builder): Extras {
  pad(b, 0xc8de8c, 'leaf');
  b.cyl(0.26, 0.3, 0.1, 8, 0, 0.04, 0, STONE_D);
  b.cyl(0.14, 0.24, 0.64, 8, 0, 0.12, 0, 0xf0e8d2);
  b.cyl(0.2, 0.2, 0.025, 8, 0, 0.5, 0, WOOD);
  b.cyl(0.13, 0.145, 0.2, 8, 0, 0.76, 0, 0xf0e8d2);
  b.dome(0.17, 0, 0.94, 0, ROOF3);
  b.ico(0.025, 0, 1.1, 0, GOLD);
  b.box(0.11, 0.17, 0.02, 0, 0.12, 0.28, WOOD_D);
  b.glowBox(0.07, 0.09, 0.02, 0, 0.42, 0.185);
  b.window(0.18, 0.62, 0.0, true, Math.PI / 2);
  // tail pole, sacks, wheat
  b.slab(0.34, 0.025, 0.025, 0, 0.82, -0.28, WOOD, [0.2, 0, 0]);
  b.box(0.1, 0.1, 0.08, 0.34, 0.05, 0.2, CREAM, 0.3);
  b.box(0.1, 0.1, 0.08, 0.4, 0.05, 0.1, 0xe9dcc0, -0.2);
  b.box(0.36, 0.03, 0.22, -0.3, 0.05, 0.3, 0x8b6a45);
  for (let i = 0; i < 5; i++) b.ico(0.028, -0.44 + i * 0.07, 0.12, 0.3 + (i % 2) * 0.04, HAY, 'leaf', 1.4);
  // sails (rotating, built around origin)
  const sails: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    const ang = (k * Math.PI) / 2;
    const arm = new THREE.BoxGeometry(0.04, 0.68, 0.025);
    arm.translate(0, 0.37, 0);
    xform(arm, 0, 0, 0, 0, 0, ang);
    sails.push(colored(arm, WOOD_D));
    const cloth = new THREE.BoxGeometry(0.16, 0.4, 0.012);
    cloth.translate(0.1, 0.42, 0.014);
    xform(cloth, 0, 0, 0, 0, 0, ang);
    sails.push(colored(cloth, 0xf3ead4, 0.03));
  }
  const hub = new THREE.CylinderGeometry(0.055, 0.055, 0.08, 8);
  hub.rotateX(Math.PI / 2);
  sails.push(colored(hub, WOOD));
  return { sails: { sails, pivot: new THREE.Vector3(0, 0.78, 0.2) } };
}

// ---------- Castle ----------
function castle(b: Builder): void {
  b.cyl(0.66, 0.66, 0.06, 6, 0, 0, 0, STONE_D);
  const tower = (x: number, z: number, h: number, c: number): void => {
    b.cyl(0.1, 0.11, h, 8, x, 0.06, z, STONE);
    b.cyl(0.125, 0.115, 0.04, 8, x, 0.06 + h, z, STONE_D);
    b.cone(0.13, 0.2, 8, x, 0.1 + h, z, c);
    b.glowBox(0.03, 0.07, 0.02, x, h * 0.6, z + 0.108);
  };
  const T: [number, number][] = [[-0.36, -0.3], [0.36, -0.3], [-0.36, 0.3], [0.36, 0.3]];
  for (const [x, z] of T) tower(x, z, 0.5, x * z > 0 ? RED : 0x4f6a9a);
  // curtain walls
  b.box(0.62, 0.3, 0.07, 0, 0.06, -0.3, STONE);
  b.box(0.62, 0.3, 0.07, 0, 0.06, 0.3, STONE);
  b.box(0.07, 0.3, 0.46, -0.36, 0.06, 0, STONE);
  b.box(0.07, 0.3, 0.46, 0.36, 0.06, 0, STONE);
  for (let i = 0; i < 6; i++) {
    const x = -0.26 + i * 0.104;
    b.box(0.05, 0.04, 0.07, x, 0.36, -0.3, STONE_D);
    b.box(0.05, 0.04, 0.07, x, 0.36, 0.3, STONE_D);
  }
  // gate
  b.box(0.16, 0.22, 0.02, 0, 0.06, 0.338, WOOD_D);
  b.box(0.2, 0.04, 0.04, 0, 0.28, 0.335, STONE_D);
  for (const x of [-0.04, 0, 0.04]) b.box(0.008, 0.2, 0.01, x, 0.07, 0.35, IRON_D);
  b.glowIco(0.025, 0.13, 0.22, 0.36);
  b.glowIco(0.025, -0.13, 0.22, 0.36);
  // keep
  b.box(0.32, 0.5, 0.3, 0, 0.06, -0.02, 0xd9d3c1);
  for (const [x, z] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.1], [0.12, 0.1]] as const) b.box(0.07, 0.07, 0.07, x, 0.56, z, STONE_D);
  b.box(0.14, 0.04, 0.14, 0, 0.56, -0.02, STONE_D);
  b.cyl(0.008, 0.008, 0.3, 4, 0, 0.6, -0.02, WOOD_D);
  b.box(0.16, 0.1, 0.01, 0.09, 0.82, -0.02, RED);
  b.slab(0.025, 0.1, 0.01, 0.09, 0.88, -0.02, GOLD, [0, 0, 0]);
  winRow(b, [-0.08, 0.08], 0.32, 0.131);
  winRow(b, [-0.08, 0.08], 0.46, 0.131);
  b.box(0.1, 0.16, 0.02, 0, 0.06, 0.131, WOOD_D);
  // banners on gate walls
  for (const [x, c] of [[-0.2, RED], [0.2, 0x4f6a9a]] as const) b.box(0.07, 0.17, 0.01, x, 0.15, 0.338, c);
  // pole flags on towers
  b.cyl(0.006, 0.006, 0.14, 4, -0.36, 0.76, -0.3, WOOD_D);
  b.slab(0.07, 0.04, 0.01, -0.325, 0.85, -0.3, GOLD);
}

// ---------- Factory -> Plant ----------
function factory(b: Builder, L: number): Extras {
  pad(b, 0xb9b3a4);
  const teeth = L === 1 ? 3 : 4;
  const w = L === 1 ? 0.64 : 0.7;
  const d = L === 1 ? 0.4 : 0.44;
  const cx = L === 1 ? 0.02 : 0.0;
  b.box(w, 0.28, d, cx, 0.05, -0.04, L === 1 ? BRICK : BRICK_L);
  b.box(w + 0.03, 0.025, d + 0.03, cx, 0.33, -0.04, STONE_D);
  const tw = w / teeth;
  for (let i = 0; i < teeth; i++) {
    const x = cx - w / 2 + tw * (i + 0.5);
    b.slab(tw * 1.04, 0.018, d, x + tw * 0.05, 0.43, -0.04, SLATE, [0, 0, -0.62]);
    b.glassBox(0.012, 0.12, d - 0.02, x - tw * 0.45, 0.355, -0.04);
  }
  // windows + door
  const xs = L === 1 ? [-0.22, -0.06, 0.1, 0.26] : [-0.27, -0.13, 0.01, 0.15, 0.29];
  winRow(b, xs, 0.13, 0.17);
  if (L === 2) winRow(b, xs, 0.24, 0.17);
  b.box(0.13, 0.15, 0.02, cx, 0.05, 0.18, IRON_D);
  b.window(w / 2 + 0.001 + cx, 0.16, -0.04, true, Math.PI / 2);
  // smokestacks
  const stacks: [number, number][] = L === 1 ? [[-0.22, -0.2], [-0.08, -0.22]] : [[-0.26, -0.22], [-0.12, -0.24], [0.02, -0.22]];
  for (const [x, z] of stacks) {
    b.cyl(0.04, 0.055, 0.7, 7, x, 0.33, z, BRICK_L);
    b.cyl(0.05, 0.05, 0.03, 7, x, 1.0, z, IRON_D);
    b.cyl(0.048, 0.054, 0.04, 7, x, 0.8, z, WHITE);
  }
  b.glowIco(0.02, stacks[0][0], 1.07, stacks[0][1]);
  const out: PuffSpec[] = stacks.slice(0, 2).map(([x, z], k) => ({
    n: 3,
    speed: 0.26 + k * 0.05,
    place: (i, ph, o) => {
      o.x = x + ph * 0.14 + Math.sin(ph * 6 + i) * 0.02;
      o.y = 1.05 + ph * 0.55;
      o.z = z;
      o.s = 0.5 + ph * 1.7;
      o.a = (1 - ph) * 0.6 * Math.min(1, ph * 6);
    },
  }));
  // yard
  crate(b, 0.4, 0.05, 0.3, 0.09, 0.3);
  crate(b, 0.3, 0.05, 0.38, 0.08, -0.2);
  barrel(b, -0.4, 0.38, IRON);
  b.box(0.3, 0.02, 0.07, -0.1, 0.07, 0.38, IRON_D);
  if (L === 2) {
    b.cyl(0.12, 0.17, 0.22, 10, 0.44, 0.05, -0.22, 0xe8e4da);
    b.cyl(0.1, 0.12, 0.2, 10, 0.44, 0.27, -0.22, 0xe8e4da);
    b.cyl(0.12, 0.1, 0.08, 10, 0.44, 0.47, -0.22, 0xe8e4da);
    b.slab(0.44, 0.04, 0.04, 0.2, 0.4, -0.28, 0xb0b4bd, [0, 0, 0.1]);
    out.push({
      n: 3,
      speed: 0.22,
      place: (i, ph, o) => {
        o.x = 0.44 + Math.sin(ph * 5 + i) * 0.03;
        o.y = 0.56 + ph * 0.55;
        o.z = -0.22;
        o.s = 0.7 + ph * 1.8;
        o.a = (1 - ph) * 0.5 * Math.min(1, ph * 5);
      },
    });
  }
  return { puffs: out };
}

// ---------- Harbor ----------
function harbor(b: Builder): void {
  b.cyl(0.66, 0.66, 0.05, 6, 0, 0, 0, 0xcdbf9a);
  b.box(0.7, 0.02, 0.36, 0.0, 0.05, -0.36, STONE);
  b.box(0.44, 0.014, 0.4, -0.2, 0.05, 0.3, WATER);
  b.box(0.2, 0.014, 0.34, 0.4, 0.05, 0.25, WATER);
  // pier
  b.box(0.18, 0.035, 0.7, 0.14, 0.1, 0.12, WOOD);
  for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) b.box(0.03, 0.12, 0.03, 0.14 + sx * 0.08, 0.04, -0.08 + i * 0.2, WOOD_D);
  for (const z of [0.18, 0.4]) {
    b.cyl(0.025, 0.03, 0.05, 6, 0.06, 0.135, z, IRON_D);
  }
  b.glowIco(0.03, 0.22, 0.2, 0.46);
  b.box(0.01, 0.1, 0.01, 0.22, 0.135, 0.46, WOOD_D);
  // moored boat
  b.at(-0.12, 0.3, 0.0, () => {
    b.box(0.1, 0.07, 0.34, 0, 0.06, 0, 0xb85a3e);
    b.cone(0.05, 0.1, 4, 0, 0.03, 0.2, 0xb85a3e, 'lit', [Math.PI / 2, 0, 0]);
    b.box(0.07, 0.015, 0.3, 0, 0.13, 0, 0xe8d8b8);
    b.box(0.07, 0.07, 0.07, 0, 0.14, -0.06, WHITE);
    b.box(0.012, 0.28, 0.012, 0, 0.13, 0.08, WOOD_D);
  });
  // crane
  b.cyl(0.06, 0.07, 0.04, 6, -0.36, 0.07, -0.36, IRON_D);
  b.box(0.05, 0.5, 0.05, -0.36, 0.1, -0.36, 0xd9663c);
  b.slab(0.5, 0.035, 0.04, -0.18, 0.62, -0.36, 0xd9663c, [0, 0, -0.1]);
  b.box(0.008, 0.3, 0.008, 0.02, 0.32, -0.36, IRON_D);
  b.box(0.1, 0.08, 0.1, 0.02, 0.22, -0.36, WOOD);
  b.glowIco(0.02, -0.36, 0.64, -0.36);
  // warehouse + crates
  b.box(0.3, 0.2, 0.2, 0.34, 0.07, -0.36, 0xc9553a);
  b.roof(0.24, 0.1, 0.32, 0.34, 0.27, -0.36, SLATE, Math.PI / 2);
  b.window(0.34, 0.14, -0.26, true);
  b.box(0.08, 0.12, 0.02, 0.44, 0.07, -0.26, WOOD_D);
  crate(b, -0.1, 0.07, -0.1, 0.09, 0.3);
  crate(b, -0.02, 0.07, -0.16, 0.08, -0.2);
  crate(b, -0.07, 0.16, -0.13, 0.07, 0.1);
  barrel(b, -0.34, -0.12);
}

// ---------- Tenement -> Apartments ----------
function tenement(b: Builder, L: number): void {
  b.box(0.72, 0.05, 0.54, 0, 0, 0, STONE);
  const floors = L === 1 ? 3 : 5;
  const fh = 0.245;
  const W = L === 1 ? 0.5 : 0.54;
  const D = 0.4;
  const col = L === 1 ? BRICK : 0xe8d9bc;
  b.box(W, floors * fh, D, 0, 0.04, -0.03, col);
  if (L === 2) b.box(W + 0.02, 0.2, D + 0.02, 0, 0.04, -0.03, BRICK);
  for (let f = 1; f < floors; f++) b.box(W + 0.03, 0.02, D + 0.03, 0, 0.04 + f * fh - 0.01, -0.03, STONE);
  const top = 0.04 + floors * fh;
  b.box(W + 0.05, 0.03, D + 0.05, 0, top, -0.03, STONE_D);
  const z = -0.03 + D / 2;
  const xs = L === 1 ? [-0.16, 0, 0.16] : [-0.18, -0.06, 0.06, 0.18];
  for (let f = 0; f < floors; f++) {
    const y = 0.04 + f * fh + 0.08;
    if (f === 0) {
      winRow(b, xs.filter((x) => Math.abs(x) > 0.1), y + 0.04, z);
    } else {
      winRow(b, xs, y, z);
      if (L === 2) {
        b.box(W * 0.6, 0.02, 0.07, 0, 0.04 + f * fh, z + 0.035, STONE);
        b.box(W * 0.6, 0.05, 0.012, 0, 0.06 + f * fh, z + 0.07, WHITE);
      }
    }
    b.window(W / 2, y, -0.03, true, Math.PI / 2);
    b.window(-W / 2, y, -0.03, true, -Math.PI / 2);
  }
  // door + awning
  b.box(0.1, 0.17, 0.02, 0, 0.04, z + 0.001, WOOD_D);
  b.slab(0.2, 0.02, 0.1, 0, 0.23, z + 0.05, L === 1 ? 0x3fa7a0 : RED, [0.3, 0, 0]);
  // roof props
  b.box(0.08, 0.2, 0.08, -0.16, top + 0.03, -0.14, BRICK);
  b.box(0.1, 0.025, 0.1, -0.16, top + 0.23, -0.14, STONE_D);
  b.box(0.08, 0.2, 0.08, 0.0, top + 0.03, -0.14, BRICK);
  b.box(0.1, 0.025, 0.1, 0.0, top + 0.23, -0.14, STONE_D);
  b.cyl(0.07, 0.07, 0.1, 7, 0.16, top + 0.03, -0.08, WOOD);
  b.cone(0.08, 0.05, 7, 0.16, top + 0.13, -0.08, WOOD_D);
  if (L === 2) {
    b.box(0.01, 0.2, 0.01, 0.2, top + 0.03, 0.08, IRON_D);
    b.box(0.1, 0.01, 0.01, 0.2, top + 0.18, 0.08, IRON_D);
    b.box(0.2, 0.04, 0.1, -0.14, top + 0.03, 0.08, LEAF_D, 0, 'leaf');
    b.glowIco(0.025, 0.2, top + 0.22, 0.08);
  }
  lamp(b, 0.34, 0.26, 0.2);
  barrel(b, -0.36, 0.24, WOOD_D);
  b.ico(0.07, -0.4, 0.08, 0.1, LEAF, 'leaf');
}

// ---------- Railway Station ----------
function railstation(b: Builder): void {
  pad(b, 0xcfc8b2);
  // building
  b.box(0.44, 0.05, 0.3, -0.12, 0.04, -0.2, STONE_D);
  b.box(0.4, 0.26, 0.26, -0.12, 0.09, -0.2, BRICK_L);
  b.roof(0.34, 0.2, 0.46, -0.12, 0.35, -0.2, SLATE, Math.PI / 2);
  b.box(0.08, 0.24, 0.08, 0.04, 0.4, -0.26, BRICK);
  b.box(0.1, 0.025, 0.1, 0.04, 0.64, -0.26, STONE_D);
  b.at(-0.12, -0.06, 0, () => {
    b.disc(0.05, 0, 0.5, 0, WHITE);
    b.box(0.01, 0.04, 0.01, 0, 0.5, 0.015, IRON_D);
  });
  b.box(0.1, 0.17, 0.02, -0.12, 0.09, -0.069, WOOD_D);
  winRow(b, [-0.28, -0.04], 0.16, -0.069);
  b.glowBox(0.07, 0.07, 0.02, -0.12, 0.28, -0.069);
  b.window(0.081, 0.16, -0.2, true, Math.PI / 2);
  // platform + canopy
  b.box(0.9, 0.06, 0.2, 0.02, 0.05, 0.12, 0xb7ad94);
  b.box(0.9, 0.012, 0.015, 0.02, 0.11, 0.215, 0xf0d060);
  for (const x of [-0.24, 0.04, 0.32]) b.box(0.03, 0.26, 0.03, x, 0.11, 0.12, 0x5a6a7a);
  b.box(0.7, 0.025, 0.26, 0.04, 0.37, 0.09, 0x3f6f8f);
  b.slab(0.7, 0.012, 0.02, 0.04, 0.34, 0.225, WHITE);
  b.glowIco(0.025, -0.12, 0.33, 0.13);
  b.glowIco(0.025, 0.2, 0.33, 0.13);
  // bench + sign
  b.box(0.16, 0.025, 0.05, 0.22, 0.17, 0.1, WOOD);
  b.box(0.16, 0.05, 0.012, 0.22, 0.2, 0.075, WOOD_D);
  b.cyl(0.008, 0.008, 0.16, 4, -0.34, 0.11, 0.2, IRON_D);
  b.box(0.1, 0.05, 0.012, -0.34, 0.25, 0.2, 0x3f6f8f);
  // tracks along x
  for (const z of [0.38, 0.5]) b.box(1.3, 0.025, 0.02, 0, 0.07, z, 0xb0b4bd);
  for (let i = 0; i < 9; i++) b.box(0.04, 0.02, 0.2, -0.6 + i * 0.15, 0.055, 0.44, WOOD_D);
  b.box(0.05, 0.03, 0.05, 0.62, 0.07, 0.44, RED);
  // signal
  b.cyl(0.01, 0.01, 0.3, 4, -0.54, 0.05, 0.28, IRON_D);
  b.glowIco(0.028, -0.54, 0.38, 0.28);
  b.box(0.05, 0.05, 0.02, -0.54, 0.34, 0.28, IRON_D);
  // luggage
  crate(b, 0.4, 0.11, 0.08, 0.06);
  b.box(0.08, 0.05, 0.05, -0.02, 0.11, 0.16, 0x6a4a3a, 0.2);
}

// ---------- Park ----------
function park(b: Builder): void {
  pad(b, 0x92cf62, 'leaf');
  // paths
  b.box(0.12, 0.012, 1.0, 0, 0.05, 0, 0xe3d6b2, 0.0);
  b.box(0.12, 0.012, 1.0, 0, 0.05, 0, 0xe3d6b2, Math.PI / 2);
  b.cyl(0.3, 0.3, 0.014, 10, 0, 0.05, 0, 0xe3d6b2);
  // fountain
  b.cyl(0.17, 0.19, 0.08, 10, 0, 0.06, 0, STONE);
  b.cyl(0.14, 0.14, 0.02, 10, 0, 0.13, 0, WATER);
  b.cyl(0.03, 0.04, 0.16, 6, 0, 0.13, 0, STONE);
  b.cyl(0.08, 0.05, 0.03, 8, 0, 0.27, 0, STONE);
  b.cone(0.02, 0.1, 5, 0, 0.3, 0, WATER);
  // trees + flowers
  b.tree(-0.38, -0.32, 1.1, LEAF);
  b.tree(0.4, -0.3, 1.0, LEAF_D);
  b.tree(-0.4, 0.34, 0.95, LEAF_D);
  b.tree(0.38, 0.38, 0.9, LEAF);
  b.ico(0.03, -0.3, 0.64, -0.3, PINK);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    b.ico(0.03, Math.cos(a) * 0.4, 0.08, Math.sin(a) * 0.4, [PINK, YELLOW, WHITE, ORANGE][i % 4], 'leaf');
  }
  // benches + lamps
  for (const [x, z, ry] of [[0.2, 0.2, 0.8], [-0.2, -0.2, -2.3], [-0.22, 0.2, 2.4]] as const)
    b.at(x, z, ry, () => {
      b.box(0.14, 0.025, 0.05, 0, 0.1, 0, WOOD);
      b.box(0.14, 0.05, 0.012, 0, 0.12, -0.03, WOOD_D);
      b.box(0.02, 0.05, 0.04, -0.06, 0.05, 0, IRON_D);
      b.box(0.02, 0.05, 0.04, 0.06, 0.05, 0, IRON_D);
    });
  lamp(b, 0.12, -0.3, 0.22);
  lamp(b, -0.14, 0.34, 0.22);
}

// ---------- Hospital ----------
function hospital(b: Builder): void {
  b.box(0.74, 0.05, 0.56, 0, 0, 0, STONE);
  b.box(0.54, 0.4, 0.36, 0.0, 0.04, -0.1, WHITE);
  b.box(0.6, 0.025, 0.42, 0, 0.44, -0.1, 0xd5dae0);
  b.box(0.2, 0.2, 0.2, -0.3, 0.04, 0.14, WHITE);
  b.box(0.24, 0.02, 0.24, -0.3, 0.24, 0.14, 0xd5dae0);
  // red cross sign on the facade
  b.box(0.1, 0.1, 0.012, 0, 0.3, 0.082, 0xffffff);
  b.box(0.07, 0.024, 0.014, 0, 0.338, 0.084, RED);
  b.box(0.024, 0.07, 0.014, 0, 0.3 + 0.015, 0.084, RED);
  // roof cross + helipad
  b.box(0.012, 0.16, 0.012, 0.18, 0.46, -0.1, IRON_D);
  b.box(0.1, 0.1, 0.012, 0.18, 0.62, -0.1, WHITE);
  b.box(0.07, 0.024, 0.014, 0.18, 0.658, -0.1, RED);
  b.box(0.024, 0.07, 0.014, 0.18, 0.635, -0.1, RED);
  b.cyl(0.08, 0.08, 0.012, 8, -0.12, 0.465, -0.1, 0x4a5a6a);
  b.box(0.02, 0.014, 0.08, -0.12, 0.474, -0.1, WHITE);
  b.box(0.08, 0.014, 0.02, -0.12, 0.474, -0.1, WHITE, 0);
  b.glowIco(0.02, -0.2, 0.5, -0.02);
  // windows
  winRow(b, [-0.18, -0.2 + 0.32, 0.18], 0.12, 0.081);
  winRow(b, [-0.18, 0.18], 0.3, 0.081);
  b.window(0.272, 0.12, -0.1, true, Math.PI / 2);
  b.window(0.272, 0.3, -0.1, true, Math.PI / 2);
  b.window(-0.272, 0.12, -0.1, true, -Math.PI / 2);
  b.window(-0.272, 0.3, -0.1, true, -Math.PI / 2);
  b.window(-0.3, 0.1, 0.241, true);
  b.window(-0.401, 0.1, 0.14, true, -Math.PI / 2);
  // entrance canopy
  b.box(0.12, 0.17, 0.02, 0, 0.04, 0.081, 0x9fd0e6, 0, 'glass');
  b.box(0.24, 0.02, 0.16, 0, 0.23, 0.16, 0x3fa7a0);
  for (const sx of [-0.1, 0.1]) b.box(0.02, 0.2, 0.02, sx, 0.04, 0.24, WHITE);
  // ambulance
  b.at(0.34, 0.26, -0.3, () => {
    b.box(0.2, 0.08, 0.1, 0, 0.07, 0, WHITE);
    b.box(0.08, 0.06, 0.1, 0.07, 0.15, 0, WHITE);
    b.box(0.06, 0.012, 0.102, -0.04, 0.115, 0, RED);
    b.glowIco(0.018, 0.0, 0.2, 0.0);
    for (const sx of [-0.06, 0.06]) for (const sz of [-1, 1]) b.cyl(0.025, 0.025, 0.02, 6, sx, 0.075, sz * 0.05, IRON_D);
  });
  b.ico(0.07, 0.42, 0.07, -0.3, LEAF, 'leaf');
  b.ico(0.06, -0.44, 0.06, -0.3, LEAF_D, 'leaf');
  lamp(b, -0.1, 0.4, 0.16);
}

// ---------- Solar ----------
function solar(b: Builder): void {
  pad(b, 0xa8d878, 'leaf');
  const cols = 3;
  for (let row = 0; row < 2; row++) {
    const z = -0.2 + row * 0.38;
    for (let c = 0; c < cols; c++) {
      const x = -0.36 + c * 0.36;
      b.box(0.04, 0.12, 0.04, x, 0.05, z + 0.08, IRON);
      b.box(0.04, 0.06, 0.04, x, 0.05, z - 0.08, IRON);
      b.slab(0.3, 0.02, 0.22, x, 0.17, z, 0xdde4ea, [-0.45, 0, 0]);
      b.slab(0.27, 0.016, 0.19, x, 0.178, z, 0x3f6db8, [-0.45, 0, 0]);
      // cell lines
      b.slab(0.27, 0.01, 0.012, x, 0.182, z, 0x9fbbe8, [-0.45, 0, 0]);
      b.slab(0.012, 0.01, 0.19, x, 0.182, z, 0x9fbbe8, [-0.45, 0, 0]);
    }
  }
  // inverter shed + cabling + lamp
  b.box(0.2, 0.14, 0.14, 0.34, 0.05, 0.4, 0xe3dbc6);
  b.slab(0.24, 0.02, 0.18, 0.34, 0.2, 0.4, SLATE, [0, 0, 0.05]);
  b.glowIco(0.022, 0.26, 0.14, 0.472);
  b.box(0.012, 0.012, 0.5, 0.0, 0.055, 0.1, 0x2a2a30);
  b.box(0.7, 0.012, 0.012, -0.0, 0.055, 0.42, 0x2a2a30);
  // small wind vane
  b.cyl(0.01, 0.012, 0.3, 4, -0.42, 0.05, 0.4, WHITE);
  b.cone(0.03, 0.06, 4, -0.42, 0.35, 0.4, GOLD);
  b.ico(0.06, -0.5, 0.07, 0.22, LEAF, 'leaf');
}

type Builders = Record<string, (b: Builder, level: number) => Extras | void>;

const MODELS: Builders = {
  fishinghut,
  well,
  shrine,
  granary,
  potter,
  pasture,
  quarry,
  smithy,
  watchtower,
  inn,
  chapel,
  windmill,
  castle,
  factory,
  harbor,
  tenement,
  railstation,
  park,
  hospital,
  solar,
};

/** Ids of the expansion kinds handled by this module. */
export const EXTRA_KINDS: readonly string[] = Object.keys(MODELS);

/** Fills the builder for an expansion kind (level 2+ picks the upgraded look). Returns null if `kind` is not one of ours. */
export function buildExtra(kind: string, level: number, b: Builder): Extras | null {
  const fn = MODELS[kind];
  if (!fn) return null;
  return fn(b, level >= 2 ? 2 : 1) ?? {};
}
