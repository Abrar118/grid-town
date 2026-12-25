// Raster pass that ray-traces soft sun shadows and short-range AO per pixel.
enable wgpu_ray_query;

// Lights follow three.js: colour x intensity, Lambert = albedo / PI. Output is linear HDR (no exposure or
// tone map, fog applied here); post.wgsl accumulates, blooms and tone maps. Rust passes fog.rgb pre-inverted.
// Layout is the 39 vec4s native.ts writes; Rust fills prev_vp, sun.w (debug), prev_cam, tint_frame.w, screen.
struct U {
  vp: mat4x4<f32>, inv_vp: mat4x4<f32>, prev_vp: mat4x4<f32>,
  sun: vec4<f32>,         // dir.xyz, debug flag
  cam: vec4<f32>,         // pos.xyz, time
  prev_cam: vec4<f32>,    // xyz, has_history
  sun_col: vec4<f32>,     // rgb x intensity, spread
  sky: vec4<f32>,         // rgb x intensity, snow
  ground: vec4<f32>,      // rgb x intensity, detail
  fog: vec4<f32>,         // rgb, exposure
  post: vec4<f32>,        // bloom, vignette, saturation, light count
  tint_frame: vec4<f32>,  // atmosphere tint rgb, frame index
  sea_deep: vec4<f32>, sea_shallow: vec4<f32>, sea_foam: vec4<f32>,
  screen: vec4<f32>,      // w, h, 1/w, 1/h
  sea_extra: vec4<f32>,   // max depth, fog near, fog far
  ripples: array<vec4<f32>, 12>,
  plain_sky: vec4<f32>,   // fog rgb as displayed (for sea reflections), cloud shadow strength
};
struct PtLight { pos_rad: vec4<f32>, col: vec4<f32> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var tlas: acceleration_structure;
@group(0) @binding(2) var<storage, read> lights: array<PtLight>; // first u.post.w entries are valid
@group(1) @binding(0) var tex: texture_2d<f32>;
@group(1) @binding(1) var samp: sampler;
@group(1) @binding(2) var normal_tex: texture_2d<f32>;

// One ray each per frame: post.wgsl's temporal accumulation averages them over time.
const SHADOW_RAYS: u32 = 1u;
const AO_RAYS: u32 = 1u;
const AO_RANGE: f32 = 0.6;
const SUN_SPREAD: f32 = 0.035;
const MASK_SHADOW: u32 = 1u; // TLAS instance mask of shadow casters (2 = reflectors)
const MASK_REFLECT: u32 = 3u; // reflection rays see casters and reflectors
const PI: f32 = 3.14159265;
const FLAG_USE_VCOL: u32 = 16u;
const FLAG_GROUND: u32 = 32u;     // tiling ground texture, projected from world space
const FLAG_NORMAL_MAP: u32 = 64u; // normal_tex follows the model's UVs
const FLAG_POND: u32 = 128u;
const FLAG_VALPHA: u32 = 256u;    // uv.x is the vertex alpha

struct VIn {
  @location(0) pos: vec3<f32>, @location(1) nrm: vec3<f32>, @location(2) col: vec3<f32>, @location(3) uv: vec2<f32>,
  @location(4) m0: vec4<f32>, @location(5) m1: vec4<f32>, @location(6) m2: vec4<f32>, @location(7) m3: vec4<f32>,
  @location(8) tint: vec4<f32>, @location(9) emis: vec4<f32>,
  @location(10) info: vec4<f32>, // geo id, tex id, surface kind, flags
};
struct VOut {
  @builtin(position) clip: vec4<f32>,
  @location(0) col: vec3<f32>, @location(1) nrm: vec3<f32>, @location(2) world: vec3<f32>, @location(3) emis: vec3<f32>,
  @location(4) alpha: f32,
  @location(5) uv: vec2<f32>,
  @location(6) @interpolate(flat) info: vec4<f32>,
  @location(7) local: vec3<f32>,
  @location(8) snow: f32,
};

fn halton(index: u32, base: u32) -> f32 {
  var f = 1.0; var r = 0.0; var n = index;
  while (n > 0u) { f /= f32(base); r += f * f32(n % base); n /= base; }
  return r;
}
fn jitter() -> vec2<f32> {
  let k = u32(u.tint_frame.w) % 16u + 1u;
  return vec2<f32>(halton(k, 2u), halton(k, 3u)) - 0.5;
}

@vertex fn vs(v: VIn) -> VOut {
  let m = mat4x4<f32>(v.m0, v.m1, v.m2, v.m3);
  let w = m * vec4<f32>(v.pos, 1.0);
  var o: VOut;
  var c = u.vp * w;
  c.z = (c.z + c.w) * 0.5; // GL clip depth (-w..w) -> wgpu (0..w)
  // Sub-pixel jitter: the temporal pass averages these into anti-aliasing (no MSAA).
  if (u.sun.w < 0.5) { c = vec4<f32>(c.xy + jitter() * 2.0 * u.screen.zw * c.w, c.zw); }
  o.clip = c;
  o.col = select(vec3<f32>(1.0), v.col, (u32(v.info.w) & FLAG_USE_VCOL) != 0u) * v.tint.rgb;
  o.nrm = (m * vec4<f32>(v.nrm, 0.0)).xyz;
  o.world = w.xyz;
  o.emis = v.emis.xyz;
  o.alpha = v.tint.a;
  o.uv = v.uv;
  o.info = v.info;
  o.local = v.pos;
  o.snow = v.emis.w;
  return o;
}

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rand2(seed: u32) -> vec2<f32> {
  let a = pcg(seed);
  return vec2<f32>(f32(a & 0xffffu), f32(a >> 16u)) / 65535.0;
}
fn basis(n: vec3<f32>) -> mat3x3<f32> {
  let up = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(n.y) > 0.9);
  let t = normalize(cross(up, n));
  return mat3x3<f32>(t, cross(n, t), n);
}
fn trace(o: vec3<f32>, d: vec3<f32>, tmax: f32, mask: u32) -> bool {
  var rq: ray_query;
  rayQueryInitialize(&rq, tlas, RayDesc(RAY_FLAG_TERMINATE_ON_FIRST_HIT, mask, 0.0, tmax, o, d));
  rayQueryProceed(&rq);
  return rayQueryGetCommittedIntersection(&rq).kind != RAY_QUERY_INTERSECTION_NONE;
}
fn occluded(o: vec3<f32>, d: vec3<f32>, tmax: f32) -> bool { return trace(o, d, tmax, MASK_SHADOW); }

// ---- procedural surface detail (port of src/render/surface.ts) ----
fn h3(c: vec3<i32>) -> f32 {
  let x = (u32(c.x) * 1597334677u) ^ (u32(c.y) * 3812015801u) ^ (u32(c.z) * 2798796415u);
  return f32(pcg(x)) / 4294967295.0;
}
// Value noise in 0..1 (xyz = gradient). Octave faded out when finer than a pixel, like the mipmaps did.
fn vnoise3(p: vec3<f32>, ch: f32, freq: f32, fw: f32) -> vec4<f32> {
  let q = p * freq + vec3<f32>(ch * 13.7, ch * 7.1, ch * 3.3);
  let i = floor(q);
  let f = q - i;
  let c = vec3<i32>(i);
  let uu = f * f * (3.0 - 2.0 * f);
  let du = 6.0 * f * (1.0 - f);
  let a = h3(c);
  let b = h3(c + vec3<i32>(1, 0, 0));
  let cc = h3(c + vec3<i32>(0, 1, 0));
  let d = h3(c + vec3<i32>(1, 1, 0));
  let e = h3(c + vec3<i32>(0, 0, 1));
  let ff = h3(c + vec3<i32>(1, 0, 1));
  let g = h3(c + vec3<i32>(0, 1, 1));
  let h = h3(c + vec3<i32>(1, 1, 1));
  let k1 = b - a; let k2 = cc - a; let k4 = e - a;
  let k3 = a - b - cc + d; let k5 = a - cc - e + g; let k6 = a - b - e + ff;
  let k7 = -a + b + cc - d + e - ff - g + h;
  let v = a + k1 * uu.x + k2 * uu.y + k4 * uu.z + k3 * uu.x * uu.y + k5 * uu.y * uu.z + k6 * uu.z * uu.x + k7 * uu.x * uu.y * uu.z;
  let gr = du * vec3<f32>(k1 + k3 * uu.y + k6 * uu.z + k7 * uu.y * uu.z, k2 + k3 * uu.x + k5 * uu.z + k7 * uu.z * uu.x, k4 + k5 * uu.y + k6 * uu.x + k7 * uu.x * uu.y);
  let w = 1.0 - smoothstep(0.15, 0.6, freq * fw);
  return vec4<f32>(mix(0.5, v, w), gr * (freq * w));
}

struct Det { k: f32, g: vec3<f32> }; // albedo multiplier, height gradient (bump)

// kind: 1 ground, 2 rock, 3 building (p is model-space, no bump), 4 foliage
fn detail(kind: u32, p: vec3<f32>, n: vec3<f32>, fw: f32) -> Det {
  var r = Det(1.0, vec3<f32>(0.0));
  if (kind == 1u) {
    let a = vnoise3(p, 1.0, 1.36, fw); let b = vnoise3(p, 2.0, 2.72, fw);
    let c = vnoise3(p, 3.0, 25.6, fw); let d = vnoise3(p, 4.0, 52.0, fw);
    r.k = 1.0 + (a.x * 0.6 + b.x * 0.4 - 0.5) * 0.2 + (c.x - 0.5) * 0.11 + (d.x - 0.5) * 0.07;
    r.g = c.yzw * 0.45 + d.yzw * 0.55;
  } else if (kind == 2u) {
    let a = vnoise3(p, 1.0, 2.4, fw); let b = vnoise3(p, 2.0, 11.2, fw);
    let c = vnoise3(p, 3.0, 5.6, fw); let d = vnoise3(p, 4.0, 80.0, fw);
    let arg = p.y * 8.0 + a.x * 5.0;
    let strata = sin(arg) * 0.5 + 0.5;
    r.k = 1.0 + (b.x - 0.5) * 0.24 + (strata - 0.5) * 0.12 + (d.x - 0.5) * 0.08;
    r.g = c.yzw * 0.4 + d.yzw * 0.4 + cos(arg) * 0.1 * (vec3<f32>(0.0, 8.0, 0.0) + 5.0 * a.yzw);
  } else if (kind == 3u) {
    let grain = vnoise3(p, 1.0, 51.2, fw).x * 0.6 + vnoise3(p, 2.0, 102.4, fw).x * 0.4;
    let row = p.y * 9.0;
    let uu = (p.x + p.z) * 5.5;
    let u2 = uu + floor(row) * 0.5;
    let fade = 1.0 - smoothstep(0.3, 0.65, 12.0 * fw);
    let fr = fract(row);
    let fu = fract(u2);
    let joint = smoothstep(0.0, 0.1, fr) * (1.0 - smoothstep(0.9, 1.0, fr)) * smoothstep(0.0, 0.07, fu) * (1.0 - smoothstep(0.93, 1.0, fu));
    let side = 1.0 - smoothstep(0.78, 0.94, abs(n.y));
    let block = vnoise3(vec3<f32>(floor(u2), floor(row), 0.0), 0.0, 0.692, 0.0).x;
    r.k = 1.0 + (grain - 0.5) * 0.12 + side * fade * ((joint - 0.8) * 0.12 + (block - 0.5) * 0.1);
  } else {
    let a = vnoise3(p, 1.0, 17.6, fw); let b = vnoise3(p, 2.0, 120.0, fw);
    r.k = 1.0 + (a.x - 0.5) * 0.22 + (b.x - 0.5) * 0.12;
    r.g = a.yzw * 0.5 + b.yzw * 0.5;
  }
  return r;
}

// ---- output ----
fn fogged(c: vec3<f32>, depth: f32) -> vec3<f32> {
  return mix(c, u.fog.rgb, smoothstep(u.sea_extra.y, u.sea_extra.z, depth)); // THREE.Fog
}
// Additive pass blends One + One, so premultiply by alpha here (and skip fog).
fn finish(c: vec3<f32>, a: f32, flags: u32, depth: f32) -> vec4<f32> {
  if ((flags & 3u) == 3u) { return vec4<f32>(c * a, a); }
  return vec4<f32>(fogged(c, depth), a);
}

// three.js PointLight (decay 2, cutoff = radius), unshadowed, minus the shadowing of ONE light per pixel
// picked in proportion to its contribution: total - c_k / p_k when its ray is blocked (unbiased; the
// temporal pass averages the picks over frames). A single dominant light is exact.
fn point_lights(world: vec3<f32>, o: vec3<f32>, n: vec3<f32>, seed: u32) -> vec3<f32> {
  var total = vec3<f32>(0.0);
  var sumw = 0.0;
  var pick_c = vec3<f32>(0.0);
  var pick_w = 0.0;
  var pick_pos = vec3<f32>(0.0);
  var pick_d = 0.0;
  let count = min(u32(u.post.w + 0.5), arrayLength(&lights));
  for (var k = 0u; k < count; k++) {
    let L = lights[k];
    let dv = L.pos_rad.xyz - world;
    let d2 = dot(dv, dv);
    let r2 = L.pos_rad.w * L.pos_rad.w;
    if (d2 >= r2) { continue; }
    let d = sqrt(d2);
    let ndl = dot(n, dv / d);
    if (ndl <= 0.0) { continue; }
    let q = d2 / r2;
    let cut = clamp(1.0 - q * q, 0.0, 1.0);
    let c = L.col.rgb * (ndl * cut * cut / max(d2, 0.01));
    let wt = dot(c, vec3<f32>(0.3, 0.59, 0.11));
    total += c;
    sumw += wt;
    if (wt > 0.0 && rand2(seed + k * 40503u).x * sumw < wt) { pick_c = c; pick_w = wt; pick_pos = L.pos_rad.xyz; pick_d = d; }
  }
  if (pick_w > 0.0 && occluded(o, normalize(pick_pos - o), max(pick_d - 0.05, 0.01))) {
    total = max(total - pick_c * (sumw / pick_w), vec3<f32>(0.0));
  }
  return total;
}

// ---- sea (port of src/render/water.ts) ----
fn hash21(p: vec2<f32>) -> f32 { return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453); }
fn vnoise2(p: vec2<f32>) -> f32 {
  let i = floor(p);
  var f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2<f32>(1.0, 0.0)), f.x), mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), f.x), f.y);
}

// Drifting cloud shadows, as CLOUD_GLSL in materials.ts (vnoise2 is the same noise as its gtN).
fn cloud(xz: vec2<f32>) -> f32 {
  let p = xz * 0.17 + u.cam.w * vec2<f32>(0.045, 0.024);
  return smoothstep(0.46, 0.66, vnoise2(p) * 0.68 + vnoise2(p * 2.7 + 7.0) * 0.32) * u.plain_sky.w;
}

// Pale shallows into a deep middle, slow ripples that catch the sky and sun, a thin wet edge (materials.ts pond).
fn pond(lit: vec3<f32>, emis: vec3<f32>, world: vec3<f32>, local: vec3<f32>) -> vec3<f32> {
  let T = u.cam.w;
  let pr = length(local.xz) / 0.86;
  let pw = world.xz * 5.0;
  let rip = vnoise2(pw + vec2<f32>(T * 0.45, T * 0.2)) * 0.6 + vnoise2(pw * 1.7 - vec2<f32>(T * 0.3, T * 0.5)) * 0.4;
  var col = lit * mix(vec3<f32>(0.42, 0.62, 0.78), vec3<f32>(1.05, 1.05, 0.92), smoothstep(0.15, 1.0, pr + (rip - 0.5) * 0.35)) + emis * 0.6;
  let line = smoothstep(0.055, 0.0, abs(rip - 0.52)) * 0.16;
  let glint = smoothstep(0.72, 0.86, rip);
  col += (vec3<f32>(0.8, 0.95, 1.0) * line + vec3<f32>(1.0, 0.97, 0.88) * glint * 0.55) * (1.0 - 0.6 * u.sea_deep.w);
  return mix(col, vec3<f32>(0.9, 0.98, 0.96) * (1.0 - 0.65 * u.sea_deep.w), smoothstep(0.9, 0.97, pr + (rip - 0.5) * 0.08) * 0.55);
}

fn water(i: VOut, depth: f32) -> vec4<f32> {
  let wp = i.world;
  let T = u.cam.w;
  let deep = u.sea_deep.rgb;
  let shallow = u.sea_shallow.rgb;
  let night = u.sea_deep.w;
  let rich = u.sea_shallow.w > 0.5;
  let max_d = u.sea_extra.x;
  // The plane's own UVs span 500 units; the land SDF is indexed by world xz.
  let luv = wp.xz / u.sea_foam.w + 0.5;
  let inside = all(luv >= vec2<f32>(0.0)) && all(luv <= vec2<f32>(1.0));
  let d = select(max_d, textureSampleLevel(tex, samp, luv, 0.0).r * max_d, inside);

  let t1 = smoothstep(0.0, 1.1, d);
  let t2 = smoothstep(0.8, 3.2, d);
  let mid = mix(shallow, deep, 0.45);
  var col = mix(mix(shallow, mid, t1), deep, t2);
  let n = vnoise2(wp.xz * 0.35 + vec2<f32>(T * 0.05, -T * 0.04));
  col *= 0.94 + 0.12 * n;
  if (rich) {
    let sand = (1.0 - smoothstep(0.0, 0.65, d)) * (1.0 - 0.7 * night);
    col = mix(col, col * vec3<f32>(1.1, 1.07, 0.92) + vec3<f32>(0.025, 0.025, 0.0), sand * 0.4);
    // turquoise ridge in the mid shallows, then a cooler, darker deep
    let ridge = smoothstep(0.35, 1.0, d) * (1.0 - smoothstep(1.6, 3.0, d));
    col += shallow * ridge * 0.14 * (1.0 - 0.6 * night);
    col = mix(col, deep * vec3<f32>(0.62, 0.8, 0.96), smoothstep(2.4, 5.6, d) * 0.55);
  }
  let swell = vnoise2(wp.xz * 0.6 + vec2<f32>(T * 0.12, T * 0.08));
  col += (swell - 0.5) * 0.05;
  if (rich && d < 1.6) {
    let c1 = vnoise2(wp.xz * 2.6 + vec2<f32>(T * 0.3, -T * 0.22));
    let c2 = vnoise2(wp.xz * 2.0 - vec2<f32>(T * 0.24, T * 0.28));
    let caust = smoothstep(0.5, 0.9, c1 * c2 * 2.0) * (1.0 - smoothstep(0.15, 1.5, d));
    col += caust * 0.13 * (1.0 - 0.65 * night) * vec3<f32>(0.75, 0.95, 1.0);
  }
  if (rich) {
    // open-sea texture: fine wind ripples and the odd whitecap riding the swell
    let wq = wp.xz * mat2x2<f32>(0.8, -0.6, 0.6, 0.8);
    let chop = vnoise2(wq * vec2<f32>(1.1, 3.4) + vec2<f32>(T * 0.35, T * 0.5)) * 0.6 + vnoise2(wq * vec2<f32>(2.3, 6.5) - vec2<f32>(T * 0.3, -T * 0.7)) * 0.4;
    let far = 1.0 - smoothstep(18.0, 60.0, length(wp.xz));
    col *= 1.0 + (chop - 0.5) * 0.24 * t2 * far;
    let crest_line = smoothstep(0.7, 0.84, chop) * smoothstep(0.52, 0.78, vnoise2(wp.xz * 0.32 + vec2<f32>(T * 0.09, T * 0.05)));
    col = mix(col, u.sea_foam.rgb, crest_line * 0.24 * t2 * far * (1.0 - 0.5 * night));
    col *= 1.0 - 0.42 * cloud(wp.xz);
  }

  let lap = 0.5 + 0.5 * sin(T * 0.9 + d * 5.0 + swell * 2.0);
  let edge = 0.13 + 0.07 * lap;
  var foam = 1.0 - smoothstep(edge * 0.5, edge, d);
  let wash = (1.0 - smoothstep(edge, edge + 0.3, d)) * 0.3;
  var band = smoothstep(0.6, 0.96, sin(d * 6.5 - T * 1.1) * 0.5 + 0.5);
  band *= (1.0 - smoothstep(0.25, 0.85, d)) * (0.7 + 0.3 * vnoise2(wp.xz * 1.1 + T * 0.05)) * 0.32;
  if (rich) {
    // lacy foam edge plus a thin second wave line trailing the shore
    let lace = vnoise2(wp.xz * 3.2 + vec2<f32>(T * 0.12, -T * 0.1));
    foam *= 0.7 + 0.5 * lace;
    foam += smoothstep(0.05, 0.0, abs(d - (0.38 + 0.2 * lap))) * (0.35 + 0.65 * lace) * 0.5;
  }
  foam = clamp(foam + wash + band, 0.0, 1.0);

  if (rich) {
    let q = wp.xz;
    let a1 = q.x * 1.7 + q.y * 0.9 + T * 0.8;
    let a2 = -q.x * 1.1 + q.y * 1.9 - T * 0.65;
    let a3 = q.x * 2.6 - q.y * 2.1 + T * 1.1;
    let w1 = wp.x * 0.35 + T * 0.9;
    let w2 = wp.z * 0.45 - T * 0.7;
    let w3 = (wp.x + wp.z) * 0.8 + T * 1.3;
    let dhdx = cos(w1) * 0.5 * 0.35 * 0.05 + cos(w3) * 0.8 * 0.015;
    let dhdz = cos(w2) * 0.5 * 0.45 * 0.05 + cos(w3) * 0.8 * 0.015;
    let nx = (1.7 * cos(a1) - 1.1 * cos(a2) + 1.3 * cos(a3)) * 0.016;
    let nz = (0.9 * cos(a1) + 1.9 * cos(a2) - 1.05 * cos(a3)) * 0.016;
    let N = normalize(vec3<f32>(-dhdx * 3.0 + nx, 1.0, -dhdz * 3.0 + nz));
    let V = normalize(u.cam.xyz - wp);
    let fres = pow(1.0 - max(0.0, dot(N, V)), 3.2);
    let deepish = 0.55 + 0.45 * t2;
    let k = fres * 0.4 * deepish * (1.0 - foam);
    var refl = mix(u.plain_sky.rgb, deep, 0.3); // sky
    if (k > 0.02) {
      let r = reflect(-V, N);
      if (trace(wp + vec3<f32>(0.0, 0.03, 0.0), normalize(vec3<f32>(r.x, max(r.y, 0.02), r.z)), 80.0, MASK_REFLECT)) {
        refl = mix(u.plain_sky.rgb * 0.3, deep, 0.4); // darker mid tone for land, trees, buildings
      }
    }
    col = mix(col, refl, k);
    let H = normalize(u.sun.xyz + V);
    let nh = max(0.0, dot(N, H));
    let spec = pow(nh, 36.0) * 0.22 + pow(nh, 190.0) * 0.5;
    let sc = u.sun_col.rgb / max(max(u.sun_col.r, max(u.sun_col.g, u.sun_col.b)), 0.001);
    col += sc * spec * (0.5 + 0.25 * night) * (1.0 - foam);
    // sparse sun glints that twinkle where the facets face the light
    let gn = vnoise2(q * 7.0 + vec2<f32>(T * 0.55, -T * 0.4)) * vnoise2(q * 11.0 - vec2<f32>(T * 0.4, T * 0.3));
    col += sc * smoothstep(0.56, 0.72, gn) * smoothstep(0.8, 0.97, nh) * 0.25 * (1.0 - foam);
  }
  col = mix(col, u.sea_foam.rgb, foam * 0.93);
  // Ambient occlusion by the tile walls softens the foam line, as screen-space AO does in WebGL.
  if (d < 0.7) {
    let r = rand2((u32(i.clip.x) * 1973u) ^ (u32(i.clip.y) * 9277u) ^ pcg(u32(u.tint_frame.w) + 1u));
    let phi = 6.2831853 * r.x;
    let dir = vec3<f32>(cos(phi) * sqrt(r.y), sqrt(1.0 - r.y), sin(phi) * sqrt(r.y)); // cosine-weighted, upwards
    if (occluded(wp + vec3<f32>(0.0, 0.02, 0.0), dir, AO_RANGE)) { col *= 0.6; }
  }

  let sp = wp.xz * 2.2;
  let spark = smoothstep(0.82, 0.98, vnoise2(sp + T * 0.4) * vnoise2(sp * 1.3 - T * 0.3) * 1.25);
  col += spark * 0.05 * (1.0 - foam);
  let glit = smoothstep(0.86, 0.99, vnoise2(sp * 1.8 + vec2<f32>(T * 0.5, -T * 0.35)) * vnoise2(sp * 1.1 - T * 0.25) * 1.3);
  col += glit * night * 0.28 * vec3<f32>(0.72, 0.86, 1.0) * (1.0 - foam);
  for (var k = 0u; k < 12u; k++) {
    let rp = u.ripples[k];
    let age = T - rp.z;
    if (age > 0.0 && age < 1.8) {
      let dd = abs(length(wp.xz - rp.xy) - age * 0.9);
      col += smoothstep(0.06, 0.0, dd) * (1.0 - age / 1.8) * 0.45;
    }
  }
  let alpha = max(mix(0.6, 1.0, smoothstep(0.0, 2.2, d)), foam);
  return vec4<f32>(fogged(col, depth), alpha);
}

@fragment fn fs(i: VOut) -> @location(0) vec4<f32> {
  // Derivatives and implicit-LOD sampling stay in uniform control flow, before any branch.
  let kind = u32(i.info.z + 0.5);
  let flags = u32(i.info.w + 0.5);
  let is_ground = (flags & FLAG_GROUND) != 0u;
  let up_facing = abs(normalize(i.nrm).y) > 0.6;
  // ground textures are projected from world space: from above on flat faces, sideways on cliffs
  let guv = select(vec2<f32>(i.world.x + i.world.z, i.world.y), i.world.xz, up_facing) * 0.6;
  let uv = select(i.uv, guv, is_ground);
  let t = textureSample(tex, samp, uv);
  let t_far = textureSample(tex, samp, uv.yx * 0.23); // a second, larger sample hides the ground tiling
  let nm = textureSample(normal_tex, samp, uv).xyz * 2.0 - 1.0;
  let dp1 = dpdx(i.world);
  let dp2 = -dpdy(i.world); // screen y up, as in GLSL
  let duv1 = dpdx(uv);
  let duv2 = -dpdy(uv);
  let fw = max(length(dp1), length(dp2)); // pixel footprint in world units
  let depth = 1.0 / i.clip.w; // view-space depth, as THREE's vFogDepth
  if (kind == 5u) { return water(i, depth); }
  var albedo = i.col * t.rgb;
  var alpha = i.alpha * t.a;
  if (is_ground) {
    albedo *= 2.0 * (0.55 + 0.9 * t_far.g);
    alpha = i.alpha;
  }
  if ((flags & FLAG_VALPHA) != 0u) { alpha *= i.uv.x; }
  if (kind >= 6u) { // unlit: 6 tone mapped, 7 raw
    // Raw glows are stored pre-exposure so the composite's exposure cancels out.
    return finish(select(albedo, albedo / max(u.fog.w, 0.001), kind == 7u), alpha, flags, depth);
  }
  let ng = normalize(i.nrm);
  var n = ng;
  if (dot(n, u.cam.xyz - i.world) < 0.0) { n = -n; } // double-sided faces
  let o = i.world + n * 0.01;

  if (is_ground && up_facing) { n = normalize(n + vec3<f32>(nm.x, 0.0, -nm.y) * 0.8); }
  if ((flags & FLAG_NORMAL_MAP) != 0u) {
    // three.js perturbNormal2Arb: a tangent frame from screen derivatives
    let q1p = cross(dp2, n);
    let q0p = cross(n, dp1);
    let tg = q1p * duv1.x + q0p * duv2.x;
    let bt = q1p * duv1.y + q0p * duv2.y;
    let det = max(dot(tg, tg), dot(bt, bt));
    if (det > 0.0) {
      let k = inverseSqrt(det);
      n = normalize(tg * (nm.x * k) + bt * (nm.y * k) + n * nm.z);
    }
  }
  if (kind >= 1u && kind <= 4u && u.ground.w > 0.5) {
    let d = detail(kind, select(i.world, i.local, kind == 3u), n, fw);
    albedo *= d.k;
    let amp = select(0.03, 0.05, kind == 2u);
    if (kind != 3u) { n = normalize(n - amp * (d.g - n * dot(n, d.g))); }
  }
  albedo = mix(albedo, vec3<f32>(0.94, 0.97, 1.0), smoothstep(0.35, 0.7, n.y) * u.sky.w * i.snow);

  let seed = (u32(i.clip.x) * 1973u) ^ (u32(i.clip.y) * 9277u) ^ pcg(u32(u.tint_frame.w) + 1u); // new rays every frame
  let tbn = basis(n);

  var ao = 0.0;
  for (var k = 0u; k < AO_RAYS; k++) {
    let r = rand2(seed + k * 26699u);
    let phi = 6.2831853 * r.x;
    let d = tbn * vec3<f32>(cos(phi) * sqrt(r.y), sin(phi) * sqrt(r.y), sqrt(1.0 - r.y)); // cosine-weighted
    if (occluded(o, d, AO_RANGE)) { ao += 1.0; }
  }
  ao = 1.0 - 0.7 * ao / f32(AO_RAYS);

  let ndl = max(dot(n, u.sun.xyz), 0.0);
  var lit = 0.0;
  if (ndl > 0.0) {
    let sb = basis(u.sun.xyz);
    for (var k = 0u; k < SHADOW_RAYS; k++) {
      let r = rand2(seed + k * 7919u + 101u) * 2.0 - 1.0;
      let d = normalize(u.sun.xyz + sb[0] * r.x * SUN_SPREAD + sb[1] * r.y * SUN_SPREAD);
      if (!occluded(o, d, 100.0)) { lit += 1.0; }
    }
    lit /= f32(SHADOW_RAYS);
  }
  if (u.sun.w > 0.5) { return vec4<f32>(1.0 - ao, lit, ndl * 0.3, 1.0); }
  let hemi = mix(u.ground.rgb, u.sky.rgb, 0.5 * n.y + 0.5);
  var light = hemi * ao + u.sun_col.rgb * ndl * lit * (1.0 - cloud(i.world.xz));
  if (u.post.w > 0.5) { light += point_lights(i.world, o, n, seed); }
  if ((flags & FLAG_POND) != 0u) { return finish(pond(albedo * light / PI, i.emis, i.world, i.local), alpha, flags, depth); }
  return finish(albedo * light / PI + i.emis, alpha, flags, depth);
}
