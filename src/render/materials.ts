import * as THREE from 'three';
import { SURF, applySurface, type SurfaceKind } from './surface';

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
  /** Procedural surface detail to draw ('none' where textures carry it). */
  detail: SurfaceKind;
}

let simpleMaterials = false;
const SIMPLE_ROUGHNESS = 0.88;
const trackedModels = new Map<THREE.MeshStandardMaterial, ModelMaps>();
const trackedShaders = new Set<THREE.MeshStandardMaterial>();

function applyModelMaps(m: THREE.MeshStandardMaterial, maps: ModelMaps): void {
  m.map = maps.map;
  m.normalMap = simpleMaterials ? null : maps.normalMap;
  m.roughnessMap = simpleMaterials ? null : maps.roughnessMap;
  m.roughness = simpleMaterials ? SIMPLE_ROUGHNESS : 1;
  // baked in the glTF UV convention (same flip GLTFLoader applies)
  m.normalScale.set(1, -1);
}

function trackShader(m: THREE.MeshStandardMaterial): void {
  trackedShaders.add(m);
  m.addEventListener('dispose', () => {
    trackedShaders.delete(m);
    trackedModels.delete(m);
  });
}

export function isSimpleMaterials(): boolean {
  return simpleMaterials;
}

export function setSimpleMaterials(on: boolean): void {
  if (simpleMaterials === on) return;
  simpleMaterials = on;
  for (const [m, maps] of trackedModels) {
    applyModelMaps(m, maps);
    m.needsUpdate = true;
  }
  for (const m of trackedShaders) m.needsUpdate = true;
}

function patch(m: THREE.MeshStandardMaterial, foliage: boolean, snow: number, kind: SurfaceKind, detail: SurfaceKind = kind, mossShift = false): void {
  m.userData.gt = { foliage, snow, detail } satisfies GtMatMeta;
  trackShader(m);
  m.onBeforeCompile = (s) => {
    const simple = simpleMaterials;
    s.uniforms.uSnow = U.snow;
    s.uniforms.uFoliage = U.foliage;
    s.uniforms.uGtTime = U.time;
    s.uniforms.uGtClouds = U.clouds;
    s.uniforms.uGtWind = U.wind;
    if (detail !== 'none') {
      s.uniforms.uGtNoise = SURF.noise;
      s.uniforms.uGtDetail = SURF.detail;
    }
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
    s.fragmentShader = s.fragmentShader.replace(
      '#include <common>',
      `#include <common>\nuniform float uSnow;\nuniform vec3 uFoliage;\nvarying vec3 vGtW;${simple ? '' : CLOUD_GLSL}`,
    );
    if (!simple) {
      // drifting cloud shadows dim the sun only
      s.fragmentShader = s.fragmentShader.replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        {
          float gtSun = 1.0 - gtCloud(vGtW.xz);
          reflectedLight.directDiffuse *= gtSun;
          reflectedLight.directSpecular *= gtSun;
        }`,
      );
    }
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
        ${mossShift ? `{
          // Shift baked neon grass greens in model bases toward the olive-moss terrain palette.
          vec3 sg = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
          float mx = max(sg.r, max(sg.g, sg.b));
          float mn = min(sg.r, min(sg.g, sg.b));
          float dl = mx - mn;
          if (dl > 0.02 && sg.g >= sg.r && sg.g >= sg.b) {
            float sat = dl / max(mx, 1e-4);
            float hue = (2.0 + (sg.b - sg.r) / dl) / 6.0;
            float gm = smoothstep(0.20, 0.24, hue) * (1.0 - smoothstep(0.35, 0.42, hue)) * smoothstep(0.28, 0.44, sat) * smoothstep(0.25, 0.45, mx);
            if (gm > 0.001) {
              float h2 = hue - 0.038 * gm;
              float s2 = sat * (1.0 - 0.22 * gm);
              float v2 = mx * (1.0 - 0.14 * gm);
              vec3 k = clamp(abs(mod(h2 * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
              vec3 rgb2 = v2 * mix(vec3(1.0), k, s2);
              diffuseColor.rgb = pow(max(rgb2, vec3(0.0)), vec3(2.2));
            }
          }
        }` : ''}
        ${foliage ? 'diffuseColor.rgb *= uFoliage;' : ''}
        {
          vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float sm = smoothstep(0.35, 0.7, wn.y) * uSnow * ${snow.toFixed(2)};
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.97, 1.0), sm);
        }`,
    );
    if (!simple) applySurface(s, detail);
  };
  m.customProgramCacheKey = () => `gt-${foliage ? 1 : 0}-${snow}-${kind}-${detail}-${mossShift ? 1 : 0}-${simpleMaterials ? 1 : 0}`;
}

const ROUGHNESS: Record<SurfaceKind, number> = { none: 0.8, ground: 0.95, rock: 0.9, building: 0.78, foliage: 0.8 };

function standard(o: THREE.MeshStandardMaterialParameters, foliage: boolean, snow: number, kind: SurfaceKind): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ flatShading: true, roughness: ROUGHNESS[kind], metalness: 0, ...o });
  patch(m, foliage, snow, kind);
  return m;
}

export interface ModelMaps {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

const modelMats = new WeakMap<object, THREE.MeshStandardMaterial>();
const roadMats = new WeakMap<object, THREE.MeshStandardMaterial>();
const harborMats = new WeakMap<object, THREE.MeshStandardMaterial>();
const untextured: (THREE.MeshStandardMaterial | undefined)[] = [];

/**
 * Material of a Blender model: its baked colour (with soft shadows and bounce light), normal and roughness maps,
 * lit live by the sun and sky. Cached and shared for the life of the page.
 */
export function modelMaterial(maps: ModelMaps | undefined, foliage: boolean): THREE.MeshStandardMaterial {
  const slot = foliage ? 1 : 0;
  const key = maps ? (foliage ? maps.normalMap : maps.map) : null;
  let m = key ? modelMats.get(key) : untextured[slot];
  if (m) return m;
  // foliage cards are seen from both sides
  m = new THREE.MeshStandardMaterial({ metalness: 0, roughness: 1, side: foliage ? THREE.DoubleSide : THREE.FrontSide });
  if (maps) {
    trackedModels.set(m, maps);
    applyModelMaps(m, maps);
  }
  // the textures already carry the surface detail; shift baked base greens to match the olive-moss terrain
  patch(m, foliage, 0.95, foliage ? 'foliage' : 'building', 'none', true);
  if (key) modelMats.set(key, m);
  else untextured[slot] = m;
  return m;
}

/** Roads and rails keep only a light dusting of snow so they stay clearly readable in winter. */
export function roadMaterial(maps: ModelMaps | undefined): THREE.MeshStandardMaterial {
  if (!maps) return modelMaterial(undefined, false);
  let m = roadMats.get(maps.map);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ metalness: 0, roughness: 1, side: THREE.FrontSide });
  trackedModels.set(m, maps);
  applyModelMaps(m, maps);
  patch(m, false, 0.18, 'building', 'none');
  roadMats.set(maps.map, m);
  return m;
}

/** Harbor material: softens the mirror-smooth blue dock water so moonlight never blows it out to white. */
export function harborMaterial(maps: ModelMaps | undefined): THREE.MeshStandardMaterial {
  if (!maps) return modelMaterial(undefined, false);
  let m = harborMats.get(maps.map);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ metalness: 0, roughness: 1, side: THREE.FrontSide });
  trackedModels.set(m, maps);
  applyModelMaps(m, maps);
  patch(m, false, 0.95, 'building', 'none', true);
  const base = m.onBeforeCompile.bind(m);
  const baseKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => {
    base(s, r);
    s.uniforms.uGtNight = U.night;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGtNight;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 hwn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          if (hwn.y > 0.78 && diffuseColor.b > diffuseColor.r * 1.18 && diffuseColor.g > diffuseColor.r * 1.08) {
            roughnessFactor = max(roughnessFactor, 0.85);
            diffuseColor.rgb *= mix(1.0, 0.45, uGtNight);
          }
        }`,
      );
  };
  m.customProgramCacheKey = () => `${baseKey()}-harbor-water`;
  harborMats.set(maps.map, m);
  return m;
}

/** Tiling ground textures, one array layer per ground type (tools/models/textures.py). */
export const GROUND = { color: { value: null as THREE.Texture | null }, normal: { value: null as THREE.Texture | null } };
export const LAYER = { grass: 0, sand: 1, forest: 2, rock: 3, soil: 4 } as const;

/**
 * Textured ground, projected from world space. The layer comes from the `aLayer` instance attribute, or is
 * fixed. The instance colour stays in charge of the hue; the texture varies it and adds relief.
 */
export function groundMaterial(o: THREE.MeshStandardMaterialParameters, foliage: boolean, snow: number, layer?: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: ROUGHNESS.ground, metalness: 0, flatShading: true, ...o });
  patch(m, foliage, snow, 'ground', 'none');
  // for the ray tracer: the layer is fixed, or read from the aLayer instance attribute
  m.userData.gtGround = { layer };
  const base = m.onBeforeCompile.bind(m);
  const baseKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (s, r) => {
    base(s, r);
    s.uniforms.uGtGround = GROUND.color;
    s.uniforms.uGtGroundN = GROUND.normal;
    if (!GROUND.color.value) return;
    const simple = simpleMaterials;
    const fixed = layer !== undefined;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${fixed ? '' : 'attribute float aLayer;'}\nvarying float vGtLayer;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGtLayer = ${fixed ? layer.toFixed(1) : 'aLayer'};`);
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nprecision highp sampler2DArray;\nuniform sampler2DArray uGtGround;${simple ? '' : '\nuniform sampler2DArray uGtGroundN;'}\nvarying float vGtLayer;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        simple
          ? `#include <normal_fragment_maps>
        vec3 gtTint;
        {
          vec3 gwn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          bool flat_ = abs(gwn.y) > 0.6;
          vec2 guv = (flat_ ? vGtW.xz : vec2(vGtW.x + vGtW.z, vGtW.y)) * 0.6;
          vec3 at = vec3(guv, floor(vGtLayer + 0.5));
          gtTint = texture(uGtGround, at).rgb * 2.0;
        }`
          : `#include <normal_fragment_maps>
        vec3 gtTint;
        {
          vec3 gwn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          bool flat_ = abs(gwn.y) > 0.6;
          vec2 guv = (flat_ ? vGtW.xz : vec2(vGtW.x + vGtW.z, vGtW.y)) * 0.6;
          vec3 at = vec3(guv, floor(vGtLayer + 0.5));
          // a second, larger sample hides the tiling
          gtTint = texture(uGtGround, at).rgb * 2.0 * (0.55 + 0.9 * texture(uGtGround, vec3(guv.yx * 0.23, at.z)).g);
          if (flat_) {
            vec3 nm = texture(uGtGroundN, at).xyz * 2.0 - 1.0;
            vec3 wn = normalize(gwn + vec3(nm.x, 0.0, -nm.y) * 0.8);
            normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
          }
        }`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ndiffuseColor.rgb *= gtTint;');
  };
  m.customProgramCacheKey = () => `${baseKey()}-ground-${layer ?? 'attr'}-${GROUND.color.value ? 1 : 0}`;
  return m;
}

export interface Mats {
  /** Tile top slabs (instance colour, foliage tint, snow). */
  top: THREE.MeshStandardMaterial;
  /** Earth skirt (vertex gradient x instance colour). */
  skirt: THREE.MeshStandardMaterial;
  /** Buildings and props (vertex colours, snow on tops). */
  lit: THREE.MeshStandardMaterial;
  /** Trees, tufts (vertex colours, foliage tint, snow). */
  foliage: THREE.MeshStandardMaterial;
  /** Mountains (vertex colours, light frost). */
  rock: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;
  /** Light lines of the Nuclear Age, in their own colours (vertex colours). */
  neon: THREE.MeshBasicMaterial;
  /** Window panes and lanterns: cloned per building, emissive intensity follows U.night. */
  win: THREE.MeshLambertMaterial;
  /** Resident bodies and heads (instance colours). */
  walker: THREE.MeshStandardMaterial;
  /** Tiny warm lantern glow carried by residents at night. */
  lantern: THREE.MeshBasicMaterial;
  /** Fireflies drifting over gardens at night. */
  firefly: THREE.MeshBasicMaterial;
  /** Greenhouse glass (vertex colours, translucent). */
  glass: THREE.MeshStandardMaterial;
  /** Station roof glass: rougher, so its curve does not flare under the moon. */
  dome: THREE.MeshStandardMaterial;
  pond: THREE.MeshLambertMaterial;
  cloud: THREE.MeshStandardMaterial;
  ghostGlow: THREE.MeshBasicMaterial;
  dispose(): void;
}

export function makeMats(): Mats {
  const top = groundMaterial({ color: 0xffffff, flatShading: false }, true, 0.92);
  const skirt = groundMaterial({ vertexColors: true, color: 0xffffff }, false, 0, LAYER.soil);
  const lit = standard({ vertexColors: true }, false, 0.95, 'building');
  const foliage = standard({ vertexColors: true }, true, 0.95, 'foliage');
  const rock = standard({ vertexColors: true }, false, 0.6, 'rock');
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd27a).multiplyScalar(1.35), toneMapped: false });
  const neon = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1, 1, 1).multiplyScalar(1.35), toneMapped: false });
  const win = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0xffb54a, emissiveIntensity: 0 });
  const walker = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const lantern = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc766).multiplyScalar(1.4), toneMapped: false });
  const firefly = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xd6ff72).multiplyScalar(1.45), toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
  const glass = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.16,
    metalness: 0.15,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    emissive: 0x14262e,
  });
  const dome = glass.clone();
  dome.roughness = 0.45;
  const pond = new THREE.MeshLambertMaterial({
    color: 0x4cc4d4,
    emissive: 0x0a4452,
    transparent: true,
    opacity: 0.95,
    flatShading: true,
  });
  pond.userData.gtPond = true;
  // Ponds: pale shallows into a deep middle, slow ripples that catch the sky and sun, a thin wet edge.
  pond.onBeforeCompile = (s) => {
    s.uniforms.uGtTime = U.time;
    s.uniforms.uGtClouds = U.clouds;
    s.uniforms.uGtNight = U.night;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGtW;\nvarying vec2 vGtL;')
      .replace(
        '#include <project_vertex>',
        `vec4 gtPondW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          gtPondW = instanceMatrix * gtPondW;
        #endif
        vGtW = (modelMatrix * gtPondW).xyz;
        vGtL = transformed.xz;
        #include <project_vertex>`,
      );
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
  const cloud = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, emissive: 0x3c4450, roughness: 1 });
  const ghostGlow = new THREE.MeshBasicMaterial({ color: 0xbfffd0, transparent: true, opacity: 0.6, depthWrite: false });
  const all = [top, skirt, lit, foliage, rock, glow, neon, win, walker, lantern, firefly, glass, dome, pond, cloud, ghostGlow];
  return { top, skirt, lit, foliage, rock, glow, neon, win, walker, lantern, firefly, glass, dome, pond, cloud, ghostGlow, dispose: () => all.forEach((m) => m.dispose()) };
}
