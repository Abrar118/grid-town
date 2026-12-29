import * as THREE from 'three';
import { model } from './models';
import { SIZE, clamp, hash } from './hex';
import { getLodChain, pickLodIndex, type LodLevel } from './lod';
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
#ifdef USE_WATER_REFLECTION
uniform mat4 uReflectMatrix;
varying vec4 vReflectPos;
#endif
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
  vNormal = normalize(vec3(-dhdx * 1.75, 1.0, -dhdz * 1.75));
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorld = wp.xyz;
  #ifdef USE_WATER_REFLECTION
  vReflectPos = uReflectMatrix * (modelMatrix * vec4(position.x, 0.0, position.z, 1.0));
  #endif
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
#ifdef USE_WATER_REFLECTION
uniform sampler2D uReflectTex;
varying vec4 vReflectPos;
#endif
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

  // Depth colour: clear ~1-hex lighter teal coastal band fading smoothly into mid slate blue-teal deep.
  float t1 = smoothstep(0.0, 1.0, d);
  float t2 = smoothstep(0.8, 2.8, d);
  vec3 mid = mix(uShallow, uDeep, 0.42);
  vec3 col = mix(mix(uShallow, mid, t1), uDeep, t2);
  // Slow, broad, low-contrast swells give the open sea gentle life without speckled noise.
  float swellA = vnoise(vWorld.xz * 0.24 + vec2(uTime * 0.06, -uTime * 0.04));
  float swellB = vnoise(vWorld.xz * 0.48 - vec2(uTime * 0.05, uTime * 0.07));
  float swell = swellA * 0.65 + swellB * 0.35;
  col *= 0.89 + 0.22 * swell;
  if (uRich > 0.5) {
    // subtle warm coastal tint right next to the shore
    float sand = (1.0 - smoothstep(0.0, 0.45, d)) * (1.0 - 0.7 * uNight);
    col = mix(col, col * vec3(1.04, 1.03, 0.96), sand * 0.2);
    // calm coastal shelf lift fading gently to open sea
    float ridge = smoothstep(0.18, 0.85, d) * (1.0 - smoothstep(1.3, 2.4, d));
    col += uShallow * ridge * 0.055 * (1.0 - 0.55 * uNight);
  }

  // Subtle shallow-water shore caustics on rich PC shader
  if (uRich > 0.5 && d < 1.35) {
    float c1 = vnoise(vWorld.xz * 2.2 + vec2(uTime * 0.24, -uTime * 0.18));
    float c2 = vnoise(vWorld.xz * 1.7 - vec2(uTime * 0.19, uTime * 0.22));
    float caust = smoothstep(0.56, 0.92, c1 * c2 * 2.0) * (1.0 - smoothstep(0.15, 1.3, d));
    col += caust * 0.055 * (1.0 - 0.65 * uNight) * vec3(0.82, 0.93, 0.96);
  }

  if (uRich > 0.5) {
    // gentle open-sea wind chop shading (no whitecap dots)
    vec2 wq = vWorld.xz * mat2(0.8, -0.6, 0.6, 0.8);
    float chop = vnoise(wq * vec2(0.85, 2.1) + vec2(uTime * 0.22, uTime * 0.3)) * 0.65 + vnoise(wq * vec2(1.5, 3.6) - vec2(uTime * 0.18, -uTime * 0.38)) * 0.35;
    float far = 1.0 - smoothstep(20.0, 68.0, length(vWorld.xz));
    col *= 1.0 + (chop - 0.5) * 0.13 * t2 * far;
    col *= 1.0 - 0.28 * gtCloud(vWorld.xz);
  }

  // Shore foam: thin, crisp, slightly broken white line moving gently at the coast + one faint second line.
  float lap = 0.5 + 0.5 * sin(uTime * 0.95 + swell * 2.4);
  float break1 = vnoise(vWorld.xz * 2.9 + vec2(uTime * 0.08, -uTime * 0.07));
  float linePos = 0.095 + 0.055 * lap;
  float foam = smoothstep(0.068, 0.014, abs(d - linePos)) * smoothstep(0.16, 0.48, break1);
  foam = max(foam, (1.0 - smoothstep(0.0, 0.06, d)) * (0.55 + 0.45 * break1));
  float lap2 = 0.5 + 0.5 * sin(uTime * 0.82 - 1.3 + swell * 1.9);
  float break2 = vnoise(vWorld.xz * 2.2 - vec2(uTime * 0.06, uTime * 0.09));
  float line2 = smoothstep(0.052, 0.01, abs(d - (0.31 + 0.13 * lap2))) * smoothstep(0.32, 0.7, break2) * 0.34;
  foam = clamp(foam + line2, 0.0, 1.0);

  // Fresnel sky reflection & broad soft sun glint (no speckle noise)
  if (uRich > 0.5) {
    vec2 q = vWorld.xz;
    float a1 = q.x * 1.15 + q.y * 0.65 + uTime * 0.55;
    float a2 = -q.x * 0.8 + q.y * 1.3 - uTime * 0.48;
    float a3 = q.x * 1.8 - q.y * 1.45 + uTime * 0.75;
    float nx = (1.15 * cos(a1) - 0.8 * cos(a2) + 0.9 * cos(a3)) * 0.016;
    float nz = (0.65 * cos(a1) + 1.3 * cos(a2) - 0.72 * cos(a3)) * 0.016;
    vec3 N = normalize(vNormal + vec3(nx, 0.0, nz));
    vec3 V = normalize(uCamPos - vWorld);
    float fres = pow(1.0 - max(0.0, dot(N, V)), 3.2);
    float deepish = 0.5 + 0.5 * t2;
    col = mix(col, mix(uSky, uDeep, 0.32), fres * 0.22 * deepish * (1.0 - foam));
    #ifdef USE_WATER_REFLECTION
    vec2 reflUv = vReflectPos.xy / max(vReflectPos.w, 1e-4);
    vec2 ruv = reflUv + vec2(N.x, N.z) * (0.14 + 0.08 * t1);
    float inBounds = step(0.0, ruv.x) * step(ruv.x, 1.0) * step(0.0, ruv.y) * step(ruv.y, 1.0);
    vec4 refl = texture2D(uReflectTex, clamp(ruv, vec2(0.002), vec2(0.998)));
    float reflA = clamp(refl.a, 0.0, 1.0) * inBounds * step(0.0, vReflectPos.w);
    if (reflA > 0.001) {
      vec3 reflCol = refl.rgb / max(refl.a, 0.001);
      float reflW = clamp(0.34 + fres * 1.8, 0.0, 0.56) * (1.0 - foam) * reflA;
      col = mix(col, reflCol, reflW);
    }
    #endif
    vec3 H = normalize(normalize(uLightDir) + V);
    float nh = max(0.0, dot(N, H));
    float spec = pow(nh, 16.0) * 0.095 + pow(nh, 64.0) * 0.16;
    col += uLightColor * spec * (0.58 * (1.0 - 0.52 * uNight)) * (1.0 - foam);
  }
  #ifdef USE_WATER_REFLECTION
  else {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(uCamPos - vWorld);
    float fres = pow(1.0 - max(0.0, dot(N, V)), 3.2);
    vec2 reflUv = vReflectPos.xy / max(vReflectPos.w, 1e-4);
    vec2 ruv = reflUv + vec2(N.x, N.z) * (0.14 + 0.08 * t1);
    float inBounds = step(0.0, ruv.x) * step(ruv.x, 1.0) * step(0.0, ruv.y) * step(ruv.y, 1.0);
    vec4 refl = texture2D(uReflectTex, clamp(ruv, vec2(0.002), vec2(0.998)));
    float reflA = clamp(refl.a, 0.0, 1.0) * inBounds * step(0.0, vReflectPos.w);
    if (reflA > 0.001) {
      vec3 reflCol = refl.rgb / max(refl.a, 0.001);
      float reflW = clamp(0.34 + fres * 1.8, 0.0, 0.56) * (1.0 - foam) * reflA;
      col = mix(col, reflCol, reflW);
    }
  }
  #endif

  col = mix(col, uFoam, foam * 0.9);

  for (int i = 0; i < ${RIPPLES}; i++) {
    vec3 rp = uRipples[i];
    float age = uTime - rp.z;
    if (age > 0.0 && age < 1.8) {
      float dd = abs(length(vWorld.xz - rp.xy) - age * 0.9);
      col += smoothstep(0.11, 0.0, dd) * (1.0 - age / 1.8) * 0.15;
    }
  }

  // Opaque shallow water prevents the pale fog clear colour from leaking around shores as a grey halo.
  float alpha = max(mix(0.96, 1.0, smoothstep(0.0, 0.5, d)), foam);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

const _mirrorNormal = new THREE.Vector3(0, 1, 0);
const _mirrorPos = new THREE.Vector3();
const _camPos = new THREE.Vector3();
const _rot = new THREE.Matrix4();
const _look = new THREE.Vector3();
const _view = new THREE.Vector3();
const _target = new THREE.Vector3();
const _plane = new THREE.Plane();
const _clipPlane = new THREE.Vector4();
const _q = new THREE.Vector4();

export function reflectionDimensions(fullWidth: number, fullHeight: number): { width: number; height: number } {
  const scale = Math.min(0.5, 960 / Math.max(1, fullWidth), 540 / Math.max(1, fullHeight));
  return {
    width: Math.max(2, Math.round(fullWidth * scale)),
    height: Math.max(2, Math.round(fullHeight * scale)),
  };
}

export function updateMirrorCamera(
  mainCam: THREE.PerspectiveCamera,
  mirrorCam: THREE.PerspectiveCamera,
  planeY: number,
  textureMatrix: THREE.Matrix4,
  clipOffset = 0.03,
): boolean {
  mainCam.updateMatrixWorld();
  _mirrorPos.set(0, planeY, 0);
  _camPos.setFromMatrixPosition(mainCam.matrixWorld);
  if (_camPos.y <= planeY + 0.01) return false;

  _view.subVectors(_mirrorPos, _camPos).reflect(_mirrorNormal).negate().add(_mirrorPos);
  _rot.extractRotation(mainCam.matrixWorld);
  _look.set(0, 0, -1).applyMatrix4(_rot).add(_camPos);
  _target.subVectors(_mirrorPos, _look).reflect(_mirrorNormal).negate().add(_mirrorPos);

  mirrorCam.position.copy(_view);
  mirrorCam.up.set(0, 1, 0).applyMatrix4(_rot).reflect(_mirrorNormal);
  mirrorCam.lookAt(_target);
  mirrorCam.near = mainCam.near;
  mirrorCam.far = mainCam.far;
  mirrorCam.updateMatrixWorld();
  mirrorCam.projectionMatrix.copy(mainCam.projectionMatrix);
  mirrorCam.projectionMatrix.elements[8] *= -1;
  mirrorCam.projectionMatrix.elements[12] *= -1;

  textureMatrix.set(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1,
  );
  textureMatrix.multiply(mirrorCam.projectionMatrix);
  textureMatrix.multiply(mirrorCam.matrixWorldInverse);

  _mirrorPos.set(0, planeY - clipOffset, 0);
  _plane.setFromNormalAndCoplanarPoint(_mirrorNormal, _mirrorPos);
  _plane.applyMatrix4(mirrorCam.matrixWorldInverse);
  _clipPlane.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);

  const p = mirrorCam.projectionMatrix.elements;
  _q.x = (Math.sign(_clipPlane.x) + p[8]) / p[0];
  _q.y = (Math.sign(_clipPlane.y) + p[9]) / p[5];
  _q.z = -1;
  _q.w = (1 + p[10]) / p[14];
  _clipPlane.multiplyScalar(2 / _clipPlane.dot(_q));
  p[2] = _clipPlane.x;
  p[6] = _clipPlane.y;
  p[10] = _clipPlane.z + 1;
  p[14] = _clipPlane.w;
  mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
  return true;
}

export class WaterReflection {
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
  readonly matrix = new THREE.Matrix4();
  private readonly savedClear = new THREE.Color();
  private target: THREE.WebGLRenderTarget | null = null;
  private w = 0;
  private h = 0;

  get texture(): THREE.Texture | null {
    return this.target ? this.target.texture : null;
  }

  get hasTarget(): boolean {
    return this.target !== null;
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCam: THREE.PerspectiveCamera,
    planeY: number,
    fullWidth: number,
    fullHeight: number,
    hidden: readonly THREE.Object3D[],
  ): boolean {
    if (!updateMirrorCamera(mainCam, this.camera, planeY, this.matrix)) return false;
    const { width, height } = reflectionDimensions(fullWidth, fullHeight);
    if (!this.target || width !== this.w || height !== this.h) {
      this.target?.dispose();
      this.target = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        depthBuffer: true,
        stencilBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
      this.w = width;
      this.h = height;
    }
    const vis = hidden.map((o) => o.visible);
    for (const o of hidden) o.visible = false;
    const savedTarget = renderer.getRenderTarget();
    const savedTm = renderer.toneMapping;
    const savedShadowAuto = renderer.shadowMap.autoUpdate;
    const savedShadowUpdate = renderer.shadowMap.needsUpdate;
    const savedAutoClear = renderer.autoClear;
    const savedBackground = scene.background;
    const savedClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.savedClear);
    try {
      scene.background = null;
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = false;
      renderer.autoClear = true;
      renderer.setRenderTarget(this.target);
      renderer.render(scene, this.camera);
    } finally {
      scene.background = savedBackground;
      renderer.setClearColor(this.savedClear, savedClearAlpha);
      renderer.setRenderTarget(savedTarget);
      renderer.toneMapping = savedTm;
      renderer.shadowMap.autoUpdate = savedShadowAuto;
      renderer.shadowMap.needsUpdate = savedShadowUpdate;
      renderer.autoClear = savedAutoClear;
      for (let i = 0; i < hidden.length; i++) hidden[i].visible = vis[i];
    }
    return true;
  }

  release(): void {
    this.target?.dispose();
    this.target = null;
    this.w = 0;
    this.h = 0;
  }

  dispose(): void {
    this.release();
  }
}

export interface Sea {
  mesh: THREE.Mesh;
  setColors(deep: THREE.Color, shallow: THREE.Color, foam: THREE.Color): void;
  setSun(lightPos: THREE.Vector3, lightColor: THREE.Color, skyColor: THREE.Color, camPos: THREE.Vector3): void;
  setRich(rich: boolean): void;
  setReflection(tex: THREE.Texture | null, matrix?: THREE.Matrix4): void;
  ripple(x: number, z: number, t: number): void;
  update(t: number): void;
  dispose(): void;
}

export function createSea(field: LandField, segs = 176, rich = true): Sea {
  const geo = new THREE.PlaneGeometry(500, 500, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const ripples = Array.from({ length: RIPPLES }, () => new THREE.Vector3(0, 0, -100));
  const reflectMatrix = new THREE.Matrix4();
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uDeep: { value: new THREE.Color(0x3f708a) },
        uShallow: { value: new THREE.Color(0x66aab0) },
        uFoam: { value: new THREE.Color(0xf2f4f2) },
        uSky: { value: new THREE.Color(0xc3d4dc) },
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
        uReflectTex: { value: null as THREE.Texture | null },
        uReflectMatrix: { value: reflectMatrix },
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
  mat.uniforms.uReflectMatrix.value = reflectMatrix;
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
    setReflection(tex, matrix) {
      const on = tex !== null;
      const had = Boolean(mat.defines.USE_WATER_REFLECTION);
      mat.uniforms.uReflectTex.value = tex;
      if (matrix) reflectMatrix.copy(matrix);
      if (on !== had) {
        if (on) mat.defines.USE_WATER_REFLECTION = 1;
        else delete mat.defines.USE_WATER_REFLECTION;
        mat.needsUpdate = true;
      }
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
  updateLod(camera: THREE.PerspectiveCamera, viewportHeightPx: number, allowLod: boolean): void;
  dispose(): void;
}

const _cm = new THREE.Matrix4();
const _cq = new THREE.Quaternion();
const _ce = new THREE.Euler();
const _cp = new THREE.Vector3();
const _cs = new THREE.Vector3();

/** Billowy clouds drifting in a ring around the island. */
export function createClouds(mat: THREE.Material, count = 11): Clouds {
  const group = new THREE.Group();
  const variants: {
    mesh: THREE.InstancedMesh;
    lod: readonly LodLevel[];
    lodIdx: number;
    items: {
      ang: number;
      rad: number;
      speed: number;
      baseY: number;
      phase: number;
      scale: number;
      localRotY: number;
      x: number;
      y: number;
      z: number;
    }[];
  }[] = [];

  for (let v = 0; v < 3; v++) {
    const items: (typeof variants)[number]['items'] = [];
    for (let i = v; i < count; i += 3) {
      const baseY = 3.2 + hash(i, 8) * 2.0;
      const outerScale = 0.8 + hash(i, 9) * 0.55;
      const innerScale = 0.8 + hash(i, 2) * 0.35;
      items.push({
        ang: (i / count) * Math.PI * 2 + hash(i, 5),
        rad: 25 + hash(i, 6) * 11,
        speed: 0.011 + hash(i, 7) * 0.012,
        baseY,
        phase: hash(i, 10) * 6.28,
        scale: outerScale * innerScale,
        localRotY: (hash(i, 3) - 0.5) * 0.65,
        x: 0,
        y: baseY,
        z: 0,
      });
    }
    if (!items.length) continue;
    const geo = model(`cloud${v}`).parts.cloud;
    const lod = getLodChain(geo, 1.55, [18, 32]);
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    variants.push({ mesh, lod, lodIdx: 0, items });
  }

  const place = (time = 0): void => {
    for (const v of variants) {
      for (let i = 0; i < v.items.length; i++) {
        const c = v.items[i];
        c.x = Math.cos(c.ang) * c.rad;
        c.y = c.baseY + Math.sin(time * 0.35 + c.phase) * 0.14;
        c.z = Math.sin(c.ang) * c.rad;
        _ce.set(0, -c.ang + c.localRotY, 0);
        _cm.compose(_cp.set(c.x, c.y, c.z), _cq.setFromEuler(_ce), _cs.setScalar(c.scale));
        v.mesh.setMatrixAt(i, _cm);
      }
      v.mesh.instanceMatrix.needsUpdate = true;
    }
  };
  place(0);
  return {
    group,
    update(dt, time = 0) {
      for (const v of variants) for (const c of v.items) c.ang += dt * c.speed;
      place(time);
    },
    updateLod(camera, viewportHeightPx, allowLod) {
      for (const v of variants) {
        if (v.lod.length <= 1) continue;
        let next = 0;
        if (allowLod) {
          let minDist = Infinity;
          for (const c of v.items) {
            const d = Math.max(0.1, camera.position.distanceTo(_cp.set(c.x, c.y, c.z)) - 3.5 * c.scale);
            if (d < minDist) minDist = d;
          }
          next = pickLodIndex(v.lod, v.lodIdx, minDist, viewportHeightPx, camera.fov);
        }
        if (next !== v.lodIdx) {
          v.lodIdx = next;
          v.mesh.geometry = v.lod[next].geo;
        }
      }
    },
    dispose() {
      // the cloud models are shared
      for (const v of variants) v.mesh.dispose();
      group.clear();
    },
  };
}
