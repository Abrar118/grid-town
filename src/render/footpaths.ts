import * as THREE from 'three';
import { clamp, hash, smoothstep } from './hex';

/** What Footpaths needs to know about a cell (renderer fills this from terrain.byKey + game state). */
export interface PathCell {
  x: number;
  /** Tile top height. */
  y: number;
  z: number;
  /** Unlocked grass or sand. */
  walkable: boolean;
  building: boolean;
}

/** Wear added by one resident passing an edge: roughly 15 passes wear a path in fully. */
export const WEAR_PER_PASS = 0.07;
/** Wear lost per second (about 40 minutes from fully worn to grass again). */
export const WEAR_DECAY = 1 / 2400;
/** Strips stop this far from a building centre: just outside its plaza. */
export const BUILDING_CLEAR = 0.6;
/** Strips continue this far past an empty tile centre so consecutive edges overlap into a smooth path. */
const OVERLAP = 0.25;
const MAX_STRIPS = 1024;
const LIFT = 0.014;
const REBUILD_EVERY = 0.5;
const MIN_VISIBLE = 0.04;
const DECAY_REBUILD_EVERY = 30;

const edgeKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

interface Edge {
  a: string;
  b: string;
  /** Wear at `t`. */
  wear: number;
  t: number;
}

/** Soft-edged dirt strip mask: u along the path (faded ends), v across it, a little grain. */
function makeStripTexture(): THREE.DataTexture {
  const W = 64;
  const H = 16;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const across = Math.abs((y + 0.5) / H - 0.5) * 2; // 0 centre .. 1 edge
    for (let x = 0; x < W; x++) {
      const along = (x + 0.5) / W;
      const ends = smoothstep(0, 0.3, along) * smoothstep(1, 0.7, along);
      const grain = 0.78 + 0.22 * hash(x, y, 31);
      const a = smoothstep(1, 0.35, across) * ends * grain;
      const v = Math.round(clamp(a) * 255);
      const i = (y * W + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = data[i + 3] = v;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Worn dirt paths that appear between hex centres where residents keep walking. */
export class Footpaths {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly wearAttr: THREE.InstancedBufferAttribute;
  private readonly tex: THREE.DataTexture;
  private readonly geo: THREE.PlaneGeometry;
  private readonly material: THREE.Material;
  private readonly ownsMaterial: boolean;
  private edges = new Map<string, Edge>();
  private lookup: ((key: string) => PathCell | undefined) | null = null;
  private clock = 0;
  private lastBuild = -1;
  private dirty = false;

  /** `material`: optional override. The default is a lit earthy material that fades each strip by its instanced `aWear` attribute. */
  constructor(material?: THREE.Material) {
    this.tex = makeStripTexture();
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.geo.rotateX(-Math.PI / 2);
    this.wearAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STRIPS), 1);
    this.wearAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aWear', this.wearAttr);
    if (material) {
      this.material = material;
      this.ownsMaterial = false;
    } else {
      this.material = Footpaths.makeMaterial(this.tex);
      this.ownsMaterial = true;
    }
    this.mesh = new THREE.InstancedMesh(this.geo, this.material, MAX_STRIPS);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.group.add(this.mesh);
  }

  private static makeMaterial(tex: THREE.Texture): THREE.MeshLambertMaterial {
    const m = new THREE.MeshLambertMaterial({
      color: 0x8c6a46,
      alphaMap: tex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aWear;\nvarying float vWear;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWear = aWear;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vWear;')
        .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vWear;');
    };
    return m;
  }

  /** Tell Footpaths where cells are. Call after every terrain/building/land change. */
  setTerrain(lookup: (key: string) => PathCell | undefined): void {
    this.lookup = lookup;
    this.dirty = true;
    this.lastBuild = -1;
  }

  /** One resident crossed the edge between two adjacent cells (call from Walkers.onTraverse). */
  addTraversal(a: string, b: string, amount = 1): void {
    const k = edgeKey(a, b);
    let e = this.edges.get(k);
    if (!e) {
      e = { a, b, wear: 0, t: this.clock };
      this.edges.set(k, e);
    }
    e.wear = clamp(this.current(e) + WEAR_PER_PASS * amount);
    e.t = this.clock;
    this.dirty = true;
  }

  /** Current wear 0..1 of the edge between two cells. */
  wearOf(a: string, b: string): number {
    const e = this.edges.get(edgeKey(a, b));
    return e ? this.current(e) : 0;
  }

  /** Number of strips currently drawn. */
  get strips(): number {
    return this.mesh.count;
  }

  private current(e: Edge): number {
    return clamp(e.wear - (this.clock - e.t) * WEAR_DECAY);
  }

  /** Advance the clock; rebuilds the strips at most every half second and only when something changed. */
  update(dt: number): void {
    this.clock += dt;
    const since = this.clock - this.lastBuild;
    if ((this.dirty && since >= REBUILD_EVERY) || since >= DECAY_REBUILD_EVERY) this.rebuild(); // the slow fade needs a refresh too
  }

  /** Forget all wear (new game). */
  clear(): void {
    this.edges = new Map();
    this.mesh.count = 0;
    this.dirty = false;
  }

  private rebuild(): void {
    this.dirty = false;
    this.lastBuild = this.clock;
    const look = this.lookup;
    let n = 0;
    if (look) {
      for (const [k, e] of this.edges) {
        const w = this.current(e);
        if (w < MIN_VISIBLE) {
          if (w <= 0) this.edges.delete(k);
          continue;
        }
        const A = look(e.a);
        const B = look(e.b);
        if (!A || !B || !A.walkable || !B.walkable) continue;
        if (n >= MAX_STRIPS) break;
        if (this.place(n, A, B, w)) n++;
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.wearAttr.needsUpdate = true;
  }

  private place(i: number, A: PathCell, B: PathCell, wear: number): boolean {
    const dx = B.x - A.x;
    const dz = B.z - A.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return false;
    const ux = dx / len;
    const uz = dz / len;
    // distance along the edge from A where the strip starts and ends
    const s0 = A.building ? BUILDING_CLEAR : -OVERLAP;
    const s1 = len - (B.building ? BUILDING_CLEAR : -OVERLAP);
    const L = s1 - s0;
    if (L < 0.15) return false;
    const mid = (s0 + s1) / 2;
    const f = mid / len;
    const cx = A.x + dx * f;
    const cz = A.z + dz * f;
    const cy = A.y + (B.y - A.y) * f + LIFT;
    // tilt along the slope between the two tile tops
    const dy = (B.y - A.y) / len;
    const sl = Math.hypot(1, dy);
    const w = 0.13 + 0.13 * wear;
    // basis: X along the path (scaled by L), Z across (scaled by w), Y roughly up
    _x.set((ux / sl) * L, (dy / sl) * L, (uz / sl) * L);
    _z.set(-uz * w, 0, ux * w);
    _y.set((-dy * ux) / sl, 1 / sl, (-dy * uz) / sl);
    _m.makeBasis(_x, _y, _z).setPosition(cx, cy, cz);
    this.mesh.setMatrixAt(i, _m);
    this.wearAttr.setX(i, smoothstep(MIN_VISIBLE, 0.9, wear));
    return true;
  }

  dispose(): void {
    this.mesh.dispose();
    this.geo.dispose();
    this.tex.dispose();
    if (this.ownsMaterial) this.material.dispose();
  }
}

const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
