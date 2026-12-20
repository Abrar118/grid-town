import * as THREE from 'three';

/**
 * Procedural surface detail for the lit materials. The island meshes have no UVs, so detail is
 * sampled from one tiling 3D noise texture (4 octaves packed in RGBA) at model-space positions and
 * applied as a subtle albedo variation plus a screen-space bump. Off (uniform branch skipped) on
 * Low/Medium; the texture is only generated the first time detail is switched on.
 */
export const SURF = {
  detail: { value: 0 },
  /** 1 on High+: sun sheen, analytic sky/ground reflection and fresnel rim (see materials.ts). */
  look: { value: 0 },
  noise: { value: null as THREE.Data3DTexture | null },
};

const RES = 64;
/** Lattice cells per tile edge for the R, G, B, A octaves. */
const CELLS = [4, 8, 16, 32];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Periodic value noise, one octave per channel; mean ~0.5. Exported for tests. */
export function buildNoiseData(res = RES): Uint8Array {
  const data = new Uint8Array(res * res * res * 4);
  CELLS.forEach((L, ch) => {
    const rnd = mulberry32(0x9e3779b1 + ch * 7919);
    const lat = new Float32Array(L * L * L);
    for (let i = 0; i < lat.length; i++) lat[i] = rnd();
    const at = (x: number, y: number, z: number): number => lat[(((z % L) * L + (y % L)) * L) + (x % L)];
    const sm = (t: number): number => t * t * (3 - 2 * t);
    for (let z = 0; z < res; z++) {
      const w = (z / res) * L;
      const z0 = Math.floor(w);
      const fz = sm(w - z0);
      for (let y = 0; y < res; y++) {
        const v = (y / res) * L;
        const y0 = Math.floor(v);
        const fy = sm(v - y0);
        for (let x = 0; x < res; x++) {
          const u = (x / res) * L;
          const x0 = Math.floor(u);
          const fx = sm(u - x0);
          const lx = (a: number, b: number): number => at(x0, y0 + a, z0 + b) * (1 - fx) + at(x0 + 1, y0 + a, z0 + b) * fx;
          const ly0 = lx(0, 0) * (1 - fy) + lx(1, 0) * fy;
          const ly1 = lx(0, 1) * (1 - fy) + lx(1, 1) * fy;
          data[((z * res + y) * res + x) * 4 + ch] = Math.round((ly0 * (1 - fz) + ly1 * fz) * 255);
        }
      }
    }
  });
  return data;
}

export function setSurfaceDetail(on: boolean): void {
  SURF.detail.value = on ? 1 : 0;
  SURF.look.value = on ? 1 : 0;
  if (on && !SURF.noise.value) {
    const tex = new THREE.Data3DTexture(buildNoiseData(), RES, RES, RES);
    tex.format = THREE.RGBAFormat;
    tex.type = THREE.UnsignedByteType;
    tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    SURF.noise.value = tex;
  }
}

export type SurfaceKind = 'none' | 'ground' | 'rock' | 'building' | 'foliage';

const AMP: Record<SurfaceKind, number> = { none: 0, ground: 0.03, rock: 0.05, building: 0.022, foliage: 0.03 };

/** `vec2 gtDetail(vec3 p, vec3 wn)` returns (height 0..1, albedo multiplier ~1). */
const KIND_GLSL: Record<SurfaceKind, string> = {
  none: 'vec2 gtDetail(vec3 p, vec3 wn) { return vec2(0.5, 1.0); }',
  ground: /* glsl */ `
    vec2 gtDetail(vec3 p, vec3 wn) {
      vec4 a = texture(uGtNoise, p * 0.17);
      vec4 b = texture(uGtNoise, p * 1.6);
      vec4 c = texture(uGtNoise, p * 6.5);
      float mott = a.g * 0.6 + a.b * 0.4;
      float k = 1.0 + (mott - 0.5) * 0.2 + (b.b - 0.5) * 0.11 + (c.g - 0.5) * 0.07;
      return vec2(b.b * 0.45 + c.g * 0.55, k);
    }`,
  rock: /* glsl */ `
    vec2 gtDetail(vec3 p, vec3 wn) {
      vec4 a = texture(uGtNoise, p * 0.3);
      vec4 b = texture(uGtNoise, p * 1.4);
      vec4 c = texture(uGtNoise, p * 5.0);
      float strata = sin(p.y * 8.0 + a.g * 5.0) * 0.5 + 0.5;
      float k = 1.0 + (b.g - 0.5) * 0.24 + (strata - 0.5) * 0.12 + (c.b - 0.5) * 0.08;
      return vec2(b.r * 0.4 + c.b * 0.4 + strata * 0.2, k);
    }`,
  building: /* glsl */ `
    vec2 gtDetail(vec3 p, vec3 wn) {
      vec4 g = texture(uGtNoise, p * 3.2);
      float grain = g.b * 0.6 + g.a * 0.4;
      // courses / planks / shingle rows on walls and slopes, plain grain on flat tops
      float row = p.y * 9.0;
      float uu = (p.x + p.z) * 5.5;
      float u = uu + floor(row) * 0.5;
      float aa = max(fwidth(row), fwidth(uu));
      float fade = 1.0 - smoothstep(0.3, 0.65, aa);
      float fr = fract(row);
      float fu = fract(u);
      float joint = smoothstep(0.0, 0.1, fr) * smoothstep(1.0, 0.9, fr) * smoothstep(0.0, 0.07, fu) * smoothstep(1.0, 0.93, fu);
      float side = 1.0 - smoothstep(0.78, 0.94, abs(wn.y));
      float blockId = texture(uGtNoise, vec3(floor(u), floor(row), 0.0) * 0.173).r;
      float pat = side * fade;
      float k = 1.0 + (grain - 0.5) * 0.12 + pat * ((joint - 0.8) * 0.12 + (blockId - 0.5) * 0.1);
      return vec2(mix(grain, joint * 0.7 + grain * 0.3, pat), k);
    }`,
  foliage: /* glsl */ `
    vec2 gtDetail(vec3 p, vec3 wn) {
      vec4 b = texture(uGtNoise, p * 2.2);
      vec4 c = texture(uGtNoise, p * 7.5);
      float k = 1.0 + (b.g - 0.5) * 0.22 + (c.b - 0.5) * 0.12;
      return vec2(b.g * 0.5 + c.b * 0.5, k);
    }`,
};

/** Patch a Lambert shader (vertex + fragment) with the procedural detail for `kind`. */
export function applySurface(s: { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string }, kind: SurfaceKind): void {
  if (kind === 'none') return;
  s.uniforms.uGtNoise = SURF.noise as { value: unknown };
  s.uniforms.uGtDetail = SURF.detail;
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vGtP;')
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec4 gtp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        gtp = instanceMatrix * gtp;
      #endif
      vGtP = gtp.xyz;`,
    );
  s.fragmentShader = s.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform sampler3D uGtNoise;
      uniform float uGtDetail;
      varying vec3 vGtP;
      ${KIND_GLSL[kind]}`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
      float gtK = 1.0;
      if (uGtDetail > 0.5) {
        vec3 gtWn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
        vec2 gtD = gtDetail(vGtP, gtWn);
        gtK = gtD.y;
        vec2 dH = vec2(dFdx(gtD.x), dFdy(gtD.x)) * ${AMP[kind].toFixed(3)};
        vec3 dpx = dFdx(-vViewPosition);
        vec3 dpy = dFdy(-vViewPosition);
        vec3 r1 = cross(dpy, normal);
        vec3 r2 = cross(normal, dpx);
        float det = dot(dpx, r1);
        if (abs(det) > 1e-12) normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2));
      }`,
    )
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n      diffuseColor.rgb *= gtK;');
}
