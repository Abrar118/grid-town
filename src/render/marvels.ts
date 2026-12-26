import * as THREE from 'three';
import type { GameEvent, GameState, Hex, MarvelId, StormId, StormStrike } from '../core/types';
import { districtById, stormStrike } from '../core';
import { applyContactAO, colored, merge, xform } from './geom';
import { clamp, easeOutBack, easeOutCubic, hash, hexToWorld, keyOf } from './hex';
import type { Mats } from './materials';

const cyl = (r0: number, r1: number, h: number, seg = 10): THREE.BufferGeometry => new THREE.CylinderGeometry(r0, r1, h, seg);
const box = (x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(x, y, z);
const ball = (r: number, detail = 2): THREE.BufferGeometry => new THREE.IcosahedronGeometry(r, detail);

const STONE = 0xd6ccb8;
const STONE_DARK = 0xa89c86;
const MOSS = 0x7f9a55;

// ---------------------------------------------------------------- models

/** Broken columns around a slab, one lintel still standing, moss on the shaded side. */
function ruinsGeom(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    colored(xform(cyl(0.56, 0.62, 0.07, 12), 0, 0.035, 0), STONE_DARK, 0.04),
    colored(xform(cyl(0.4, 0.44, 0.07, 12), 0, 0.1, 0), STONE, 0.04),
  ];
  const column = (a: number, h: number, tilt = 0): void => {
    const x = Math.cos(a) * 0.46;
    const z = Math.sin(a) * 0.46;
    parts.push(colored(xform(box(0.19, 0.06, 0.19), x, 0.1, z, 0, -a, 0), STONE_DARK, 0.05));
    parts.push(colored(xform(cyl(0.062, 0.076, h, 12), x, 0.13 + h / 2, z, tilt, 0, tilt * 0.6), STONE, 0.05));
    if (!tilt) parts.push(colored(xform(box(0.18, 0.05, 0.18), x, 0.15 + h, z, 0, -a, 0), STONE_DARK, 0.05));
    parts.push(colored(xform(ball(0.07, 1), x * 1.1, 0.13, z * 1.1, 0, a, 0, 1.2, 0.6, 1), MOSS, 0.1));
  };
  column(-0.5, 0.66);
  column(0.55, 0.66);
  column(1.7, 0.34, 0.08);
  column(2.8, 0.5);
  column(3.95, 0.22, -0.1);
  // The lintel that never fell.
  const a = { x: Math.cos(-0.5) * 0.46, z: Math.sin(-0.5) * 0.46 };
  const b = { x: Math.cos(0.55) * 0.46, z: Math.sin(0.55) * 0.46 };
  parts.push(colored(xform(box(0.62, 0.09, 0.16), (a.x + b.x) / 2, 0.88, (a.z + b.z) / 2, 0, -Math.atan2(b.z - a.z, b.x - a.x), 0.02), STONE, 0.05));
  parts.push(colored(xform(ball(0.1, 1), a.x, 0.93, a.z, 0, 0, 0, 1.3, 0.4, 0.9), MOSS, 0.1));
  // A fallen drum and rubble.
  parts.push(colored(xform(cyl(0.075, 0.075, 0.24, 12), -0.05, 0.2, 0.62, 0, 0.5, Math.PI / 2), STONE, 0.06));
  for (let i = 0; i < 6; i++) {
    const t = i * 1.07 + 0.4;
    parts.push(colored(xform(box(0.07, 0.05, 0.06), Math.cos(t) * 0.66, 0.03, Math.sin(t) * 0.66, 0.3 * i, t, 0.2), STONE_DARK, 0.08));
  }
  return applyContactAO(merge(parts));
}

/** The rune on the slab, lit from inside. */
function runeGeom(): THREE.BufferGeometry {
  const parts = [xform(new THREE.TorusGeometry(0.16, 0.014, 6, 24), 0, 0.145, 0, Math.PI / 2)];
  for (let i = 0; i < 3; i++) parts.push(xform(box(0.02, 0.014, 0.24), 0, 0.142, 0, 0, (i * Math.PI) / 3, 0));
  return merge(parts.map((g) => colored(g, 0xffffff, 0)));
}

/** A banded chest, half in the sand, its lid just open. */
function chestGeom(): { wood: THREE.BufferGeometry; gold: THREE.BufferGeometry; lid: THREE.BufferGeometry; lidGold: THREE.BufferGeometry } {
  const WOOD = 0x8a5630;
  const wood = [
    colored(xform(ball(0.5, 2), 0, -0.08, 0.02, 0, 0, 0, 1.15, 0.3, 0.95), 0xe9d3a0, 0.03),
    colored(xform(box(0.56, 0.26, 0.36), 0, 0.19, 0), WOOD, 0.06),
    colored(xform(box(0.5, 0.02, 0.3), 0, 0.315, 0), 0x4a2c16, 0.02),
  ];
  const gold: THREE.BufferGeometry[] = [];
  for (const x of [-0.2, 0.2]) gold.push(colored(xform(box(0.05, 0.27, 0.38), x, 0.19, 0), 0xe3ae3c, 0.04));
  gold.push(colored(xform(box(0.58, 0.035, 0.38), 0, 0.31, 0), 0xe3ae3c, 0.03));
  gold.push(colored(xform(box(0.1, 0.11, 0.03), 0, 0.27, 0.19), 0xf3c85c, 0.02));
  for (let i = 0; i < 11; i++) {
    const x = (hash(i, 3) - 0.5) * 0.42;
    const z = (hash(i, 7) - 0.5) * 0.22;
    gold.push(colored(xform(cyl(0.045, 0.045, 0.014, 12), x, 0.33 + hash(i, 9) * 0.03, z, (hash(i, 1) - 0.5) * 0.8, 0, (hash(i, 2) - 0.5) * 0.8), 0xffd766, 0.03));
  }
  for (let i = 0; i < 4; i++) gold.push(colored(xform(cyl(0.045, 0.045, 0.014, 12), 0.36 + i * 0.05, 0.07, 0.2 - i * 0.07, 0.3, 0, 0.2 * i), 0xffd766, 0.03));
  // The lid is modelled around its hinge.
  const dome = new THREE.CylinderGeometry(0.18, 0.18, 0.56, 16, 1, false, 0, Math.PI);
  const lid = [colored(xform(dome, 0, 0, 0.18, 0, 0, Math.PI / 2, 1, 1, 1), WOOD, 0.06)];
  const lidGold: THREE.BufferGeometry[] = [];
  for (const x of [-0.2, 0.2]) {
    const band = new THREE.CylinderGeometry(0.188, 0.188, 0.05, 16, 1, false, 0, Math.PI);
    lidGold.push(colored(xform(band, x, 0, 0.18, 0, 0, Math.PI / 2), 0xe3ae3c, 0.04));
  }
  return { wood: applyContactAO(merge(wood)), gold: merge(gold), lid: merge(lid), lidGold: merge(lidGold) };
}

/** Rounded stones around the warm water. */
function springGeom(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * Math.PI * 2;
    const s = 0.1 + hash(i, 4) * 0.055;
    parts.push(colored(xform(ball(s, 2), Math.cos(a) * 0.76, 0.035, Math.sin(a) * 0.76, 0, a, 0, 1.15, 0.72, 1), i % 4 === 0 ? 0xb9a890 : 0xd9cdb8, 0.05));
  }
  return applyContactAO(merge(parts), 0.08);
}

/** Pale crystals growing out of a dark rock. */
function moonstoneGeom(): { rock: THREE.BufferGeometry; crystal: THREE.BufferGeometry } {
  const rock = [
    colored(xform(ball(0.34, 1), 0, 0.02, 0, 0, 0.4, 0, 1.3, 0.42, 1.1), 0x6d6a78, 0.07),
    colored(xform(ball(0.16, 1), 0.42, 0.02, 0.18, 0, 1, 0, 1, 0.6, 1), 0x7a7786, 0.07),
  ];
  const crystal: THREE.BufferGeometry[] = [];
  const shard = (x: number, z: number, h: number, r: number, rx: number, rz: number, color: number): void => {
    const body = xform(cyl(r, r * 0.82, h, 6), 0, h / 2, 0);
    const tip = xform(new THREE.ConeGeometry(r, r * 2, 6), 0, h + r, 0);
    for (const g of [body, tip]) crystal.push(colored(xform(g, x, 0.04, z, rx, 0, rz), color, 0.12));
  };
  shard(0, 0, 0.52, 0.12, 0.04, -0.05, 0xe4e6ff);
  shard(-0.2, 0.08, 0.34, 0.085, 0.12, 0.38, 0xcfd6ff);
  shard(0.2, 0.05, 0.36, 0.09, 0.1, -0.4, 0xdcd2ff);
  shard(0.05, -0.2, 0.28, 0.075, -0.45, -0.1, 0xc4e2ff);
  shard(-0.04, 0.24, 0.22, 0.07, 0.5, 0.08, 0xe9dcff);
  return { rock: applyContactAO(merge(rock)), crystal: merge(crystal) };
}

function bannerGeom(): { pole: THREE.BufferGeometry; flag: THREE.BufferGeometry } {
  const pole = merge([
    colored(xform(cyl(0.02, 0.028, 1.15, 8), 0, 0.57, 0), 0x7a5230, 0.05),
    colored(xform(cyl(0.09, 0.11, 0.08, 10), 0, 0.04, 0), STONE_DARK, 0.05),
    colored(xform(ball(0.045, 2), 0, 1.17, 0), 0xf0bf4a, 0.02),
    colored(xform(cyl(0.012, 0.012, 0.34, 6), 0.15, 1.06, 0, 0, 0, Math.PI / 2), 0x7a5230, 0.05),
  ]);
  // A swallow-tailed pennant hanging from the crossbar.
  const shape = new THREE.Shape([new THREE.Vector2(0.02, 0), new THREE.Vector2(0.3, 0), new THREE.Vector2(0.3, -0.5), new THREE.Vector2(0.16, -0.4), new THREE.Vector2(0.02, -0.5)]);
  const flag = new THREE.ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: false });
  return { pole, flag: colored(xform(flag, 0, 1.05, -0.007), 0xffffff, 0) };
}

interface StormLook {
  body: number;
  belly: number;
  eye: number;
  size: number;
}
const STORM_LOOK: Record<StormId, StormLook> = {
  gale: { body: 0x9fb0c4, belly: 0x66788f, eye: 0xfff2c0, size: 1 },
  undertow: { body: 0x3f8f9a, belly: 0x1f5766, eye: 0xb8fff2, size: 1.1 },
  cinder: { body: 0x6b3a34, belly: 0x2e1c1e, eye: 0xffa03c, size: 1.15 },
  frost: { body: 0xe6f2fb, belly: 0x9cc2dc, eye: 0x6fd6ff, size: 1.2 },
  squall: { body: 0x4b4f63, belly: 0x25283a, eye: 0xffd24a, size: 1.25 },
  'long-storm': { body: 0x6a5590, belly: 0x2f2450, eye: 0xff7ad0, size: 1.5 },
  blackout: { body: 0x343d52, belly: 0x10141f, eye: 0x4ff2e6, size: 1.5 },
};
export const STRIKE_COLOR: Record<StormStrike, number> = { wither: 0xb48cff, ignite: 0xff8a2e, freeze: 0x7fdcff };

/** A cloud with a face: heavy brows, glowing eyes, darker belly. Faces +z. */
function stormGeom(look: StormLook): { cloud: THREE.BufferGeometry; eyes: THREE.BufferGeometry } {
  const puffs: [number, number, number, number][] = [
    [0, 0, 0, 0.62], [-0.55, -0.05, 0.02, 0.46], [0.56, -0.04, 0, 0.48], [-0.28, 0.34, -0.06, 0.42], [0.3, 0.38, -0.08, 0.44],
    [-0.96, -0.14, -0.05, 0.3], [0.98, -0.14, -0.04, 0.31], [0, 0.55, -0.12, 0.32], [0, -0.02, -0.46, 0.44],
  ];
  const parts = puffs.map(([x, y, z, r], i) => {
    const g = colored(xform(ball(r, 3), x, y, z, 0, i, 0, 1, 0.86, 1), look.body, 0.015);
    const pos = g.attributes.position;
    const col = g.attributes.color as THREE.BufferAttribute;
    const top = new THREE.Color(look.body);
    const low = new THREE.Color(look.belly);
    const c = new THREE.Color();
    for (let k = 0; k < pos.count; k++) {
      c.lerpColors(low, top, clamp((pos.getY(k) + 0.42) / 0.7));
      col.setXYZ(k, c.r, c.g, c.b);
    }
    return g;
  });
  for (const s of [-1, 1]) parts.push(colored(xform(box(0.3, 0.075, 0.1), s * 0.24, 0.2, 0.6, 0.1, s * 0.3, s * 0.42), look.belly, 0.02));
  parts.push(colored(xform(new THREE.TorusGeometry(0.13, 0.03, 6, 14, Math.PI), 0, -0.24, 0.58, -0.25), look.belly, 0.02));
  const eyes = merge([-1, 1].map((s) => colored(xform(ball(0.088, 2), s * 0.24, 0.06, 0.59, 0, 0, 0, 1, 1.1, 0.5), 0xffffff, 0)));
  return { cloud: merge(parts), eyes };
}

// ---------------------------------------------------------------- scene

interface Spot {
  x: number;
  y: number;
  z: number;
}
interface Placed {
  id: MarvelId;
  group: THREE.Group;
  key: string;
  born: number;
  leaving: number;
  tick(t: number, built: boolean): void;
}

const hexRingGeo = (inner: number, outer: number): THREE.BufferGeometry => new THREE.RingGeometry(inner, outer, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2);

/**
 * Everything the twists add to the island: special hexes, district banners, the storm boss with its marks, and ice.
 * Follows state fields; strikes and new districts are played from events.
 */
export class MarvelFx {
  readonly group = new THREE.Group();
  private readonly marvels = new Map<string, Placed>();
  private readonly banners = new Map<string, { group: THREE.Group; flag: THREE.Mesh; born: number; mat: THREE.Material }>();
  private readonly ice = new Map<string, { mesh: THREE.Mesh; born: number }>();
  private readonly geos: Record<string, THREE.BufferGeometry> = {};
  private built = new Set<string>();
  private mist = new Set<string>();

  private readonly runeMat = new THREE.MeshBasicMaterial({ color: 0x8ff0d8, transparent: true, toneMapped: false });
  private readonly goldMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.55 });
  private readonly crystalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0, emissive: 0x6f7dff, emissiveIntensity: 0.35, flatShading: true });
  private readonly steamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false });
  private readonly iceMat = new THREE.MeshStandardMaterial({ color: 0xbfeaff, roughness: 0.08, transparent: true, opacity: 0.5, depthWrite: false, emissive: 0x2a6a8a, emissiveIntensity: 0.35, flatShading: true });
  private readonly cloudMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  private readonly eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  private readonly boltMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, toneMapped: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  private readonly markMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false });
  private readonly markFill = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false });

  private storm: { id: StormId; group: THREE.Group; body: THREE.Group; born: number; leaving: number } | null = null;
  private stormTo = new THREE.Vector3();
  private strikeIn = 3;
  private markPool: THREE.Group[] = [];
  private markKeys: string[] = [];
  private bolts: { mesh: THREE.Mesh; born: number }[] = [];
  private time = 0;

  constructor(private readonly mats: Mats, private readonly spot: (key: string) => Spot | undefined) {}

  private geo(name: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
    return (this.geos[name] ??= make());
  }

  private mesh(name: string, make: () => THREE.BufferGeometry, mat: THREE.Material, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(this.geo(name, make), mat);
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    return m;
  }

  /** Drops everything at once (a new island). */
  clear(): void {
    this.group.clear();
    this.marvels.clear();
    this.banners.clear();
    this.ice.clear();
    this.storm = null;
    this.markPool = [];
    this.markKeys = [];
    this.bolts = [];
  }

  /** `stormAt` pins the storm to a hex (the world map); otherwise it hangs over its first mark. */
  sync(state: GameState, stormAt?: Hex): void {
    const t = this.time;
    this.built.clear();
    this.mist.clear();
    const connected = state.connectedIslands ?? [0];
    for (const [k, c] of Object.entries(state.cells)) {
      if (c.building) this.built.add(k);
      if (c.locked || ((c.islandId ?? 0) !== 0 && !connected.includes(c.islandId!))) this.mist.add(k);
      const have = this.marvels.get(k);
      if (c.marvel && !have) this.addMarvel(k, c.marvel);
      else if (have && !c.marvel && have.leaving < 0) have.leaving = t;
      const frozen = c.building && (c.frozenUntil ?? 0) > state.turn;
      if (frozen && !this.ice.has(k)) this.addIce(k);
      else if (!frozen && this.ice.has(k)) {
        this.group.remove(this.ice.get(k)!.mesh);
        this.ice.delete(k);
      }
    }
    const live = new Set<string>();
    for (const d of state.districts ?? []) {
      const id = `${d.id}:${d.at.map((h) => keyOf(h.q, h.r)).join(' ')}`;
      live.add(id);
      if (!this.banners.has(id)) this.addBanner(id, d.id, d.at);
    }
    for (const [id, b] of this.banners) {
      if (live.has(id)) continue;
      this.group.remove(b.group);
      b.mat.dispose();
      this.banners.delete(id);
    }
    this.syncStorm(state, stormAt);
  }

  private addMarvel(key: string, id: MarvelId): void {
    const p = this.spot(key);
    if (!p) return;
    const group = new THREE.Group();
    group.position.set(p.x, p.y, p.z);
    let tick: Placed['tick'] = () => {};
    if (id === 'ruins') {
      group.add(this.mesh('ruins', ruinsGeom, this.mats.rock), this.mesh('rune', runeGeom, this.runeMat, false));
      group.rotation.y = hash(p.x, p.z) * 6.28;
    } else if (id === 'chest') {
      const g = this.geos['chest-wood'] ? null : chestGeom();
      if (g) Object.assign(this.geos, { 'chest-wood': g.wood, 'chest-gold': g.gold, 'chest-lid': g.lid, 'chest-lidgold': g.lidGold });
      const lid = new THREE.Group();
      lid.add(this.mesh('chest-lid', () => this.geos['chest-lid'], this.mats.lit), this.mesh('chest-lidgold', () => this.geos['chest-lidgold'], this.goldMat));
      lid.position.set(0, 0.32, -0.18);
      group.add(this.mesh('chest-wood', () => this.geos['chest-wood'], this.mats.lit), this.mesh('chest-gold', () => this.geos['chest-gold'], this.goldMat), lid);
      group.rotation.y = 0.5 + (hash(p.x, p.z) - 0.5) * 0.8;
      tick = (t) => (lid.rotation.x = -0.55 - 0.08 * Math.max(0, Math.sin(t * 1.7 + p.x)));
    } else if (id === 'moonstone') {
      const g = this.geos['moon-rock'] ? null : moonstoneGeom();
      if (g) Object.assign(this.geos, { 'moon-rock': g.rock, 'moon-crystal': g.crystal });
      group.add(this.mesh('moon-rock', () => this.geos['moon-rock'], this.mats.rock), this.mesh('moon-crystal', () => this.geos['moon-crystal'], this.crystalMat));
      group.rotation.y = hash(p.x, p.z) * 6.28;
    } else {
      const water = this.mesh('spring-water', () => new THREE.CircleGeometry(0.76, 28).rotateX(-Math.PI / 2).translate(0, 0.03, 0), this.mats.pond, false);
      water.receiveShadow = true;
      const puffs = [0, 1, 2, 3].map(() => this.mesh('steam', () => ball(0.13, 2), this.steamMat, false));
      group.add(this.mesh('spring', springGeom, this.mats.rock), water, ...puffs);
      tick = (t, built) =>
        puffs.forEach((m, i) => {
          const u = (t * 0.28 + i / 4) % 1;
          const a = i * 1.9 + p.x;
          const r = built ? 0.62 : 0.24;
          m.position.set(Math.cos(a) * r + Math.sin(t + i) * 0.04, 0.1 + u * 1.05, Math.sin(a) * r);
          m.scale.setScalar(Math.sin(u * Math.PI) * (0.6 + u));
        });
    }
    this.group.add(group);
    this.marvels.set(key, { id, group, key, born: this.time, leaving: -1, tick });
  }

  private addIce(key: string): void {
    const p = this.spot(key);
    if (!p) return;
    const mesh = this.mesh('ice', () => {
      const parts = [xform(cyl(0.6, 0.78, 0.95, 6), 0, 0.47, 0, 0, Math.PI / 6)];
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + 0.3;
        parts.push(xform(new THREE.ConeGeometry(0.12, 0.5 + hash(i, 5) * 0.4, 5), Math.cos(a) * 0.7, 0.22, Math.sin(a) * 0.7, Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3));
      }
      return merge(parts.map((g) => colored(g, 0xffffff, 0)));
    }, this.iceMat, false);
    mesh.position.set(p.x, p.y, p.z);
    mesh.renderOrder = 4;
    this.group.add(mesh);
    this.ice.set(key, { mesh, born: this.time });
  }

  /** A flag on the corner the three buildings share. */
  private addBanner(id: string, district: Parameters<typeof districtById>[0], at: Hex[]): void {
    const spots = at.map((h) => this.spot(keyOf(h.q, h.r)));
    if (spots.some((s) => !s)) return;
    if (!this.geos['banner-pole']) {
      const g = bannerGeom();
      Object.assign(this.geos, { 'banner-pole': g.pole, 'banner-flag': g.flag });
    }
    const hue = hash(districtById(district).name.length, district.charCodeAt(0), district.charCodeAt(2));
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, 0.62, 0.5), roughness: 0.8, side: THREE.DoubleSide });
    const flag = this.mesh('banner-flag', () => this.geos['banner-flag'], mat);
    const group = new THREE.Group();
    group.add(this.mesh('banner-pole', () => this.geos['banner-pole'], this.mats.lit), flag);
    const n = spots.length;
    group.position.set(spots.reduce((s, p) => s + p!.x, 0) / n, Math.min(...spots.map((p) => p!.y)), spots.reduce((s, p) => s + p!.z, 0) / n);
    group.rotation.y = 0.5;
    this.group.add(group);
    this.banners.set(id, { group, flag, born: this.time, mat });
  }

  // ---------------------------------------------------------------- storm

  private syncStorm(state: GameState, stormAt?: Hex): void {
    const st = state.storm;
    if (!st || st.hp <= 0) {
      if (this.storm && this.storm.leaving < 0) this.storm.leaving = this.time;
      this.setMarks([], 'wither');
      return;
    }
    const look = STORM_LOOK[st.id];
    if (!this.storm || this.storm.id !== st.id || this.storm.leaving >= 0) {
      if (this.storm) this.group.remove(this.storm.group);
      const name = `storm-${st.id}`;
      if (!this.geos[name]) {
        const g = stormGeom(look);
        Object.assign(this.geos, { [name]: g.cloud, 'storm-eyes': g.eyes });
      }
      const body = new THREE.Group();
      body.add(this.mesh(name, () => this.geos[name], this.cloudMat), this.mesh('storm-eyes', () => this.geos['storm-eyes'], this.eyeMat, false));
      const group = new THREE.Group();
      group.add(body);
      this.group.add(group);
      this.storm = { id: st.id, group, body, born: this.time, leaving: -1 };
      this.eyeMat.color.setHex(look.eye).multiplyScalar(1.5);
      this.stormTo.set(0, 4, 0);
      group.position.set(0, 9, 0);
    }
    this.strikeIn = st.strikeIn;
    // It shrinks as it tires.
    this.storm.group.userData.size = look.size * (0.62 + 0.38 * (st.hp / st.maxHp)) * (stormAt ? 1.35 : 1);
    const over = stormAt ?? st.marks[0];
    const p = over && this.spot(keyOf(over.q, over.r));
    // On the world map it hangs to the left of the boss's pin, so both can be seen.
    if (p) this.stormTo.set(p.x - (stormAt ? 2.4 : 0), p.y + (stormAt ? 1.6 : 3), p.z + (stormAt ? 1.1 : 0));
    this.setMarks(stormAt ? [] : st.marks, stormStrike(st));
  }

  private setMarks(marks: Hex[], strike: StormStrike): void {
    this.markMat.color.setHex(STRIKE_COLOR[strike]);
    this.markFill.color.setHex(STRIKE_COLOR[strike]);
    this.markKeys = marks.map((h) => keyOf(h.q, h.r));
    while (this.markPool.length < marks.length) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(this.geo('mark-ring', () => hexRingGeo(0.76, 0.96)), this.markMat);
      const inner = new THREE.Mesh(this.geo('mark-in', () => hexRingGeo(0.4, 0.47)), this.markMat);
      const fill = new THREE.Mesh(this.geo('mark-fill', () => new THREE.CircleGeometry(0.8, 6, Math.PI / 6).rotateX(-Math.PI / 2)), this.markFill);
      for (const m of [ring, inner, fill]) m.renderOrder = 6;
      g.add(fill, ring, inner);
      g.userData.inner = inner;
      this.group.add(g);
      this.markPool.push(g);
    }
    this.markPool.forEach((g, i) => {
      const p = this.markKeys[i] === undefined ? undefined : this.spot(this.markKeys[i]);
      g.visible = !!p;
      if (p) g.position.set(p.x, p.y + 0.05, p.z);
    });
  }

  /** Bolts from the storm onto the hexes it struck. */
  play(e: Extract<GameEvent, { type: 'stormStrike' }>): void {
    if (!this.storm) return;
    for (const h of e.hits) {
      const w = hexToWorld(h.at.q, h.at.r);
      const y = this.spot(keyOf(h.at.q, h.at.r))?.y ?? 0.3;
      const pts: THREE.Vector3[] = [];
      const top = this.storm.group.position;
      for (let i = 0; i <= 7; i++) {
        const u = i / 7;
        const j = i === 0 || i === 7 ? 0 : 0.26;
        pts.push(new THREE.Vector3(top.x + (w.x - top.x) * u + (Math.random() - 0.5) * j, top.y - 0.4 + (y - top.y + 0.4) * u, top.z + (w.z - top.z) * u + (Math.random() - 0.5) * j));
      }
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 0; i < 7; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(path, 28, 0.045, 5), this.boltMat);
      this.boltMat.color.setHex(STRIKE_COLOR[e.strike]).multiplyScalar(2);
      mesh.renderOrder = 8;
      this.group.add(mesh);
      this.bolts.push({ mesh, born: this.time });
    }
  }

  update(time: number, dt: number, camera: THREE.Camera): void {
    this.time = time;
    this.runeMat.opacity = 0.55 + 0.45 * Math.sin(time * 1.6);
    this.crystalMat.emissiveIntensity = 0.34 + 0.16 * Math.sin(time * 1.3);
    for (const [k, m] of this.marvels) {
      // Special hexes under the mist stay a secret until their island is reached.
      m.group.visible = !this.mist.has(k);
      const p = this.spot(k);
      if (p) m.group.position.y = p.y;
      if (m.leaving >= 0) {
        const u = (time - m.leaving) / 0.7;
        if (u >= 1) {
          this.group.remove(m.group);
          this.marvels.delete(k);
          continue;
        }
        m.group.scale.setScalar(1 - easeOutCubic(clamp(u)));
      } else m.group.scale.setScalar(easeOutBack(clamp((time - m.born) / 0.6)));
      m.tick(time, this.built.has(k));
    }
    for (const b of this.banners.values()) {
      b.group.scale.setScalar(Math.max(0.001, easeOutBack(clamp((time - b.born - 0.5) / 0.6))));
      b.flag.rotation.x = Math.sin(time * 1.9 + b.group.position.x) * 0.13;
    }
    for (const i of this.ice.values()) i.mesh.scale.set(1, Math.max(0.001, easeOutBack(clamp((time - i.born) / 0.5))), 1);

    const s = this.storm;
    if (s) {
      s.group.position.lerp(this.stormTo, Math.min(1, dt * 1.8));
      s.body.position.y = Math.sin(time * 1.4) * 0.12;
      s.body.rotation.z = Math.sin(time * 0.9) * 0.05;
      // It always looks at the player.
      s.group.rotation.y = Math.atan2(camera.position.x - s.group.position.x, camera.position.z - s.group.position.z);
      const shake = this.strikeIn <= 1 ? Math.sin(time * 34) * 0.02 : 0;
      s.body.position.x = shake;
      let k = (s.group.userData.size as number) * easeOutBack(clamp((time - s.born) / 0.9));
      if (s.leaving >= 0) {
        const u = (time - s.leaving) / 1.3;
        k *= 1 - easeOutCubic(clamp(u));
        s.group.position.y += dt * 2;
        if (u >= 1) {
          this.group.remove(s.group);
          this.storm = null;
        }
      }
      s.body.scale.setScalar(Math.max(0.001, k));
    }
    const beat = this.strikeIn <= 1 ? 7 : 3;
    this.markMat.opacity = 0.62 + 0.36 * Math.sin(time * beat);
    this.markFill.opacity = this.strikeIn <= 1 ? 0.34 : 0.18;
    for (const g of this.markPool) if (g.visible) (g.userData.inner as THREE.Mesh).scale.setScalar(1.55 - ((time * (this.strikeIn <= 1 ? 1.4 : 0.6)) % 1) * 0.9);
    this.bolts = this.bolts.filter((b) => {
      const u = (time - b.born) / 0.45;
      b.mesh.visible = u < 0.3 || (u > 0.42 && u < 0.8);
      if (u < 1) return true;
      this.group.remove(b.mesh);
      b.mesh.geometry.dispose();
      return false;
    });
  }

  dispose(): void {
    this.clear();
    for (const g of Object.values(this.geos)) g.dispose();
    for (const m of [this.runeMat, this.goldMat, this.crystalMat, this.steamMat, this.iceMat, this.cloudMat, this.eyeMat, this.boltMat, this.markMat, this.markFill]) m.dispose();
  }
}
