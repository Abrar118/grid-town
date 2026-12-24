import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

/**
 * Image-based light from an HDR sky (Poly Haven, CC0; see NOTICE). Its sun is clipped out of the image:
 * the game's own sun light moves with the day and casts the live shadows.
 */
let sky: THREE.DataTexture | null = null;

export async function loadSky(url = './env/sky.hdr'): Promise<void> {
  sky = await new HDRLoader().loadAsync(url);
  sky.mapping = THREE.EquirectangularReflectionMapping;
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
