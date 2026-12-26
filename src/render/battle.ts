/**
 * A short storybook battle on a shore hex: the warship noses in, soldiers hop out, defenders run up, the two
 * lines charge and clash once per round, the fallen tumble into a puff, and the winners cheer. Everything is
 * a function of the time since `play`, so it is the same every time and nothing is allocated per frame.
 */
import * as THREE from 'three';
import { makeWarship, type ShipModel } from './fleet';
import { colored, merge, xform } from './geom';
import { DIRS, clamp, easeOutCubic, hash, hexToWorld, keyOf, lerp } from './hex';
import type { Mats } from './materials';
import type { BattleView } from './people-types';

export type HitKind = 'clash' | 'land' | 'cheer';

const MAX_SIDE = 12;
const SEA_Y = -0.25;
const STEEL = 0xc9d2da;
const SKIN = 0xf0c19a;
const LEATHER = 0x4d3526;
const WOOD = 0x8a5a34;

/** Seconds: ship in and lines formed, then the fighting, then cheering. */
const INTRO = 2.6;
const OUTRO = 1.8;
const LAND_AT = 1.1;

/** Distances toward the sea from the hex centre (its edge is at 0.87). Front rank, back rank. */
const FORM = [[0.69, 0.83], [0.17, 0.03]];
const CONTACT = [[0.55, 0.7], [0.34, 0.19]];
const SHIP_U = 1.74;
const FILE = 0.2;

export interface BattlePlan {
  /** Soldiers drawn: attackers, defenders. */
  shown: [number, number];
  /** For each drawn soldier, the round they fall in, or -1. */
  deaths: [number[], number[]];
  rounds: number;
  /** Length of one round and of the whole scene, in seconds. */
  roundTime: number;
  length: number;
}

/** Who is drawn and who falls when. Big armies are scaled down to 12 a side, losses with them. */
export function battlePlan(b: BattleView): BattlePlan {
  const rounds = Math.max(1, b.rounds.length);
  const fight = b.rounds.length ? clamp(b.rounds.length * 1.2, 1.2, 3.4) : 0.8;
  const side = (total: number, lost: number[], s: number): { shown: number; deaths: number[] } => {
    const shown = Math.min(MAX_SIDE, Math.max(0, total));
    const files = shown > 4 ? Math.ceil(shown / 2) : shown;
    // front rank falls first, in a shuffled order
    const order = Array.from({ length: shown }, (_, i) => i).sort(
      (i, j) => Number(i >= files) - Number(j >= files) || hash(b.at.q, b.at.r, s, i) - hash(b.at.q, b.at.r, s, j),
    );
    const deaths = new Array<number>(shown).fill(-1);
    let real = 0;
    let gone = 0;
    lost.forEach((n, r) => {
      real = Math.min(total, real + n);
      let c = total > 0 ? Math.round((real * shown) / total) : 0;
      // never wipe out a side that still has someone standing
      if (real < total) c = Math.min(c, shown - 1);
      for (; gone < c; gone++) deaths[order[gone]] = r;
    });
    return { shown, deaths };
  };
  const a = side(b.attackers, b.rounds.map((r) => r.attackersLost), 0);
  const d = side(b.defenders, b.rounds.map((r) => r.defendersLost), 1);
  return { shown: [a.shown, d.shown], deaths: [a.deaths, d.deaths], rounds, roundTime: fight / rounds, length: INTRO + fight + OUTRO };
}

interface Soldier {
  side: 0 | 1;
  i: number;
  rank: 0 | 1;
  /** Position along the line. */
  v: number;
  /** Where the front soldier of this file stands. */
  frontV: number;
  /** Round in which the front soldier of this file falls, -1 never (for the one behind to step up). */
  gap: number;
  death: number;
  sword: boolean;
  /** Instance in the sword or spear mesh. */
  arm: number;
}

interface Puff {
  t: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: THREE.Color;
}

interface Hit {
  t: number;
  x: number;
  y: number;
  z: number;
  kind: HitKind;
}

const DUST = new THREE.Color(0xe8d7ae);
const POOF = new THREE.Color(0xfbf6ea);
const SPRAY = new THREE.Color(0xd9f4ff);

const _body = new THREE.Matrix4();
const _arm = new THREE.Matrix4();
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _s = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** Figures face +x, feet at y 0, about 0.26 tall. `tint` takes the faction colour. */
function figureGeoms(): { tint: THREE.BufferGeometry; plain: THREE.BufferGeometry; spear: THREE.BufferGeometry; sword: THREE.BufferGeometry } {
  const box = (x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(x, y, z);
  const WHITE = 0xffffff;
  const tint = merge([
    colored(xform(new THREE.CylinderGeometry(0.036, 0.058, 0.115, 6), 0, 0.122, 0), WHITE, 0),
    colored(xform(box(0.07, 0.034, 0.018), -0.008, 0.263, 0), WHITE, 0),
    colored(xform(new THREE.CylinderGeometry(0.066, 0.066, 0.016, 8), 0.052, 0.118, -0.05, 0, 0.55, -Math.PI / 2), WHITE, 0),
  ]);
  const plain = merge([
    colored(xform(box(0.032, 0.07, 0.03), 0, 0.035, -0.024), LEATHER, 0.05),
    colored(xform(box(0.032, 0.07, 0.03), 0, 0.035, 0.024), LEATHER, 0.05),
    colored(xform(new THREE.IcosahedronGeometry(0.04, 1), 0, 0.204, 0), SKIN, 0.02),
    colored(xform(new THREE.SphereGeometry(0.046, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.212, 0), STEEL, 0.05),
    colored(xform(new THREE.OctahedronGeometry(0.02), 0.063, 0.118, -0.056), STEEL, 0),
  ]);
  // weapon arms are built around the shoulder
  const arm = (): THREE.BufferGeometry[] => [
    colored(xform(box(0.07, 0.024, 0.024), 0.025, -0.022, 0, 0, 0, -0.7), LEATHER, 0.03),
    colored(xform(new THREE.IcosahedronGeometry(0.018, 0), 0.052, -0.044, 0), SKIN, 0),
  ];
  const spear = merge([
    ...arm(),
    colored(xform(box(0.31, 0.012, 0.012), 0.07, -0.044, 0.012), WOOD, 0.05),
    colored(xform(new THREE.ConeGeometry(0.02, 0.07, 4), 0.255, -0.044, 0.012, 0, 0, -Math.PI / 2), STEEL, 0),
  ]);
  const sword = merge([
    ...arm(),
    colored(xform(box(0.016, 0.014, 0.06), 0.055, -0.022, 0), WOOD, 0),
    colored(xform(box(0.018, 0.125, 0.01), 0.062, 0.045, 0, 0, 0, -0.15), 0xeef4fa, 0),
    colored(xform(new THREE.ConeGeometry(0.011, 0.03, 4), 0.074, 0.121, 0, 0, 0, -0.15), 0xeef4fa, 0),
  ]);
  return { tint, plain, spear, sword };
}

export class BattleScene {
  readonly group = new THREE.Group();
  /** Called at the landing, each clash and the cheer, for sound and camera shake. */
  onHit: ((x: number, y: number, z: number, kind: HitKind) => void) | null = null;

  private readonly tints: THREE.InstancedMesh;
  private readonly plains: THREE.InstancedMesh;
  private readonly spears: THREE.InstancedMesh;
  private readonly swords: THREE.InstancedMesh;
  private readonly puffs: THREE.InstancedMesh;
  private readonly sparks: THREE.InstancedMesh;
  private readonly tintMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 });
  private readonly puffMat = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1, emissive: 0x2a241c });
  private readonly sparkMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe58a).multiplyScalar(1.5), toneMapped: false });
  private ship: ShipModel | null = null;

  // the scene being played
  private view: BattleView | null = null;
  private plan: BattlePlan | null = null;
  private soldiers: Soldier[] = [];
  private dust: Puff[] = [];
  private bright: Puff[] = [];
  private hits: Hit[] = [];
  private nextHit = 0;
  private start = 0;
  private ox = 0;
  private oz = 0;
  /** Unit vector from the hex centre out to sea. */
  private ux = 1;
  private uz = 0;
  private approach = 2.4;
  /** Land tops around the shore hex: x, z, y. */
  private ground: number[] = [];

  constructor(private readonly mats: Mats, private readonly topOf: (key: string) => { x: number; y: number; z: number } | undefined) {
    const g = figureGeoms();
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, shadow = true): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.castShadow = shadow;
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
      return m;
    };
    this.tints = mesh(g.tint, this.tintMat, MAX_SIDE * 2);
    this.plains = mesh(g.plain, mats.lit, MAX_SIDE * 2);
    this.spears = mesh(g.spear, mats.lit, MAX_SIDE * 2);
    this.swords = mesh(g.sword, mats.lit, MAX_SIDE * 2);
    this.puffs = mesh(new THREE.IcosahedronGeometry(1, 0), this.puffMat, 160, false);
    this.sparks = mesh(new THREE.OctahedronGeometry(1), this.sparkMat, 96, false);
    // make the colour buffers before the first compile
    this.tints.setColorAt(0, POOF);
    this.puffs.setColorAt(0, POOF);
    this.group.visible = false;
  }

  get playing(): boolean {
    return this.plan !== null;
  }

  /** Stage the battle and start it. Returns its length in seconds. */
  play(b: BattleView, time: number): number {
    this.skip();
    const plan = battlePlan(b);
    this.view = b;
    this.plan = plan;
    this.start = time;
    this.stage(b);
    this.cast(b, plan);
    this.script(b, plan);
    this.ship = makeWarship(this.mats, b.attackerColor);
    this.group.add(this.ship.object);
    this.group.visible = true;
    this.pose(0, time);
    return plan.length;
  }

  /** End at once, without further hits. */
  skip(): void {
    if (this.ship) this.group.remove(this.ship.object);
    this.ship = null;
    this.view = null;
    this.plan = null;
    this.group.visible = false;
  }

  update(_dt: number, time: number): void {
    const plan = this.plan;
    if (!plan) return;
    const t = time - this.start;
    while (this.nextHit < this.hits.length && this.hits[this.nextHit].t <= t) {
      const h = this.hits[this.nextHit++];
      this.onHit?.(h.x, h.y, h.z, h.kind);
    }
    if (t >= plan.length) this.skip();
    else this.pose(t, time);
  }

  dispose(): void {
    this.skip();
    for (const m of [this.tints, this.plains, this.spears, this.swords, this.puffs, this.sparks]) {
      m.geometry.dispose();
      m.dispose();
    }
    this.tintMat.dispose();
    this.puffMat.dispose();
    this.sparkMat.dispose();
  }

  // ------------------------------------------------------------ setting up

  private isSea(q: number, r: number): boolean {
    return this.topOf(keyOf(q, r)) === undefined;
  }

  /** Find the beach: which hex, which way the sea is, and how high the land stands. */
  private stage(b: BattleView): void {
    let { q, r } = b.at;
    const f = hexToWorld(b.from.q, b.from.r);
    // the neighbour of (q, r) facing the attackers' home, among those that pass `ok`
    const toward = (ok: (nq: number, nr: number) => boolean): readonly [number, number] | undefined => {
      const c = hexToWorld(q, r);
      const len = Math.hypot(f.x - c.x, f.z - c.z) || 1;
      const score = ([dq, dr]: readonly [number, number]): number => {
        const n = hexToWorld(dq, dr);
        return (n.x * (f.x - c.x) + n.z * (f.z - c.z)) / len;
      };
      return DIRS.filter(([dq, dr]) => ok(q + dq, r + dr)).sort((a, z) => score(z) - score(a))[0];
    };
    let sea = toward((nq, nr) => this.isSea(nq, nr));
    // `at` should be a shore hex; if not, walk toward the attackers until one is
    for (let i = 0; i < 20 && !sea; i++) {
      const [dq, dr] = toward(() => true)!;
      q += dq;
      r += dr;
      sea = toward((nq, nr) => this.isSea(nq, nr));
    }
    const [dq, dr] = sea ?? [1, 0];
    const o = hexToWorld(q, r);
    const d = hexToWorld(dq, dr);
    const len = Math.hypot(d.x, d.z);
    this.ox = o.x;
    this.oz = o.z;
    this.ux = d.x / len;
    this.uz = d.z / len;
    // sail in from further out only if the water goes on
    this.approach = this.isSea(q + dq * 2, r + dr * 2) ? 2.4 : 0.9;
    this.ground = [o.x, o.z, this.topOf(keyOf(q, r))?.y ?? 0.2];
    for (const [nq, nr] of DIRS) {
      const top = this.topOf(keyOf(q + nq, r + nr));
      if (top) this.ground.push(top.x, top.z, top.y);
    }
  }

  private cast(b: BattleView, plan: BattlePlan): void {
    this.soldiers.length = 0;
    const colors = [new THREE.Color(b.attackerColor), new THREE.Color(b.defenderColor)];
    let swords = 0;
    let spears = 0;
    for (const side of [0, 1] as const) {
      const n = plan.shown[side];
      const files = n > 4 ? Math.ceil(n / 2) : n;
      for (let i = 0; i < n; i++) {
        const rank = i < files ? 0 : 1;
        const file = i - rank * files;
        const frontV = (file - (files - 1) / 2) * FILE;
        const sword = hash(side, i, b.from.q, b.from.r) > 0.5;
        this.tints.setColorAt(this.soldiers.length, colors[side]);
        this.soldiers.push({
          side,
          i,
          rank,
          v: frontV + (rank ? FILE / 2 : 0) + (hash(side, i, 5) - 0.5) * 0.03,
          frontV,
          gap: rank ? plan.deaths[side][file] : -1,
          death: plan.deaths[side][i],
          sword,
          arm: sword ? swords++ : spears++,
        });
      }
    }
    this.tints.count = this.plains.count = this.soldiers.length;
    this.swords.count = swords;
    this.spears.count = spears;
    if (this.tints.instanceColor) this.tints.instanceColor.needsUpdate = true;
  }

  /** The puffs, sparks and hits of the whole scene, worked out up front. */
  private script(b: BattleView, plan: BattlePlan): void {
    this.dust.length = this.bright.length = this.hits.length = 0;
    this.nextHit = 0;
    let seed = 0;
    const rnd = (): number => hash(b.at.q, b.at.r, b.attackers * 31 + b.defenders, seed++);
    const puff = (list: Puff[], t: number, life: number, u: number, v: number, up: number, spread: number, rise: number, size: number, color: THREE.Color): void => {
      const x = this.wx(u, v);
      const z = this.wz(u, v);
      const a = rnd() * Math.PI * 2;
      const s = spread * (0.5 + rnd() * 0.5);
      list.push({ t, life, x, y: this.groundY(x, z) + up, z, vx: Math.cos(a) * s, vy: rise * (0.6 + rnd() * 0.8), vz: Math.sin(a) * s, size: size * (0.7 + rnd() * 0.6), color });
    };
    const hit = (t: number, u: number, kind: HitKind): void => {
      const x = this.wx(u, 0);
      const z = this.wz(u, 0);
      this.hits.push({ t, x, y: this.groundY(x, z) + 0.15, z, kind });
    };
    // spray where the keel meets the beach
    for (let i = 0; i < 10; i++) puff(this.dust, LAND_AT - 0.15, 0.55, 0.95, (i - 4.5) * 0.07, -0.05, 0.35, 0.45, 0.055, SPRAY);
    hit(LAND_AT, 0.85, 'land');
    // feet kick up sand on landing
    for (let i = 0; i < plan.shown[0]; i += 2) puff(this.dust, this.leaveTime(0, i) + 0.4, 0.4, FORM[0][0], (i / 2 - 2.5) * 0.16, 0.02, 0.2, 0.15, 0.035, DUST);
    for (let r = 0; r < plan.rounds; r++) {
      const t = INTRO + (r + 0.42) * plan.roundTime;
      if (!plan.shown[0] || !plan.shown[1]) break;
      hit(t, 0.45, 'clash');
      const width = (Math.min(6, Math.max(...plan.shown)) - 1) * FILE;
      for (let k = 0; k < 4; k++) {
        const v = (k / 3 - 0.5) * width + (rnd() - 0.5) * 0.1;
        for (let j = 0; j < 2; j++) puff(this.dust, t + k * 0.02, 0.55, 0.45, v, 0.04, 0.45, 0.22, 0.095, DUST);
        for (let j = 0; j < 4; j++) puff(this.bright, t + k * 0.03 + j * 0.02, 0.32, 0.45, v, 0.22, 0.9, 0.8, 0.045, POOF);
      }
    }
    for (const s of this.soldiers) {
      if (s.death < 0) continue;
      const u = CONTACT[s.side][s.rank] + (s.side ? -0.14 : 0.14);
      for (let j = 0; j < 4; j++) puff(this.dust, this.deathTime(s, plan) + 0.42, 0.55, u, s.v, 0.05, 0.3, 0.3, 0.095, POOF);
    }
    hit(INTRO + plan.rounds * plan.roundTime + 0.2, b.won ? 0.6 : 0.25, 'cheer');
    this.hits.sort((a, z) => a.t - z.t);
  }

  // ------------------------------------------------------------ per frame (no allocations)

  private wx(u: number, v: number): number {
    return this.ox + this.ux * u - this.uz * v;
  }

  private wz(u: number, v: number): number {
    return this.oz + this.uz * u + this.ux * v;
  }

  /** Top of the nearest land hex around the beach. */
  private groundY(x: number, z: number): number {
    const g = this.ground;
    let best = 1e9;
    let y = g[2];
    for (let i = 0; i < g.length; i += 3) {
      const d = (x - g[i]) ** 2 + (z - g[i + 1]) ** 2;
      if (d < best) {
        best = d;
        y = g[i + 2];
      }
    }
    return y;
  }

  private leaveTime(side: number, i: number): number {
    return side === 0 ? LAND_AT + i * 0.085 : 0.8 + i * 0.07;
  }

  private deathTime(s: Soldier, plan: BattlePlan): number {
    return INTRO + (s.death + 0.45) * plan.roundTime + hash(s.side, s.i, 9) * 0.1;
  }

  private pose(t: number, time: number): void {
    const plan = this.plan!;
    const b = this.view!;
    const fade = clamp((plan.length - t) / 0.3);
    for (let n = 0; n < this.soldiers.length; n++) this.poseSoldier(this.soldiers[n], n, t, plan, b.won, fade);
    for (const m of [this.tints, this.plains, this.spears, this.swords]) m.instanceMatrix.needsUpdate = true;
    this.poseParticles(this.puffs, this.dust, t, 1.4);
    this.poseParticles(this.sparks, this.bright, t, 2.2);

    const ship = this.ship!.object;
    const E = INTRO + plan.rounds * plan.roundTime;
    let u = SHIP_U + this.approach * (1 - easeOutCubic(clamp(t / LAND_AT)));
    let oars = t < LAND_AT ? 1 : 0;
    // beaten raiders back away once they are aboard
    if (!b.won && t > E + 1.2) {
      u += (t - E - 1.2) ** 2 * 2;
      oars = 1;
    }
    ship.position.set(this.wx(u, 0), SEA_Y + 0.07 + Math.sin(time * 1.7) * 0.02 - (1 - fade) * 0.3, this.wz(u, 0));
    ship.rotation.set(Math.sin(time * 1.3) * 0.03, Math.atan2(this.uz, -this.ux), 0);
    ship.scale.setScalar(Math.max(0.001, Math.min(fade, clamp(t / 0.3))));
    this.ship!.row(time, oars);
  }

  private poseSoldier(s: Soldier, n: number, t: number, plan: BattlePlan, won: boolean, fade: number): void {
    const phase = hash(s.side, s.i, 3) * 6.28;
    const leave = this.leaveTime(s.side, s.i);
    const E = INTRO + plan.rounds * plan.roundTime;
    // 1 faces out to sea (defenders), -1 faces inland (attackers)
    let face = s.side === 0 ? -1 : 1;
    let u = FORM[s.side][s.rank];
    let v = s.v;
    let lift = 0;
    let tumble = 0;
    let scale = 1;
    let swing = s.sword ? 0.15 : 0.55;
    let thrust = 0;
    let air = NaN;

    if (t < leave) scale = 0;
    else if (s.side === 0 && t < leave + 0.4) {
      // hop from the bow to the beach
      const k = (t - leave) / 0.4;
      u = lerp(1.15, u, k);
      v *= 0.25 + 0.75 * k;
      const land = this.groundY(this.wx(FORM[0][s.rank], s.v), this.wz(FORM[0][s.rank], s.v));
      air = lerp(SEA_Y + 0.3, land, k) + Math.sin(k * Math.PI) * 0.3;
    } else if (s.side === 1 && t < leave + 0.9) {
      const k = (t - leave) / 0.9;
      u = lerp(-0.5, u, k);
      v *= 1.3 - 0.3 * k;
      lift = Math.abs(Math.sin(t * 15 + phase)) * 0.03;
      scale = clamp(k * 5);
    } else if (t < INTRO) {
      lift = Math.abs(Math.sin(t * 5 + phase)) * 0.008;
    } else {
      const r = Math.min(plan.rounds - 1, Math.floor((t - INTRO) / plan.roundTime));
      const p = clamp((t - INTRO - r * plan.roundTime) / plan.roundTime);
      // the soldier behind steps up once the one in front has fallen
      const up = s.gap >= 0 ? clamp((t - INTRO - (s.gap + 0.65) * plan.roundTime) / (0.35 * plan.roundTime)) : 0;
      const contact = lerp(CONTACT[s.side][s.rank], CONTACT[s.side][0], up);
      const rest = lerp(contact, lerp(FORM[s.side][s.rank], FORM[s.side][0], up), 0.55);
      v = lerp(s.v, s.frontV, up);
      const from = r === 0 ? FORM[s.side][s.rank] : rest;
      if (p < 0.4) {
        const k = (p / 0.4) ** 2;
        u = lerp(from, contact, k);
        lift = Math.sin((p / 0.4) * Math.PI) * 0.05;
        swing = lerp(swing, s.sword ? 0.9 : 0.1, p / 0.4);
      } else if (p < 0.68) {
        u = contact + Math.sin(t * 34 + phase) * 0.014;
        const beat = Math.sin(t * 19 + phase);
        if (s.sword) swing = 0.1 + beat * 0.95;
        else {
          swing = 0.05 + beat * 0.12;
          thrust = beat * 0.06;
        }
      } else {
        // knocked back
        const k = (p - 0.68) / 0.32;
        u = lerp(contact, rest, easeOutCubic(k));
        lift = Math.sin(k * Math.PI) * 0.045;
        tumble = Math.sin(k * Math.PI) * 0.25;
      }

      const dies = s.death >= 0 ? t - this.deathTime(s, plan) : -1;
      if (dies >= 0) {
        const k = clamp(dies / 0.35);
        u = contact - face * (0.02 + 0.13 * easeOutCubic(k));
        v = lerp(s.v, s.frontV, up);
        lift = Math.sin(k * Math.PI) * 0.12 + k * 0.035;
        tumble = k * (Math.PI / 2);
        scale = 1 - clamp((dies - 0.42) / 0.2);
        thrust = 0;
        swing = -0.6;
      } else if (t > E) {
        const after = t - E;
        u = rest;
        tumble = 0;
        thrust = 0;
        if ((s.side === 0) === won) {
          // arms up and jumping
          lift = Math.max(0, Math.sin(after * 9 + phase)) * 0.09 * clamp(after * 4);
          swing = lerp(swing, s.sword ? 0.55 : 1.55, clamp(after * 4));
          thrust = -0.01;
        } else {
          const k = clamp((after - 0.15) / 1.15);
          face = -face;
          u = lerp(rest, s.side === 0 ? 1.2 : -0.6, k);
          v *= 1 - 0.6 * k * (s.side === 0 ? 1 : 0);
          lift = Math.abs(Math.sin(t * 17 + phase)) * 0.035;
          // clambering back aboard
          if (s.side === 0) lift += clamp((u - 0.75) / 0.3) * 0.1;
          scale = 1 - clamp((k - 0.82) / 0.18);
          swing = -0.3;
        }
      }
    }

    const x = this.wx(u, v);
    const z = this.wz(u, v);
    const y = Number.isNaN(air) ? this.groundY(x, z) + lift : air;
    // yaw to face along the u axis, then tip over backwards
    _q.setFromAxisAngle(Y, Math.atan2(-this.uz * face, this.ux * face));
    _q.multiply(_q2.setFromAxisAngle(Z, tumble));
    _body.compose(_p.set(x, y, z), _q, _s.setScalar(Math.max(0.0001, scale * fade)));
    this.tints.setMatrixAt(n, _body);
    this.plains.setMatrixAt(n, _body);
    _arm.makeRotationZ(swing).setPosition(thrust, 0.16, 0.056);
    (s.sword ? this.swords : this.spears).setMatrixAt(s.arm, _m.multiplyMatrices(_body, _arm));
  }

  private poseParticles(mesh: THREE.InstancedMesh, list: readonly Puff[], t: number, gravity: number): void {
    let n = 0;
    for (const p of list) {
      const a = t - p.t;
      if (a < 0 || a >= p.life || n >= mesh.instanceMatrix.count) continue;
      const k = a / p.life;
      // swell quickly, then shrink away
      const size = p.size * Math.min(1, k * 5) * (1 - k * k);
      _p.set(p.x + p.vx * a, p.y + p.vy * a - (gravity * a * a) / 2, p.z + p.vz * a);
      mesh.setMatrixAt(n, _m.makeScale(size, size, size).setPosition(_p));
      mesh.setColorAt(n++, p.color);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
}
