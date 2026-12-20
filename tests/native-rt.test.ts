import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

type Native = typeof import('../src/render/native');
type Call = { cmd: string; args: ArrayBuffer };
const calls: Call[] = [];
let N: Native;

beforeAll(async () => {
  const invoke = async (cmd: string, args?: unknown) => {
    calls.push({ cmd, args: args as ArrayBuffer });
  };
  vi.stubGlobal('window', { __TAURI_INTERNALS__: { invoke } });
  N = await import('../src/render/native');
});

function quad(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

describe('packGeometry', () => {
  it('lays out header, planar attributes and indices', () => {
    const buf = N.packGeometry(7, quad());
    expect(buf.byteLength).toBe(12 + 4 * 44 + 6 * 4);
    expect(Array.from(new Uint32Array(buf, 0, 3))).toEqual([7, 4, 6]);
    const f = new Float32Array(buf, 12, 44);
    expect(Array.from(f.subarray(3, 6))).toEqual([1, 0, 0]); // pos[1]
    expect(Array.from(f.subarray(12 + 6, 12 + 9))).toEqual([0, 0, 1]); // nrm[2]
    expect(Array.from(f.subarray(24, 27))).toEqual([1, 1, 1]); // missing color defaults to white
    expect(Array.from(f.subarray(36 + 2, 36 + 4))).toEqual([1, 0]); // uv[1]
    expect(Array.from(new Uint32Array(buf, 12 + 4 * 44, 6))).toEqual([0, 1, 2, 0, 2, 3]);
  });

  it('generates sequential indices for non-indexed geometry', () => {
    const g = quad().toNonIndexed();
    const buf = N.packGeometry(1, g);
    expect(Array.from(new Uint32Array(buf, 0, 3))).toEqual([1, 6, 6]);
    expect(Array.from(new Uint32Array(buf, 12 + 6 * 44, 6))).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('packTexture', () => {
  const dataTex = (px: number[], w: number, h: number) => {
    const t = new THREE.DataTexture(new Uint8Array(px), w, h, THREE.RGBAFormat);
    t.flipY = false;
    return t;
  };

  it('encodes wrap and srgb flags plus RGBA8 pixels', () => {
    const t = dataTex([1, 2, 3, 4, 5, 6, 7, 8], 2, 1);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    const buf = N.packTexture(3, t, null)!;
    expect(buf.byteLength).toBe(16 + 2 * 4);
    expect(Array.from(new Uint32Array(buf, 0, 4))).toEqual([3, 2, 1, 1 | 4]);
    expect(Array.from(new Uint8Array(buf, 16))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    expect(new Uint32Array(N.packTexture(3, t, null)!, 0, 4)[3]).toBe(1 | 2);
  });

  it('alphaMap-only gives white RGB with alpha from the map green channel', () => {
    const a = dataTex([0, 10, 0, 255, 0, 200, 0, 255], 2, 1);
    const buf = N.packTexture(9, null, a)!;
    expect(Array.from(new Uint8Array(buf, 16))).toEqual([255, 255, 255, 10, 255, 255, 255, 200]);
    expect(new Uint32Array(buf, 0, 4)[3] & 4).toBe(0); // no srgb without a map
  });

  it('multiplies map alpha by alphaMap green and returns null for no input', () => {
    const m = dataTex([9, 9, 9, 128], 1, 1);
    const a = dataTex([0, 100, 0, 255], 1, 1);
    const out = new Uint8Array(N.packTexture(1, m, a)!, 16);
    expect(Array.from(out)).toEqual([9, 9, 9, Math.round((128 * 100) / 255)]);
    expect(N.packTexture(1, null, null)).toBeNull();
  });
});

describe('extractEmitters', () => {
  /** A window quad on the +x face of a unit-ish wall at x=1, facing +x. */
  function winMesh(): THREE.BufferGeometry {
    const g = new THREE.PlaneGeometry(0.5, 0.5);
    g.rotateY(Math.PI / 2);
    g.translate(1, 0.5, 0.3);
    return g;
  }

  it('returns nothing for empty geometry', () => {
    expect(N.extractEmitters(new THREE.BufferGeometry()).length).toBe(0);
  });

  it('places the point light outside the facade it came from', () => {
    const e = N.extractEmitters(winMesh());
    expect(e.length).toBe(4);
    expect(e[0]).toBeGreaterThan(1); // pushed out along +x normal
    expect(e[0]).toBeLessThan(1.2);
    expect(e[1]).toBeCloseTo(0.5 + 0.03, 1);
    expect(e[3]).toBeGreaterThanOrEqual(0.38);
    expect(e[3]).toBeLessThanOrEqual(1);
  });

  it('emits at most one emitter per XZ quadrant (max 4)', () => {
    const parts = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => winMesh().translate(x * 2 - 1, 0, z * 2));
    const merged = new THREE.BufferGeometry();
    const pos: number[] = [];
    const nrm: number[] = [];
    for (const g of parts) {
      const t = g.toNonIndexed();
      pos.push(...(t.getAttribute('position').array as Float32Array));
      nrm.push(...(t.getAttribute('normal').array as Float32Array));
    }
    merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    const e = N.extractEmitters(merged);
    expect(e.length).toBeGreaterThan(0);
    expect(e.length % 4).toBe(0);
    expect(e.length / 4).toBeLessThanOrEqual(4);
  });
});

describe('FrameDelta', () => {
  const U = new Float32Array(38 * 4);
  const inst = (n: number) => {
    const a = new Float32Array(n * 28);
    for (let i = 0; i < a.length; i++) a[i] = i + 1;
    return a;
  };
  const enc = (d: InstanceType<Native['FrameDelta']>, a: Float32Array) =>
    d.encode([0.1, 0.2, 0.3], U, new Float32Array(16), 0, a);

  it('sends a full frame first, then only changed slots, then full after reset', () => {
    const d = new N.FrameDelta();
    const a = inst(40);
    const full = enc(d, a);
    expect(full.byteLength).toBe(N.FRAME_HEAD_BYTES + 40 * N.INST_BYTES);
    expect(Array.from(new Uint32Array(full, 0, 4))).toEqual([N.MAGIC_FULL, 40, 40, 0]);

    const b = a.slice();
    b[5 * 28 + 3] = 99;
    b[17 * 28] = -1;
    const delta = enc(d, b);
    expect(delta.byteLength).toBe(N.FRAME_HEAD_BYTES + 2 * (N.INST_BYTES + 4));
    expect(Array.from(new Uint32Array(delta, 0, 4))).toEqual([N.MAGIC_DELTA, 40, 2, 0]);
    const dv = new DataView(delta);
    expect(dv.getUint32(N.FRAME_HEAD_BYTES, true)).toBe(5);
    expect(dv.getFloat32(N.FRAME_HEAD_BYTES + 4 + 3 * 4, true)).toBe(99);
    expect(dv.getUint32(N.FRAME_HEAD_BYTES + N.INST_BYTES + 4, true)).toBe(17);

    const same = enc(d, b); // identical: zero patches, still a delta
    expect(Array.from(new Uint32Array(same, 0, 4))).toEqual([N.MAGIC_DELTA, 40, 0, 0]);
    expect(same.byteLength).toBe(N.FRAME_HEAD_BYTES);

    d.reset();
    expect(new Uint32Array(enc(d, b), 0, 1)[0]).toBe(N.MAGIC_FULL);
  });

  it('falls back to a full frame when the slot count changes or most slots changed', () => {
    const d = new N.FrameDelta();
    enc(d, inst(10));
    expect(new Uint32Array(enc(d, inst(11)), 0, 1)[0]).toBe(N.MAGIC_FULL);
    const all = inst(11).map((v) => v + 1);
    expect(new Uint32Array(enc(d, all), 0, 1)[0]).toBe(N.MAGIC_FULL);
  });

  it('writes clear color, uniforms and lights into the header', () => {
    const u = new Float32Array(38 * 4).fill(2);
    const lights = new Float32Array(16).fill(3);
    const buf = new N.FrameDelta().encode([0.5, 0.25, 0.125], u, lights, 2, inst(1));
    expect(Array.from(new Float32Array(buf, 16, 4))).toEqual([0.5, 0.25, 0.125, 1]);
    expect(new Float32Array(buf, 32, 1)[0]).toBe(2);
    expect(new Float32Array(buf, N.FRAME_HEAD_BYTES, 1)[0]).toBe(3);
    expect(buf.byteLength).toBe(N.FRAME_HEAD_BYTES + 2 * 32 + N.INST_BYTES);
  });
});

describe('NativeScene frame header', () => {
  it.each([false, true])('inv_vp is the inverse of vp (viewOffset=%s)', async (offset) => {
    const cam = new THREE.PerspectiveCamera(50, 1.6, 0.1, 200);
    cam.position.set(5, 8, 12);
    cam.lookAt(0, 0, 0);
    if (offset) cam.setViewOffset(1600, 1000, 120, 80, 800, 500);
    const sun = new THREE.DirectionalLight(0xffffff, 1);
    sun.position.set(10, 20, 5);
    const scene = new THREE.Scene();
    scene.add(sun, sun.target);
    calls.length = 0;
    new N.NativeScene().frame(scene, cam, sun, new THREE.HemisphereLight(), 1);
    await vi.waitFor(() => expect(calls.some((c) => c.cmd === 'rt_frame')).toBe(true));
    const buf = calls.find((c) => c.cmd === 'rt_frame')!.args;
    const vp = new THREE.Matrix4().fromArray(Array.from(new Float32Array(buf, 32, 16)));
    const inv = new THREE.Matrix4().fromArray(Array.from(new Float32Array(buf, 32 + 64, 16)));
    const prod = new THREE.Matrix4().multiplyMatrices(vp, inv).elements;
    new THREE.Matrix4().identity().elements.forEach((v, i) => expect(prod[i]).toBeCloseTo(v, 3));
  });
});
