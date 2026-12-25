import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

/**
 * Image-based light from an HDR sky (Poly Haven, CC0; see NOTICE). Its sun is clipped out of the image:
 * the game's own sun light moves with the day and casts the live shadows.
 */
let sky: THREE.DataTexture | null = null;
let light: SkyLight | null = null;

/** Cosine-weighted mean radiance of the sky for surfaces facing straight up and straight down. */
export interface SkyLight {
  up: THREE.Color;
  down: THREE.Color;
}

/** `data` is an RGBA equirectangular image, top row first (as HDRLoader gives it). */
export function hemisphereRadiance(data: ArrayLike<number>, width: number, height: number, decode: (v: number) => number = (v) => v): SkyLight {
  const up = [0, 0, 0];
  const down = [0, 0, 0];
  let upW = 0;
  let downW = 0;
  for (let y = 0; y < height; y++) {
    const elevation = (0.5 - (y + 0.5) / height) * Math.PI;
    const cos = Math.sin(elevation); // cosine to the up axis
    const w = Math.abs(cos) * Math.cos(elevation); // times the row's solid angle
    const out = cos > 0 ? up : down;
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) out[c] += decode(data[o + c]) * w;
    }
    if (cos > 0) upW += w * width;
    else downW += w * width;
  }
  const colour = (c: number[], w: number) => new THREE.Color(c[0] / w, c[1] / w, c[2] / w);
  return { up: colour(up, upW), down: colour(down, downW) };
}

/** The sky image's ambient light, for renderers that cannot sample it (the ray tracer). */
export const skyLight = (): SkyLight | null => light;

export async function loadSky(url = './env/sky.hdr'): Promise<void> {
  sky = await new HDRLoader().loadAsync(url);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  const { data, width, height } = sky.image as { data: ArrayLike<number>; width: number; height: number };
  light = hemisphereRadiance(data, width, height, sky.type === THREE.HalfFloatType ? THREE.DataUtils.fromHalfFloat : undefined);
}

/** Prefiltered environment map for one WebGL renderer, or null when no sky was loaded (tests). */
export function skyEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  if (!sky) return null;
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(sky).texture;
  pm.dispose();
  return env;
}

/** The sky image is a midday one, so it fades towards night and warms down at dawn and dusk. */
export function envIntensity(look: { night: number; twilight: number }): number {
  return 0.55 * (1 - 0.82 * look.night) * (1 - 0.3 * look.twilight);
}
