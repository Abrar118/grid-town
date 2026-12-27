// SVGF-style denoiser for the ray-traced lighting. Only the irradiance is filtered; colour and fog are
// applied afterwards (resolve), so textures and edges stay sharp.
//   reproject: blend this frame into the last one, keeping a luminance variance per pixel
//   atrous1-8: edge-aware blur, wider each time, stronger where the variance is high
//   resolve:   base * light + add
// Each entry point gets its own bind group layout (auto layout), holding only what it reads.

// U is a prefix of the scene.wgsl uniform block (same buffer).
struct U {
  vp: mat4x4<f32>, inv_vp: mat4x4<f32>, prev_vp: mat4x4<f32>,
  sun: vec4<f32>,         // dir.xyz, debug flag
  cam: vec4<f32>,
  prev_cam: vec4<f32>,    // xyz, has_history
  sun_col: vec4<f32>, sky: vec4<f32>, ground: vec4<f32>,
  fog: vec4<f32>,
  post: vec4<f32>,
  tint_frame: vec4<f32>,  // atmosphere tint rgb, frame index
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var light_tex: texture_2d<f32>; // this frame's noisy light
@group(0) @binding(2) var nd_tex: texture_2d<f32>;    // geometric normal, view depth (0 = sky or sea)
@group(0) @binding(3) var nd_prev: texture_2d<f32>;
@group(0) @binding(4) var depth_tex: texture_depth_2d;
@group(0) @binding(5) var hist_tex: texture_2d<f32>;  // last frame after its first filter pass
@group(0) @binding(6) var mom_tex: texture_2d<f32>;   // last frame: luminance mean, variance, frames kept
@group(0) @binding(7) var src_tex: texture_2d<f32>;   // light (rgb) and its variance
@group(0) @binding(8) var base_tex: texture_2d<f32>;
@group(0) @binding(9) var add_tex: texture_2d<f32>;
@group(0) @binding(10) var smp: sampler; // bilinear

const MIN_BLEND: f32 = 0.05;   // weight of the new frame once the history is long
const MAX_FRAMES: f32 = 32.0;
const CLAMP_SIGMA: f32 = 2.5;  // history may stray this far from the new frame's neighbourhood (no shadow trails)
const CLAMP_SLACK: f32 = 0.08; // plus this share of the mean, so faint occlusion does not flicker
const SIGMA_LUM: f32 = 4.0;
const SIGMA_DEPTH: f32 = 0.002; // tolerated distance from the surface's plane, relative to the view depth
const FLAT: f32 = 0.001;        // variance below this: nothing to smooth

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
  let p = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u)); // one oversized triangle
  return vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0);
}

fn lum(c: vec3<f32>) -> f32 { return dot(c, vec3<f32>(0.2126, 0.7152, 0.0722)); }

// The same sub-pixel jitter as scene.wgsl, in clip space.
fn halton(index: u32, base: u32) -> f32 {
  var f = 1.0; var r = 0.0; var n = index;
  while (n > 0u) { f /= f32(base); r += f * f32(n % base); n /= base; }
  return r;
}
fn jitter() -> vec2<f32> {
  let k = u32(u.tint_frame.w) % 16u + 1u;
  return vec2<f32>(halton(k, 2u), halton(k, 3u)) - 0.5;
}

struct Accum {
  @location(0) light: vec4<f32>, // rgb, variance
  @location(1) mom: vec4<f32>,   // luminance mean, variance over time, frames kept
};

@fragment fn fs_reproject(@builtin(position) pos: vec4<f32>) -> Accum {
  let p = vec2<i32>(pos.xy);
  let nd = textureLoad(nd_tex, p, 0);
  if (nd.w <= 0.0) { return Accum(vec4<f32>(0.0), vec4<f32>(0.0)); }
  let cur = textureLoad(light_tex, p, 0).rgb;
  let dim = vec2<i32>(textureDimensions(nd_tex));

  // How fast depth changes across the surface (the gentler side, so an edge next door does not count).
  let left = textureLoad(nd_tex, max(p - vec2<i32>(1, 0), vec2<i32>(0)), 0).w;
  let right = textureLoad(nd_tex, min(p + vec2<i32>(1, 0), dim - 1), 0).w;
  let up = textureLoad(nd_tex, max(p - vec2<i32>(0, 1), vec2<i32>(0)), 0).w;
  let down = textureLoad(nd_tex, min(p + vec2<i32>(0, 1), dim - 1), 0).w;
  let slope = min(abs(left - nd.w), abs(right - nd.w)) + min(abs(up - nd.w), abs(down - nd.w));

  // This frame's neighbourhood on the same surface: a 5x5 checkerboard (13 taps).
  var sum = vec3<f32>(0.0);
  var sq = vec3<f32>(0.0);
  var l1 = 0.0;
  var l2 = 0.0;
  var count = 0.0;
  for (var y = -2; y <= 2; y++) {
    for (var x = -2 + (abs(y) & 1); x <= 2; x += 2) {
      let q = clamp(p + vec2<i32>(x, y), vec2<i32>(0), dim - 1);
      let nq = textureLoad(nd_tex, q, 0);
      if (nq.w <= 0.0 || dot(nq.xyz, nd.xyz) < 0.9 || abs(nq.w - nd.w) > 0.02 * nd.w) { continue; }
      let c = textureLoad(light_tex, q, 0).rgb;
      let l = lum(c);
      sum += c;
      sq += c * c;
      l1 += l;
      l2 += l * l;
      count += 1.0;
    }
  }
  count = max(count, 1.0);
  let mean = sum / count;
  let spread = sqrt(max(sq / count - mean * mean, vec3<f32>(0.0)));
  let spatial = max(l2 / count - (l1 / count) * (l1 / count), 0.0);

  // Where was this surface point last frame? The geometry was jittered, the history is not.
  let size = vec2<f32>(dim);
  let j = jitter();
  let uv = pos.xy / size;
  let hit = uv - vec2<f32>(j.x, -j.y) / size;
  let d = textureLoad(depth_tex, p, 0);
  let w4 = u.inv_vp * vec4<f32>(hit.x * 2.0 - 1.0, 1.0 - hit.y * 2.0, d * 2.0 - 1.0, 1.0); // GL clip z
  let pc = u.prev_vp * vec4<f32>(w4.xyz / w4.w, 1.0);
  var hist = vec3<f32>(0.0);
  var mom = vec3<f32>(0.0);
  var found = 0.0;
  if (u.prev_cam.w > 0.5 && pc.w > 0.0) {
    let puv = vec2<f32>(pc.x / pc.w * 0.5 + 0.5, 0.5 - pc.y / pc.w * 0.5);
    let at = (uv + puv - hit) * size - 0.5;
    let i0 = vec2<i32>(floor(at));
    let f = at - floor(at);
    // the last frame's jitter differed by up to a pixel: allow for that much slope
    let tol = 0.05 + 0.002 * pc.w + 2.0 * slope;
    for (var k = 0; k < 4; k++) {
      let o = vec2<i32>(k & 1, k >> 1u);
      let q = i0 + o;
      if (any(q < vec2<i32>(0)) || any(q >= dim)) { continue; }
      let nq = textureLoad(nd_prev, q, 0);
      if (abs(nq.w - pc.w) > tol || dot(nq.xyz, nd.xyz) < 0.9) { continue; }
      let w = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1);
      hist += textureLoad(hist_tex, q, 0).rgb * w;
      mom += textureLoad(mom_tex, q, 0).xyz * w;
      found += w;
    }
    if (found < 0.01) { // a thin edge: any pixel of the same surface close by will do
      hist = vec3<f32>(0.0);
      mom = vec3<f32>(0.0);
      found = 0.0;
      let c = vec2<i32>(floor(at + 0.5));
      for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
          let q = c + vec2<i32>(x, y);
          if (any(q < vec2<i32>(0)) || any(q >= dim)) { continue; }
          let nq = textureLoad(nd_prev, q, 0);
          if (abs(nq.w - pc.w) > tol || dot(nq.xyz, nd.xyz) < 0.9) { continue; }
          hist += textureLoad(hist_tex, q, 0).rgb;
          mom += textureLoad(mom_tex, q, 0).xyz;
          found += 1.0;
        }
      }
    }
  }

  var col = cur;
  var m1 = lum(cur);
  var over_time = 0.0;
  var frames = 0.0;
  if (found >= 0.01) {
    let m = mom / found;
    frames = m.z;
    let reach = spread * CLAMP_SIGMA + mean * CLAMP_SLACK;
    let a = max(1.0 / (frames + 1.0), MIN_BLEND);
    col = mix(clamp(hist / found, mean - reach, mean + reach), cur, a);
    let delta = lum(cur) - m.x;
    m1 = m.x + a * delta;
    over_time = (1.0 - a) * (m.y + a * delta * delta);
  }
  frames = min(frames + 1.0, MAX_FRAMES);
  var variance = over_time;
  if (frames < 4.0) { variance = max(spatial, over_time) * 4.0 / frames; } // too young to trust time
  return Accum(vec4<f32>(col, variance), vec4<f32>(m1, over_time, frames, 0.0));
}

// Depth change per pixel along one axis: the gentler side, so an edge next to the pixel does not count.
fn gentler(d: f32, before: f32, after: f32) -> f32 {
  return select(d - before, after - d, abs(after - d) < abs(d - before));
}

fn atrous(p: vec2<i32>, step: i32) -> vec4<f32> {
  let c = textureLoad(src_tex, p, 0);
  let nd = textureLoad(nd_tex, p, 0);
  if (nd.w <= 0.0) { return c; }
  let hi = vec2<i32>(textureDimensions(src_tex)) - 1;
  // a 3x3 Gaussian of the variance, itself noisy: four bilinear taps between the pixels
  let texel = 1.0 / vec2<f32>(hi + 1);
  let at = (vec2<f32>(p) + 0.5) * texel;
  let o1 = 0.5 * texel;
  let o2 = vec2<f32>(o1.x, -o1.y);
  let v = 0.25 * (textureSampleLevel(src_tex, smp, at - o1, 0.0).a + textureSampleLevel(src_tex, smp, at + o1, 0.0).a
    + textureSampleLevel(src_tex, smp, at - o2, 0.0).a + textureSampleLevel(src_tex, smp, at + o2, 0.0).a);
  if (v < FLAT) { return c; } // fully lit or evenly shaded: most of the screen
  let d = textureLoad(depth_tex, p, 0);
  let grad = vec2<f32>(
    gentler(d, textureLoad(depth_tex, max(p - vec2<i32>(1, 0), vec2<i32>(0)), 0), textureLoad(depth_tex, min(p + vec2<i32>(1, 0), hi), 0)),
    gentler(d, textureLoad(depth_tex, max(p - vec2<i32>(0, 1), vec2<i32>(0)), 0), textureLoad(depth_tex, min(p + vec2<i32>(0, 1), hi), 0)));
  // 1 - depth is about near / view depth, so this is a tolerance relative to the view depth
  let flat_tol = 1.0 / (SIGMA_DEPTH * max(1.0 - d, 1e-6));
  let phi = 1.0 / (SIGMA_LUM * sqrt(v) + 0.001);
  let l = lum(c.rgb);
  var sum = c.rgb;
  var variance = c.a;
  var total = 1.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) { continue; }
      let o = vec2<i32>(x, y) * step;
      let q = p + o;
      if (any(q < vec2<i32>(0)) || any(q > hi)) { continue; }
      let nq = textureLoad(nd_tex, q, 0);
      if (nq.w <= 0.0) { continue; }
      var wn = max(dot(nd.xyz, nq.xyz), 0.0);
      wn *= wn; wn *= wn; wn *= wn; wn *= wn; wn *= wn; wn *= wn; // ^64
      if (wn < 0.001) { continue; }
      let s = textureLoad(src_tex, q, 0);
      let off = abs(textureLoad(depth_tex, q, 0) - d - dot(grad, vec2<f32>(o)));
      let w = select(1.0, 0.5, x != 0) * select(1.0, 0.5, y != 0) * wn * exp(-off * flat_tol - abs(lum(s.rgb) - l) * phi);
      sum += s.rgb * w;
      variance += s.a * w * w;
      total += w;
    }
  }
  return vec4<f32>(sum / total, variance / (total * total));
}

@fragment fn fs_atrous1(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> { return atrous(vec2<i32>(pos.xy), 1); }
@fragment fn fs_atrous2(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> { return atrous(vec2<i32>(pos.xy), 2); }
@fragment fn fs_atrous4(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> { return atrous(vec2<i32>(pos.xy), 4); }
@fragment fn fs_atrous8(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> { return atrous(vec2<i32>(pos.xy), 8); }

@fragment fn fs_resolve(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let p = vec2<i32>(pos.xy);
  return vec4<f32>(textureLoad(base_tex, p, 0).rgb * textureLoad(src_tex, p, 0).rgb + textureLoad(add_tex, p, 0).rgb, 1.0);
}
