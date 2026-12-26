/**
 * Faction flags: a pole at the edge of a hex with a waving cloth, and the overlord's smaller flag above it.
 * Three instanced draw calls in all. The cloth waves in the vertex shader; its own geometry already holds a
 * wave, so it also looks right standing still (the ray tracer).
 */
import * as THREE from 'three';
import { colored } from './geom';
import { hash, keyOf } from './hex';
import type { Mats } from './materials';
import type { FlagView } from './people-types';

const MAX = 32;
const W = 0.62;
const H = 0.4;
const POLE = 1.6;
const POLE_OVER = 2.02;
const OVER_SCALE = 0.62;
/** Front-left corner of the hex, clear of the building in the middle. */
const EDGE_X = -0.68;
const EDGE_Z = 0.4;

const AMP = 0.075;
const K = 10;

/** A swallow-tailed cloth hanging from its top left corner. */
function clothGeom(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(W, H, 8, 4).translate(W / 2, -H / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / W;
    // cut a notch into the free end and hold a standing wave
    const notch = u * u * u * (1 - Math.abs((p.getY(i) + H / 2) / (H / 2))) * W * 0.24;
    p.setX(i, p.getX(i) - notch);
    p.setZ(i, Math.sin((u * W) * K) * AMP * u);
  }
  g.deleteAttribute('uv');
  return g;
}

export class Flags {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly poles: THREE.InstancedMesh;
  private readonly knobs: THREE.InstancedMesh;
  private readonly cloths: THREE.InstancedMesh;
  private readonly clothMat: THREE.MeshStandardMaterial;
  private readonly m = new THREE.Matrix4();
  private readonly c = new THREE.Color();
  private readonly v = new THREE.Vector3();

  constructor(mats: Mats, private readonly topOf: (key: string) => { x: number; y: number; z: number } | undefined) {
    const pole = colored(new THREE.CylinderGeometry(0.026, 0.036, 1, 6).translate(0, 0.5, 0), 0x8a5a34, 0.06);
    const knob = colored(new THREE.IcosahedronGeometry(0.06, 1), 0xf6c34a, 0.03);
    this.clothMat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, flatShading: true, roughness: 0.75 });
    this.clothMat.onBeforeCompile = (s) => {
      s.uniforms.uFlagTime = this.time;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uFlagTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            float u = position.x / ${W.toFixed(2)};
            float ph = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7;
            float w = position.x * ${K.toFixed(1)} - uFlagTime * 6.0 + ph;
            transformed.z = sin(w) * ${AMP.toFixed(3)} * u;
            transformed.y += cos(w) * 0.02 * u - 0.03 * u * u;
          }`,
        );
    };
    this.clothMat.customProgramCacheKey = () => 'gt-flag';
    this.poles = new THREE.InstancedMesh(pole, mats.lit, MAX);
    this.knobs = new THREE.InstancedMesh(knob, mats.lit, MAX);
    this.cloths = new THREE.InstancedMesh(clothGeom(), this.clothMat, MAX * 2);
    for (const m of [this.poles, this.knobs, this.cloths]) {
      m.castShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
    }
    // make the colour buffer before the first compile
    this.cloths.setColorAt(0, this.c);
    this.group.visible = false;
  }

  set(list: readonly FlagView[]): void {
    let poles = 0;
    let cloths = 0;
    const cloth = (x: number, y: number, z: number, scale: number, color: number): void => {
      // flies to the right, turned a little so it is never quite edge-on
      this.m.makeRotationY(-0.2 + hash(cloths) * 0.1).scale(this.v.setScalar(scale)).setPosition(x + 0.02, y, z);
      this.cloths.setMatrixAt(cloths, this.m);
      this.cloths.setColorAt(cloths++, this.c.set(color));
    };
    for (const f of list) {
      const top = this.topOf(keyOf(f.at.q, f.at.r));
      if (!top || poles >= MAX) continue;
      const x = top.x + EDGE_X;
      const z = top.z + EDGE_Z;
      const h = f.over === undefined ? POLE : POLE_OVER;
      this.m.makeScale(1, h, 1).setPosition(x, top.y, z);
      this.poles.setMatrixAt(poles, this.m);
      this.knobs.setMatrixAt(poles++, this.m.makeTranslation(x, top.y + h + 0.03, z));
      cloth(x, top.y + POLE - 0.06, z, 1, f.color);
      if (f.over !== undefined) cloth(x, top.y + h - 0.04, z, OVER_SCALE, f.over);
    }
    this.poles.count = this.knobs.count = poles;
    this.cloths.count = cloths;
    for (const m of [this.poles, this.knobs, this.cloths]) m.instanceMatrix.needsUpdate = true;
    if (this.cloths.instanceColor) this.cloths.instanceColor.needsUpdate = true;
    this.group.visible = poles > 0;
  }

  update(time: number): void {
    this.time.value = time;
  }

  dispose(): void {
    for (const m of [this.poles, this.knobs, this.cloths]) {
      m.geometry.dispose();
      m.dispose();
    }
    this.clothMat.dispose();
  }
}
