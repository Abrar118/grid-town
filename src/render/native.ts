import * as THREE from 'three';
import type { Look } from './daynight';
import { GROUND, U, type GtMatMeta } from './materials';
import type { SkyLight } from './sky';
import { SURF, type SurfaceKind } from './surface';
import { FIELD_EXTENT } from './water';

/** Desktop-only bridge to the native ray-traced renderer (src-tauri/src/rt, docs/native-rt.md). */
type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
const invoke = (window as unknown as { __TAURI_INTERNALS__?: { invoke: Invoke } }).__TAURI_INTERNALS__?.invoke;
const KEY = 'grid-town:renderer';

export interface NativeProbe {
  supported: boolean;
  adapter: string;
  backend: string;
  /** The upscaling technique ("MetalFX"), or "" when there is none. */
  upscaler: string;
}

/** Resolves to the GPU probe inside the Tauri app; null in the browser or on failure. */
export async function probeNative(): Promise<NativeProbe | null> {
  if (!invoke) return null;
  try {
    return (await invoke('rt_probe')) as NativeProbe;
  } catch {
    return null;
  }
}

export const savedNative = (): boolean => localStorage.getItem(KEY) === 'rt';

/** Switches the native layer on/off. The WebGL canvas is hidden and the page made transparent while on. */
export async function setNative(on: boolean): Promise<boolean> {
  if (!invoke) return false;
  try {
    await invoke('rt_enable', { on });
  } catch (e) {
    console.warn('native renderer:', e);
    on = false;
  }
  document.documentElement.classList.toggle('gt-native', on);
  localStorage.setItem(KEY, on ? 'rt' : 'webgl');
  return on;
}

/** Per-instance float layout: mat4 (16), tint rgba (4), emis rgb + snow (4), meta (geo, tex, surf, flags) (4). */
export const INST_F32 = 28;
export const INST_BYTES = INST_F32 * 4;
/** Frame header: 16 B meta + 16 B clear + 640 B uniform block `U` (40 vec4s). */
export const FRAME_HEAD_BYTES = 16 + 16 + 40 * 16;
export const UNIFORM_F32 = 40 * 4;
export const MAGIC_FULL = 0x52540000;
export const MAGIC_DELTA = 0x52540001;
export const MAX_LIGHTS = 128;

export const PASS_OPAQUE = 0;
export const PASS_WATER = 1;
export const PASS_TRANSLUCENT = 2;
export const PASS_ADDITIVE = 3;

export const FLAG_TLAS_SHADOW = 4;
export const FLAG_TLAS_REFLECT = 8;
export const FLAG_USE_VCOL = 16;
export const FLAG_GROUND = 32;
export const FLAG_NORMAL_MAP = 64;
export const FLAG_POND = 128;
export const FLAG_VALPHA = 256;
/** `rt_tex` flag: a second RGBA8 image, the normal map, follows the colour one. */
export const TEX_HAS_NORMAL = 8;

const SURF_ID: Record<SurfaceKind, number> = {
  none: 0,
  ground: 1,
  rock: 2,
  building: 3,
  foliage: 4,
};
export const SURF_WATER = 5;
export const SURF_UNLIT = 6;
export const SURF_UNLIT_RAW = 7;

const WATER = new THREE.Color(0x3f708a);
const SHALLOW = new THREE.Color(0x66aab0);
const FOAM = new THREE.Color(0xf2f4f2);
const WHITE = new THREE.Color(1, 1, 1);

const hasVertexAlpha = (geo: THREE.BufferGeometry): boolean => geo.getAttribute('color')?.itemSize === 4 && !geo.getAttribute('uv');

/** Replaces a level, up-facing sea plane with a 2-triangle quad from its bounding box. */
export function waterQuad(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const y = (min.y + max.y) * 0.5;
  const q = new THREE.BufferGeometry();
  q.setAttribute('position', new THREE.Float32BufferAttribute([
    min.x, y, min.z, min.x, y, max.z, max.x, y, max.z, max.x, y, min.z,
  ], 3));
  q.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1, 1, 0], 2));
  q.setIndex([0, 1, 2, 0, 2, 3]);
  return q;
}

/** Packs a BufferGeometry into the `rt_geom` binary format: [id, verts, indices], pos, nrm, col, uv, indices. */
export function packGeometry(id: number, geo: THREE.BufferGeometry): ArrayBuffer {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const col = geo.getAttribute('color');
  const uv = geo.getAttribute('uv');
  const n = pos.count;
  const idx = geo.index;
  const ni = idx ? idx.count : n;
  const vertexAlpha = hasVertexAlpha(geo);
  const buf = new ArrayBuffer(12 + n * 44 + ni * 4);
  new Uint32Array(buf, 0, 3).set([id, n, ni]);
  const f = new Float32Array(buf, 12, n * 11);
  for (let i = 0; i < n; i++) {
    const o3 = i * 3;
    f[o3] = pos.getX(i);
    f[o3 + 1] = pos.getY(i);
    f[o3 + 2] = pos.getZ(i);
    const no = (n + i) * 3;
    f[no] = nrm ? nrm.getX(i) : 0;
    f[no + 1] = nrm ? nrm.getY(i) : 1;
    f[no + 2] = nrm ? nrm.getZ(i) : 0;
    const co = (2 * n + i) * 3;
    f[co] = col ? col.getX(i) : 1;
    f[co + 1] = col ? col.getY(i) : 1;
    f[co + 2] = col ? col.getZ(i) : 1;
    const uo = n * 9 + i * 2;
    // without a UV set, uv.x carries the vertex alpha
    f[uo] = vertexAlpha ? col.getW(i) : uv ? uv.getX(i) : 0;
    f[uo + 1] = uv ? uv.getY(i) : 0;
  }
  const ix = new Uint32Array(buf, 12 + n * 44, ni);
  for (let i = 0; i < ni; i++) ix[i] = idx ? idx.getX(i) : i;
  return buf;
}

let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;

function readTexPixels(tex: THREE.Texture): { width: number; height: number; rgba: Uint8Array } | null {
  const img = tex.image as
    | { data?: Uint8Array | Uint8ClampedArray; width?: number; height?: number }
    | HTMLCanvasElement
    | HTMLImageElement
    | ImageBitmap
    | undefined;
  if (!img) return null;
  const w = Number(img.width ?? 0);
  const h = Number(img.height ?? 0);
  if (w < 1 || h < 1) return null;

  const raw = (img as { data?: Uint8Array | Uint8ClampedArray }).data;
  if (raw) {
    const out = new Uint8Array(w * h * 4);
    const isRed = tex.format === THREE.RedFormat;
    const flip = tex.flipY;
    for (let y = 0; y < h; y++) {
      const sy = flip ? h - 1 - y : y;
      for (let x = 0; x < w; x++) {
        const dst = (y * w + x) * 4;
        if (isRed) {
          const v = raw[sy * w + x] ?? 0;
          out[dst] = v;
          out[dst + 1] = v;
          out[dst + 2] = v;
          out[dst + 3] = 255;
        } else {
          const src = (sy * w + x) * 4;
          out[dst] = raw[src] ?? 255;
          out[dst + 1] = raw[src + 1] ?? 255;
          out[dst + 2] = raw[src + 2] ?? 255;
          out[dst + 3] = raw[src + 3] ?? 255;
        }
      }
    }
    return { width: w, height: h, rgba: out };
  }

  if (typeof document === 'undefined') return null;
  if (!scratchCanvas) {
    scratchCanvas = document.createElement('canvas');
    scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!scratchCtx) return null;
  scratchCanvas.width = w;
  scratchCanvas.height = h;
  scratchCtx.save();
  scratchCtx.clearRect(0, 0, w, h);
  if (tex.flipY) {
    scratchCtx.translate(0, h);
    scratchCtx.scale(1, -1);
  }
  scratchCtx.drawImage(img as CanvasImageSource, 0, 0, w, h);
  scratchCtx.restore();
  const data = scratchCtx.getImageData(0, 0, w, h).data;
  return { width: w, height: h, rgba: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
}

export interface PackedNormal {
  map: THREE.Texture;
  flipGreen: boolean;
}

/**
 * Packs a 2D map and/or alphaMap into `rt_tex` binary format: [id, w, h, flags] + RGBA8 pixels.
 * When only `alphaMap` is provided (e.g. footpaths), RGB stays white (255) and A reads alphaMap.g.
 */
export function packTexture(id: number, map: THREE.Texture | null, alphaMap: THREE.Texture | null, normal: PackedNormal | null = null): ArrayBuffer | null {
  const srcTex = map ?? alphaMap;
  if (!srcTex) return null;
  const base = map ? readTexPixels(map) : null;
  const alpha = alphaMap ? readTexPixels(alphaMap) : null;
  const w = base?.width ?? alpha?.width ?? 0;
  const h = base?.height ?? alpha?.height ?? 0;
  if (w < 1 || h < 1) return null;

  const bump = normal ? readTexPixels(normal.map) : null;
  const hasNormal = bump !== null && bump.width === w && bump.height === h;
  const buf = new ArrayBuffer(16 + w * h * 4 * (hasNormal ? 2 : 1));
  const repeatS = srcTex.wrapS === THREE.RepeatWrapping ? 1 : 0;
  const repeatT = srcTex.wrapT === THREE.RepeatWrapping ? 2 : 0;
  const srgb = map && map.colorSpace === THREE.SRGBColorSpace ? 4 : 0;
  new Uint32Array(buf, 0, 4).set([id, w, h, repeatS | repeatT | srgb | (hasNormal ? TEX_HAS_NORMAL : 0)]);
  const out = new Uint8Array(buf, 16, w * h * 4);
  if (hasNormal) {
    const n = new Uint8Array(buf, 16 + w * h * 4);
    n.set(bump.rgba);
    // normalScale.y = -1 is baked into the pixels
    if (normal!.flipGreen) for (let o = 1; o < n.length; o += 4) n[o] = 255 - n[o];
  }

  if (base && !alpha) {
    out.set(base.rgba);
  } else if (!base && alpha) {
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      out[o] = 255;
      out[o + 1] = 255;
      out[o + 2] = 255;
      out[o + 3] = alpha.rgba[o + 1];
    }
  } else if (base && alpha) {
    for (let y = 0; y < h; y++) {
      const ay = Math.min(alpha.height - 1, Math.floor((y * alpha.height) / h));
      for (let x = 0; x < w; x++) {
        const ax = Math.min(alpha.width - 1, Math.floor((x * alpha.width) / w));
        const o = (y * w + x) * 4;
        const ao = (ay * alpha.width + ax) * 4;
        out[o] = base.rgba[o];
        out[o + 1] = base.rgba[o + 1];
        out[o + 2] = base.rgba[o + 2];
        out[o + 3] = Math.round((base.rgba[o + 3] * alpha.rgba[ao + 1]) / 255);
      }
    }
  }
  return buf;
}

/**
 * Extracts up to 4 exterior point-light emitters [x, y, z, weight, ...] from a building's `win` or `glow` geometry.
 * Nudges each cluster outward along its averaged normal so shadow rays never self-occlude inside solid walls.
 */
export function extractEmitters(geo: THREE.BufferGeometry): Float32Array {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  if (!pos || pos.count === 0) return new Float32Array(0);
  const idx = geo.index;
  const triCount = Math.floor((idx ? idx.count : pos.count) / 3);
  if (triCount <= 0) return new Float32Array(0);

  // Cluster by XZ quadrant so front/back/left/right facades get distinct exterior emitters.
  const sx = [0, 0, 0, 0];
  const sy = [0, 0, 0, 0];
  const sz = [0, 0, 0, 0];
  const nx = [0, 0, 0, 0];
  const ny = [0, 0, 0, 0];
  const nz = [0, 0, 0, 0];
  const wt = [0, 0, 0, 0];
  let totalW = 0;

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const cx = (pos.getX(i0) + pos.getX(i1) + pos.getX(i2)) / 3;
    const cy = (pos.getY(i0) + pos.getY(i1) + pos.getY(i2)) / 3;
    const cz = (pos.getZ(i0) + pos.getZ(i1) + pos.getZ(i2)) / 3;
    const q = (cx >= 0 ? 1 : 0) + (cz >= 0 ? 2 : 0);
    const e1x = pos.getX(i1) - pos.getX(i0);
    const e1y = pos.getY(i1) - pos.getY(i0);
    const e1z = pos.getZ(i1) - pos.getZ(i0);
    const e2x = pos.getX(i2) - pos.getX(i0);
    const e2y = pos.getY(i2) - pos.getY(i0);
    const e2z = pos.getZ(i2) - pos.getZ(i0);
    const fx = e1y * e2z - e1z * e2y;
    const fy = e1z * e2x - e1x * e2z;
    const fz = e1x * e2y - e1y * e2x;
    const area = Math.max(1e-5, Math.hypot(fx, fy, fz) * 0.5);

    sx[q] += cx * area;
    sy[q] += cy * area;
    sz[q] += cz * area;
    if (nrm) {
      nx[q] += (nrm.getX(i0) + nrm.getX(i1) + nrm.getX(i2)) * (area / 3);
      ny[q] += (nrm.getY(i0) + nrm.getY(i1) + nrm.getY(i2)) * (area / 3);
      nz[q] += (nrm.getZ(i0) + nrm.getZ(i1) + nrm.getZ(i2)) * (area / 3);
    } else {
      nx[q] += fx * 0.5;
      ny[q] += fy * 0.5;
      nz[q] += fz * 0.5;
    }
    wt[q] += area;
    totalW += area;
  }

  const out: number[] = [];
  for (let q = 0; q < 4; q++) {
    if (wt[q] <= 0) continue;
    const cx = sx[q] / wt[q];
    const cy = sy[q] / wt[q];
    const cz = sz[q] / wt[q];
    let dx = nx[q];
    let dy = ny[q];
    let dz = nz[q];
    let len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) {
      dx = cx;
      dy = 0.25;
      dz = cz;
      len = Math.hypot(dx, dy, dz) || 1;
    }
    const push = 0.09;
    const share = Math.min(1, Math.max(0.38, (wt[q] / totalW) * 2.2));
    out.push(cx + (dx / len) * push, cy + (dy / len) * push * 0.4 + 0.03, cz + (dz / len) * push, share);
  }
  return new Float32Array(out);
}

/** Tracks the previously sent flat instance array and encodes full or slot-delta frames. */
export class FrameDelta {
  private prev: Uint32Array | null = null;
  private patchSlots: number[] = [];

  reset(): void {
    this.prev = null;
  }

  encode(
    clearRgb: readonly [number, number, number],
    uniforms: Float32Array,
    lights: Float32Array,
    lightCount: number,
    instances: Float32Array,
  ): ArrayBuffer {
    const total = Math.floor(instances.length / INST_F32);
    const curU32 = new Uint32Array(instances.buffer, instances.byteOffset, total * INST_F32);
    const lightBytes = lightCount * 32;
    const instOffset = FRAME_HEAD_BYTES + lightBytes;

    let useDelta = false;
    const patches = this.patchSlots;
    patches.length = 0;

    if (this.prev && this.prev.length === curU32.length) {
      const prev = this.prev;
      for (let slot = 0; slot < total; slot++) {
        const base = slot * INST_F32;
        let diff = false;
        for (let k = 0; k < INST_F32; k++) {
          if (curU32[base + k] !== prev[base + k]) {
            diff = true;
            break;
          }
        }
        if (diff) patches.push(slot);
      }
      // Use delta whenever it saves meaningful bandwidth (or 0 patches so Rust skips TLAS rebuild).
      if (patches.length === 0 || patches.length * (INST_BYTES + 4) < total * (INST_BYTES - 16)) {
        useDelta = true;
      }
    }

    const payloadBytes = useDelta ? patches.length * (INST_BYTES + 4) : total * INST_BYTES;
    const buf = new ArrayBuffer(instOffset + payloadBytes);
    const headU32 = new Uint32Array(buf, 0, 4);
    headU32[0] = useDelta ? MAGIC_DELTA : MAGIC_FULL;
    headU32[1] = total;
    headU32[2] = useDelta ? patches.length : total;
    headU32[3] = lightCount;

    new Float32Array(buf, 16, 4).set([clearRgb[0], clearRgb[1], clearRgb[2], 1.0]);
    new Float32Array(buf, 32, UNIFORM_F32).set(uniforms);
    if (lightCount > 0) {
      new Float32Array(buf, FRAME_HEAD_BYTES, lightCount * 8).set(lights.subarray(0, lightCount * 8));
    }

    if (useDelta) {
      const dv = new DataView(buf);
      const dstU32 = new Uint32Array(buf);
      const prev = this.prev!;
      let byteAt = instOffset;
      for (let p = 0; p < patches.length; p++) {
        const slot = patches[p];
        dv.setUint32(byteAt, slot, true);
        byteAt += 4;
        const srcBase = slot * INST_F32;
        const dstWord = byteAt >>> 2;
        for (let k = 0; k < INST_F32; k++) {
          const w = curU32[srcBase + k];
          dstU32[dstWord + k] = w;
          prev[srcBase + k] = w;
        }
        byteAt += INST_BYTES;
      }
    } else {
      new Uint32Array(buf, instOffset, curU32.length).set(curU32);
      if (!this.prev || this.prev.length !== curU32.length) {
        this.prev = new Uint32Array(curU32);
      } else {
        this.prev.set(curU32);
      }
    }
    return buf;
  }
}

interface LightRec {
  x: number;
  y: number;
  z: number;
  radius: number;
  r: number;
  g: number;
  b: number;
  score: number;
}

/** Streams the Three.js scene to Rust: geometries & textures once, then uniforms, lights, and instance deltas per frame. */
export class NativeScene {
  private ids = new Map<THREE.BufferGeometry, number>();
  private nextGeo = 1;
  private texIds = new Map<string, number>();
  private nextTex = 1;
  private texDisposed = new WeakSet<THREE.Texture>();
  private emitters = new WeakMap<THREE.BufferGeometry, Float32Array>();
  private delta = new FrameDelta();
  private uploads: Promise<unknown>[] = [];
  private busy = false;
  private starQuad: THREE.PlaneGeometry | null = null;
  private starTex: THREE.DataTexture | null = null;
  /** localStorage 'grid-town:rt-timing': log JS pack cost, rt_frame round trip and frame interval every 60 frames. */
  private timing = typeof localStorage !== 'undefined' && localStorage.getItem('grid-town:rt-timing') !== null;
  private timingAsked = false;
  private tm = { n: 0, pack: 0, rtt: 0, interval: 0, skipped: 0, last: 0 };

  private m = new THREE.Matrix4();
  private c = new THREE.Color();
  private k = new THREE.Color();
  private e = new THREE.Color();
  private vp = new THREE.Matrix4();
  private invVp = new THREE.Matrix4();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  private uniforms = new Float32Array(UNIFORM_F32);
  private lightsBuf = new Float32Array(MAX_LIGHTS * 8);
  private instBuf = new Float32Array(1024 * INST_F32);

  frame(
    scene: THREE.Scene,
    camera: THREE.Camera,
    sun: THREE.DirectionalLight,
    hemi: THREE.HemisphereLight,
    exposure: number,
    look?: Look,
    postFx = true,
    time = 0,
    renderScale = Infinity,
    grade = false,
    upscale = 1,
  ): void {
    if (!invoke) return;
    if (this.busy) {
      this.tm.skipped++;
      return;
    }
    if (!this.timingAsked) {
      // The GRIDTOWN_RT_TIMING env var also turns JS timing on (no devtools needed: it logs through Rust).
      this.timingAsked = true;
      void invoke('rt_timing').then((on) => (this.timing ||= on === true));
    }
    const t0 = this.timing ? performance.now() : 0;
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    camera.getWorldPosition(this.camPos);

    const runs = new Map<string, { pass: number; geo: number; tex: number; data: number[] }>();
    const lights: LightRec[] = [];

    let seaMat: THREE.ShaderMaterial | null = null;
    const night = look ? look.night : U.night.value;
    const twilight = look ? look.twilight : 0;

    scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if ((o as THREE.Points).isPoints && o.userData.rtStars) {
        this.stars(o as THREE.Points, camera as THREE.PerspectiveCamera, runs);
        return;
      }
      if (!mesh.isMesh) return;
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial &
        THREE.MeshBasicMaterial &
        THREE.ShaderMaterial;
      if (!mat || !mat.visible) return;
      const additive = mat.blending === THREE.AdditiveBlending;
      if (!additive && mat.blending !== THREE.NormalBlending) return;
      if (mat.transparent && !mat.isShaderMaterial && mat.opacity < 0.02) return;

      const isWater = Boolean(mat.isShaderMaterial && mat.uniforms?.uLand);
      if (mat.isShaderMaterial && !isWater) return;
      if (isWater) seaMat = mat;

      const inst = mesh as THREE.InstancedMesh;
      if (inst.isInstancedMesh && inst.count <= 0) return;

      const geoId = this.geometry(mesh.geometry, isWater);
      let texId = 0;
      let normalFlag = 0;
      const ground = GROUND.color.value ? (mat.userData?.gtGround as { layer?: number } | undefined) : undefined;
      if (isWater) {
        const landTex = mat.uniforms.uLand.value as THREE.Texture | null;
        if (landTex) texId = this.texture(landTex, null);
      } else if (ground) {
        if (ground.layer !== undefined) texId = this.groundTexture(ground.layer);
      } else if (mat.map || mat.alphaMap) {
        const normal = mat.normalMap ? { map: mat.normalMap, flipGreen: mat.normalScale.y < 0 } : null;
        texId = this.texture(mat.map ?? null, mat.alphaMap ?? null, normal);
        if (normal) normalFlag = FLAG_NORMAL_MAP;
      }

      const isBasic = Boolean(mat.isMeshBasicMaterial);
      const gt = mat.userData?.gt as GtMatMeta | undefined;
      const surfKind = isWater
        ? SURF_WATER
        : isBasic
          ? mat.toneMapped === false
            ? SURF_UNLIT_RAW
            : SURF_UNLIT
          : gt
            ? SURF_ID[gt.detail]
            : 0;

      const baseAlpha = isWater ? 1 : mat.transparent ? mat.opacity : 1;
      const pass = isWater
        ? PASS_WATER
        : additive
          ? PASS_ADDITIVE
          : baseAlpha < 0.999 || Boolean(mat.alphaMap) || (mat.transparent && hasVertexAlpha(mesh.geometry))
            ? PASS_TRANSLUCENT
            : PASS_OPAQUE;

      const bucket = mesh.userData.bucket as string | undefined;
      const isWin = bucket === 'win';
      const isGlow = bucket === 'glow';
      const castsShadow =
        pass === PASS_OPAQUE && !isWin && !isGlow && (mesh.castShadow || Boolean(mesh.userData.rtShadow));
      const tlasFlag =
        pass !== PASS_OPAQUE
          ? 0
          : castsShadow
            ? FLAG_TLAS_SHADOW
            : !isBasic || isGlow
              ? FLAG_TLAS_REFLECT
              : 0;
      const vcolFlag = mat.vertexColors ? FLAG_USE_VCOL : 0;
      const flags =
        pass |
        tlasFlag |
        vcolFlag |
        normalFlag |
        (ground ? FLAG_GROUND : 0) |
        (mat.userData?.gtPond ? FLAG_POND : 0) |
        (hasVertexAlpha(mesh.geometry) ? FLAG_VALPHA : 0);

      const tint = mat.color ?? (isWater ? WATER : WHITE);
      if (!isBasic && mat.emissive) this.e.copy(mat.emissive).multiplyScalar(mat.emissiveIntensity ?? 1);
      else this.e.setRGB(0, 0, 0);
      const snowWeight = gt ? gt.snow : 0;
      const applyFoliage = Boolean(gt?.foliage);

      const runFor = (tex: number) => {
        const key = `${pass}:${geoId}:${tex}`;
        let run = runs.get(key);
        if (!run) runs.set(key, (run = { pass, geo: geoId, tex, data: [] }));
        return run;
      };

      const ptMeta = mesh.userData.pointLight as { kind: 'lantern' | 'fire'; stride?: number } | undefined;

      if (inst.isInstancedMesh) {
        const wearAttr = inst.geometry.getAttribute('aWear') as THREE.InstancedBufferAttribute | undefined;
        const emisAttr = inst.geometry.getAttribute('aEmis') as THREE.InstancedBufferAttribute | undefined;
        const stride = ptMeta?.stride ?? 1;
        for (let i = 0; i < inst.count; i++) {
          inst.getMatrixAt(i, this.m);
          // Skip hidden instances (walkers, flowers, lanterns, coins scaled to 0.0001).
          const me = this.m.elements;
          const sx2 = me[0] * me[0] + me[1] * me[1] + me[2] * me[2];
          if (sx2 < 1e-6) continue;
          let alpha = baseAlpha;
          if (wearAttr) {
            alpha *= wearAttr.getX(i);
            if (alpha < 0.02) continue;
          }
          let emisScale = mat.emissiveIntensity ?? 1;
          if (emisAttr) {
            emisScale *= emisAttr.getX(i);
            if (!isBasic && mat.emissive) this.e.copy(mat.emissive).multiplyScalar(emisScale);
          }
          this.m.premultiply(inst.matrixWorld);
          this.c.copy(tint);
          if (inst.instanceColor) {
            inst.getColorAt(i, this.k);
            this.c.multiply(this.k);
          }
          if (applyFoliage) this.c.multiply(U.foliage.value);
          const layerAttr = ground && ground.layer === undefined ? inst.geometry.getAttribute('aLayer') : undefined;
          const tex = layerAttr ? this.groundTexture(layerAttr.getX(i)) : texId;
          this.pushInst(runFor(tex).data, alpha, snowWeight, geoId, tex, surfKind, flags);

          if (isWin && emisScale > 0.08) {
            const em = this.getEmitters(inst.geometry);
            for (let j = 0; j < em.length; j += 4) {
              this.a.set(em[j], em[j + 1], em[j + 2]).applyMatrix4(this.m);
              const w = em[j + 3] * 0.42;
              this.pushLight(lights, this.a.x, this.a.y, this.a.z, 2.55, this.e.r * w, this.e.g * w, this.e.b * w);
            }
          } else if (isGlow) {
            const em = this.getEmitters(inst.geometry);
            const k = (0.3 + 0.85 * night) * 0.48;
            const own = mat.vertexColors ? inst.geometry.getAttribute('color') : undefined;
            const hue = own ? this.k.fromBufferAttribute(own, 0).multiply(tint) : tint;
            for (let j = 0; j < em.length; j += 4) {
              this.a.set(em[j], em[j + 1], em[j + 2]).applyMatrix4(this.m);
              const w = em[j + 3] * k;
              this.pushLight(lights, this.a.x, this.a.y, this.a.z, 3.4, hue.r * w, hue.g * w, hue.b * w);
            }
          }

          if (ptMeta) {
            const we = this.m.elements;
            const px = we[12];
            const py = we[13];
            const pz = we[14];
            if (ptMeta.kind === 'lantern' && night > 0.2) {
              const sc = Math.sqrt(we[0] * we[0] + we[1] * we[1] + we[2] * we[2]);
              if (sc >= 0.004) {
                const k = Math.min(1, sc / 0.14) * 0.42;
                this.pushLight(lights, px, py + 0.05, pz, 1.75, 1.45 * k, 0.96 * k, 0.4 * k);
              }
            } else if (ptMeta.kind === 'fire' && i % stride === 0) {
              const sc = Math.sqrt(we[0] * we[0] + we[1] * we[1] + we[2] * we[2]);
              if (sc >= 0.05) {
                const k = Math.min(1.3, sc) * 0.55;
                this.pushLight(lights, px, py + 0.36, pz, 3.0, 1.7 * k, 0.72 * k, 0.18 * k);
              }
            }
          }
        }
      } else {
        this.m.copy(mesh.matrixWorld);
        this.c.copy(tint);
        if (applyFoliage) this.c.multiply(U.foliage.value);
        this.pushInst(runFor(texId).data, baseAlpha, snowWeight, geoId, texId, surfKind, flags);

        // Extract exterior window / plaza lantern / lighthouse glow point lights.
        if (isWin && (mat.emissiveIntensity ?? 0) > 0.08) {
          const em = this.getEmitters(mesh.geometry);
          for (let j = 0; j < em.length; j += 4) {
            this.a.set(em[j], em[j + 1], em[j + 2]).applyMatrix4(mesh.matrixWorld);
            const w = em[j + 3] * 0.42;
            this.pushLight(lights, this.a.x, this.a.y, this.a.z, 2.55, this.e.r * w, this.e.g * w, this.e.b * w);
          }
        } else if (isGlow) {
          const em = this.getEmitters(mesh.geometry);
          const k = (0.3 + 0.85 * night) * 0.48;
          // coloured glow parts (teal light lines) light the scene in their own colour
          const own = mat.vertexColors ? mesh.geometry.getAttribute('color') : undefined;
          const hue = own ? this.k.fromBufferAttribute(own, 0).multiply(tint) : tint;
          for (let j = 0; j < em.length; j += 4) {
            this.a.set(em[j], em[j + 1], em[j + 2]).applyMatrix4(mesh.matrixWorld);
            const w = em[j + 3] * k;
            this.pushLight(lights, this.a.x, this.a.y, this.a.z, 3.4, hue.r * w, hue.g * w, hue.b * w);
          }
        }
      }
    });

    // Sort runs deterministically: pass order (Opaque -> Water -> Translucent -> Additive), then geo, then tex.
    const sorted = [...runs.values()].sort((x, y) => x.pass - y.pass || x.geo - y.geo || x.tex - y.tex);
    let totalFloats = 0;
    for (const r of sorted) totalFloats += r.data.length;
    if (totalFloats > this.instBuf.length) {
      let cap = this.instBuf.length;
      while (cap < totalFloats) cap *= 2;
      this.instBuf = new Float32Array(cap);
    }
    let at = 0;
    for (const r of sorted) {
      this.instBuf.set(r.data, at);
      at += r.data.length;
    }

    // Select up to MAX_LIGHTS brightest / closest point lights.
    let lightCount = lights.length;
    if (lightCount > MAX_LIGHTS) {
      lights.sort((x, y) => y.score - x.score);
      lightCount = MAX_LIGHTS;
    }
    for (let i = 0; i < lightCount; i++) {
      const l = lights[i];
      const o = i * 8;
      this.lightsBuf[o] = l.x;
      this.lightsBuf[o + 1] = l.y;
      this.lightsBuf[o + 2] = l.z;
      this.lightsBuf[o + 3] = l.radius;
      this.lightsBuf[o + 4] = l.r;
      this.lightsBuf[o + 5] = l.g;
      this.lightsBuf[o + 6] = l.b;
      this.lightsBuf[o + 7] = 0;
    }

    // Pack uniform block `U` (40 vec4s = 160 floats).
    const u = this.uniforms;
    u.fill(0);
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.invVp.copy(this.vp).invert();
    u.set(this.vp.elements, 0);
    u.set(this.invVp.elements, 16);
    // [32..48) prev_vp filled by Rust

    sun.getWorldPosition(this.a);
    sun.target.getWorldPosition(this.b);
    this.a.sub(this.b).normalize();
    u[48] = this.a.x;
    u[49] = this.a.y;
    u[50] = this.a.z;
    u[51] = 0; // debug flag filled by Rust

    const seaTime = (seaMat as THREE.ShaderMaterial | null)?.uniforms?.uTime?.value;
    const tSec = typeof seaTime === 'number' ? seaTime : time;
    u[52] = this.camPos.x;
    u[53] = this.camPos.y;
    u[54] = this.camPos.z;
    u[55] = tSec;
    // [56..60) prev_cam filled by Rust

    this.c.copy(sun.color).multiplyScalar(sun.intensity);
    u[60] = this.c.r;
    u[61] = this.c.g;
    u[62] = this.c.b;
    u[63] = 0.032 + 0.035 * night; // sun/moon cone spread

    // The sky image lights the WebGL materials too (scene.environment): its irradiance is PI x mean radiance.
    const amb = scene.userData.skyLight as SkyLight | null | undefined;
    const ambK = amb ? Math.PI * scene.environmentIntensity : 0;
    this.c.copy(hemi.color).multiplyScalar(hemi.intensity);
    if (amb) this.c.add(this.k.copy(amb.up).multiplyScalar(ambK));
    u[64] = this.c.r;
    u[65] = this.c.g;
    u[66] = this.c.b;
    u[67] = U.snow.value;

    this.c.copy(hemi.groundColor).multiplyScalar(hemi.intensity);
    if (amb) this.c.add(this.k.copy(amb.down).multiplyScalar(ambK));
    u[68] = this.c.r;
    u[69] = this.c.g;
    u[70] = this.c.b;
    u[71] = SURF.detail.value;

    const bg = scene.background instanceof THREE.Color ? scene.background : WATER;
    const fogCol = scene.fog instanceof THREE.Fog ? scene.fog.color : bg;
    u[72] = fogCol.r;
    u[73] = fogCol.g;
    u[74] = fogCol.b;
    u[75] = exposure;

    // Post-FX settings matching src/render/postfx.ts
    u[76] = postFx ? 0.06 + 0.11 * night + 0.04 * twilight : 0;
    u[77] = postFx ? 0.19 : 0;
    u[78] = postFx ? (grade ? 1.15 : 1.05) : 1.0; // post.wgsl reads the grade from this
    u[79] = lightCount;

    u[80] = postFx ? 1 + 0.02 * twilight - 0.02 * night : 1;
    u[81] = 1;
    u[82] = postFx ? 1 - 0.02 * twilight + 0.03 * night : 1;
    u[83] = 0; // frame_idx filled by Rust

    const su = (seaMat as THREE.ShaderMaterial | null)?.uniforms;
    const deep = (su?.uDeep?.value as THREE.Color | undefined) ?? look?.seaDeep ?? WATER;
    const shallow = (su?.uShallow?.value as THREE.Color | undefined) ?? look?.seaShallow ?? SHALLOW;
    const foam = (su?.uFoam?.value as THREE.Color | undefined) ?? look?.foam ?? FOAM;
    const rich = typeof su?.uRich?.value === 'number' ? su.uRich.value : 1;
    const extent = typeof su?.uExtent?.value === 'number' ? su.uExtent.value : FIELD_EXTENT;
    const maxD = typeof su?.uMaxD?.value === 'number' ? su.uMaxD.value : 6;
    const fogNear = scene.fog instanceof THREE.Fog ? scene.fog.near : 45;
    const fogFar = scene.fog instanceof THREE.Fog ? scene.fog.far : 125;

    u[84] = deep.r;
    u[85] = deep.g;
    u[86] = deep.b;
    u[87] = night;

    u[88] = shallow.r;
    u[89] = shallow.g;
    u[90] = shallow.b;
    u[91] = rich;

    u[92] = foam.r;
    u[93] = foam.g;
    u[94] = foam.b;
    u[95] = extent;

    // [96..100) screen filled by Rust
    u[100] = maxD;
    u[101] = fogNear;
    u[102] = fogFar;
    // Internal render size / surface size: the Resolution setting capped by the device pixel ratio, as for WebGL.
    const dpr = window.devicePixelRatio || 1;
    u[103] = Math.min(dpr, renderScale) / dpr;

    const ripples = su?.uRipples?.value as THREE.Vector3[] | undefined;
    for (let i = 0; i < 12; i++) {
      const rp = ripples?.[i];
      const o = 104 + i * 4;
      u[o] = rp ? rp.x : 0;
      u[o + 1] = rp ? rp.y : 0;
      u[o + 2] = rp ? rp.z : -100;
      u[o + 3] = 0;
    }
    // Plain fog colour (Rust pre-inverts the one above) for the sea's sky reflection, and cloud shadow strength.
    u.set([fogCol.r, fogCol.g, fogCol.b, U.clouds.value], 152);
    // Render size / output size (the Upscaling setting). [156..158) jitter filled by Rust.
    u[158] = upscale;

    const packet = this.delta.encode(
      [bg.r, bg.g, bg.b],
      u,
      this.lightsBuf,
      lightCount,
      this.instBuf.subarray(0, totalFloats),
    );

    this.busy = true;
    const pending = this.uploads;
    this.uploads = [];
    const t1 = this.timing ? performance.now() : 0;
    void Promise.all(pending)
      .then(() => invoke('rt_frame', packet as unknown as Record<string, unknown>))
      .then(() => this.timing && this.logTiming(t0, t1))
      .catch((e) => {
        this.delta.reset();
        console.warn('rt_frame', e);
      })
      .finally(() => (this.busy = false));
  }

  /** Night stars (THREE.Points in WebGL) as additive camera-facing quads with ambient.ts's falloff and twinkle. */
  private stars(
    p: THREE.Points,
    camera: THREE.PerspectiveCamera,
    runs: Map<string, { pass: number; geo: number; tex: number; data: number[] }>,
  ): void {
    const uni = (p.material as THREE.ShaderMaterial).uniforms;
    const amount = uni.uAmount.value as number;
    const time = uni.uTime.value as number;
    if (!this.starQuad) {
      this.starQuad = new THREE.PlaneGeometry(1, 1);
      const n = 32;
      const px = new Uint8Array(n * n * 4).fill(255);
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const d = Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5);
          const k = Math.min(1, Math.max(0, 1 - d / 0.5));
          px[(y * n + x) * 4 + 3] = Math.round(255 * Math.pow(k * k * (3 - 2 * k), 1.6) * (d < 0.5 ? 1 : 0));
        }
      }
      this.starTex = new THREE.DataTexture(px, n, n, THREE.RGBAFormat);
    }
    const geo = this.geometry(this.starQuad);
    const tex = this.texture(this.starTex!, null);
    const key = `${PASS_ADDITIVE}:${geo}:${tex}`;
    let run = runs.get(key);
    if (!run) runs.set(key, (run = { pass: PASS_ADDITIVE, geo, tex, data: [] }));
    const pos = p.geometry.getAttribute('position');
    const seed = p.geometry.getAttribute('aSeed');
    const col = p.geometry.getAttribute('aColor');
    // Point sprites are sized in CSS pixels: world size = px * (world units per pixel at that distance).
    const perPx = 2 / (camera.projectionMatrix.elements[5] * window.innerHeight);
    const ce = camera.matrixWorld.elements;
    this.e.setRGB(0, 0, 0);
    for (let i = 0; i < pos.count; i++) {
      const sd = seed.getX(i);
      const a = (0.55 + 0.45 * Math.sin(time * (1.3 + sd * 2.4) + sd * 62.83)) * amount;
      if (a < 0.01) continue;
      this.a.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(p.matrixWorld);
      const size = (1.6 + sd * 2.2) * perPx * this.a.distanceTo(this.camPos);
      this.m.set(
        ce[0] * size, ce[4] * size, ce[8], this.a.x,
        ce[1] * size, ce[5] * size, ce[9], this.a.y,
        ce[2] * size, ce[6] * size, ce[10], this.a.z,
        0, 0, 0, 1,
      );
      this.c.setRGB(col.getX(i) * 1.15, col.getY(i) * 1.15, col.getZ(i) * 1.15);
      this.pushInst(run.data, a, 0, geo, tex, SURF_UNLIT, PASS_ADDITIVE);
    }
  }

  private logTiming(t0: number, t1: number): void {
    const t = this.tm;
    const now = performance.now();
    t.n++;
    t.pack += t1 - t0;
    t.rtt += now - t1;
    if (t.last) t.interval += now - t.last;
    t.last = now;
    if (t.n < 60) return;
    const msg = `rt js: pack ${(t.pack / t.n).toFixed(2)}ms, rt_frame round trip ${(t.rtt / t.n).toFixed(2)}ms, interval ${(t.interval / (t.n - 1)).toFixed(2)}ms (${(((t.n - 1) * 1000) / t.interval).toFixed(0)} fps), render calls skipped (busy) ${t.skipped}`;
    console.log(msg);
    void invoke?.('rt_log', { msg });
    this.tm = { n: 0, pack: 0, rtt: 0, interval: 0, skipped: 0, last: now };
  }

  private pushInst(
    list: number[],
    alpha: number,
    snow: number,
    geoId: number,
    texId: number,
    surfKind: number,
    flags: number,
  ): void {
    const e = this.m.elements;
    for (let i = 0; i < 16; i++) list.push(e[i]);
    list.push(
      this.c.r,
      this.c.g,
      this.c.b,
      alpha,
      this.e.r,
      this.e.g,
      this.e.b,
      snow,
      geoId,
      texId,
      surfKind,
      flags,
    );
  }

  private pushLight(
    list: LightRec[],
    x: number,
    y: number,
    z: number,
    radius: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const lum = r * 0.299 + g * 0.587 + b * 0.114;
    if (lum < 0.02) return;
    const dx = x - this.camPos.x;
    const dy = y - this.camPos.y;
    const dz = z - this.camPos.z;
    const score = (lum * radius) / (1 + 0.04 * (dx * dx + dy * dy + dz * dz));
    list.push({ x, y, z, radius, r, g, b, score });
  }

  private getEmitters(geo: THREE.BufferGeometry): Float32Array {
    let em = this.emitters.get(geo);
    if (!em) {
      em = extractEmitters(geo);
      this.emitters.set(geo, em);
    }
    return em;
  }

  /** Id for a geometry, uploading it (including UVs) the first time it is seen. */
  private geometry(geo: THREE.BufferGeometry, flat = false): number {
    const known = this.ids.get(geo);
    if (known) return known;
    const id = this.nextGeo++;
    this.ids.set(geo, id);
    geo.addEventListener('dispose', () => {
      this.ids.delete(geo);
      void invoke?.('rt_drop', new Uint32Array([id]).buffer as unknown as Record<string, unknown>);
    });
    const buf = packGeometry(id, flat ? waterQuad(geo) : geo);
    this.uploads.push(
      invoke!('rt_geom', buf as unknown as Record<string, unknown>).catch((e) => console.warn('rt_geom', e)),
    );
    return id;
  }

  /** Id for one layer of the tiling ground textures (colour + normal). */
  private groundTexture(layer: number): number {
    const color = GROUND.color.value as THREE.DataArrayTexture;
    const key = `ground|${color.uuid}|${layer}`;
    const known = this.texIds.get(key);
    if (known) return known;
    const slice = (t: THREE.DataArrayTexture) => {
      const { data, width, height } = t.image as { data: Uint8Array; width: number; height: number };
      const size = width * height * 4;
      const tex = new THREE.DataTexture(data.subarray(layer * size, (layer + 1) * size), width, height, THREE.RGBAFormat);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      return tex;
    };
    const id = this.nextTex++;
    const normal = GROUND.normal.value as THREE.DataArrayTexture | null;
    const buf = packTexture(id, slice(color), null, normal ? { map: slice(normal), flipGreen: false } : null);
    if (!buf) return 0;
    this.texIds.set(key, id);
    this.uploads.push(
      invoke!('rt_tex', buf as unknown as Record<string, unknown>).catch((e) => console.warn('rt_tex', e)),
    );
    return id;
  }

  /** Id for a (map, alphaMap) texture pair, uploading RGBA8 pixels once. */
  private texture(map: THREE.Texture | null, alphaMap: THREE.Texture | null, normal: PackedNormal | null = null): number {
    const key = `${map?.uuid ?? ''}|${alphaMap?.uuid ?? ''}|${normal?.map.uuid ?? ''}`;
    const known = this.texIds.get(key);
    if (known) return known;
    const id = this.nextTex++;
    const buf = packTexture(id, map, alphaMap, normal);
    if (!buf) return 0;
    this.texIds.set(key, id);
    for (const t of [map, alphaMap, normal?.map]) {
      if (t && !this.texDisposed.has(t)) {
        this.texDisposed.add(t);
        t.addEventListener('dispose', () => {
          const drop: number[] = [];
          for (const [k, v] of this.texIds) {
            if (k.includes(t.uuid)) {
              this.texIds.delete(k);
              drop.push(v);
            }
          }
          if (drop.length) {
            void invoke?.('rt_drop_tex', new Uint32Array(drop).buffer as unknown as Record<string, unknown>);
          }
        });
      }
    }
    this.uploads.push(
      invoke!('rt_tex', buf as unknown as Record<string, unknown>).catch((e) => console.warn('rt_tex', e)),
    );
    return id;
  }
}
