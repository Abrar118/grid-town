import * as THREE from 'three';
import { clamp, easeOutBack, easeOutCubic, lerp } from './hex';

// ---------- GPU point particles (CPU simulated, tiny counts) ----------
export interface EmitOpts {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  s0: number;
  s1: number;
  color: THREE.Color;
  alpha: number;
  gravity?: number;
  drag?: number;
}

export class ParticlePool {
  readonly points: THREE.Points;
  private readonly geo = new THREE.BufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private s0: Float32Array;
  private s1: Float32Array;
  private a0: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private next = 0;

  constructor(private readonly n: number, additive: boolean) {
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 4);
    this.size = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n).fill(1);
    this.s0 = new Float32Array(n);
    this.s1 = new Float32Array(n);
    this.a0 = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute vec4 aColor; attribute float aSize; uniform float uScale; varying vec4 vColor;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(0.1, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.15, d) * vColor.a;
          gl_FragColor = vec4(vColor.rgb, a);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  setScale(pxScale: number): void {
    this.mat.uniforms.uScale.value = pxScale;
  }

  emit(o: EmitOpts): void {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.pos.set([o.x, o.y, o.z], i * 3);
    this.vel.set([o.vx, o.vy, o.vz], i * 3);
    this.life[i] = o.life;
    this.maxLife[i] = o.life;
    this.s0[i] = o.s0;
    this.s1[i] = o.s1;
    this.a0[i] = o.alpha;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.col.set([o.color.r, o.color.g, o.color.b, o.alpha], i * 4);
  }

  update(dt: number): void {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.size[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const t = clamp(1 - this.life[i] / this.maxLife[i]);
      const k = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= k;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k - this.grav[i] * dt;
      this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.life[i] <= 0 ? 0 : lerp(this.s0[i], this.s1[i], t);
      this.col[i * 4 + 3] = this.a0[i] * (1 - t) * Math.min(1, t * 10 + 0.2);
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ---------- Rain ----------
export class Rain {
  readonly lines: THREE.LineSegments;
  private readonly geo = new THREE.BufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private readonly maxCount: number;

  constructor(count = 1400) {
    this.maxCount = count;
    const pos = new Float32Array(count * 6);
    const end = new Float32Array(count * 2);
    const seed = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 36;
      const y = Math.random() * 16;
      const z = (Math.random() - 0.5) * 36;
      const s = Math.random();
      for (let k = 0; k < 2; k++) {
        pos.set([x, y, z], (i * 2 + k) * 3);
        end[i * 2 + k] = k;
        seed[i * 2 + k] = s;
      }
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float aEnd; attribute float aSeed; uniform float uTime; varying float vA;
        void main() {
          float y = mod(position.y - uTime * (13.0 + aSeed * 5.0), 16.0);
          vec3 p = vec3(position.x + y * 0.06, y + aEnd * 0.5, position.z);
          vA = mix(1.0, 0.25, aEnd) * (0.5 + 0.5 * aSeed);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity; varying float vA;
        void main() { gl_FragColor = vec4(0.82, 0.9, 0.98, vA * uOpacity); }`,
      transparent: true,
      depthWrite: false,
    });
    this.lines = new THREE.LineSegments(this.geo, this.mat);
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 3;
    this.lines.visible = false;
  }

  setDensity(frac: number): void {
    const n = Math.max(0, Math.min(this.maxCount, Math.round(this.maxCount * clamp(frac))));
    this.geo.setDrawRange(0, n * 2);
  }

  update(t: number, amount: number): void {
    this.lines.visible = amount > 0.01;
    this.mat.uniforms.uTime.value = t;
    this.mat.uniforms.uOpacity.value = amount * 0.55;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ---------- Light columns (growth) ----------
export class LightColumns {
  readonly group = new THREE.Group();
  private readonly geo: THREE.CylinderGeometry;
  private items: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; born: number }[] = [];

  constructor() {
    this.geo = new THREE.CylinderGeometry(0.2, 0.32, 3, 12, 1, true);
    this.geo.translate(0, 1.5, 0);
    const p = this.geo.attributes.position;
    const arr = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const f = 1 - clamp(p.getY(i) / 3);
      arr[i * 3] = f;
      arr[i * 3 + 1] = f * 0.82;
      arr[i * 3 + 2] = f * 0.42;
    }
    this.geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }

  add(x: number, y: number, z: number, now: number): void {
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(this.geo, mat);
    mesh.position.set(x, y, z);
    mesh.renderOrder = 5;
    this.group.add(mesh);
    this.items.push({ mesh, mat, born: now });
  }

  update(now: number): void {
    this.items = this.items.filter((it) => {
      const u = (now - it.born) / 1.0;
      if (u >= 1) {
        this.group.remove(it.mesh);
        it.mat.dispose();
        return false;
      }
      it.mesh.scale.set(1 - u * 0.4, 0.3 + easeOutCubic(Math.min(1, u * 2.5)) * 0.9, 1 - u * 0.4);
      it.mat.opacity = (1 - u) * Math.min(1, u * 8);
      return true;
    });
  }

  dispose(): void {
    for (const it of this.items) it.mat.dispose();
    this.items = [];
    this.geo.dispose();
  }
}

// ---------- Floating HTML labels ----------
interface Label {
  el: HTMLElement;
  world: THREE.Vector3;
  born: number;
  delay: number;
  life: number;
  rise: number;
  big: boolean;
}

export class FxLabels {
  readonly root: HTMLDivElement;
  private items: Label[] = [];

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'fx-layer';
    container.appendChild(this.root);
  }

  add(world: THREE.Vector3, html: string, cls: string, now: number, delayMs: number, lifeMs: number, rise: number, big = false): void {
    const el = document.createElement('div');
    el.className = `fx-label ${cls}`;
    el.innerHTML = html;
    this.root.appendChild(el);
    this.items.push({ el, world: world.clone(), born: now, delay: delayMs / 1000, life: lifeMs / 1000, rise, big });
  }

  update(now: number, project: (v: THREE.Vector3) => { x: number; y: number }): void {
    this.items = this.items.filter((it) => {
      const age = now - it.born - it.delay;
      if (age < 0) return true;
      const u = age / it.life;
      if (u >= 1) {
        it.el.remove();
        return false;
      }
      const p = project(it.world);
      const pop = it.big ? 0.4 + 0.6 * easeOutBack(clamp(u * 5)) : 0.6 + 0.4 * easeOutBack(clamp(u * 6));
      const y = p.y - easeOutCubic(u) * it.rise;
      it.el.style.display = 'block';
      it.el.style.transform = `translate(${p.x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${pop.toFixed(3)})`;
      it.el.style.opacity = String(u < 0.65 ? 1 : 1 - (u - 0.65) / 0.35);
      return true;
    });
  }

  dispose(): void {
    this.root.remove();
    this.items = [];
  }
}
