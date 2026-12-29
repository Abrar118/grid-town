import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uVignette: { value: 0.19 },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    /** Tilt-shift blur radius in px at the screen edges (0 = off). */
    uTilt: { value: 0 },
    /** SSAO strength (0 = off, depth taps skipped). */
    uAo: { value: 0 },
    uNearFar: { value: new THREE.Vector2(0.5, 400) },
    /** projectionMatrix[0][0], [1][1]: view-space reconstruction from depth. */
    uProj: { value: new THREE.Vector2(1.5, 2.4) },
    uGrade: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float uVignette;
    uniform vec3 uTint;
    uniform vec2 uTexel;
    uniform float uTilt;
    uniform float uAo;
    uniform vec2 uNearFar;
    uniform vec2 uProj;
    uniform float uGrade;
    varying vec2 vUv;

    vec3 viewPos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * z / uProj, -z); }
    float linZ(float d) { return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x)); }

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 rgb = tex.rgb;

      // tilt-shift: soften the top/bottom screen bands so the island reads as a miniature diorama
      float band = smoothstep(0.3, 0.5, abs(vUv.y - 0.5));
      float rad = uTilt * band * band;
      if (rad > 0.25) {
        vec3 acc = rgb;
        float wsum = 1.0;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.7854 + 0.3927;
          vec2 o = vec2(cos(a), sin(a)) * (i % 2 == 0 ? 1.0 : 0.5) * rad * uTexel;
          acc += texture2D(tDiffuse, vUv + o).rgb;
          wsum += 1.0;
        }
        rgb = acc / wsum;
      }

      // depth-only SSAO (8 taps): normal-oriented occlusion from the reconstructed view-space position
      if (uAo > 0.0) {
        float d0 = texture2D(tDepth, vUv).r;
        float z0 = linZ(d0);
        if (d0 < 0.99999 && z0 < 100.0) {
          vec3 P = viewPos(vUv, z0);
          vec3 N = normalize(cross(dFdx(P), dFdy(P)));
          if (dot(N, P) > 0.0) N = -N;
          float R = 0.36;
          float ruv = R * uProj.y * 0.5 / z0;
          float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
          float occ = 0.0;
          for (int i = 0; i < 8; i++) {
            float a = ang + float(i) * 2.3999632;
            vec2 o = vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 8.0) * ruv;
            o.x *= uTexel.x / uTexel.y;
            vec2 su = vUv + o;
            vec3 v = viewPos(su, linZ(texture2D(tDepth, su).r)) - P;
            float dist = max(length(v), 1e-3);
            occ += max(dot(N, v) / dist - 0.24, 0.0) * (1.0 - smoothstep(R, R * 2.4, dist));
          }
          float fade = 1.0 - smoothstep(32.0, 96.0, z0);
          rgb *= 1.0 - clamp(occ / 8.0 * 1.9, 0.0, 0.58) * uAo * fade;
        }
      }

      // colour grade: calm saturation, gentle S-curve, neutral whites with subtle cool-shadow / warm-highlight separation
      float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
      vec3 col = mix(vec3(lum), rgb, 0.96 + 0.04 * uGrade);
      col = mix(col, col * col * (3.0 - 2.0 * min(col, vec3(1.0))), 0.14 * uGrade);
      vec3 split = mix(vec3(0.985, 0.995, 1.012), vec3(1.012, 1.003, 0.988), smoothstep(0.22, 0.92, lum));
      col *= mix(vec3(1.0), split, uGrade);

      vec2 d = vUv - 0.5;
      float vig = 1.0 - uVignette * smoothstep(0.18, 0.78, dot(d, d) * 2.1);
      col *= uTint * vig;
      gl_FragColor = vec4(max(col, vec3(0.0)), tex.a);
    }
  `,
};

/** ShaderPass that can ask WebGLRenderer.setEffects for the resolved scene depth texture (SSAO). */
class GradePass extends ShaderPass {
  needsDepthTexture = false;

  constructor() {
    super(GRADE_SHADER);
  }

  setDepthTexture(t: THREE.Texture): void {
    this.uniforms.tDepth.value = t;
  }

  private tiltK = 0;

  override setSize(width: number, height: number): void {
    (this.uniforms.uTexel.value as THREE.Vector2).set(1 / Math.max(1, width), 1 / Math.max(1, height));
    this.uniforms.uTilt.value = this.tiltK * Math.max(1, height);
  }

  setTilt(k: number, height: number): void {
    this.tiltK = k;
    this.uniforms.uTilt.value = k * Math.max(1, height);
  }
}

export interface PostOptions {
  bloom: boolean;
  ssao: boolean;
  tiltShift: boolean;
  /** Colour grade (High and up). */
  grade: boolean;
}

/**
 * Linear-HDR post-processing chain wired into Three 0.187's WebGLRenderer.setEffects().
 * GradePass resolves the MSAA scene target into single-sampled targetA (needsSwap = true) and applies
 * SSAO (from the resolved scene depth), tilt-shift, colour grade and vignette, then UnrealBloomPass
 * composites warm HDR bloom when enabled; WebGLRenderer applies NeutralToneMapping + sRGB output at the end.
 */
export class PostFx {
  private readonly grade: GradePass;
  private bloom: UnrealBloomPass | null = null;
  private bloomStrength = 0.08;
  private enabled = false;
  private ao = false;
  private extW = 0;
  private extH = 0;
  private extDepth: THREE.Texture | null = null;

  constructor(_width = 1280, _height = 720) {
    this.grade = new GradePass();
  }

  apply(
    renderer: THREE.WebGLRenderer,
    opts: PostOptions = { bloom: false, ssao: false, tiltShift: false, grade: false },
    external = false,
  ): void {
    const enabled = opts.bloom || opts.ssao || opts.tiltShift;
    this.enabled = enabled;
    this.ao = enabled && opts.ssao;
    const u = this.grade.uniforms;
    u.uGrade.value = opts.grade ? 1 : 0;
    u.uAo.value = this.ao ? 1 : 0;
    this.grade.needsDepthTexture = this.ao;
    this.grade.setTilt(opts.tiltShift ? 0.0018 : 0, renderer.domElement.height);
    if (opts.bloom) {
      if (!this.bloom) {
        this.bloom = new UnrealBloomPass(
          new THREE.Vector2(Math.max(1, renderer.domElement.width), Math.max(1, renderer.domElement.height)),
          this.bloomStrength,
          0.34,
          1.08,
        );
      } else {
        this.bloom.strength = this.bloomStrength;
      }
    } else if (this.bloom) {
      this.bloom.dispose();
      this.bloom = null;
    }
    this.extW = 0;
    this.extH = 0;
    this.extDepth = null;
    const passes = !enabled || external ? [] : this.bloom ? [this.grade, this.bloom] : [this.grade];
    renderer.setEffects(passes);
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  get wantsAo(): boolean {
    return this.ao;
  }

  get hasBloom(): boolean {
    return this.bloom !== null;
  }

  renderExternal(
    renderer: THREE.WebGLRenderer,
    sceneTarget: THREE.WebGLRenderTarget,
    writeTarget: THREE.WebGLRenderTarget,
    width: number,
    height: number,
  ): void {
    if (width !== this.extW || height !== this.extH) {
      this.extW = width;
      this.extH = height;
      this.grade.setSize(width, height);
      this.bloom?.setSize(width, height);
    }
    if (this.ao && sceneTarget.depthTexture && sceneTarget.depthTexture !== this.extDepth) {
      this.extDepth = sceneTarget.depthTexture;
      this.grade.setDepthTexture(sceneTarget.depthTexture);
    }
    this.grade.render(renderer, writeTarget, sceneTarget, 0, false);
    this.bloom?.render(renderer, writeTarget, writeTarget, 0, false);
  }

  /** Per-frame camera projection for depth reconstruction; no-op unless SSAO is on. */
  updateCamera(camera: THREE.PerspectiveCamera): void {
    if (!this.ao) return;
    const u = this.grade.uniforms;
    (u.uNearFar.value as THREE.Vector2).set(camera.near, camera.far);
    (u.uProj.value as THREE.Vector2).set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5]);
  }

  updateLook(night: number, twilight: number): void {
    this.bloomStrength = 0.06 + 0.11 * night + 0.04 * twilight;
    if (this.bloom) this.bloom.strength = this.bloomStrength;
    const tint = this.grade.uniforms.uTint.value as THREE.Vector3;
    tint.set(
      1 + 0.02 * twilight - 0.02 * night,
      1,
      1 - 0.02 * twilight + 0.03 * night,
    );
  }

  dispose(): void {
    this.grade.dispose();
    this.bloom?.dispose();
    this.bloom = null;
  }
}
