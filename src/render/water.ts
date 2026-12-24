import * as THREE from 'three';
import { SIZE, clamp, hash } from './hex';
import { CLOUD_GLSL, U } from './materials';

export const FIELD_EXTENT = 28; // world width covered by the distance texture on a classic (radius 5) island
const TEXELS_PER_UNIT = 192 / 28;
const MAX_D = 6;

export interface LandField {
  texture: THREE.DataTexture;
  /** World width covered by the texture (grows with the map: FIELD_EXTENT for classic, more for radius 6-7 maps). */
  extent: number;
  /** Distance (world units) from point to nearest land hex edge, 0 on land. */
  sample(x: number, z: number): number;
  dispose(): void;
}

/** Distance-to-land texture for the sea shader. `land` = centres of non-water hexes. */
export function buildLandField(land: { x: number; z: number }[]): LandField {
  let far = 0;
  for (const c of land) far = Math.max(far, Math.abs(c.x), Math.abs(c.z));
  // Beyond ~4.5 units from land the water is fully deep, so classic maps keep the old 28 unit field.
  const extent = Math.max(FIELD_EXTENT, 2 * (far + 4.5));
  const res = Math.round(extent * TEXELS_PER_UNIT);
  const data = new Uint8Array(res * res).fill(255);
  const best = new Float32Array(res * res).fill(MAX_D);
  const inr = 0.866 * SIZE * 0.97;
  const nrm: [number, number][] = [
    [1, 0],
    [0.5, 0.866],
    [-0.5, 0.866],
  ];
  const reach = MAX_D + 1.5;
  const toI = (w: number): number => (w / extent + 0.5) * res - 0.5;
  for (const c of land) {
    const i0 = Math.max(0, Math.ceil(toI(c.x - reach)));
    const i1 = Math.min(res - 1, Math.floor(toI(c.x + reach)));
    const j0 = Math.max(0, Math.ceil(toI(c.z - reach)));
    const j1 = Math.min(res - 1, Math.floor(toI(c.z + reach)));
    for (let j = j0; j <= j1; j++) {
      const dz = ((j + 0.5) / res - 0.5) * extent - c.z;
      for (let i = i0; i <= i1; i++) {
        const dx = ((i + 0.5) / res - 0.5) * extent - c.x;
        if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
        let m = 0;
        for (const n of nrm) m = Math.max(m, Math.abs(dx * n[0] + dz * n[1]));
        const d = Math.max(0, m - inr);
        if (d < best[j * res + i]) best[j * res + i] = d;
      }
    }
  }
  for (let k = 0; k < data.length; k++) data[k] = Math.round((best[k] / MAX_D) * 255);
  const texture = new THREE.DataTexture(data, res, res, THREE.RedFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return {
    texture,
    extent,
    sample(x, z) {
      const i = clamp(Math.floor((x / extent + 0.5) * res), 0, res - 1);
      const j = clamp(Math.floor((z / extent + 0.5) * res), 0, res - 1);
      return (data[j * res + i] / 255) * MAX_D;
    },
    dispose: () => texture.dispose(),
  };
}

const RIPPLES = 12;

const VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec3 p = position;
  float a1 = p.x * 0.35 + uTime * 0.9;
  float a2 = p.z * 0.45 - uTime * 0.7;
  float a3 = (p.x + p.z) * 0.8 + uTime * 1.3;
  float w = sin(a1) * 0.5 + sin(a2) * 0.5;
  p.y += w * 0.05 + sin(a3) * 0.015;
  float dhdx = cos(a1) * 0.5 * 0.35 * 0.05 + cos(a3) * 0.8 * 0.015;
  float dhdz = cos(a2) * 0.5 * 0.45 * 0.05 + cos(a3) * 0.8 * 0.015;
  vNormal = normalize(vec3(-dhdx * 3.0, 1.0, -dhdz * 3.0));
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uSky;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uCamPos;
uniform float uRich;
uniform sampler2D uLand;
uniform float uExtent;
uniform float uMaxD;
uniform float uNight;
uniform vec3 uRipples[${RIPPLES}];
varying vec3 vWorld;
varying vec3 vNormal;
#include <fog_pars_fragment>
${CLOUD_GLSL}

float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  vec2 uv = vWorld.xz / uExtent + 0.5;
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  float d = mix(uMaxD, texture2D(uLand, uv).r * uMaxD, inside);

  // Depth colour: bright turquoise shallows (sand showing through) -> mid teal -> deep blue.
  float t1 = smoothstep(0.0, 1.1, d);
  float t2 = smoothstep(0.8, 3.2, d);
  vec3 mid = mix(uShallow, uDeep, 0.45);
  vec3 col = mix(mix(uShallow, mid, t1), uDeep, t2);
  float n = vnoise(vWorld.xz * 0.35 + vec2(uTime * 0.05, -uTime * 0.04));
  col *= 0.94 + 0.12 * n;
  if (uRich > 0.5) {
    // refraction-ish shallow tint: warm sand glow under thin water
    float sand = (1.0 - smoothstep(0.0, 0.65, d)) * (1.0 - 0.7 * uNight);
    col = mix(col, col * vec3(1.1, 1.07, 0.92) + vec3(0.025, 0.025, 0.0), sand * 0.4);
  }

  if (uRich > 0.5) {
    // luminous turquoise ridge in the mid shallows, then light absorbed into a cooler, darker deep
    float ridge = smoothstep(0.35, 1.0, d) * (1.0 - smoothstep(1.6, 3.0, d));
    col += uShallow * ridge * 0.14 * (1.0 - 0.6 * uNight);
    col = mix(col, uDeep * vec3(0.62, 0.8, 0.96), smoothstep(2.4, 5.6, d) * 0.55);
  }

  // Soft, broad swell shading instead of hard lines.
  float swell = vnoise(vWorld.xz * 0.6 + vec2(uTime * 0.12, uTime * 0.08));
  col += (swell - 0.5) * 0.05;

  // Shallow-water shore caustics on rich PC shader
  if (uRich > 0.5 && d < 1.6) {
    float c1 = vnoise(vWorld.xz * 2.6 + vec2(uTime * 0.3, -uTime * 0.22));
    float c2 = vnoise(vWorld.xz * 2.0 - vec2(uTime * 0.24, uTime * 0.28));
    float caust = smoothstep(0.5, 0.9, c1 * c2 * 2.0) * (1.0 - smoothstep(0.15, 1.5, d));
    col += caust * 0.13 * (1.0 - 0.65 * uNight) * vec3(0.75, 0.95, 1.0);
  }

  if (uRich > 0.5) {
    // open-sea texture: fine wind ripples and the odd whitecap riding the swell
    vec2 wq = vWorld.xz * mat2(0.8, -0.6, 0.6, 0.8);
    float chop = vnoise(wq * vec2(1.1, 3.4) + vec2(uTime * 0.35, uTime * 0.5)) * 0.6 + vnoise(wq * vec2(2.3, 6.5) - vec2(uTime * 0.3, -uTime * 0.7)) * 0.4;
    float far = 1.0 - smoothstep(18.0, 60.0, length(vWorld.xz));
    col *= 1.0 + (chop - 0.5) * 0.24 * t2 * far;
    float crestLine = smoothstep(0.7, 0.84, chop) * smoothstep(0.52, 0.78, vnoise(vWorld.xz * 0.32 + vec2(uTime * 0.09, uTime * 0.05)));
    col = mix(col, uFoam, crestLine * 0.24 * t2 * far * (1.0 - 0.5 * uNight));
    col *= 1.0 - 0.42 * gtCloud(vWorld.xz);
  }

  // Shore foam: a crisp lapping line, a soft trailing wash, and a few slow smooth bands (no noisy squiggles).
  float lap = 0.5 + 0.5 * sin(uTime * 0.9 + d * 5.0 + swell * 2.0);
  float edge = 0.13 + 0.07 * lap;
  float foam = 1.0 - smoothstep(edge * 0.5, edge, d);
  float wash = (1.0 - smoothstep(edge, edge + 0.3, d)) * 0.3;
  float band = smoothstep(0.6, 0.96, sin(d * 6.5 - uTime * 1.1) * 0.5 + 0.5);
  band *= (1.0 - smoothstep(0.25, 0.85, d)) * (0.7 + 0.3 * vnoise(vWorld.xz * 1.1 + uTime * 0.05)) * 0.32;
  if (uRich > 0.5) {
    // breakup: lacy foam edge plus a thin second wave line trailing the shore
    float lace = vnoise(vWorld.xz * 3.2 + vec2(uTime * 0.12, -uTime * 0.1));
    foam *= 0.7 + 0.5 * lace;
    float crest = smoothstep(0.05, 0.0, abs(d - (0.38 + 0.2 * lap))) * (0.35 + 0.65 * lace) * 0.5;
    foam += crest;
  }
  foam = clamp(foam + wash + band, 0.0, 1.0);

  // Fresnel sky reflection & soft sun/moon sheen on rich PC shader (analytic smooth normals, no noise)
  if (uRich > 0.5) {
    vec2 q = vWorld.xz;
    float a1 = q.x * 1.7 + q.y * 0.9 + uTime * 0.8;
    float a2 = -q.x * 1.1 + q.y * 1.9 - uTime * 0.65;
    float a3 = q.x * 2.6 - q.y * 2.1 + uTime * 1.1;
    float nx = (1.7 * cos(a1) - 1.1 * cos(a2) + 1.3 * cos(a3)) * 0.016;
    float nz = (0.9 * cos(a1) + 1.9 * cos(a2) - 1.05 * cos(a3)) * 0.016;
    vec3 N = normalize(vNormal + vec3(nx, 0.0, nz));
    vec3 V = normalize(uCamPos - vWorld);
    float fres = pow(1.0 - max(0.0, dot(N, V)), 3.2);
    float deepish = 0.55 + 0.45 * t2;
    col = mix(col, mix(uSky, uDeep, 0.3), fres * 0.4 * deepish * (1.0 - foam));
    vec3 H = normalize(normalize(uLightDir) + V);
    float nh = max(0.0, dot(N, H));
    float spec = pow(nh, 36.0) * 0.22 + pow(nh, 190.0) * 0.5;
    col += uLightColor * spec * (0.5 + 0.25 * uNight) * (1.0 - foam);
    // sparse sun glints that twinkle where the facets face the light
    float gn = vnoise(q * 7.0 + vec2(uTime * 0.55, -uTime * 0.4)) * vnoise(q * 11.0 - vec2(uTime * 0.4, uTime * 0.3));
    float glint = smoothstep(0.56, 0.72, gn) * smoothstep(0.8, 0.97, nh);
    col += uLightColor * glint * 0.25 * (1.0 - foam);
  }

  col = mix(col, uFoam, foam * 0.93);

  vec2 sp = vWorld.xz * 2.2;
  float spark = smoothstep(0.82, 0.98, vnoise(sp + uTime * 0.4) * vnoise(sp * 1.3 - uTime * 0.3) * 1.25);
  col += spark * 0.05 * (1.0 - foam);
  // moonlight glitter: sharper, brighter, cool-white sparkles
  float glit = smoothstep(0.86, 0.99, vnoise(sp * 1.8 + vec2(uTime * 0.5, -uTime * 0.35)) * vnoise(sp * 1.1 - uTime * 0.25) * 1.3);
  col += glit * uNight * 0.28 * vec3(0.72, 0.86, 1.0) * (1.0 - foam);

  for (int i = 0; i < ${RIPPLES}; i++) {
    vec3 rp = uRipples[i];
    float age = uTime - rp.z;
    if (age > 0.0 && age < 1.8) {
      float dd = abs(length(vWorld.xz - rp.xy) - age * 0.9);
      col += smoothstep(0.06, 0.0, dd) * (1.0 - age / 1.8) * 0.45;
    }
  }

  float alpha = max(mix(0.6, 1.0, smoothstep(0.0, 2.2, d)), foam);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export interface Sea {
  mesh: THREE.Mesh;
  setColors(deep: THREE.Color, shallow: THREE.Color, foam: THREE.Color): void;
  setSun(lightPos: THREE.Vector3, lightColor: THREE.Color, skyColor: THREE.Color, camPos: THREE.Vector3): void;
  setRich(rich: boolean): void;
  ripple(x: number, z: number, t: number): void;
  update(t: number): void;
  dispose(): void;
}

export function createSea(field: LandField, segs = 176, rich = true): Sea {
  const geo = new THREE.PlaneGeometry(500, 500, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const ripples = Array.from({ length: RIPPLES }, () => new THREE.Vector3(0, 0, -100));
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(0x1f78a8) },
        uShallow: { value: new THREE.Color(0x4fd4c8) },
        uFoam: { value: new THREE.Color(0xffffff) },
        uSky: { value: new THREE.Color(0xcfeaf2) },
        uLightDir: { value: new THREE.Vector3(0.4, 0.85, 0.35) },
        uLightColor: { value: new THREE.Color(0xfff0d8) },
        uCamPos: { value: new THREE.Vector3(0, 14, 18) },
        uRich: { value: rich ? 1 : 0 },
        uLand: { value: field.texture },
        uExtent: { value: field.extent },
        uMaxD: { value: MAX_D },
        uNight: U.night,
        uGtTime: U.time,
        uGtClouds: U.clouds,
        uRipples: { value: ripples },
      },
    ]),
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    fog: true,
  });
  // merge() clones textures/arrays; point the uniforms back at the shared objects.
  mat.uniforms.uLand.value = field.texture;
  mat.uniforms.uRipples.value = ripples;
  mat.uniforms.uNight = U.night;
  mat.uniforms.uGtTime = U.time;
  mat.uniforms.uGtClouds = U.clouds;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = -0.25;
  mesh.renderOrder = 0;
  let next = 0;
  return {
    mesh,
    setColors(deep, shallow, foam) {
      mat.uniforms.uDeep.value.copy(deep);
      mat.uniforms.uShallow.value.copy(shallow);
      mat.uniforms.uFoam.value.copy(foam);
    },
    setSun(lightPos, lightColor, skyColor, camPos) {
      (mat.uniforms.uLightDir.value as THREE.Vector3).copy(lightPos).normalize();
      (mat.uniforms.uLightColor.value as THREE.Color).copy(lightColor);
      (mat.uniforms.uSky.value as THREE.Color).copy(skyColor);
      (mat.uniforms.uCamPos.value as THREE.Vector3).copy(camPos);
    },
    setRich(on) {
      mat.uniforms.uRich.value = on ? 1 : 0;
    },
    ripple(x, z, t) {
      ripples[next].set(x, z, t);
      next = (next + 1) % RIPPLES;
    },
    update(t) {
      mat.uniforms.uTime.value = t;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

export interface Clouds {
  group: THREE.Group;
  update(dt: number, time?: number): void;
  dispose(): void;
}

/** Billowy clouds drifting in a ring around the island. */
export function createClouds(mat: THREE.Material, count = 11, detail = 2): Clouds {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const clouds: { g: THREE.Group; ang: number; rad: number; speed: number; baseY: number; phase: number }[] = [];
  for (let i = 0; i < count; i++) {
    const g = new THREE.Group();
    const n = (detail >= 2 ? 4 : 3) + Math.floor(hash(i, 1) * 3);
    for (let k = 0; k < n; k++) {
      const r = 0.85 + hash(i, k, 2) * 0.9;
      const geo = new THREE.IcosahedronGeometry(r, detail);
      geos.push(geo);
      const m = new THREE.Mesh(geo, mat);
      m.position.set((k - (n - 1) / 2) * 1.05, hash(i, k, 3) * 0.45, (hash(i, k, 4) - 0.5) * 0.85);
      m.scale.y = 0.62;
      g.add(m);
    }
    const baseY = 3.2 + hash(i, 8) * 2.0;
    const c = {
      g,
      ang: (i / count) * Math.PI * 2 + hash(i, 5),
      rad: 25 + hash(i, 6) * 11,
      speed: 0.011 + hash(i, 7) * 0.012,
      baseY,
      phase: hash(i, 10) * 6.28,
    };
    g.position.y = baseY;
    g.scale.setScalar(0.8 + hash(i, 9) * 0.55);
    group.add(g);
    clouds.push(c);
  }
  const place = (time = 0): void => {
    for (const c of clouds) {
      c.g.position.x = Math.cos(c.ang) * c.rad;
      c.g.position.z = Math.sin(c.ang) * c.rad;
      c.g.position.y = c.baseY + Math.sin(time * 0.35 + c.phase) * 0.14;
      c.g.rotation.y = -c.ang;
    }
  };
  place(0);
  return {
    group,
    update(dt, time = 0) {
      for (const c of clouds) c.ang += dt * c.speed;
      place(time);
    },
    dispose: () => geos.forEach((g) => g.dispose()),
  };
}
