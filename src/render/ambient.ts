import * as THREE from 'three';
import { clamp, hash, smoothstep } from './hex';
import type { SeasonParams } from './seasons';
import type { LandField } from './water';

// ---------- Twinkling night starfield dome ----------
export class Starfield {
  readonly points: THREE.Points;
  private readonly geo = new THREE.BufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private enabled = true;

  constructor(count = 420) {
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const col = new Float32Array(count * 3);
    const c = new THREE.Color();
    const tints = [0xffffff, 0xdfeaff, 0xfff1d6, 0xc8dcff, 0xffe4c4];
    for (let i = 0; i < count; i++) {
      const u = hash(i, 11, 7);
      const v = hash(i, 23, 19);
      const theta = u * Math.PI * 2;
      // Place stars across the upper dome (elevation 8..78 deg)
      const phi = Math.acos(0.14 + v * 0.84);
      const r = 155;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      seed[i] = hash(i, 37, 5);
      c.setHex(tints[Math.floor(hash(i, 41, 3) * tints.length)]);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uAmount: { value: 0 },
        uDpr: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute vec3 aColor;
        uniform float uTime;
        uniform float uDpr;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vColor = aColor;
          vTwinkle = 0.55 + 0.45 * sin(uTime * (1.3 + aSeed * 2.4) + aSeed * 62.83);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (1.6 + aSeed * 2.2) * uDpr;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAmount;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float a = pow(smoothstep(0.5, 0.0, d), 1.6) * vTwinkle * uAmount;
          gl_FragColor = vec4(vColor * 1.15, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.userData.rtStars = true; // native.ts draws these as quads
    this.points.renderOrder = 0;
    this.points.visible = false;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) this.points.visible = false;
  }

  setDpr(dpr: number): void {
    this.mat.uniforms.uDpr.value = dpr;
  }

  update(time: number, night: number, rain: number): void {
    const amt = this.enabled ? smoothstep(0.28, 0.82, night) * (1 - clamp(rain) * 0.85) : 0;
    this.points.visible = amt > 0.01;
    if (!this.points.visible) return;
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uAmount.value = amt;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ---------- GPU-animated seasonal motes (spring petals, summer golden dust, winter snowflakes) ----------
const MAX_MOTES = 380;

export class SeasonalMotes {
  readonly points: THREE.Points;
  private readonly geo = new THREE.BufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private count = 0;

  constructor() {
    const pos = new Float32Array(MAX_MOTES * 3);
    const seed = new Float32Array(MAX_MOTES * 3);
    for (let i = 0; i < MAX_MOTES; i++) {
      pos[i * 3] = (hash(i, 1, 91) - 0.5) * 26;
      pos[i * 3 + 1] = hash(i, 2, 91) * 11;
      pos[i * 3 + 2] = (hash(i, 3, 91) - 0.5) * 26;
      seed[i * 3] = hash(i, 4, 91);
      seed[i * 3 + 1] = hash(i, 5, 91);
      seed[i * 3 + 2] = hash(i, 6, 91);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScale: { value: 600 },
        uFall: { value: 0.9 },
        uDrift: { value: 0.7 },
        uSize: { value: 0.14 },
        uOpacity: { value: 0 },
        uFadeFar: { value: 1 },
        uLandOnly: { value: 0 },
        uHasLand: { value: 0 },
        uLand: { value: null as THREE.Texture | null },
        uExtent: { value: 28 },
        uMaxD: { value: 6 },
        uColorA: { value: new THREE.Color(0xffffff) },
        uColorB: { value: new THREE.Color(0xffe0ee) },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform float uScale;
        uniform float uFall;
        uniform float uDrift;
        uniform float uSize;
        uniform float uFadeFar;
        uniform float uLandOnly;
        uniform float uHasLand;
        uniform sampler2D uLand;
        uniform float uExtent;
        uniform float uMaxD;
        varying float vMix;
        varying float vFade;
        void main() {
          float h = uLandOnly > 0.5 ? 2.8 : 11.0;
          float spd = uFall * (0.65 + aSeed.x * 0.7);
          float y = mod(position.y - uTime * spd, h);
          float ph = uTime * (0.6 + aSeed.y * 0.8) + aSeed.z * 6.283;
          vec3 p = vec3(
            position.x + sin(ph) * uDrift + mod(uTime * 0.35 * uDrift, 26.0) - 13.0 * step(13.0, position.x + mod(uTime * 0.35 * uDrift, 26.0)),
            y + 0.35,
            position.z + cos(ph * 0.85 + aSeed.x * 6.0) * uDrift
          );
          p.x = mod(p.x + 13.0, 26.0) - 13.0;
          float landMask = 1.0;
          if (uLandOnly > 0.5 && uHasLand > 0.5) {
            vec2 luv = p.xz / uExtent + 0.5;
            float inside = step(0.0, luv.x) * step(luv.x, 1.0) * step(0.0, luv.y) * step(luv.y, 1.0);
            float d = mix(uMaxD, texture2D(uLand, luv).r * uMaxD, inside);
            landMask = 1.0 - smoothstep(0.02, 0.25, d);
          }
          vMix = aSeed.y;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float fadeFar = smoothstep(50.0, 24.0, -mv.z);
          vFade = smoothstep(0.0, 1.4, y) * smoothstep(h, h - 1.8, y) * mix(1.0, fadeFar, uFadeFar) * landMask;
          gl_PointSize = landMask < 0.01 ? 0.0 : clamp(uSize * (0.7 + aSeed.z * 0.65) * uScale / max(1.0, -mv.z), 1.5, 16.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying float vMix;
        varying float vFade;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.12, d) * uOpacity * vFade;
          vec3 col = mix(uColorA, uColorB, vMix);
          gl_FragColor = vec4(col, a);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
    this.points.visible = false;
  }

  setCount(n: number): void {
    this.count = Math.max(0, Math.min(MAX_MOTES, Math.round(n)));
    this.geo.setDrawRange(0, this.count);
    if (this.count === 0) this.points.visible = false;
  }

  setScale(pxScale: number): void {
    this.mat.uniforms.uScale.value = pxScale;
  }

  setLand(field: LandField): void {
    this.mat.uniforms.uLand.value = field.texture;
    this.mat.uniforms.uExtent.value = field.extent;
    this.mat.uniforms.uHasLand.value = 1;
  }

  update(time: number, season: SeasonParams, night: number): void {
    if (this.count <= 0) {
      this.points.visible = false;
      return;
    }
    const u = this.mat.uniforms;
    let op = 0;
    if (season.snow > 0.12) {
      // Winter: gentle falling snowflakes (kept subtly visible from wide views)
      op = clamp(season.snow * 1.2) * 0.68;
      u.uFadeFar.value = 0.0;
      u.uLandOnly.value = 0.0;
      u.uFall.value = 1.25;
      u.uDrift.value = 0.85;
      u.uSize.value = 0.135;
      (u.uColorA.value as THREE.Color).setHex(0xffffff);
      (u.uColorB.value as THREE.Color).setHex(0xdceeff);
    } else if (season.rain >= 0.25) {
      // Monsoon: rain handles precipitation
      op = 0;
    } else if (season.flowers > 0.65) {
      // Spring: drifting blossom petals (over land only, never floating over water)
      op = clamp((season.flowers - 0.6) * 1.2) * 0.42 * (1 - 0.85 * night);
      u.uFadeFar.value = 1.0;
      u.uLandOnly.value = 1.0;
      u.uFall.value = 0.45;
      u.uDrift.value = 1.1;
      u.uSize.value = 0.095;
      (u.uColorA.value as THREE.Color).setHex(0xffb5cc);
      (u.uColorB.value as THREE.Color).setHex(0xfff5e4);
    } else {
      // Summer: warm sunlit motes (over land only, never floating over water)
      op = 0.35 * (1 - clamp(season.rain * 4)) * (1 - 0.85 * night);
      u.uFadeFar.value = 1.0;
      u.uLandOnly.value = 1.0;
      u.uFall.value = 0.2;
      u.uDrift.value = 0.9;
      u.uSize.value = 0.095;
      (u.uColorA.value as THREE.Color).setHex(0xffe89c);
      (u.uColorB.value as THREE.Color).setHex(0xfff7d6);
    }
    this.points.visible = op > 0.01;
    if (!this.points.visible) return;
    u.uTime.value = time;
    u.uOpacity.value = op;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
