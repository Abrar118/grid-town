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

  it('replaces a subdivided flat sea plane with a 2-triangle quad keeping bounds, normal and winding', () => {
    const sea = new THREE.PlaneGeometry(500, 500, 16, 16);
    sea.rotateX(-Math.PI / 2);
    sea.computeBoundingBox();
    const q = N.waterQuad(sea);
    const pos = q.getAttribute('position');
    const nrm = q.getAttribute('normal');
    const idx = q.index!;
    expect(pos.count).toBe(4);
    expect(idx.count).toBe(6);
    q.computeBoundingBox();
    q.boundingBox!.min.toArray().forEach((v, i) => expect(v).toBeCloseTo(sea.boundingBox!.min.getComponent(i), 5));
    q.boundingBox!.max.toArray().forEach((v, i) => expect(v).toBeCloseTo(sea.boundingBox!.max.getComponent(i), 5));
    for (let i = 0; i < 4; i++) expect([nrm.getX(i), nrm.getY(i), nrm.getZ(i)]).toEqual([0, 1, 0]);
    for (let t = 0; t < 2; t++) {
      const p0 = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(t * 3));
      const e1 = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(t * 3 + 1)).sub(p0);
      const e2 = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(t * 3 + 2)).sub(p0);
      expect(e1.cross(e2).normalize().y).toBeCloseTo(1, 5);
    }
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

// ---- parity with the WebGL look ----
type Frame = { inst: Float32Array[]; uniforms: Float32Array; textures: ArrayBuffer[] };

async function frameOf(scene: THREE.Scene, grade = false, upscale?: number): Promise<Frame> {
  const cam = new THREE.PerspectiveCamera(50, 1.6, 0.1, 200);
  cam.position.set(5, 8, 12);
  cam.lookAt(0, 0, 0);
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  const hemi = new THREE.HemisphereLight(0x000000, 0x000000, 1);
  calls.length = 0;
  new N.NativeScene().frame(scene, cam, sun, hemi, 1, undefined, true, 0, Infinity, grade, upscale);
  await vi.waitFor(() => expect(calls.some((c) => c.cmd === 'rt_frame')).toBe(true));
  const buf = calls.find((c) => c.cmd === 'rt_frame')!.args;
  const [, total, , lights] = new Uint32Array(buf, 0, 4);
  const at = N.FRAME_HEAD_BYTES + lights * 32;
  return {
    inst: Array.from({ length: total }, (_, i) => new Float32Array(buf, at + i * N.INST_BYTES, N.INST_F32)),
    uniforms: new Float32Array(buf, 32, N.UNIFORM_F32),
    textures: calls.filter((c) => c.cmd === 'rt_tex').map((c) => c.args),
  };
}
const texOf = (inst: Float32Array) => inst[25];
const surfOf = (inst: Float32Array) => inst[26];
const flagsOf = (inst: Float32Array) => inst[27];
const solid = (rgba: number[]) => {
  const t = new THREE.DataTexture(new Uint8Array(rgba), 1, 1, THREE.RGBAFormat);
  t.flipY = false;
  return t;
};

describe('sky light', () => {
  it('averages the sky above and below, weighted by angle', async () => {
    const { hemisphereRadiance } = await import('../src/render/sky');
    // 8 x 8 equirectangular, top half 2.0 (above the horizon), bottom half black
    const data = new Float32Array(8 * 8 * 4);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) data.set([2, 1, 0.5, 1], (y * 8 + x) * 4);
    const { up, down } = hemisphereRadiance(data, 8, 8);
    expect(up.r).toBeCloseTo(2, 1);
    expect(up.g).toBeCloseTo(1, 1);
    expect(down.r).toBeCloseTo(0, 5);
  });

  it('adds the sky image to the ambient light the ray tracer gets', async () => {
    const scene = new THREE.Scene();
    scene.userData.skyLight = { up: new THREE.Color(1, 0.5, 0.25), down: new THREE.Color(0.1, 0.1, 0.1) };
    scene.environmentIntensity = 0.5;
    const { uniforms } = await frameOf(scene);
    expect(uniforms[64]).toBeCloseTo(Math.PI * 0.5, 4);
    expect(uniforms[65]).toBeCloseTo(Math.PI * 0.25, 4);
    expect(uniforms[68]).toBeCloseTo(Math.PI * 0.05, 4);
  });
});

describe('textured surfaces', () => {
  it('sends each ground layer as its own texture and picks it per tile', async () => {
    const M = await import('../src/render/materials');
    const layers = new THREE.DataArrayTexture(new Uint8Array([10, 10, 10, 255, 20, 20, 20, 255]), 1, 1, 2);
    M.GROUND.color.value = layers;
    M.GROUND.normal.value = new THREE.DataArrayTexture(new Uint8Array([128, 128, 255, 255, 128, 200, 255, 255]), 1, 1, 2);
    const geo = quad();
    geo.setAttribute('aLayer', new THREE.InstancedBufferAttribute(new Float32Array([1, 0]), 1));
    const tiles = new THREE.InstancedMesh(geo, M.groundMaterial({}, false, 0.9), 2);
    tiles.setMatrixAt(0, new THREE.Matrix4());
    tiles.setMatrixAt(1, new THREE.Matrix4());
    const scene = new THREE.Scene();
    scene.add(tiles);
    const { inst, textures } = await frameOf(scene);
    M.GROUND.color.value = M.GROUND.normal.value = null;

    expect(textures).toHaveLength(2);
    const byId = new Map(textures.map((b) => [new Uint32Array(b, 0, 1)[0], b]));
    const reds = inst.map((i) => new Uint8Array(byId.get(texOf(i))!, 16)[0]).sort();
    expect(reds).toEqual([10, 20]);
    for (const i of inst) {
      expect(flagsOf(i) & N.FLAG_GROUND).toBeTruthy();
      expect(surfOf(i)).toBe(0); // the texture replaces the procedural ground detail
    }
  });

  it('sends a model normal map with its green channel flipped to match normalScale', async () => {
    const M = await import('../src/render/materials');
    const mat = M.modelMaterial({ map: solid([200, 100, 50, 255]), normalMap: solid([128, 30, 255, 255]), roughnessMap: solid([255, 255, 255, 255]) }, false);
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(quad(), mat));
    const { inst, textures } = await frameOf(scene);
    expect(flagsOf(inst[0]) & N.FLAG_NORMAL_MAP).toBeTruthy();
    expect(surfOf(inst[0])).toBe(0); // no procedural brick pattern over baked textures
    expect(new Uint32Array(textures[0], 0, 4)[3] & N.TEX_HAS_NORMAL).toBeTruthy();
    expect(Array.from(new Uint8Array(textures[0], 16))).toEqual([200, 100, 50, 255, 128, 225, 255, 255]);
  });

  it('marks pond water so it gets its ripple shading', async () => {
    const M = await import('../src/render/materials');
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(quad(), M.makeMats().pond));
    const { inst } = await frameOf(scene);
    expect(flagsOf(inst[0]) & N.FLAG_POND).toBeTruthy();
  });

  it('keeps per-vertex alpha, so boat wakes fade out', async () => {
    const g = quad();
    g.deleteAttribute('uv');
    g.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 0.5, 1, 1, 1, 0.25, 1, 1, 1, 0, 1, 1, 1, 0], 4));
    const uv = new Float32Array(N.packGeometry(1, g), 12 + 36 * 4, 8);
    expect([uv[0], uv[2], uv[4]]).toEqual([0.5, 0.25, 0]);
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true })));
    const { inst } = await frameOf(scene);
    expect(flagsOf(inst[0]) & N.FLAG_VALPHA).toBeTruthy();
    expect(flagsOf(inst[0]) & 3).toBe(N.PASS_TRANSLUCENT);
  });

  it('sends cloud shadow strength and the plain sky colour for the sea', async () => {
    const M = await import('../src/render/materials');
    M.U.clouds.value = 0.4;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(new THREE.Color(0.2, 0.3, 0.4), 45, 125);
    const { uniforms } = await frameOf(scene);
    M.U.clouds.value = 0;
    expect(uniforms[152]).toBeCloseTo(0.2, 5);
    expect(uniforms[154]).toBeCloseTo(0.4, 5);
    expect(uniforms[155]).toBeCloseTo(0.4, 5);
  });
});

describe('upscaling', () => {
  it('sends the render factor in its own uniform slot', async () => {
    expect((await frameOf(new THREE.Scene())).uniforms[158]).toBe(1);
    expect((await frameOf(new THREE.Scene(), false, 0.5)).uniforms[158]).toBe(0.5);
  });
});

describe('colour grade', () => {
  it('raises saturation when the High-tier grade is on', async () => {
    expect((await frameOf(new THREE.Scene())).uniforms[78]).toBeCloseTo(1.05, 5);
    expect((await frameOf(new THREE.Scene(), true)).uniforms[78]).toBeCloseTo(1.15, 5);
  });
});

describe('instanced building windows', () => {
  it('reads per-instance aEmis and extracts window point lights for powered instances only', async () => {
    const M = await import('../src/render/materials');
    const g = quad();
    g.setAttribute('aEmis', new THREE.InstancedBufferAttribute(new Float32Array([1.5, 0]), 1));
    const mat = M.makeMats().win.clone();
    mat.emissiveIntensity = 1;
    const im = new THREE.InstancedMesh(g, mat, 2);
    im.userData.bucket = 'win';
    im.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, 0));
    im.setMatrixAt(1, new THREE.Matrix4().makeTranslation(5, 0, 0));
    const scene = new THREE.Scene();
    scene.add(im);
    const { inst, uniforms } = await frameOf(scene);
    expect(inst).toHaveLength(2);
    expect(inst[0][20]).toBeGreaterThan(0.5);
    expect(inst[1][20]).toBe(0);
    expect(uniforms[79]).toBeGreaterThan(0);
  });
});
