/*
 * EASU and RCAS shaders derived from AMD FidelityFX Super Resolution 1.0 (ffx_fsr1.h).
 * Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved.
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
 */
import * as THREE from 'three';
import type { PostFx } from './postfx';

export function fsrDimensions(fullWidth: number, fullHeight: number, scale: number): { width: number; height: number } {
  const s = Math.max(0.1, Math.min(1, scale));
  return {
    width: Math.max(2, Math.round(fullWidth * s)),
    height: Math.max(2, Math.round(fullHeight * s)),
  };
}

const FULLSCREEN_VERT = /* glsl */ `
precision highp float;
in vec3 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const TONEMAP_SRGB_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform float uExposure;
in vec2 vUv;
out vec4 outColor;

vec3 neutralToneMapping(vec3 color) {
  const float StartCompression = 0.8 - 0.04;
  const float Desaturation = 0.15;
  color *= uExposure;
  float x = min(color.r, min(color.g, color.b));
  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  color -= offset;
  float peak = max(color.r, max(color.g, color.b));
  if (peak < StartCompression) return color;
  float d = 1.0 - StartCompression;
  float newPeak = 1.0 - d * d / (peak + d - StartCompression);
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / (Desaturation * (peak - newPeak) + 1.0);
  return mix(color, vec3(newPeak), g);
}

vec3 linearToSrgb(vec3 c) {
  vec3 clamped = max(c, vec3(0.0));
  vec3 hi = pow(clamped, vec3(0.41666)) * 1.055 - 0.055;
  vec3 lo = clamped * 12.92;
  return clamp(mix(hi, lo, vec3(lessThanEqual(clamped, vec3(0.0031308)))), 0.0, 1.0);
}

void main() {
  vec4 tex = texture(tDiffuse, vUv);
  vec3 rgb = linearToSrgb(neutralToneMapping(tex.rgb));
  outColor = vec4(rgb, tex.a);
}
`;

const EASU_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tInput;
uniform vec2 uInputSize;
uniform vec2 uOutputSize;
out vec4 outColor;

vec3 fetch(ivec2 p, ivec2 maxCoord) {
  return texelFetch(tInput, clamp(p, ivec2(0), maxCoord), 0).rgb;
}

float luma(vec3 c) {
  return 0.5 * c.g + 0.25 * (c.r + c.b);
}

void easuSet(
  inout vec2 dir,
  inout float len,
  vec2 pp,
  bool biS,
  bool biT,
  bool biU,
  bool biV,
  float lA,
  float lB,
  float lC,
  float lD,
  float lE
) {
  float w = 0.0;
  if (biS) w = (1.0 - pp.x) * (1.0 - pp.y);
  if (biT) w = pp.x * (1.0 - pp.y);
  if (biU) w = (1.0 - pp.x) * pp.y;
  if (biV) w = pp.x * pp.y;

  float dc = lD - lC;
  float cb = lC - lB;
  float lenX = max(abs(dc), abs(cb));
  lenX = lenX > 0.0 ? 1.0 / lenX : 0.0;
  float dirX = lD - lB;
  dir.x += dirX * w;
  lenX = clamp(abs(dirX) * lenX, 0.0, 1.0);
  lenX *= lenX;
  len += lenX * w;

  float ec = lE - lC;
  float ca = lC - lA;
  float lenY = max(abs(ec), abs(ca));
  lenY = lenY > 0.0 ? 1.0 / lenY : 0.0;
  float dirY = lE - lA;
  dir.y += dirY * w;
  lenY = clamp(abs(dirY) * lenY, 0.0, 1.0);
  lenY *= lenY;
  len += lenY * w;
}

void easuTap(
  inout vec3 aC,
  inout float aW,
  vec2 off,
  vec2 dir,
  vec2 len,
  float lob,
  float clp,
  vec3 c
) {
  vec2 v;
  v.x = off.x * dir.x + off.y * dir.y;
  v.y = off.x * -dir.y + off.y * dir.x;
  v *= len;
  float d2 = min(v.x * v.x + v.y * v.y, clp);
  float wB = 0.4 * d2 - 1.0;
  float wA = lob * d2 - 1.0;
  wB *= wB;
  wA *= wA;
  wB = (25.0 / 16.0) * wB - (9.0 / 16.0);
  float w = wB * wA;
  aC += c * w;
  aW += w;
}

void main() {
  ivec2 maxCoord = ivec2(uInputSize) - ivec2(1);
  vec2 ip = floor(gl_FragCoord.xy);
  vec2 scale = uInputSize / uOutputSize;
  vec2 pp = ip * scale + 0.5 * scale - 0.5;
  vec2 fp = floor(pp);
  pp -= fp;
  ivec2 base = ivec2(fp);

  vec3 b = fetch(base + ivec2(0, -1), maxCoord);
  vec3 c = fetch(base + ivec2(1, -1), maxCoord);
  vec3 e = fetch(base + ivec2(-1, 0), maxCoord);
  vec3 f = fetch(base + ivec2(0, 0), maxCoord);
  vec3 g = fetch(base + ivec2(1, 0), maxCoord);
  vec3 h = fetch(base + ivec2(2, 0), maxCoord);
  vec3 i = fetch(base + ivec2(-1, 1), maxCoord);
  vec3 j = fetch(base + ivec2(0, 1), maxCoord);
  vec3 k = fetch(base + ivec2(1, 1), maxCoord);
  vec3 l = fetch(base + ivec2(2, 1), maxCoord);
  vec3 n = fetch(base + ivec2(0, 2), maxCoord);
  vec3 o = fetch(base + ivec2(1, 2), maxCoord);

  float bL = luma(b);
  float cL = luma(c);
  float eL = luma(e);
  float fL = luma(f);
  float gL = luma(g);
  float hL = luma(h);
  float iL = luma(i);
  float jL = luma(j);
  float kL = luma(k);
  float lL = luma(l);
  float nL = luma(n);
  float oL = luma(o);

  vec3 min4 = min(min(f, g), min(j, k));
  vec3 max4 = max(max(f, g), max(j, k));

  vec2 dir = vec2(0.0);
  float len = 0.0;
  easuSet(dir, len, pp, true, false, false, false, bL, eL, fL, gL, jL);
  easuSet(dir, len, pp, false, true, false, false, cL, fL, gL, hL, kL);
  easuSet(dir, len, pp, false, false, true, false, fL, iL, jL, kL, nL);
  easuSet(dir, len, pp, false, false, false, true, gL, jL, kL, lL, oL);

  float dir2 = dot(dir, dir);
  if (dir2 < (1.0 / 32768.0)) {
    dir = vec2(1.0, 0.0);
  } else {
    dir *= inversesqrt(dir2);
  }

  len *= 0.5;
  len *= len;
  float stretch = dot(dir, dir) / max(abs(dir.x), abs(dir.y));
  vec2 len2 = vec2(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);
  float lob = 0.5 + ((0.25 - 0.04) - 0.5) * len;
  float clp = 1.0 / lob;

  vec3 aC = vec3(0.0);
  float aW = 0.0;
  easuTap(aC, aW, vec2(0.0, -1.0) - pp, dir, len2, lob, clp, b);
  easuTap(aC, aW, vec2(1.0, -1.0) - pp, dir, len2, lob, clp, c);
  easuTap(aC, aW, vec2(-1.0, 0.0) - pp, dir, len2, lob, clp, e);
  easuTap(aC, aW, vec2(0.0, 0.0) - pp, dir, len2, lob, clp, f);
  easuTap(aC, aW, vec2(1.0, 0.0) - pp, dir, len2, lob, clp, g);
  easuTap(aC, aW, vec2(2.0, 0.0) - pp, dir, len2, lob, clp, h);
  easuTap(aC, aW, vec2(-1.0, 1.0) - pp, dir, len2, lob, clp, i);
  easuTap(aC, aW, vec2(0.0, 1.0) - pp, dir, len2, lob, clp, j);
  easuTap(aC, aW, vec2(1.0, 1.0) - pp, dir, len2, lob, clp, k);
  easuTap(aC, aW, vec2(2.0, 1.0) - pp, dir, len2, lob, clp, l);
  easuTap(aC, aW, vec2(0.0, 2.0) - pp, dir, len2, lob, clp, n);
  easuTap(aC, aW, vec2(1.0, 2.0) - pp, dir, len2, lob, clp, o);

  vec3 pix = clamp(aC / max(aW, 1e-6), min4, max4);
  outColor = vec4(pix, 1.0);
}
`;

const RCAS_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tInput;
uniform vec2 uMaxCoord;
uniform float uSharpness;
out vec4 outColor;

vec3 fetch(ivec2 p, ivec2 maxCoord) {
  return texelFetch(tInput, clamp(p, ivec2(0), maxCoord), 0).rgb;
}

float luma(vec3 c) {
  return c.g + 0.5 * (c.r + c.b);
}

void main() {
  ivec2 maxCoord = ivec2(uMaxCoord);
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 b = fetch(p + ivec2(0, -1), maxCoord);
  vec3 d = fetch(p + ivec2(-1, 0), maxCoord);
  vec3 e = fetch(p, maxCoord);
  vec3 f = fetch(p + ivec2(1, 0), maxCoord);
  vec3 h = fetch(p + ivec2(0, 1), maxCoord);

  float bL = luma(b);
  float dL = luma(d);
  float eL = luma(e);
  float fL = luma(f);
  float hL = luma(h);

  float nz = 0.25 * (bL + dL + fL + hL) - eL;
  float maxL = max(max(max(bL, dL), max(fL, hL)), eL);
  float minL = min(min(min(bL, dL), min(fL, hL)), eL);
  nz = clamp(abs(nz) / max(maxL - minL, 1e-6), 0.0, 1.0);
  nz = -0.5 * nz + 1.0;

  vec3 mn4 = min(min(b, d), min(f, h));
  vec3 mx4 = max(max(b, d), max(f, h));

  vec3 hitMin = mn4 / max(4.0 * mx4, vec3(1e-6));
  vec3 hitMax = (1.0 - mx4) / min(4.0 * mn4 - 4.0, vec3(-1e-6));
  vec3 lobeRGB = max(-hitMin, hitMax);
  float lobe = max(-0.1875, min(max(lobeRGB.r, max(lobeRGB.g, lobeRGB.b)), 0.0)) * uSharpness;
  lobe *= nz;

  vec3 col = (lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0);
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const RCAS_SHARPNESS = Math.pow(2, -0.2);

export class FsrPipeline {
  private readonly geo: THREE.BufferGeometry;
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly tonemapMat: THREE.RawShaderMaterial;
  private readonly easuMat: THREE.RawShaderMaterial;
  private readonly rcasMat: THREE.RawShaderMaterial;
  private readonly quad: THREE.Mesh;

  private sceneTarget: THREE.WebGLRenderTarget | null = null;
  private postTarget: THREE.WebGLRenderTarget | null = null;
  private srgbTarget: THREE.WebGLRenderTarget | null = null;
  private easuTarget: THREE.WebGLRenderTarget | null = null;
  private lowW = 0;
  private lowH = 0;
  private fullW = 0;
  private fullH = 0;
  private hasDepth = false;
  private samples = -1;

  constructor() {
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
    this.geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));

    this.tonemapMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        tDiffuse: { value: null as THREE.Texture | null },
        uExposure: { value: 1 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: TONEMAP_SRGB_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.easuMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        tInput: { value: null as THREE.Texture | null },
        uInputSize: { value: new THREE.Vector2(1, 1) },
        uOutputSize: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: EASU_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.rcasMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        tInput: { value: null as THREE.Texture | null },
        uMaxCoord: { value: new THREE.Vector2(1, 1) },
        uSharpness: { value: RCAS_SHARPNESS },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: RCAS_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new THREE.Mesh(this.geo, this.tonemapMat);
    this.quad.frustumCulled = false;
  }

  private ensureTargets(lowW: number, lowH: number, fullW: number, fullH: number, wantDepth: boolean, wantPost: boolean, samples: number): void {
    const lowChanged = lowW !== this.lowW || lowH !== this.lowH;
    const fullChanged = fullW !== this.fullW || fullH !== this.fullH;
    const depthChanged = wantDepth !== this.hasDepth;
    const samplesChanged = samples !== this.samples;

    if (!this.sceneTarget || lowChanged || depthChanged || samplesChanged) {
      if (this.sceneTarget) {
        this.sceneTarget.depthTexture?.dispose();
        this.sceneTarget.dispose();
      }
      const depthTexture = wantDepth ? new THREE.DepthTexture(lowW, lowH) : null;
      this.sceneTarget = new THREE.WebGLRenderTarget(lowW, lowH, {
        type: THREE.HalfFloatType,
        depthBuffer: true,
        stencilBuffer: false,
        samples,
        depthTexture,
        resolveDepthBuffer: wantDepth,
        storeMultisampledDepthBuffer: wantDepth,
      });
      this.hasDepth = wantDepth;
      this.samples = samples;
    }

    if (wantPost) {
      if (!this.postTarget) {
        this.postTarget = new THREE.WebGLRenderTarget(lowW, lowH, {
          type: THREE.HalfFloatType,
          depthBuffer: false,
          stencilBuffer: false,
        });
      } else if (lowChanged) {
        this.postTarget.setSize(lowW, lowH);
      }
    } else if (this.postTarget) {
      this.postTarget.dispose();
      this.postTarget = null;
    }

    if (!this.srgbTarget) {
      this.srgbTarget = new THREE.WebGLRenderTarget(lowW, lowH, {
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
    } else if (lowChanged) {
      this.srgbTarget.setSize(lowW, lowH);
    }

    if (!this.easuTarget) {
      this.easuTarget = new THREE.WebGLRenderTarget(fullW, fullH, {
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
      });
    } else if (fullChanged) {
      this.easuTarget.setSize(fullW, fullH);
    }

    this.lowW = lowW;
    this.lowH = lowH;
    this.fullW = fullW;
    this.fullH = fullH;
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    postFx: PostFx,
    scale: number,
    samples = 4,
  ): void {
    const fullW = Math.max(2, renderer.domElement.width);
    const fullH = Math.max(2, renderer.domElement.height);
    const { width: lowW, height: lowH } = fsrDimensions(fullW, fullH, scale);
    const wantPost = postFx.isEnabled;
    const wantDepth = postFx.wantsAo;
    this.ensureTargets(lowW, lowH, fullW, fullH, wantDepth, wantPost, samples);

    const savedTm = renderer.toneMapping;
    const savedAutoClear = renderer.autoClear;
    try {
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(this.sceneTarget!);
      renderer.render(scene, camera);

      let hdrTex = this.sceneTarget!.texture;
      if (wantPost) {
        postFx.renderExternal(renderer, this.sceneTarget!, this.postTarget!, lowW, lowH);
        hdrTex = this.postTarget!.texture;
      }

      renderer.autoClear = false;

      this.tonemapMat.uniforms.tDiffuse.value = hdrTex;
      this.tonemapMat.uniforms.uExposure.value = renderer.toneMappingExposure;
      this.quad.material = this.tonemapMat;
      renderer.setRenderTarget(this.srgbTarget!);
      renderer.render(this.quad, this.cam);

      this.easuMat.uniforms.tInput.value = this.srgbTarget!.texture;
      (this.easuMat.uniforms.uInputSize.value as THREE.Vector2).set(lowW, lowH);
      (this.easuMat.uniforms.uOutputSize.value as THREE.Vector2).set(fullW, fullH);
      this.quad.material = this.easuMat;
      renderer.setRenderTarget(this.easuTarget!);
      renderer.render(this.quad, this.cam);

      this.rcasMat.uniforms.tInput.value = this.easuTarget!.texture;
      (this.rcasMat.uniforms.uMaxCoord.value as THREE.Vector2).set(fullW - 1, fullH - 1);
      this.quad.material = this.rcasMat;
      renderer.setRenderTarget(null);
      renderer.render(this.quad, this.cam);
    } finally {
      renderer.autoClear = savedAutoClear;
      renderer.toneMapping = savedTm;
    }
  }

  releaseTargets(): void {
    if (this.sceneTarget) {
      this.sceneTarget.depthTexture?.dispose();
      this.sceneTarget.dispose();
    }
    this.postTarget?.dispose();
    this.srgbTarget?.dispose();
    this.easuTarget?.dispose();
    this.sceneTarget = this.postTarget = this.srgbTarget = this.easuTarget = null;
    this.lowW = this.lowH = this.fullW = this.fullH = 0;
    this.hasDepth = false;
    this.samples = -1;
  }

  dispose(): void {
    this.releaseTargets();
    this.geo.dispose();
    this.tonemapMat.dispose();
    this.easuMat.dispose();
    this.rcasMat.dispose();
  }
}
