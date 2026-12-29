/**
 * The Blender-built models (public/models, made by tools/models). Load them once with `loadModels`
 * before anything is drawn; after that every lookup is synchronous and the data is shared.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ensureLodReady } from './lod';
import { GROUND, harborMaterial, modelMaterial, roadMaterial, type Mats, type ModelMaps } from './materials';

const TWO_LEVEL = ['fishinghut', 'shrine', 'granary', 'pasture', 'smithy', 'inn', 'chapel', 'factory', 'tenement', 'reactor', 'exchange'];
const THREE_LEVEL = ['cottage', 'garden', 'market', 'farm', 'workshop', 'habspire'];
const ONE_LEVEL = ['teahouse', 'school', 'lighthouse', 'well', 'potter', 'quarry', 'watchtower', 'windmill', 'castle', 'harbor', 'railstation', 'park', 'hospital', 'solar',
  // the Nuclear Age
  'coalplant', 'hydro', 'caskyard', 'vault', 'isotopelab', 'shelter', 'skyfarm', 'maglevhub', 'megacity'];

export const BUILDING_MODELS: readonly string[] = [
  ...THREE_LEVEL.flatMap((k) => [`${k}1`, `${k}2`, `${k}3`]),
  ...TWO_LEVEL.flatMap((k) => [`${k}1`, `${k}2`]),
  ...ONE_LEVEL.map((k) => `${k}1`),
];

/** Models with baked textures that are not buildings. */
const SCENERY = [
  'pine0', 'pine1', 'pine2', 'tree0', 'tree1', 'tree2', 'mountain0', 'mountain1', 'mountain2', 'rock0', 'tradeboat0', 'sailboat0',
  'bridge0', 'bridge1', 'bridge2', 'bridge3', 'bridge4', 'bridge5', 'pier0', 'hotground0',
  'roadstub0', 'roadhub0', 'railstub0', 'railhub0', 'maglevtrack0', 'maglevpylon0', 'maglevstop0',
];
/** Vertex-coloured models (no textures). */
const PLAIN = ['villager0', 'tuft0', 'flower0', 'cloud0', 'cloud1', 'cloud2', 'maglevnose0', 'maglevcar0', 'train0', 'traincar0', 'trainwagon0', 'car0', 'car1', 'truck0'];
/** These also have a baked contact shadow for the ground around them. */
// the Megacity covers its island: there is no ground around it to shade
const SHADOWED = new Set([...BUILDING_MODELS.filter((n) => n !== 'megacity1'), 'pine0', 'pine1', 'pine2', 'tree0', 'tree1', 'tree2']);

export interface ModelAsset {
  /** Geometry per part: lit, leaf, win, glow, glass, sails, body, head, ... */
  parts: Record<string, THREE.BufferGeometry>;
  maps?: ModelMaps;
  shadow?: THREE.Texture;
}

export type ReadFile = (file: string) => Promise<ArrayBuffer>;
export type ReadTexture = (file: string, srgb: boolean) => Promise<THREE.Texture>;

const assets = new Map<string, ModelAsset>();

/** `texture` is left out in tests, which only need the geometry. */
export async function loadModels(read: ReadFile, texture?: ReadTexture, onProgress?: (done: number, total: number) => void): Promise<void> {
  const names = [...BUILDING_MODELS, ...SCENERY, ...PLAIN].filter((n) => !assets.has(n));
  const gltf = new GLTFLoader();
  let done = 0;
  let next = 0;
  const one = async (name: string): Promise<void> => {
    const textured = !PLAIN.includes(name);
    const tex = (suffix: string, srgb: boolean) => (texture ? texture(`${name}_${suffix}.webp`, srgb) : Promise.resolve(undefined));
    const [buf, map, normalMap, roughnessMap, shadow] = await Promise.all([
      read(`${name}.glb`),
      textured ? tex('c', true) : undefined,
      textured ? tex('n', false) : undefined,
      textured ? tex('r', false) : undefined,
      SHADOWED.has(name) ? tex('s', false) : undefined,
    ]);
    const scene = (await gltf.parseAsync(buf, '')).scene;
    const parts: ModelAsset['parts'] = {};
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.userData.shared = true;
      parts[mesh.name] = mesh.geometry;
    });
    // maglevstop0's dark-blue canopy skylights are packed inside its `win` mesh; move them to `pane` so they never glow orange at night.
    if (name === 'maglevstop0' && parts.win) {
      const split = splitCanopySkylights(parts.win);
      if (split) {
        parts.win = split.lamps;
        parts.pane = split.skylights;
      }
    }
    const maps = map && normalMap && roughnessMap ? { map, normalMap, roughnessMap } : undefined;
    assets.set(name, { parts, maps, shadow });
    onProgress?.(++done, names.length);
  };
  const worker = async (): Promise<void> => {
    while (next < names.length) await one(names[next++]);
  };
  await Promise.all([ensureLodReady(), ...Array.from({ length: 8 }, worker)]);
}

const GROUND_LAYERS = 5;

/** Turns a strip of square layers (stacked top to bottom) into an array texture. */
async function arrayTexture(url: string): Promise<THREE.DataArrayTexture> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const data = new Uint8Array(ctx.getImageData(0, 0, img.width, img.height).data.buffer);
  const tex = new THREE.DataArrayTexture(data, img.width, img.height / GROUND_LAYERS, GROUND_LAYERS);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export async function loadGround(base = './models/'): Promise<void> {
  [GROUND.color.value, GROUND.normal.value] = await Promise.all([arrayTexture(`${base}ground_c.webp`), arrayTexture(`${base}ground_n.webp`)]);
}

export function model(name: string): ModelAsset {
  const a = assets.get(name);
  if (!a) throw new Error(`model "${name}" is not loaded`);
  return a;
}

const ROAD_MODELS = new Set(['roadstub0', 'roadhub0', 'railstub0', 'railhub0']);

/** The textured material of a model (tests run without textures and get a plain one). */
export function materialFor(name: string, part: 'lit' | 'leaf'): THREE.MeshStandardMaterial {
  if (part === 'lit' && ROAD_MODELS.has(name)) return roadMaterial(model(name).maps);
  if (part === 'lit' && name === 'harbor1') return harborMaterial(model(name).maps);
  return modelMaterial(model(name).maps, part === 'leaf');
}

/** Split dark-blue upward-facing canopy skylights out of a `win` mesh so only real warm lamps emit at night. */
function splitCanopySkylights(src: THREE.BufferGeometry): { lamps: THREE.BufferGeometry; skylights: THREE.BufferGeometry } | null {
  const pos = src.getAttribute('position');
  const col = src.getAttribute('color');
  const nrm = src.getAttribute('normal');
  if (!pos || !col) return null;
  const idx = src.getIndex();
  const count = idx ? idx.count : pos.count;
  const lampIdx: number[] = [];
  const skyIdx: number[] = [];
  for (let i = 0; i < count; i += 3) {
    const a = idx ? idx.getX(i) : i;
    const b = idx ? idx.getX(i + 1) : i + 1;
    const c = idx ? idx.getX(i + 2) : i + 2;
    const isCool = col.getX(a) < col.getZ(a);
    const isUp = !nrm || nrm.getY(a) > 0.6;
    if (isCool && isUp) skyIdx.push(a, b, c);
    else lampIdx.push(a, b, c);
  }
  if (!skyIdx.length) return null;
  const sub = (list: number[]): THREE.BufferGeometry => {
    const g = src.clone();
    g.setIndex(list);
    g.userData.shared = true;
    return g;
  };
  return { lamps: sub(lampIdx), skylights: sub(skyIdx) };
}

/** Material of one part of a model, for meshes built outside the building factory (bridges, ways, trains). */
export function partMaterial(name: string, part: string, mats: Mats): THREE.Material {
  if (part === 'glow') return model(name).parts.glow.getAttribute('color') ? mats.neon : mats.glow;
  if (part === 'glass') return mats.glass;
  if (part === 'pane') return mats.lit;
  // vehicles are vertex-coloured; 'body' is their tintable paint
  if (part === 'body') return mats.walker;
  // lit up after dusk by the renderer
  if (part === 'win') return mats.win;
  if (PLAIN.includes(name)) return mats.lit;
  return materialFor(name, part === 'leaf' ? 'leaf' : 'lit');
}

// ---------- contact shadows ----------
const shadowMats = new Map<string, THREE.MeshBasicMaterial>();
let shadowGeo: THREE.BufferGeometry | null = null;
/** Matches the plane the shadow was baked on (tools/models/bake.py). */
const SHADOW_SIZE = 1.9;

/** Flat decal geometry and material that darken the ground around a model. */
export function contactShadow(name: string, lift = 0.006): { geo: THREE.BufferGeometry; mat: THREE.MeshBasicMaterial } | null {
  const tex = model(name).shadow;
  if (!tex) return null;
  shadowGeo ??= new THREE.PlaneGeometry(SHADOW_SIZE, SHADOW_SIZE).rotateX(-Math.PI / 2);
  shadowGeo.userData.shared = true;
  let mat = shadowMats.get(name);
  if (!mat) {
    // multiply: white leaves the ground as it is, grey darkens it
    mat = new THREE.MeshBasicMaterial({
      map: tex,
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: true,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    mat.userData.liftY = lift;
    shadowMats.set(name, mat);
  }
  return { geo: shadowGeo, mat };
}

/** Loaders for the browser: files are served from ./models/. */
export function browserReaders(base = './models/'): { read: ReadFile; texture: ReadTexture } {
  const loader = new THREE.TextureLoader();
  return {
    read: async (file) => {
      const res = await fetch(base + file);
      if (!res.ok) throw new Error(`could not load ${file} (${res.status})`);
      return res.arrayBuffer();
    },
    texture: async (file, srgb) => {
      const t = await loader.loadAsync(base + file);
      t.flipY = false;
      t.anisotropy = 4;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    },
  };
}
