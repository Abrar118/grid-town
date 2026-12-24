import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

/**
 * Side-by-side test of realistic (PBR) shading. Open the game with `?pbr` in the address
 * (for example http://localhost:5173/?pbr) to light the scene with an HDR sky image and draw
 * cottages with MeshStandardMaterial. Everything else keeps its current Lambert look.
 * Sky image: Poly Haven "Quarry 01" (CC0), as shipped in the three.js repo.
 */
export const PBR_TEST = typeof location !== 'undefined' && new URLSearchParams(location.search).has('pbr');

let mat: THREE.MeshStandardMaterial | null = null;

/** One shared material for every cottage in the test: vertex colours, soft roughness, no metal. */
export function pbrMaterial(): THREE.MeshStandardMaterial {
  mat ??= new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.6, metalness: 0 });
  return mat;
}

/** Load the HDR sky and use it as image-based light. Only materials that read scene.environment (PBR) see it. */
export function loadPbrSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
  if (!PBR_TEST) return;
  new HDRLoader().load('./pbr-test/quarry_01_1k.hdr', (tex) => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromEquirectangular(tex).texture;
    scene.environmentIntensity = 0.9;
    tex.dispose();
    pm.dispose();
  });
}
