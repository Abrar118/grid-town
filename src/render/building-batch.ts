import * as THREE from 'three';
import { BEAMS, BUILD_SCALE, PUFFS, SAIL_HUBS, lightBeam, type Puff } from './buildings';
import { smoothstep } from './hex';
import { getLodChain, pickLodIndex, type LodLevel } from './lod';
import { U, type Mats } from './materials';
import { contactShadow, materialFor, model } from './models';

interface BeamRec {
  group: THREE.Group;
  tick: (t: number) => void;
  geoms: THREE.BufferGeometry[];
  mats: THREE.Material[];
}

export interface BatchedBuilding {
  key: string;
  name: string;
  slot: number;
  matrix: THREE.Matrix4;
  winDelay: number;
  powered: boolean;
  beam: BeamRec | null;
}

interface ModelBucket {
  name: string;
  items: BatchedBuilding[];
  cap: number;
  lit: THREE.InstancedMesh | null;
  leaf: THREE.InstancedMesh | null;
  glow: THREE.InstancedMesh | null;
  glass: THREE.InstancedMesh | null;
  win: THREE.InstancedMesh | null;
  winGeo: THREE.BufferGeometry | null;
  winEmis: THREE.InstancedBufferAttribute | null;
  sails: THREE.InstancedMesh | null;
  sailHub: [number, number, number] | null;
  decal: THREE.InstancedMesh | null;
  decalLift: number;
  litLod: readonly LodLevel[];
  litLodIdx: number;
  dirty: boolean;
  emisDirty: boolean;
}

const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _m3 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _camLocal = new THREE.Vector3();
const _invWorld = new THREE.Matrix4();
const _puffOut: Puff = { x: 0, y: 0, z: 0, s: 1, a: 1 };

function wrapGeometry(src: THREE.BufferGeometry, attrName: string, attr: THREE.InstancedBufferAttribute): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.getAttribute(k));
  g.setIndex(src.index);
  g.setAttribute(attrName, attr);
  g.boundingBox = src.boundingBox;
  g.boundingSphere = src.boundingSphere;
  return g;
}

function disposeWrappedGeometry(g: THREE.BufferGeometry, ownedAttr: string): void {
  for (const k of Object.keys(g.attributes)) {
    if (k !== ownedAttr) g.deleteAttribute(k);
  }
  g.setIndex(null);
  g.dispose();
}

function makeInstWinMaterial(base: THREE.MeshLambertMaterial): THREE.MeshLambertMaterial {
  const m = base.clone();
  m.emissiveIntensity = 1;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aEmis;\nvarying float vEmis;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmis = aEmis;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vEmis;')
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vEmis;');
  };
  m.customProgramCacheKey = () => 'gt-inst-win';
  return m;
}

function makeInstPuffMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0xeeeeee, transparent: true, depthWrite: false });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWear;\nvarying float vWear;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWear = aWear;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWear;')
      .replace('#include <dithering_fragment>', 'gl_FragColor.a *= vWear;\n#include <dithering_fragment>');
  };
  m.customProgramCacheKey = () => 'gt-inst-puff';
  return m;
}

export class BuildingBatch {
  readonly group = new THREE.Group();
  private readonly buckets = new Map<string, ModelBucket>();
  private readonly byKey = new Map<string, BatchedBuilding>();
  private readonly winMat: THREE.MeshLambertMaterial;
  private readonly puffMat: THREE.MeshBasicMaterial;
  private puffSrc: THREE.BufferGeometry;
  private puffGeo: THREE.BufferGeometry | null = null;
  private puffWear: THREE.InstancedBufferAttribute | null = null;
  private puffMesh: THREE.InstancedMesh | null = null;

  get puffs(): THREE.Object3D | null {
    return this.puffMesh;
  }
  private puffCap = 0;
  private lastNight = -1;
  private lastTime = 0;

  private readonly scratchFront = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.FrontSide }));
  private readonly scratchDouble = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));

  constructor(private readonly mats: Mats, puffGeom: THREE.BufferGeometry) {
    this.winMat = makeInstWinMaterial(mats.win);
    this.puffMat = makeInstPuffMaterial();
    this.puffSrc = puffGeom;
    this.scratchFront.matrixAutoUpdate = false;
    this.scratchDouble.matrixAutoUpdate = false;
  }

  setPuffGeom(geo: THREE.BufferGeometry): void {
    this.puffSrc = geo;
    if (this.puffMesh) {
      this.group.remove(this.puffMesh);
      this.puffMesh.dispose();
      this.puffMesh = null;
    }
    if (this.puffGeo) {
      disposeWrappedGeometry(this.puffGeo, 'aWear');
      this.puffGeo = null;
      this.puffWear = null;
    }
    this.puffCap = 0;
  }

  add(key: string, name: string, matrix: THREE.Matrix4, winDelay: number, powered: boolean): void {
    if (this.byKey.has(key)) this.remove(key);
    const bucket = this.getOrCreateBucket(name);
    let beam: BeamRec | null = null;
    const beamPos = BEAMS[name];
    if (beamPos) {
      const g = new THREE.Group();
      const geoms: THREE.BufferGeometry[] = [];
      const mats: THREE.Material[] = [];
      const tick = lightBeam(g, new THREE.Vector3(...beamPos), geoms, mats);
      g.matrixAutoUpdate = false;
      g.matrix.copy(matrix);
      g.matrixWorldNeedsUpdate = true;
      this.group.add(g);
      beam = { group: g, tick, geoms, mats };
    }
    const inst: BatchedBuilding = {
      key,
      name,
      slot: bucket.items.length,
      matrix: matrix.clone(),
      winDelay,
      powered,
      beam,
    };
    bucket.items.push(inst);
    bucket.dirty = true;
    bucket.emisDirty = true;
    this.byKey.set(key, inst);
  }

  remove(key: string): void {
    const inst = this.byKey.get(key);
    if (!inst) return;
    this.byKey.delete(key);
    if (inst.beam) {
      this.group.remove(inst.beam.group);
      for (const g of inst.beam.geoms) g.dispose();
      for (const m of inst.beam.mats) m.dispose();
    }
    const bucket = this.buckets.get(inst.name);
    if (!bucket) return;
    const last = bucket.items.pop()!;
    if (last !== inst) {
      last.slot = inst.slot;
      bucket.items[inst.slot] = last;
    }
    bucket.dirty = true;
    bucket.emisDirty = true;
  }

  setMatrix(key: string, matrix: THREE.Matrix4): void {
    const inst = this.byKey.get(key);
    if (!inst) return;
    inst.matrix.copy(matrix);
    if (inst.beam) {
      inst.beam.group.matrix.copy(matrix);
      inst.beam.group.matrixWorldNeedsUpdate = true;
    }
    const bucket = this.buckets.get(inst.name);
    if (bucket) bucket.dirty = true;
  }

  setPowered(key: string, powered: boolean): void {
    const inst = this.byKey.get(key);
    if (!inst || inst.powered === powered) return;
    inst.powered = powered;
    const bucket = this.buckets.get(inst.name);
    if (bucket) bucket.emisDirty = true;
  }

  hitTest(raycaster: THREE.Raycaster, key: string): boolean {
    const inst = this.byKey.get(key);
    if (!inst) return false;
    const parts = model(inst.name).parts;
    _m.multiplyMatrices(this.group.matrixWorld, inst.matrix);
    const check = (geo: THREE.BufferGeometry | undefined, doubleSide: boolean, mat: THREE.Matrix4): boolean => {
      if (!geo) return false;
      const s = doubleSide ? this.scratchDouble : this.scratchFront;
      s.geometry = geo;
      s.matrixWorld.copy(mat);
      return raycaster.intersectObject(s, false).length > 0;
    };
    if (check(parts.lit, false, _m)) return true;
    if (check(parts.leaf, true, _m)) return true;
    if (check(parts.win, false, _m)) return true;
    if (check(parts.glow, false, _m)) return true;
    if (check(parts.glass, false, _m)) return true;
    const hub = SAIL_HUBS[inst.name];
    if (hub && parts.sails) {
      _m2.makeTranslation(hub[0], hub[1], hub[2]);
      _m3.makeRotationZ(-this.lastTime * 0.7);
      _m2.multiply(_m3);
      _m2.premultiply(_m);
      if (check(parts.sails, false, _m2)) return true;
    }
    return false;
  }

  update(
    time: number,
    camera: THREE.PerspectiveCamera,
    viewportHeightPx: number,
    allowLod: boolean,
  ): void {
    this.lastTime = time;
    const night = U.night.value;
    const nightChanged = Math.abs(night - this.lastNight) > 1e-5;
    this.lastNight = night;
    if (allowLod) {
      _invWorld.copy(this.group.matrixWorld).invert();
      _camLocal.copy(camera.position).applyMatrix4(_invWorld);
    }

    let totalPuffs = 0;
    for (const bucket of this.buckets.values()) {
      const n = bucket.items.length;
      if (n === 0) {
        if (bucket.dirty) {
          this.setBucketVisible(bucket, false);
          bucket.dirty = false;
        }
        continue;
      }
      if (n > bucket.cap) this.rebuildBucketMeshes(bucket, Math.max(4, nextPow2(n)));

      if (bucket.dirty) {
        this.setBucketVisible(bucket, true);
        if (bucket.lit) bucket.lit.count = n;
        if (bucket.leaf) bucket.leaf.count = n;
        if (bucket.glow) bucket.glow.count = n;
        if (bucket.glass) bucket.glass.count = n;
        if (bucket.win) bucket.win.count = n;
        if (bucket.sails) bucket.sails.count = n;
        if (bucket.decal) bucket.decal.count = n;

        const liftMat = bucket.decal ? _m2.makeTranslation(0, bucket.decalLift, 0) : null;
        for (let i = 0; i < n; i++) {
          const mat = bucket.items[i].matrix;
          if (bucket.lit) bucket.lit.setMatrixAt(i, mat);
          if (bucket.leaf) bucket.leaf.setMatrixAt(i, mat);
          if (bucket.glow) bucket.glow.setMatrixAt(i, mat);
          if (bucket.glass) bucket.glass.setMatrixAt(i, mat);
          if (bucket.win) bucket.win.setMatrixAt(i, mat);
          if (bucket.decal && liftMat) {
            _m.multiplyMatrices(mat, liftMat);
            bucket.decal.setMatrixAt(i, _m);
          }
        }

        if (bucket.lit) bucket.lit.instanceMatrix.needsUpdate = true;
        if (bucket.leaf) bucket.leaf.instanceMatrix.needsUpdate = true;
        if (bucket.glow) bucket.glow.instanceMatrix.needsUpdate = true;
        if (bucket.glass) bucket.glass.instanceMatrix.needsUpdate = true;
        if (bucket.win) bucket.win.instanceMatrix.needsUpdate = true;
        if (bucket.decal) bucket.decal.instanceMatrix.needsUpdate = true;
        bucket.dirty = false;
      }

      if (bucket.sails && bucket.sailHub) {
        const [hx, hy, hz] = bucket.sailHub;
        _m2.makeTranslation(hx, hy, hz);
        _m3.makeRotationZ(-time * 0.7);
        _m2.multiply(_m3);
        for (let i = 0; i < n; i++) {
          _m.multiplyMatrices(bucket.items[i].matrix, _m2);
          bucket.sails.setMatrixAt(i, _m);
        }
        bucket.sails.instanceMatrix.needsUpdate = true;
      }

      if (bucket.win && bucket.winEmis && (bucket.emisDirty || nightChanged)) {
        for (let i = 0; i < n; i++) {
          const it = bucket.items[i];
          const v = it.powered ? smoothstep(0.14 + it.winDelay * 0.3, 0.42 + it.winDelay * 0.3, night) * 1.55 : 0;
          bucket.winEmis.setX(i, v);
        }
        bucket.winEmis.needsUpdate = true;
        bucket.emisDirty = false;
      }

      if (bucket.lit && bucket.litLod.length > 1) {
        let nextLod = 0;
        if (allowLod) {
          let minDist = Infinity;
          for (let i = 0; i < n; i++) {
            const e = bucket.items[i].matrix.elements;
            const d = Math.hypot(e[12] - _camLocal.x, e[13] - _camLocal.y, e[14] - _camLocal.z) - 1.0;
            if (d < minDist) minDist = d;
          }
          nextLod = pickLodIndex(bucket.litLod, bucket.litLodIdx, Math.max(0.1, minDist), viewportHeightPx, camera.fov);
        }
        if (nextLod !== bucket.litLodIdx) {
          bucket.litLodIdx = nextLod;
          bucket.lit.geometry = bucket.litLod[nextLod].geo;
        }
      }

      const specs = PUFFS[bucket.name];
      if (specs) {
        for (const sp of specs) totalPuffs += sp.n * n;
      }
      for (let i = 0; i < n; i++) {
        bucket.items[i].beam?.tick(time);
      }
    }

    this.updatePuffs(time, totalPuffs);
  }

  private updatePuffs(time: number, totalPuffs: number): void {
    if (totalPuffs === 0) {
      if (this.puffMesh) {
        this.puffMesh.count = 0;
        this.puffMesh.visible = false;
      }
      return;
    }
    if (totalPuffs > this.puffCap) {
      const cap = Math.max(16, nextPow2(totalPuffs));
      if (this.puffMesh) {
        this.group.remove(this.puffMesh);
        this.puffMesh.dispose();
      }
      if (this.puffGeo) disposeWrappedGeometry(this.puffGeo, 'aWear');
      this.puffWear = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
      this.puffWear.setUsage(THREE.DynamicDrawUsage);
      this.puffGeo = wrapGeometry(this.puffSrc, 'aWear', this.puffWear);
      this.puffMesh = new THREE.InstancedMesh(this.puffGeo, this.puffMat, cap);
      this.puffMesh.frustumCulled = false;
      this.puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(this.puffMesh);
      this.puffCap = cap;
    }

    const mesh = this.puffMesh!;
    const wear = this.puffWear!;
    let idx = 0;
    for (const bucket of this.buckets.values()) {
      const specs = PUFFS[bucket.name];
      if (!specs || !bucket.items.length) continue;
      for (const it of bucket.items) {
        for (const sp of specs) {
          for (let i = 0; i < sp.n; i++) {
            const ph = (time * sp.speed + i / sp.n) % 1;
            sp.place(i, ph, _puffOut);
            _m2.compose(_v.set(_puffOut.x, _puffOut.y, _puffOut.z), _q.identity(), _s.setScalar(_puffOut.s));
            _m.multiplyMatrices(it.matrix, _m2);
            mesh.setMatrixAt(idx, _m);
            wear.setX(idx, _puffOut.a);
            idx++;
          }
        }
      }
    }
    mesh.count = idx;
    mesh.visible = idx > 0;
    mesh.instanceMatrix.needsUpdate = true;
    wear.needsUpdate = true;
  }

  private getOrCreateBucket(name: string): ModelBucket {
    let b = this.buckets.get(name);
    if (b) return b;
    const { parts } = model(name);
    const scale = name === 'megacity1' ? 1 : BUILD_SCALE;
    b = {
      name,
      items: [],
      cap: 0,
      lit: null,
      leaf: null,
      glow: null,
      glass: null,
      win: null,
      winGeo: null,
      winEmis: null,
      sails: null,
      sailHub: SAIL_HUBS[name] ?? null,
      decal: null,
      decalLift: 0,
      litLod: parts.lit ? getLodChain(parts.lit, scale, [18, 34]) : [],
      litLodIdx: 0,
      dirty: true,
      emisDirty: true,
    };
    this.buckets.set(name, b);
    return b;
  }

  private setBucketVisible(b: ModelBucket, on: boolean): void {
    if (b.lit) b.lit.visible = on;
    if (b.leaf) b.leaf.visible = on;
    if (b.glow) b.glow.visible = on;
    if (b.glass) b.glass.visible = on;
    if (b.win) b.win.visible = on;
    if (b.sails) b.sails.visible = on;
    if (b.decal) b.decal.visible = on;
  }

  private disposeBucketMeshes(b: ModelBucket): void {
    const drop = (m: THREE.InstancedMesh | null): void => {
      if (!m) return;
      this.group.remove(m);
      m.dispose();
    };
    drop(b.lit);
    drop(b.leaf);
    drop(b.glow);
    drop(b.glass);
    drop(b.win);
    drop(b.sails);
    drop(b.decal);
    b.lit = b.leaf = b.glow = b.glass = b.win = b.sails = b.decal = null;
    if (b.winGeo) {
      disposeWrappedGeometry(b.winGeo, 'aEmis');
      b.winGeo = null;
      b.winEmis = null;
    }
  }

  private rebuildBucketMeshes(b: ModelBucket, cap: number): void {
    this.disposeBucketMeshes(b);
    b.cap = cap;
    const { parts } = model(b.name);
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material, bucket: string | null, shadow: boolean, receive = true): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(geo, mat, cap);
      m.castShadow = shadow;
      m.receiveShadow = receive;
      m.frustumCulled = false;
      m.count = 0;
      if (bucket) m.userData.bucket = bucket;
      this.group.add(m);
      return m;
    };
    if (parts.lit) {
      const geo = b.litLod[b.litLodIdx]?.geo ?? parts.lit;
      b.lit = make(geo, materialFor(b.name, 'lit'), 'lit', true);
    }
    if (parts.leaf) b.leaf = make(parts.leaf, materialFor(b.name, 'leaf'), 'leaf', true);
    if (parts.glow) b.glow = make(parts.glow, parts.glow.getAttribute('color') ? this.mats.neon : this.mats.glow, 'glow', false);
    if (parts.glass) b.glass = make(parts.glass, b.name.startsWith('maglevhub') ? this.mats.dome : this.mats.glass, 'glass', false);
    if (parts.win) {
      b.winEmis = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
      b.winEmis.setUsage(THREE.DynamicDrawUsage);
      b.winGeo = wrapGeometry(parts.win, 'aEmis', b.winEmis);
      b.win = make(b.winGeo, this.winMat, 'win', false);
    }
    if (parts.sails && b.sailHub) {
      b.sails = make(parts.sails, materialFor(b.name, 'lit'), 'lit', true);
      b.sails.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    const decal = contactShadow(b.name);
    if (decal) {
      b.decalLift = decal.mat.userData.liftY as number;
      b.decal = make(decal.geo, decal.mat, null, false, false);
      b.decal.renderOrder = 1;
    }
    b.dirty = true;
    b.emisDirty = true;
  }

  dispose(): void {
    for (const inst of this.byKey.values()) {
      if (inst.beam) {
        this.group.remove(inst.beam.group);
        for (const g of inst.beam.geoms) g.dispose();
        for (const m of inst.beam.mats) m.dispose();
      }
    }
    this.byKey.clear();
    for (const b of this.buckets.values()) this.disposeBucketMeshes(b);
    this.buckets.clear();
    if (this.puffMesh) {
      this.group.remove(this.puffMesh);
      this.puffMesh.dispose();
      this.puffMesh = null;
    }
    if (this.puffGeo) {
      disposeWrappedGeometry(this.puffGeo, 'aWear');
      this.puffGeo = null;
      this.puffWear = null;
    }
    this.winMat.dispose();
    this.puffMat.dispose();
    (this.scratchFront.material as THREE.Material).dispose();
    (this.scratchDouble.material as THREE.Material).dispose();
  }
}

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}
