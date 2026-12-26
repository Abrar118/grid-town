import * as THREE from 'three';
import type { MeshDetail } from './graphics';
import type { CellInfo } from './terrain';
import { clamp, easeOutCubic, hash, lerp } from './hex';
import { U } from './materials';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const ID = new THREE.Quaternion();

export function hexRing(inner: number, outer: number): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(inner, outer, 6, 1, Math.PI / 6, Math.PI * 2);
  g.rotateX(-Math.PI / 2);
  return g;
}

const _e = new THREE.Euler();
const FLAMES = 5;
const EMBERS = 4;
const SMOKE = 3;
const WISPS = 2;

/** What CellFx needs to know about a cell's fire state (a slice of core's Cell). */
export interface FireCell {
  burning?: number;
  fireWarning?: boolean;
}

/**
 * Persistent per-cell effects, all instanced: mist over locked cells, smog over polluted cells,
 * pulsing blue ring + water film on cells that will flood, and fire (flickering flames, scorch, black smoke,
 * rising embers) plus a smoke wisp and amber ring on cells that will catch fire. Reads the animated amounts
 * on CellInfo; fire amounts live here and are fed by syncFire.
 */
export class CellFx {
  readonly group = new THREE.Group();
  private cells: CellInfo[] = [];
  private seeds = new Float32Array(0);
  private mist: THREE.InstancedMesh | null = null;
  private smog: THREE.InstancedMesh | null = null;
  private ring: THREE.InstancedMesh | null = null;
  private film: THREE.InstancedMesh | null = null;
  private flames: THREE.InstancedMesh | null = null;
  private embers: THREE.InstancedMesh | null = null;
  private fireSmoke: THREE.InstancedMesh | null = null;
  private wisps: THREE.InstancedMesh | null = null;
  private warnRing: THREE.InstancedMesh | null = null;
  private scorch: THREE.InstancedMesh | null = null;
  private idxByKey = new Map<string, number>();
  /** Per cell index: burn age (-1 = not burning), warning target, and their eased amounts. */
  private burnAge = new Float32Array(0);
  private warnOn = new Uint8Array(0);
  private fireAmt = new Float32Array(0);
  private warnAmt = new Float32Array(0);
  private lastT = 0;
  private puffGeo: THREE.BufferGeometry = new THREE.IcosahedronGeometry(0.3, 1);
  private puffDetail: MeshDetail = 'low';
  private readonly ringGeo = hexRing(0.8, 0.97);
  private readonly filmGeo = hexRing(0.64, 0.99);
  private readonly flameGeo = new THREE.ConeGeometry(0.15, 0.62, 7, 1).translate(0, 0.31, 0);
  private readonly emberGeo = new THREE.IcosahedronGeometry(0.035, 0);
  private readonly scorchGeo = new THREE.CircleGeometry(0.9, 6, Math.PI / 6).rotateX(-Math.PI / 2);
  private readonly mistGeo = new THREE.PlaneGeometry(3.2, 3.2).rotateX(-Math.PI / 2);
  private readonly mistMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uNight: U.night },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      varying float vAmt;
      void main() {
        vUv = uv;
        vAmt = 1.0;
        #ifdef USE_INSTANCING_COLOR
          vAmt = instanceColor.r;
        #endif
        vec4 wp = instanceMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uNight;
      varying vec2 vUv;
      varying vec3 vWorld;
      varying float vAmt;
      float mh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float mn(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mh(i), mh(i + vec2(1.0, 0.0)), f.x), mix(mh(i + vec2(0.0, 1.0)), mh(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        vec2 w = vWorld.xz * 0.9 + vec2(uTime * 0.04, -uTime * 0.025);
        float n = mn(w) * 0.55 + mn(w * 2.1 + vec2(5.2, 1.7)) * 0.3 + mn(w * 4.3 - vec2(2.1, 4.4)) * 0.15;
        float edge = (1.0 - smoothstep(0.18, 0.96, r + (n - 0.5) * 0.45));
        float wisp = smoothstep(0.24, 0.78, n);
        float a = edge * (0.28 + 0.72 * wisp) * 0.48 * vAmt;
        if (a < 0.01) discard;
        vec3 col = mix(vec3(0.86, 0.9, 0.93), vec3(0.34, 0.44, 0.58), uNight);
        gl_FragColor = vec4(col, a);
      }
    `,
    transparent: true,
    depthWrite: false,
  });
  private readonly smogMat = new THREE.MeshBasicMaterial({ color: 0x77716b, transparent: true, opacity: 0.4, depthWrite: false });
  private readonly ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private readonly filmMat = new THREE.MeshBasicMaterial({ color: 0x6fd0f0, transparent: true, opacity: 0.45, depthWrite: false });
  // Fire colours go past 1.0 and skip tone mapping so the HDR bloom pass picks them up.
  private readonly flameMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private readonly emberMat = new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
  private readonly fireSmokeMat = new THREE.MeshBasicMaterial({ color: 0x2b2623, transparent: true, opacity: 0.55, depthWrite: false });
  private readonly wispMat = new THREE.MeshBasicMaterial({ color: 0xd8d2ca, transparent: true, opacity: 0.5, depthWrite: false });
  private readonly scorchMat = new THREE.MeshBasicMaterial({ color: 0x120e0b, transparent: true, opacity: 0.4, depthWrite: false });

  setDetail(detail: MeshDetail): void {
    if (detail === this.puffDetail) return;
    this.puffDetail = detail;
    const old = this.puffGeo;
    this.puffGeo = new THREE.IcosahedronGeometry(0.3, detail === 'high' ? 2 : 1);
    if (this.smog) this.smog.geometry = this.puffGeo;
    if (this.fireSmoke) this.fireSmoke.geometry = this.puffGeo;
    if (this.wisps) this.wisps.geometry = this.puffGeo;
    old.dispose();
  }

  setCells(list: CellInfo[]): void {
    this.clear();
    this.cells = list;
    const n = list.length;
    this.seeds = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) this.seeds[i] = hash(i, 31, n);
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number, order: number): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
      m.frustumCulled = false;
      m.count = 0;
      m.renderOrder = order;
      this.group.add(m);
      return m;
    };
    this.mist = make(this.mistGeo, this.mistMat, n, 3);
    this.mist.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.smog = make(this.puffGeo, this.smogMat, n * 2, 3);
    this.film = make(this.filmGeo, this.filmMat, n, 2);
    this.ring = make(this.ringGeo, this.ringMat, n, 3);
    this.ring.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);

    this.scorch = make(this.scorchGeo, this.scorchMat, n, 2);
    this.flames = make(this.flameGeo, this.flameMat, n * FLAMES, 4);
    this.flames.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * FLAMES * 3), 3);
    this.flames.userData.pointLight = { kind: 'fire', stride: FLAMES };
    this.embers = make(this.emberGeo, this.emberMat, n * EMBERS, 4);
    this.embers.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * EMBERS * 3), 3);
    this.fireSmoke = make(this.puffGeo, this.fireSmokeMat, n * SMOKE, 3);
    this.wisps = make(this.puffGeo, this.wispMat, n * WISPS, 3);
    this.warnRing = make(this.ringGeo, this.ringMat, n, 3);
    this.warnRing.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.idxByKey = new Map(list.map((c) => [c.key, c.idx]));
    this.burnAge = new Float32Array(n).fill(-1);
    this.warnOn = new Uint8Array(n);
    this.fireAmt = new Float32Array(n);
    this.warnAmt = new Float32Array(n);
  }

  /** Feed the fire state of the game's cells: sets what each cell eases towards (instantly when `instant`). */
  syncFire(cells: Record<string, FireCell>, instant: boolean): void {
    for (const [k, sc] of Object.entries(cells)) {
      const i = this.idxByKey.get(k);
      if (i === undefined) continue;
      this.burnAge[i] = sc.burning ?? -1;
      this.warnOn[i] = sc.fireWarning ? 1 : 0;
      if (instant) {
        this.fireAmt[i] = sc.burning !== undefined ? 1 : 0;
        this.warnAmt[i] = sc.fireWarning ? 1 : 0;
      }
    }
  }

  update(t: number): void {
    const mist = this.mist;
    const smog = this.smog;
    const ring = this.ring;
    const film = this.film;
    if (!mist || !smog || !ring || !film) return;
    let nm = 0;
    let ns = 0;
    let nf = 0;
    const seeds = this.seeds;
    for (const c of this.cells) {
      const base = c.topY + c.sink;
      const la = c.lockAmt;
      if (la > 0.01) {
        const h = seeds[c.idx * 3];
        const s = 0.92 + 0.28 * ((h * 7.3) % 1);
        const dx = Math.sin(t * 0.07 + h * 12) * 0.12;
        const dz = Math.cos(t * 0.06 + h * 9) * 0.12;
        _p.set(c.x + dx, base + 0.16 + (1 - la) * 0.35 + (h % 0.05), c.z + dz);
        _m.compose(_p, ID, _s.set(s, 1, s * (0.9 + 0.2 * h)));
        mist.setMatrixAt(nm, _m);
        _c.setRGB(la, la, la);
        mist.setColorAt(nm, _c);
        nm++;
      }
      const pa = c.polAmt;
      if (pa > 0.01) {
        for (let k = 0; k < 2; k++) {
          const h = seeds[c.idx * 3 + k];
          const ph = (t * 0.06 + h) % 1;
          const s = Math.sin(ph * Math.PI) * 0.62 * pa;
          _p.set(c.x + Math.sin(ph * 4 + h * 9) * 0.28 + (k - 0.5) * 0.2, c.topY + 0.28 + ph * 0.75, c.z + Math.cos(ph * 3 + h * 7) * 0.28);
          _m.compose(_p, ID, _s.set(s, s * 0.7, s));
          smog.setMatrixAt(ns++, _m);
        }
      }
      const fa = c.floodAmt;
      if (fa > 0.01) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 4.2 + c.idx);
        _p.set(c.x, base + c.lift + 0.045, c.z);
        const sc = lerp(0.85, 1, easeOutCubic(fa)) * (0.97 + 0.04 * pulse);
        _m.compose(_p, ID, _s.set(sc, 1, sc));
        ring.setMatrixAt(nf, _m);
        _c.setRGB(0.2, 0.55, 1).multiplyScalar((0.35 + 0.65 * pulse) * fa);
        ring.setColorAt(nf, _c);
        const w = 0.5 + 0.5 * Math.sin(t * 1.6 + c.idx * 0.7);
        _p.set(c.x, base + 0.02 + 0.035 * w * fa, c.z);
        const fs = (0.93 + 0.06 * Math.sin(t * 2.6 + c.idx)) * fa;
        _m.compose(_p, ID, _s.set(fs, 1, fs));
        film.setMatrixAt(nf, _m);
        nf++;
      }
    }
    this.updateFire(t);
    mist.count = nm;
    mist.visible = nm > 0;
    if (nm) {
      mist.instanceMatrix.needsUpdate = true;
      if (mist.instanceColor) mist.instanceColor.needsUpdate = true;
    }
    smog.count = ns;
    smog.visible = ns > 0;
    if (ns) smog.instanceMatrix.needsUpdate = true;
    ring.count = film.count = nf;
    ring.visible = film.visible = nf > 0;
    if (nf) {
      ring.instanceMatrix.needsUpdate = true;
      film.instanceMatrix.needsUpdate = true;
      if (ring.instanceColor) ring.instanceColor.needsUpdate = true;
    }
  }

  private updateFire(t: number): void {
    const { flames, embers, fireSmoke, wisps, warnRing, scorch } = this;
    if (!flames || !embers || !fireSmoke || !wisps || !warnRing || !scorch) return;
    const dt = Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    const up = Math.min(1, dt * 4);
    const down = Math.min(1, dt * 2.5);
    let nf = 0;
    let ne = 0;
    let ns = 0;
    let nw = 0;
    let nr = 0;
    let nc = 0;
    const seeds = this.seeds;
    for (const c of this.cells) {
      const i = c.idx;
      const burning = this.burnAge[i] >= 0;
      const fT = burning ? 1 : 0;
      if (this.fireAmt[i] !== fT) this.fireAmt[i] = Math.abs(fT - this.fireAmt[i]) < 0.01 ? fT : this.fireAmt[i] + (fT - this.fireAmt[i]) * (fT ? up : down);
      const wT = this.warnOn[i];
      if (this.warnAmt[i] !== wT) this.warnAmt[i] = Math.abs(wT - this.warnAmt[i]) < 0.01 ? wT : this.warnAmt[i] + (wT - this.warnAmt[i]) * (wT ? up : down);
      const base = c.topY + c.sink + c.lift;
      const fa = this.fireAmt[i];
      if (fa > 0.01) {
        const age = Math.max(0, this.burnAge[i]);
        const heat = 0.8 + 0.25 * age; // a second turn of burning is a bigger blaze
        _p.set(c.x, base + 0.035, c.z);
        _m.compose(_p, ID, _s.set(fa, 1, fa));
        scorch.setMatrixAt(nc++, _m);
        for (let k = 0; k < FLAMES; k++) {
          const h = seeds[i * 3 + (k % 3)] + k * 0.173;
          const high = k >= 3;
          const ang = h * 6.283 + k * 1.9 + t * 0.15;
          const rad = high ? 0.1 : 0.34 + 0.12 * ((h * 5.7) % 1);
          // Two out-of-step flickers so no two tongues move together.
          const f = 0.5 + 0.28 * Math.sin(t * (8 + h * 7) + h * 40) + 0.22 * Math.sin(t * (17 + h * 5) + h * 13);
          const sy = (high ? 0.95 : 0.85 + (k === 0 ? 0.35 : 0)) * (0.55 + 0.75 * f) * fa * heat;
          const sx = (high ? 0.7 : 0.9) * (0.8 + 0.3 * f) * fa;
          _e.set(Math.sin(t * 5 + h * 20) * 0.16, 0, Math.cos(t * 4.3 + h * 17) * 0.16);
          _q.setFromEuler(_e);
          _p.set(c.x + Math.cos(ang) * rad, base + (high ? 0.5 : 0.08), c.z + Math.sin(ang) * rad);
          _m.compose(_p, _q, _s.set(sx, sy, sx));
          flames.setMatrixAt(nf, _m);
          // Hot orange tongues with a yellow core one; values above 1 feed the bloom.
          const g = (0.75 + 0.5 * f) * fa;
          if (k === 0 || k === 3) _c.setRGB(2.3 * g, 1.35 * g, 0.3 * g);
          else _c.setRGB(2.0 * g, 0.62 * g, 0.07 * g);
          flames.setColorAt(nf, _c);
          nf++;
        }
        for (let k = 0; k < EMBERS; k++) {
          const h = seeds[i * 3 + (k % 3)] * 3.1 + k * 0.29;
          const ph = (t * (0.5 + 0.3 * ((h * 3.3) % 1)) + h) % 1;
          const a = h * 12 + ph * 2.2;
          const r = 0.12 + 0.3 * ph;
          _p.set(c.x + Math.cos(a) * r + ph * 0.25, base + 0.3 + ph * 1.4, c.z + Math.sin(a) * r);
          const sc = (1 - ph) * fa * (0.7 + 0.6 * Math.sin(t * 25 + h * 50) ** 2);
          _m.compose(_p, ID, _s.setScalar(Math.max(0.0001, sc)));
          embers.setMatrixAt(ne, _m);
          _c.setRGB(2.6, 1.15, 0.2);
          embers.setColorAt(ne, _c);
          ne++;
        }
        for (let k = 0; k < SMOKE; k++) {
          const h = seeds[i * 3 + k];
          const ph = (t * 0.3 + h + k / SMOKE) % 1;
          const sz = Math.sin(ph * Math.PI) * (0.5 + 0.35 * ph) * fa * heat;
          _p.set(c.x + Math.sin(ph * 3 + h * 9) * 0.18 + ph * 0.45, base + 0.55 + ph * 1.5, c.z + Math.cos(ph * 2.5 + h * 7) * 0.18);
          _m.compose(_p, ID, _s.set(sz, sz * 0.85, sz));
          fireSmoke.setMatrixAt(ns++, _m);
        }
      }
      const wa = this.warnAmt[i];
      if (wa > 0.01) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 5.5 + i);
        for (let k = 0; k < WISPS; k++) {
          const h = seeds[i * 3 + k];
          const ph = (t * 0.2 + h + k * 0.5) % 1;
          const sz = Math.sin(ph * Math.PI) * 0.26 * wa;
          // A thin pale thread of smoke that curls as it climbs.
          _p.set(c.x + Math.sin(ph * 7 + h * 9) * 0.07 + ph * 0.18, base + 0.4 + ph * 1.2, c.z + Math.cos(ph * 6 + h * 5) * 0.07);
          _m.compose(_p, ID, _s.set(sz, sz * 1.5, sz));
          wisps.setMatrixAt(nw++, _m);
        }
        _p.set(c.x, base + 0.05, c.z);
        const sc = lerp(0.85, 1, easeOutCubic(wa)) * (0.97 + 0.04 * pulse);
        _m.compose(_p, ID, _s.set(sc, 1, sc));
        warnRing.setMatrixAt(nr, _m);
        _c.setRGB(1.9, 0.62, 0.08).multiplyScalar((0.3 + 0.7 * pulse) * wa);
        warnRing.setColorAt(nr, _c);
        nr++;
      }
    }
    const set = (m: THREE.InstancedMesh, n: number): void => {
      m.count = n;
      m.visible = n > 0;
      if (n) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    };
    set(flames, nf);
    set(embers, ne);
    set(fireSmoke, ns);
    set(wisps, nw);
    set(warnRing, nr);
    set(scorch, nc);
  }

  private clear(): void {
    for (const m of [this.mist, this.smog, this.ring, this.film, this.flames, this.embers, this.fireSmoke, this.wisps, this.warnRing, this.scorch]) {
      if (!m) continue;
      this.group.remove(m);
      m.dispose();
    }
    this.mist = this.smog = this.ring = this.film = null;
    this.flames = this.embers = this.fireSmoke = this.wisps = this.warnRing = this.scorch = null;
  }

  dispose(): void {
    this.clear();
    this.puffGeo.dispose();
    this.ringGeo.dispose();
    this.filmGeo.dispose();
    this.mistGeo.dispose();
    this.mistMat.dispose();
    this.smogMat.dispose();
    this.ringMat.dispose();
    this.filmMat.dispose();
    this.flameGeo.dispose();
    this.emberGeo.dispose();
    this.scorchGeo.dispose();
    for (const m of [this.flameMat, this.emberMat, this.fireSmokeMat, this.wispMat, this.scorchMat]) m.dispose();
  }
}

// ---------- One-shot rings and domes (flood waves, golden shield) ----------
interface Pulse {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t0: number;
  dur: number;
  s0: number;
  s1: number;
  o: number;
  y0: number;
  rise: number;
  on: boolean;
}

export interface PulseOpts {
  x: number;
  y: number;
  z: number;
  color: number;
  t0: number;
  dur: number;
  s0: number;
  s1: number;
  opacity: number;
  rise?: number;
}

export class Pulses {
  readonly group = new THREE.Group();
  private readonly ringGeo = hexRing(0.8, 0.97);
  private readonly domeGeo = new THREE.SphereGeometry(0.9, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  private readonly rings: Pulse[] = [];
  private readonly domes: Pulse[] = [];
  private nextRing = 0;
  private nextDome = 0;

  constructor() {
    const mk = (geo: THREE.BufferGeometry, into: Pulse[], n: number): void => {
      for (let i = 0; i < n; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.visible = false;
        mesh.renderOrder = 6;
        this.group.add(mesh);
        into.push({ mesh, mat, t0: 0, dur: 1, s0: 1, s1: 1, o: 1, y0: 0, rise: 0, on: false });
      }
    };
    mk(this.ringGeo, this.rings, 24);
    mk(this.domeGeo, this.domes, 10);
  }

  ring(o: PulseOpts): void {
    this.start(this.rings[this.nextRing++ % this.rings.length], o);
  }

  dome(o: PulseOpts): void {
    this.start(this.domes[this.nextDome++ % this.domes.length], o);
  }

  private start(p: Pulse, o: PulseOpts): void {
    p.mat.color.setHex(o.color);
    p.mesh.position.set(o.x, o.y, o.z);
    p.t0 = o.t0;
    p.dur = o.dur;
    p.s0 = o.s0;
    p.s1 = o.s1;
    p.o = o.opacity;
    p.y0 = o.y;
    p.rise = o.rise ?? 0;
    p.on = true;
    p.mesh.visible = false;
  }

  update(now: number): void {
    for (const list of [this.rings, this.domes]) {
      for (const p of list) {
        if (!p.on) continue;
        const u = (now - p.t0) / p.dur;
        if (u < 0) continue;
        if (u >= 1) {
          p.on = false;
          p.mesh.visible = false;
          continue;
        }
        const s = lerp(p.s0, p.s1, easeOutCubic(u));
        p.mesh.visible = true;
        p.mesh.scale.set(s, s, s);
        p.mesh.position.y = p.y0 + p.rise * u;
        p.mat.opacity = p.o * (1 - u) * clamp(u * 8);
      }
    }
  }

  dispose(): void {
    for (const p of [...this.rings, ...this.domes]) p.mat.dispose();
    this.ringGeo.dispose();
    this.domeGeo.dispose();
  }
}

// ---------- Gold coins popping up from markets ----------
const CAP = 48;

export class Coins {
  readonly mesh: THREE.InstancedMesh;
  private readonly geo = new THREE.CylinderGeometry(0.075, 0.075, 0.022, 20);
  private readonly mat = new THREE.MeshBasicMaterial({ color: 0xffc83d, toneMapped: false });
  private readonly pos = new Float32Array(CAP * 3);
  private readonly vel = new Float32Array(CAP * 3);
  private readonly life = new Float32Array(CAP);
  private readonly max = new Float32Array(CAP);
  private readonly spin = new Float32Array(CAP);
  private next = 0;
  private active = 0;

  constructor() {
    this.geo.rotateX(Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, CAP);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 5;
  }

  /** Coins are staggered by 0.12s each. */
  spawn(x: number, y: number, z: number, n: number): void {
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % CAP;
      const a = Math.random() * Math.PI * 2;
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = Math.cos(a) * 0.35;
      this.vel[i * 3 + 1] = 2.3 + Math.random() * 0.9;
      this.vel[i * 3 + 2] = Math.sin(a) * 0.35;
      this.max[i] = 1.0 + Math.random() * 0.3;
      this.life[i] = this.max[i] + k * 0.12;
      this.spin[i] = Math.random() * 6;
    }
    this.active = CAP;
  }

  update(dt: number): void {
    if (!this.active) return;
    let any = false;
    for (let i = 0; i < CAP; i++) {
      let s = 0;
      if (this.life[i] > 0) {
        this.life[i] -= dt;
        if (this.life[i] <= this.max[i] && this.life[i] > 0) {
          any = true;
          this.vel[i * 3 + 1] -= 4.2 * dt;
          this.pos[i * 3] += this.vel[i * 3] * dt;
          this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
          this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
          const u = 1 - this.life[i] / this.max[i];
          s = Math.min(1, u * 8) * (u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1);
        } else if (this.life[i] > this.max[i]) any = true;
      }
      _q.setFromAxisAngle(_p.set(0, 1, 0), this.spin[i] + this.life[i] * 9);
      _m.compose(_p.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]), _q, _s.setScalar(Math.max(0.0001, s)));
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.count = CAP;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!any) {
      this.active = 0;
      this.mesh.count = 0;
    }
  }

  dispose(): void {
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
