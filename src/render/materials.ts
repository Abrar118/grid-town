import * as THREE from 'three';
import { applySurface, SURF, type SurfaceKind } from './surface';

/** Uniforms shared by every patched material (season snow + foliage tint). */
export const U = {
  snow: { value: 0 },
  foliage: { value: new THREE.Color(1, 1, 1) },
  /** 0..1 lighthouse beam strength (stormy / dark seasons). */
  beam: { value: 0 },
  /** 0 (day) .. 1 (night): window glow, lighthouse beam, sea sparkle. Driven by the day/night cycle. */
  night: { value: 0 },
  /** Seconds, for wind and drifting cloud shadows. */
  time: { value: 0 },
  /** 0..1 strength of the cloud shadows that drift over land and sea (0 with ambient effects off). */
  clouds: { value: 0 },
  /** 0..1 wind in the trees and grass (0 with ambient effects off). */
  wind: { value: 0 },
};

/** `float gtCloud(vec2 xz)`: 0 in the sun .. 1 under a cloud. Shared by land and sea so shadows cross the shore. */
export const CLOUD_GLSL = /* glsl */ `
  uniform float uGtTime;
  uniform float uGtClouds;
  float gtH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float gtN(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(gtH(i), gtH(i + vec2(1.0, 0.0)), f.x), mix(gtH(i + vec2(0.0, 1.0)), gtH(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float gtCloud(vec2 xz) {
    vec2 p = xz * 0.17 + uGtTime * vec2(0.045, 0.024);
    return smoothstep(0.46, 0.66, gtN(p) * 0.68 + gtN(p * 2.7 + 7.0) * 0.32) * uGtClouds;
  }`;

export interface GtMatMeta {
  foliage: boolean;
  snow: number;
  kind: SurfaceKind;
}

/** Per-kind sheen: [sun spec strength, spec power, sky/ground reflection, rim]. Subtle: colour identity stays Lambert. */
const SHEEN: Record<SurfaceKind, [number, number, number, number]> = {
  none: [0, 8, 0, 0],
  ground: [0.035, 14, 0.035, 0.05],
  rock: [0.05, 10, 0.03, 0.08],
  building: [0.15, 26, 0.12, 0.14],
  foliage: [0.06, 10, 0.05, 0.12],
};

/**
 * Analytic "IBL-lite" for Lambert: Blinn sun sheen (masked by the real sun shadow), a sky/ground gradient
 * reflection from the hemisphere light, and a sky-coloured fresnel rim. No textures, one uniform branch.
 */
function sheenGlsl(kind: SurfaceKind): string {
  const [ks, pw, kr, kf] = SHEEN[kind];
  if (kind === 'none') return '';
  return `
    #if NUM_DIR_LIGHTS > 0 && NUM_HEMI_LIGHTS > 0
    if (uGtLook > 0.5) {
      vec3 shV = normalize(vViewPosition);
      vec3 shN = normal;
      float shNV = clamp(dot(shN, shV), 0.0, 1.0);
      float shFr = pow(1.0 - shNV, 3.0);
      DirectionalLight shL = directionalLights[0];
      float shNL = max(dot(shN, shL.direction), 0.0);
      float shLit = clamp(dot(reflectedLight.directDiffuse, vec3(0.333)) / max(shNL * dot(shL.color * diffuseColor.rgb, vec3(0.333)) * RECIPROCAL_PI, 1e-4), 0.0, 1.0);
      float shNH = max(dot(shN, normalize(shL.direction + shV)), 0.0);
      vec3 shSpec = shL.color * pow(shNH, ${pw.toFixed(1)}) * ${ks.toFixed(3)} * shLit * shNL;
      vec3 shR = inverseTransformDirection(reflect(-shV, shN), viewMatrix);
      HemisphereLight shH = hemisphereLights[0];
      vec3 shEnv = mix(shH.groundColor, shH.skyColor, smoothstep(-0.3, 0.7, shR.y));
      shSpec += shEnv * (shFr * 0.5 + 0.2) * ${kr.toFixed(3)};
      shSpec += shH.skyColor * shFr * ${kf.toFixed(3)} * (0.4 + 0.6 * shLit);
      reflectedLight.directSpecular += shSpec;
    }
    #endif`;
}

function patch(m: THREE.MeshLambertMaterial, foliage: boolean, snow: number, kind: SurfaceKind): void {
  m.userData.gt = { foliage, snow, kind } satisfies GtMatMeta;
  m.onBeforeCompile = (s) => {
    s.uniforms.uSnow = U.snow;
    s.uniforms.uFoliage = U.foliage;
    s.uniforms.uGtLook = SURF.look;
    s.uniforms.uGtTime = U.time;
    s.uniforms.uGtClouds = U.clouds;
    s.uniforms.uGtWind = U.wind;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGtW;\nuniform float uGtTime;\nuniform float uGtWind;')
      .replace(
        '#include <project_vertex>',
        `vec4 gtw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          gtw = instanceMatrix * gtw;
        #endif
        vGtW = (modelMatrix * gtw).xyz;
        ${foliage && kind === 'foliage' ? `{
          // wind: gusts roll across the island, treetops and grass tips move most
          float gust = 0.6 + 0.4 * sin(vGtW.x * 0.35 + vGtW.z * 0.2 - uGtTime * 0.7);
          float bend = smoothstep(0.3, 1.7, vGtW.y) * 0.085 * gust * uGtWind;
          transformed.x += (sin(uGtTime * 1.7 + vGtW.x * 0.9 + vGtW.z * 0.6) + 0.35 * sin(uGtTime * 4.3 + vGtW.z * 2.6)) * bend;
          transformed.z += sin(uGtTime * 1.3 + vGtW.z * 1.1) * bend * 0.6;
        }` : ''}
        #include <project_vertex>`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow;\nuniform vec3 uFoliage;\nuniform float uGtLook;\nvarying vec3 vGtW;' + CLOUD_GLSL)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${sheenGlsl(kind)}`)
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        'vec3 outgoingLight = (reflectedLight.directDiffuse + reflectedLight.directSpecular) * (1.0 - gtCloud(vGtW.xz)) + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        ${foliage ? 'diffuseColor.rgb *= uFoliage;' : ''}
        {
          vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float sm = smoothstep(0.35, 0.7, wn.y) * uSnow * ${snow.toFixed(2)};
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.97, 1.0), sm);
        }`,
      );
    applySurface(s, kind);
  };
  m.customProgramCacheKey = () => `gt-${foliage ? 1 : 0}-${snow}-${kind}`;
}

function lambert(o: THREE.MeshLambertMaterialParameters, foliage: boolean, snow: number, kind: SurfaceKind): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ flatShading: true, ...o });
  patch(m, foliage, snow, kind);
  return m;
}

export interface Mats {
  /** Tile top slabs (instance colour, foliage tint, snow). */
  top: THREE.MeshLambertMaterial;
  /** Earth skirt (vertex gradient x instance colour). */
  skirt: THREE.MeshLambertMaterial;
  /** Buildings and props (vertex colours, snow on tops). */
  lit: THREE.MeshLambertMaterial;
  /** Trees, tufts (vertex colours, foliage tint, snow). */
  foliage: THREE.MeshLambertMaterial;
  /** Mountains (vertex colours, light frost). */
  rock: THREE.MeshLambertMaterial;
  glow: THREE.MeshBasicMaterial;
  /** Window panes and lanterns: cloned per building, emissive intensity follows U.night. */
  win: THREE.MeshLambertMaterial;
  /** Resident bodies and heads (instance colours). */
  walker: THREE.MeshLambertMaterial;
  /** Tiny warm lantern glow carried by residents at night. */
  lantern: THREE.MeshBasicMaterial;
  /** Fireflies drifting over gardens at night. */
  firefly: THREE.MeshBasicMaterial;
  /** Greenhouse glass (vertex colours, translucent). */
  glass: THREE.MeshLambertMaterial;
  pond: THREE.MeshLambertMaterial;
  cloud: THREE.MeshLambertMaterial;
  ghostLit: THREE.MeshLambertMaterial;
  ghostGlow: THREE.MeshBasicMaterial;
  dispose(): void;
}

export function makeMats(): Mats {
  const top = lambert({ color: 0xffffff }, true, 0.92, 'ground');
  const skirt = lambert({ vertexColors: true, color: 0xffffff }, false, 0, 'ground');
  const lit = lambert({ vertexColors: true }, false, 0.95, 'building');
  const foliage = lambert({ vertexColors: true }, true, 0.95, 'foliage');
  const rock = lambert({ vertexColors: true }, false, 0.6, 'rock');
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd27a).multiplyScalar(1.35), toneMapped: false });
  const win = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0xffb54a, emissiveIntensity: 0 });
  const walker = new THREE.MeshLambertMaterial({ flatShading: true });
  const lantern = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc766).multiplyScalar(1.4), toneMapped: false });
  const firefly = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xd6ff72).multiplyScalar(1.45), toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
  const glass = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    emissive: 0x1a3a46,
  });
  const pond = new THREE.MeshLambertMaterial({
    color: 0x4cc4d4,
    emissive: 0x0a4452,
    transparent: true,
    opacity: 0.95,
    flatShading: true,
  });
  // Ponds: pale shallows into a deep middle, slow ripples that catch the sky and sun, a thin wet edge.
  pond.onBeforeCompile = (s) => {
    s.uniforms.uGtTime = U.time;
    s.uniforms.uGtClouds = U.clouds;
    s.uniforms.uGtNight = U.night;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGtW;\nvarying vec2 vGtL;')
      .replace('#include <project_vertex>', 'vGtW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGtL = transformed.xz;\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vGtW;\nvarying vec2 vGtL;\nuniform float uGtNight;${CLOUD_GLSL}`)
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `float pr = length(vGtL) / 0.86;
        vec2 pw = vGtW.xz * 5.0;
        float r1 = gtN(pw + vec2(uGtTime * 0.45, uGtTime * 0.2));
        float r2 = gtN(pw * 1.7 - vec2(uGtTime * 0.3, uGtTime * 0.5));
        float rip = r1 * 0.6 + r2 * 0.4;
        vec3 lit = (reflectedLight.directDiffuse * (1.0 - gtCloud(vGtW.xz)) + reflectedLight.indirectDiffuse);
        vec3 outgoingLight = lit * mix(vec3(0.42, 0.62, 0.78), vec3(1.05, 1.05, 0.92), smoothstep(0.15, 1.0, pr + (rip - 0.5) * 0.35)) + totalEmissiveRadiance * 0.6;
        float line = smoothstep(0.055, 0.0, abs(rip - 0.52)) * 0.16;
        float glint = smoothstep(0.72, 0.86, rip);
        outgoingLight += (vec3(0.8, 0.95, 1.0) * line + vec3(1.0, 0.97, 0.88) * glint * 0.55) * (1.0 - 0.6 * uGtNight);
        outgoingLight = mix(outgoingLight, vec3(0.9, 0.98, 0.96) * (1.0 - 0.65 * uGtNight), smoothstep(0.9, 0.97, pr + (rip - 0.5) * 0.08) * 0.55);`,
      );
  };
  const cloud = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x3c4450, flatShading: false });
  const ghostLit = new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    emissive: 0x2a7a3a,
  });
  const ghostGlow = new THREE.MeshBasicMaterial({ color: 0xbfffd0, transparent: true, opacity: 0.6, depthWrite: false });
  const all = [top, skirt, lit, foliage, rock, glow, win, walker, lantern, firefly, glass, pond, cloud, ghostLit, ghostGlow];
  return { top, skirt, lit, foliage, rock, glow, win, walker, lantern, firefly, glass, pond, cloud, ghostLit, ghostGlow, dispose: () => all.forEach((m) => m.dispose()) };
}
