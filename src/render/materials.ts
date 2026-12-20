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
};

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
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow;\nuniform vec3 uFoliage;\nuniform float uGtLook;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${sheenGlsl(kind)}`)
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + totalEmissiveRadiance;',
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
    opacity: 0.92,
    flatShading: true,
  });
  const cloud = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xb8c0cc, flatShading: true });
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
