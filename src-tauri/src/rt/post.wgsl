// HDR post stage: temporal anti-aliasing, bloom chain, and the composite to the sRGB swapchain.
// U is a prefix of the scene.wgsl uniform block (same buffer). The basic bind group layout only has
// bindings 1 (sampler) and 2 (ta); the full one has all five.
struct U {
  vp: mat4x4<f32>, inv_vp: mat4x4<f32>, prev_vp: mat4x4<f32>,
  sun: vec4<f32>,         // dir.xyz, debug flag
  cam: vec4<f32>,
  prev_cam: vec4<f32>,    // xyz, has_history
  sun_col: vec4<f32>, sky: vec4<f32>, ground: vec4<f32>,
  fog: vec4<f32>,         // rgb, exposure
  post: vec4<f32>,        // bloom, vignette, saturation, light count
  tint_frame: vec4<f32>,  // atmosphere tint rgb, frame index
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var ta: texture_2d<f32>;
@group(0) @binding(3) var tb: texture_2d<f32>;
@group(0) @binding(4) var depth: texture_depth_2d;

const BLEND: f32 = 0.1;          // weight of the new frame in the history
const BLOOM_THRESHOLD: f32 = 0.94;
const BLOOM_KNEE: f32 = 0.01;    // UnrealBloomPass smoothWidth
// UnrealBloomPass (radius 0.42) mixes its 5 levels with weights 0.66, 0.63, 0.6, 0.57, 0.54: 3.0 in total.
// Our 4 equally weighted levels sum to 4 x 0.75 = 3.0.
const BLOOM_GAIN: f32 = 0.75;

struct VOut { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };

@vertex fn vs(@builtin(vertex_index) i: u32) -> VOut {
  let p = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u)); // one oversized triangle
  var o: VOut;
  o.pos = vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2<f32>(p.x, 1.0 - p.y);
  return o;
}

// ---- temporal anti-aliasing (the lighting is already denoised): ta = this frame (HDR), tb = history ----
@fragment fn fs_temporal(i: VOut) -> @location(0) vec4<f32> {
  let px = vec2<i32>(i.pos.xy);
  let cur = textureLoad(ta, px, 0).rgb;
  if (u.prev_cam.w < 0.5 || u.sun.w > 0.5) { return vec4<f32>(cur, 1.0); } // no history / debug view
  let dim = vec2<f32>(textureDimensions(ta));
  let uv = i.pos.xy / dim;
  let d = textureLoad(depth, px, 0); 
  // Depth 1 (sky, sea) lands on the far plane: reprojects by camera rotation only.
  let w4 = u.inv_vp * vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d * 2.0 - 1.0, 1.0); // GL clip z
  let pc = u.prev_vp * vec4<f32>(w4.xyz / w4.w, 1.0);
  let puv = vec2<f32>(pc.x / pc.w * 0.5 + 0.5, 0.5 - pc.y / pc.w * 0.5);
  if (pc.w <= 0.0 || any(puv < vec2<f32>(0.0)) || any(puv > vec2<f32>(1.0))) { return vec4<f32>(cur, 1.0); }
  var mn = cur;
  var mx = cur;
  let hi = vec2<i32>(dim) - 1;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let s = textureLoad(ta, clamp(px + vec2<i32>(x, y), vec2<i32>(0), hi), 0).rgb;
      mn = min(mn, s);
      mx = max(mx, s);
    }
  }
  let h = clamp(textureSampleLevel(tb, smp, puv, 0.0).rgb, mn, mx);
  return vec4<f32>(mix(h, cur, BLEND), 1.0);
}

// ---- bloom: ta = source ----
fn tap(uv: vec2<f32>, o: vec2<f32>) -> vec3<f32> { return textureSampleLevel(ta, smp, uv + o, 0.0).rgb; }
fn bright(c: vec3<f32>) -> vec3<f32> {
  let l = dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
  return c * smoothstep(BLOOM_THRESHOLD, BLOOM_THRESHOLD + BLOOM_KNEE, l);
}
fn box4(uv: vec2<f32>) -> vec3<f32> {
  let t = 0.5 / vec2<f32>(textureDimensions(ta));
  return (tap(uv, vec2<f32>(-t.x, -t.y)) + tap(uv, vec2<f32>(t.x, -t.y)) + tap(uv, vec2<f32>(-t.x, t.y)) + tap(uv, t)) * 0.25;
}
@fragment fn fs_prefilter(i: VOut) -> @location(0) vec4<f32> {
  let t = 0.5 / vec2<f32>(textureDimensions(ta));
  let c = bright(tap(i.uv, vec2<f32>(-t.x, -t.y))) + bright(tap(i.uv, vec2<f32>(t.x, -t.y)))
        + bright(tap(i.uv, vec2<f32>(-t.x, t.y))) + bright(tap(i.uv, t));
  return vec4<f32>(c * 0.25, 1.0);
}
@fragment fn fs_down(i: VOut) -> @location(0) vec4<f32> { return vec4<f32>(box4(i.uv), 1.0); }
// 3x3 tent; the pipeline adds it onto the next finer level.
@fragment fn fs_up(i: VOut) -> @location(0) vec4<f32> {
  let t = 1.0 / vec2<f32>(textureDimensions(ta));
  var c = tap(i.uv, vec2<f32>(0.0)) * 4.0;
  c += (tap(i.uv, vec2<f32>(-t.x, 0.0)) + tap(i.uv, vec2<f32>(t.x, 0.0)) + tap(i.uv, vec2<f32>(0.0, -t.y)) + tap(i.uv, vec2<f32>(0.0, t.y))) * 2.0;
  c += tap(i.uv, vec2<f32>(-t.x, -t.y)) + tap(i.uv, vec2<f32>(t.x, -t.y)) + tap(i.uv, vec2<f32>(-t.x, t.y)) + tap(i.uv, t);
  return vec4<f32>(c * (1.0 / 16.0), 1.0);
}

// ---- composite: ta = accumulated HDR, tb = bloom ----
// Same order as WebGL: atmosphere (saturation, tint, vignette), bloom, then exposure + tone map.
@fragment fn fs_composite(i: VOut) -> @location(0) vec4<f32> {
  let c = textureSampleLevel(ta, smp, i.uv, 0.0).rgb; // linear: upsamples when the Resolution setting is below native
  if (u.sun.w > 0.5) { return vec4<f32>(c, 1.0); } // debug view is already display colour
  let d = i.uv - 0.5;
  let vig = 1.0 - u.post.y * smoothstep(0.18, 0.78, dot(d, d) * 2.1);
  let lum = dot(c, vec3<f32>(0.2126, 0.7152, 0.0722));
  var col = mix(vec3<f32>(lum), c, u.post.z);
  // High+ colour grade, as postfx.ts: gentle S-curve, warm highlights / cool shadows (saturation 1.15 marks it)
  let g = clamp((u.post.z - 1.05) * 10.0, 0.0, 1.0);
  col = mix(col, col * col * (3.0 - 2.0 * min(col, vec3<f32>(1.0))), 0.12 * g);
  let split = mix(vec3<f32>(0.985, 1.0, 1.015), vec3<f32>(1.015, 1.0, 0.985), smoothstep(0.25, 1.0, lum));
  col *= mix(vec3<f32>(1.0), split, g);
  col = max(col * u.tint_frame.rgb * vig, vec3<f32>(0.0));
  if (u.post.x > 0.0) { col += textureSampleLevel(tb, smp, i.uv, 0.0).rgb * (u.post.x * BLOOM_GAIN); }
  return vec4<f32>(neutral(col * u.fog.w), 1.0);
}

// Khronos PBR Neutral tone mapping, as THREE.NeutralToneMapping.
fn neutral(c0: vec3<f32>) -> vec3<f32> {
  let start = 0.76;
  let desat = 0.15;
  let x = min(c0.r, min(c0.g, c0.b));
  let off = select(0.04, x - 6.25 * x * x, x < 0.08);
  var c = c0 - off;
  let peak = max(c.r, max(c.g, c.b));
  if (peak < start) { return c; }
  let d = 1.0 - start;
  let np = 1.0 - d * d / (peak + d - start);
  c *= np / peak;
  let g = 1.0 - 1.0 / (desat * (peak - np) + 1.0);
  return mix(c, vec3<f32>(np), g);
}
