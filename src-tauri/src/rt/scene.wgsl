// Raster passes plus a fullscreen lighting pass (fs_light) that ray-traces soft sun shadows and short-range AO
// once per visible opaque pixel. Opaque surfaces (fs_gbuf) write base, add, normal/depth and motion without
// tracing; fs_light writes the noisy light for denoise.wgsl; water (fs_water) and translucent/additive
// surfaces (fs) are drawn over the result.
enable wgpu_ray_query;

// Lights follow three.js: colour x intensity, Lambert = albedo / PI. Output is linear HDR (no exposure or
// tone map, fog applied here); post.wgsl anti-aliases, blooms and tone maps. Rust passes fog.rgb pre-inverted.
// Layout is the 40 vec4s native.ts writes; Rust fills prev_vp, sun.w (debug), prev_cam, tint_frame.w, screen
// and upscale.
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
  upscale: vec4<f32>,     // jitter x, y (render pixels), render size / output size
};
struct PtLight { pos_rad: vec4<f32>, col: vec4<f32> };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var tlas: acceleration_structure;
@group(0) @binding(2) var<storage, read> lights: array<PtLight>; // first u.post.w entries are valid
// Which lights reach each square of the ground: one bit per light, filled by Rust (light_grid).
const GRID: i32 = 32;
struct Grid { at: vec4<f32>, cells: array<vec4<u32>> }; // at: origin x, z, cells per unit
@group(0) @binding(3) var<storage, read> grid: Grid;
@group(1) @binding(0) var tex: texture_2d<f32>;
@group(1) @binding(1) var samp: sampler;
@group(1) @binding(2) var normal_tex: texture_2d<f32>;
// G-buffer inputs for fs_light (separate pipeline layout, same group 1 slot).
@group(1) @binding(3) var g_nd: texture_2d<f32>;
@group(1) @binding(4) var g_depth: texture_depth_2d;
@group(1) @binding(5) var g_base: texture_2d<f32>;

// One ray each per frame: denoise.wgsl averages them over time and neighbouring pixels.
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
  // the instance's matrix in the frame before
  @location(11) p0: vec4<f32>, @location(12) p1: vec4<f32>, @location(13) p2: vec4<f32>, @location(14) p3: vec4<f32>,
};
struct VOut {
  @builtin(position) clip: vec4<f32>,
  @location(0) col: vec3<f32>, @location(1) nrm: vec3<f32>, @location(2) world: vec3<f32>, @location(3) emis: vec3<f32>,
  @location(4) alpha: f32,
  @location(5) uv: vec2<f32>,
  @location(6) @interpolate(flat) info: vec4<f32>,
  @location(7) local: vec3<f32>,
  @location(8) snow: f32,
  @location(9) now: vec4<f32>,    // clip position without the jitter
  @location(10) before: vec4<f32>, // and in the frame before
};

@vertex fn vs(v: VIn) -> VOut {
  let m = mat4x4<f32>(v.m0, v.m1, v.m2, v.m3);
  let w = m * vec4<f32>(v.pos, 1.0);
  var o: VOut;
  var c = u.vp * w;
  c.z = (c.z + c.w) * 0.5; // GL clip depth (-w..w) -> wgpu (0..w)
  o.now = c;
  o.before = u.prev_vp * (mat4x4<f32>(v.p0, v.p1, v.p2, v.p3) * vec4<f32>(v.pos, 1.0));
  // Sub-pixel jitter: the temporal pass or the upscaler averages these into anti-aliasing (no MSAA).
  if (u.sun.w < 0.5) { c = vec4<f32>(c.xy + u.upscale.xy * 2.0 * u.screen.zw * c.w, c.zw); }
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
// Low-discrepancy samples per pixel and frame: interleaved gradient noise spreads them between neighbouring
// pixels, the R2 sequence over frames. The integer maths stays exact for any frame number.
fn ign(p: vec2<f32>) -> f32 { return fract(52.9829189 * fract(dot(p, vec2<f32>(0.06711056, 0.00583715)))); }
fn sample2(px: vec2<f32>) -> vec2<f32> {
  let f = u32(u.tint_frame.w);
  let t = vec2<u32>(f * 3242174889u, f * 2447445413u) >> vec2<u32>(8u);
  return fract(vec2<f32>(ign(px), ign(px.yx + vec2<f32>(47.0, 17.0))) + vec2<f32>(t) / 16777216.0);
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
  let w = 1.0 - smoothstep(0.15, 0.6, freq * fw);
  if (w <= 0.0) { return vec4<f32>(0.5, 0.0, 0.0, 0.0); } // faded out altogether: skip the hashing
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
// denoiser averages the picks over frames). A single dominant light is exact.
fn point_lights(world: vec3<f32>, o: vec3<f32>, n: vec3<f32>, pick: f32) -> vec3<f32> {
  var xi = pick;
  var total = vec3<f32>(0.0);
  var sumw = 0.0;
  var pick_c = vec3<f32>(0.0);
  var pick_w = 0.0;
  var pick_pos = vec3<f32>(0.0);
  var pick_d = 0.0;
  let cell = vec2<i32>(floor((world.xz - grid.at.xy) * grid.at.z));
  if (any(cell < vec2<i32>(0)) || any(cell >= vec2<i32>(GRID))) { return total; }
  var near = grid.cells[cell.y * GRID + cell.x];
  // the set bits, lowest first (the lights' own order)
  for (var word = 0u; word < 4u;) {
    let bits = near[word];
    if (bits == 0u) { word++; continue; }
    near[word] = bits & (bits - 1u);
    let L = lights[word * 32u + firstTrailingBit(bits)];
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
    if (wt <= 0.0) { continue; }
    let share = wt / sumw;
    if (xi < share) {
      pick_c = c; pick_w = wt; pick_pos = L.pos_rad.xyz; pick_d = d;
      xi /= share;
    } else {
      xi = (xi - share) / (1.0 - share);
    }
  }
  if (pick_w > 0.0 && occluded(o, normalize(pick_pos - o), max(pick_d - 0.05, 0.01))) {
    total = max(total - pick_c * (sumw / pick_w), vec3<f32>(0.0));
  }
  return total;
}

// ---- sea (port of src/render/water.ts) ----
// Value noise, only for cloud() below: its square blobs must never shape the water.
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

// Gradient noise with a quintic fade and integer hashing: round shapes, about -0.6..0.6. xyz = value, slope.
fn gnoise(p: vec2<f32>) -> vec3<f32> {
  let i = floor(p);
  let f = p - i;
  let c = vec2<i32>(i);
  let ga = grad2(c);
  let gb = grad2(c + vec2<i32>(1, 0));
  let gc = grad2(c + vec2<i32>(0, 1));
  let gd = grad2(c + vec2<i32>(1, 1));
  let a = dot(ga, f);
  let b = dot(gb, f - vec2<f32>(1.0, 0.0));
  let cc = dot(gc, f - vec2<f32>(0.0, 1.0));
  let d = dot(gd, f - vec2<f32>(1.0, 1.0));
  let uu = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let k = a - b - cc + d;
  let v = a + uu.x * (b - a) + uu.y * (cc - a) + uu.x * uu.y * k;
  let g = ga + uu.x * (gb - ga) + uu.y * (gc - ga) + uu.x * uu.y * (ga - gb - gc + gd) + du * (uu.yx * k + vec2<f32>(b - a, cc - a));
  return vec3<f32>(v, g);
}
fn grad2(c: vec2<i32>) -> vec2<f32> {
  let h = pcg((u32(c.x) * 1597334677u) ^ (u32(c.y) * 3812015801u));
  return vec2<f32>(f32(h & 0xffffu), f32(h >> 16u)) / 32767.5 - 1.0;
}
// Stand-in for the WebGL shader's value noise (same 0..1 range), turned so no lattice lines up with the hexes.
fn noise(p: vec2<f32>) -> f32 {
  return clamp(0.5 + 0.8 * gnoise(mat2x2<f32>(0.8, 0.6, -0.6, 0.8) * p).x, 0.0, 1.0);
}

// Pale shallows into a deep middle, slow ripples that catch the sky and sun, a thin wet edge (materials.ts pond).
// The colour is light * mul + add.
struct Pond { mul: vec3<f32>, add: vec3<f32> };
fn pond(emis: vec3<f32>, world: vec3<f32>, local: vec3<f32>) -> Pond {
  let T = u.cam.w;
  let pr = length(local.xz) / 0.86;
  let pw = world.xz * 5.0;
  let rip = noise(pw + vec2<f32>(T * 0.45, T * 0.2)) * 0.6 + noise(pw.yx * 1.7 - vec2<f32>(T * 0.3, T * 0.5)) * 0.4;
  let tone = mix(vec3<f32>(0.42, 0.62, 0.78), vec3<f32>(1.05, 1.05, 0.92), smoothstep(0.15, 1.0, pr + (rip - 0.5) * 0.35));
  let line = smoothstep(0.055, 0.0, abs(rip - 0.52)) * 0.16;
  let glint = smoothstep(0.72, 0.86, rip);
  let add = emis * 0.6 + (vec3<f32>(0.8, 0.95, 1.0) * line + vec3<f32>(1.0, 0.97, 0.88) * glint * 0.55) * (1.0 - 0.6 * u.sea_deep.w);
  let edge = vec3<f32>(0.9, 0.98, 0.96) * (1.0 - 0.65 * u.sea_deep.w);
  let k = smoothstep(0.9, 0.97, pr + (rip - 0.5) * 0.08) * 0.55;
  return Pond(tone * (1.0 - k), mix(add, edge, k));
}

// Surface slope of the sea: swells running in unrelated directions, bent a little by noise so they never
// form a regular pattern, plus fine noise ripples. Waves smaller than a few pixels (fw) fade out.
fn wave_slope(p: vec2<f32>, fw: f32) -> vec2<f32> {
  let T = u.cam.w;
  let q = p + vec2<f32>(sin(p.y * 0.43 + sin(p.x * 0.19) * 2.0), sin(p.x * 0.37 + 2.1 + sin(p.y * 0.23) * 2.0)) * 0.8;
  // direction (radians), wavenumber, speed, slope
  let waves = array<vec4<f32>, 5>(
    vec4<f32>(0.45, 2.10, 1.00, 0.040),
    vec4<f32>(1.75, 3.20, 1.25, 0.032),
    vec4<f32>(5.45, 4.30, 1.55, 0.024),
    vec4<f32>(1.10, 6.10, 1.90, 0.014),
    vec4<f32>(3.55, 0.90, 0.60, 0.026));
  var slope = vec2<f32>(0.0);
  for (var k = 0u; k < 5u; k++) {
    let w = waves[k];
    let dir = vec2<f32>(cos(w.x), sin(w.x));
    let fade = 1.0 - smoothstep(0.6, 2.0, fw * w.y);
    slope += dir * (cos(dot(dir, q) * w.y - T * w.z + f32(k) * 1.7) * w.w * fade);
  }
  // two layers of small round ripples drifting across each other
  let r1 = mat2x2<f32>(0.8, 0.6, -0.6, 0.8);
  let r2 = mat2x2<f32>(0.28, 0.96, -0.96, 0.28);
  let a = gnoise(r1 * p * 2.1 + vec2<f32>(T * 0.33, -T * 0.21)).yz * r1;
  let b = gnoise(r2 * p * 4.3 - vec2<f32>(T * 0.29, T * 0.41)).yz * r2;
  slope += a * (0.035 * (1.0 - smoothstep(0.15, 0.6, fw * 2.1))) + b * (0.018 * (1.0 - smoothstep(0.15, 0.6, fw * 4.3)));
  return slope;
}

fn water(i: VOut, depth: f32, fw: f32) -> vec4<f32> {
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

  // Depth colour: a lighter teal coastal band fading into mid slate blue-teal deep.
  let t1 = smoothstep(0.0, 1.0, d);
  let t2 = smoothstep(0.8, 2.8, d);
  let mid = mix(shallow, deep, 0.42);
  var col = mix(mix(shallow, mid, t1), deep, t2);
  // slow, broad, low-contrast swells
  let swell = noise(wp.xz * 0.24 + vec2<f32>(T * 0.06, -T * 0.04)) * 0.65 + noise(wp.xz.yx * 0.48 - vec2<f32>(T * 0.05, T * 0.07)) * 0.35;
  col *= 0.89 + 0.22 * swell;
  if (rich) {
    let sand = (1.0 - smoothstep(0.0, 0.45, d)) * (1.0 - 0.7 * night);
    col = mix(col, col * vec3<f32>(1.04, 1.03, 0.96), sand * 0.2);
    let ridge = smoothstep(0.18, 0.85, d) * (1.0 - smoothstep(1.3, 2.4, d));
    col += shallow * ridge * 0.055 * (1.0 - 0.55 * night);
  }
  if (rich && d < 1.35) { // shallow caustics
    let c1 = noise(wp.xz * 2.2 + vec2<f32>(T * 0.24, -T * 0.18));
    let c2 = noise(wp.xz.yx * 1.7 - vec2<f32>(T * 0.19, T * 0.22));
    let caust = smoothstep(0.56, 0.92, c1 * c2 * 2.0) * (1.0 - smoothstep(0.15, 1.3, d));
    col += caust * 0.055 * (1.0 - 0.65 * night) * vec3<f32>(0.82, 0.93, 0.96);
  }

  var slope = vec2<f32>(0.0);
  if (rich) {
    slope = wave_slope(wp.xz, fw);
    // open sea: soft light and shade on the wave faces, a paler sheen where they lean into the sun
    let far = 1.0 - smoothstep(20.0, 68.0, length(wp.xz));
    let sun_xz = u.sun.xz / max(length(u.sun.xz), 0.001);
    let face = dot(slope, sun_xz);
    let open = (0.35 + 0.65 * t2) * far;
    col *= 1.0 + clamp(face, -0.11, 0.11) * 1.6 * open;
    col += u.plain_sky.rgb * (smoothstep(0.035, 0.11, face) * 0.07 * open * (1.0 - 0.6 * night));
    col *= 1.0 - 0.28 * cloud(wp.xz);
  }

  // Shore foam: a thin, slightly broken white line moving gently at the coast + one faint second line.
  var foam = 0.0;
  if (d < 0.55) {
    let lap = 0.5 + 0.5 * sin(T * 0.95 + swell * 2.4);
    let break1 = noise(wp.xz * 2.9 + vec2<f32>(T * 0.08, -T * 0.07));
    let line_pos = 0.095 + 0.055 * lap;
    foam = smoothstep(0.068, 0.014, abs(d - line_pos)) * smoothstep(0.16, 0.48, break1);
    foam = max(foam, (1.0 - smoothstep(0.0, 0.06, d)) * (0.55 + 0.45 * break1));
    let lap2 = 0.5 + 0.5 * sin(T * 0.82 - 1.3 + swell * 1.9);
    let break2 = noise(wp.xz.yx * 2.2 - vec2<f32>(T * 0.06, T * 0.09));
    let line2 = smoothstep(0.052, 0.01, abs(d - (0.31 + 0.13 * lap2))) * smoothstep(0.32, 0.7, break2) * 0.34;
    foam = clamp(foam + line2, 0.0, 1.0);
  }

  if (rich) { // gentle sky reflection and a broad soft sun glint
    let N = normalize(vec3<f32>(-slope.x, 1.0, -slope.y));
    let V = normalize(u.cam.xyz - wp);
    let fres = pow(1.0 - max(0.0, dot(N, V)), 3.2);
    let deepish = 0.5 + 0.5 * t2;
    let k = fres * 0.4 * deepish * (1.0 - foam);
    var refl = mix(u.plain_sky.rgb, deep, 0.32); // sky
    var amount = k * 0.55;
    if (k > 0.02) {
      let r = reflect(-V, N);
      if (trace(wp + vec3<f32>(0.0, 0.03, 0.0), normalize(vec3<f32>(r.x, max(r.y, 0.02), r.z)), 80.0, MASK_REFLECT)) {
        refl = mix(u.plain_sky.rgb * 0.3, deep, 0.4); // darker mid tone for land, trees, buildings
        amount = k;
      }
    }
    col = mix(col, refl, amount);
    let H = normalize(u.sun.xyz + V);
    let nh = max(0.0, dot(N, H));
    let spec = pow(nh, 16.0) * 0.095 + pow(nh, 64.0) * 0.16;
    let sc = u.sun_col.rgb / max(max(u.sun_col.r, max(u.sun_col.g, u.sun_col.b)), 0.001);
    col += sc * spec * (0.58 * (1.0 - 0.52 * night)) * (1.0 - foam);
  }
  col = mix(col, u.sea_foam.rgb, foam * 0.9);
  // the tile walls darken the foam line a little, as screen-space AO does in WebGL
  col *= 1.0 - 0.18 * (1.0 - smoothstep(0.0, 0.5, d));

  for (var k = 0u; k < 12u; k++) {
    let rp = u.ripples[k];
    let age = T - rp.z;
    if (age > 0.0 && age < 1.8) {
      let dd = abs(length(wp.xz - rp.xy) - age * 0.9);
      col += smoothstep(0.11, 0.0, dd) * (1.0 - age / 1.8) * 0.15;
    }
  }
  let alpha = max(mix(0.96, 1.0, smoothstep(0.0, 0.5, d)), foam);
  return vec4<f32>(fogged(col, depth), alpha);
}

// A shaded surface before fog and lighting: colour = base * light + add. n is the geometric normal.
// Unlit kinds (>= 6) come back finished: base is 0 and add holds the colour. The sea uses fs_water instead.
struct Surf { base: vec3<f32>, add: vec3<f32>, alpha: f32, n: vec3<f32>, depth: f32 };

// Surface part: textures, normal maps, detail noise, snow, relief, pond and emissive (needs derivatives/varyings).
fn shade(i: VOut) -> Surf {
  // Derivatives and implicit-LOD sampling stay in uniform control flow, before any branch.
  let kind = u32(i.info.z + 0.5);
  let flags = u32(i.info.w + 0.5);
  let is_ground = (flags & FLAG_GROUND) != 0u;
  let up_facing = abs(normalize(i.nrm).y) > 0.6;
  // ground textures are projected from world space: from above on flat faces, sideways on cliffs
  let guv = select(vec2<f32>(i.world.x + i.world.z, i.world.y), i.world.xz, up_facing) * 0.6;
  let uv = select(i.uv, guv, is_ground);
  // Upscaling: pick the mip levels (and fade the noise detail) as at the output size, so textures stay sharp.
  let bias = log2(u.upscale.z);
  let t = textureSampleBias(tex, samp, uv, bias);
  let t_far = textureSampleBias(tex, samp, uv.yx * 0.23, bias); // a second, larger sample hides the ground tiling
  let nm = textureSampleBias(normal_tex, samp, uv, bias).xyz * 2.0 - 1.0;
  let dp1 = dpdx(i.world);
  let dp2 = -dpdy(i.world); // screen y up, as in GLSL
  let duv1 = dpdx(uv);
  let duv2 = -dpdy(uv);
  let fw = max(length(dp1), length(dp2)) * u.upscale.z; // output pixel footprint in world units
  let depth = 1.0 / i.clip.w; // view-space depth, as THREE's vFogDepth
  var ng = normalize(i.nrm);
  if (dot(ng, u.cam.xyz - i.world) < 0.0) { ng = -ng; } // double-sided faces
  var albedo = i.col * t.rgb;
  var alpha = i.alpha * t.a;
  if (is_ground) {
    albedo *= 2.0 * (0.55 + 0.9 * t_far.g);
    alpha = i.alpha;
  }
  if ((flags & FLAG_VALPHA) != 0u) { alpha *= i.uv.x; }
  if (kind >= 6u) { // unlit: 6 tone mapped, 7 raw
    // Raw glows are stored pre-exposure so the composite's exposure cancels out.
    let c = select(albedo, albedo / max(u.fog.w, 0.001), kind == 7u);
    return Surf(vec3<f32>(0.0), c, alpha, ng, depth);
  }
  if (u.sun.w > 0.5) { return Surf(vec3<f32>(1.0), vec3<f32>(0.0), 1.0, ng, depth); }
  var n = ng;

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

  let ndl = max(dot(ng, u.sun.xyz), 0.0);
  let sun = u.sun_col.rgb * (1.0 - cloud(i.world.xz));
  let hemi = mix(u.ground.rgb, u.sky.rgb, 0.5 * ng.y + 0.5);
  // Bumps and normal maps are exact, not noisy: they go into the colour, out of the denoiser's way.
  let bumped = mix(u.ground.rgb, u.sky.rgb, 0.5 * n.y + 0.5) + sun * select(0.0, max(dot(n, u.sun.xyz), 0.0), ndl > 0.0);
  let relief = clamp(bumped / max(hemi + sun * ndl, vec3<f32>(0.001)), vec3<f32>(0.5), vec3<f32>(1.6));
  var base = albedo * relief / PI;
  var add = i.emis;
  if ((flags & FLAG_POND) != 0u) {
    let p = pond(i.emis, i.world, i.local);
    base *= p.mul;
    add = p.add;
  }
  return Surf(base, add, alpha, ng, depth);
}

// Noisy ray-traced irradiance at a world point: hemi * ao + sun * ndl * lit + point lights.
fn light_at(world: vec3<f32>, ng: vec3<f32>, px: vec2<f32>) -> vec3<f32> {
  let o = world + ng * 0.01;
  let r = sample2(px);
  let tbn = basis(ng);

  var ao = 0.0;
  for (var k = 0u; k < AO_RAYS; k++) {
    let phi = 6.2831853 * r.x;
    let d = tbn * vec3<f32>(cos(phi) * sqrt(r.y), sin(phi) * sqrt(r.y), sqrt(1.0 - r.y)); // cosine-weighted
    if (occluded(o, d, AO_RANGE)) { ao += 1.0; }
  }
  ao = 1.0 - 0.7 * ao / f32(AO_RAYS);

  let ndl = max(dot(ng, u.sun.xyz), 0.0);
  var lit = 0.0;
  if (ndl > 0.0) {
    let sb = basis(u.sun.xyz);
    for (var k = 0u; k < SHADOW_RAYS; k++) {
      let j = fract(r.yx + 0.5) * 2.0 - 1.0;
      let d = normalize(u.sun.xyz + sb[0] * j.x * SUN_SPREAD + sb[1] * j.y * SUN_SPREAD);
      if (!occluded(o, d, 100.0)) { lit += 1.0; }
    }
    lit /= f32(SHADOW_RAYS);
  }
  if (u.sun.w > 0.5) { return vec3<f32>(1.0 - ao, lit, ndl * 0.3); }
  let sun = u.sun_col.rgb * (1.0 - cloud(world.xz));
  let hemi = mix(u.ground.rgb, u.sky.rgb, 0.5 * ng.y + 0.5);
  var light = hemi * ao + sun * ndl * lit;
  if (u.post.w > 0.5) { light += point_lights(world, o, ng, fract(r.x + r.y + 0.5)); }
  return light;
}

struct GOut {
  @location(0) base: vec4<f32>, @location(1) add: vec4<f32>,
  @location(2) nd: vec4<f32>, // geometric normal, view depth (0 = sky)
  @location(3) motion: vec2<f32>,
};
// Where this surface was last frame minus where it is now, in texture coordinates.
fn motion(i: VOut) -> vec2<f32> { return (i.before.xy / i.before.w - i.now.xy / i.now.w) * vec2<f32>(0.5, -0.5); }
// Opaque pass: fog is split over base and add, so denoise.wgsl only has to compute base * light + add.
// No rays are traced here; fs_light lights each visible pixel once.
@fragment fn fs_gbuf(i: VOut) -> GOut {
  let s = shade(i);
  var f = smoothstep(u.sea_extra.y, u.sea_extra.z, s.depth); // THREE.Fog
  if (u.sun.w > 0.5) { f = 0.0; }
  return GOut(vec4<f32>(s.base * (1.0 - f), 0.0), vec4<f32>(mix(s.add, u.fog.rgb, f), 1.0), vec4<f32>(s.n, s.depth), motion(i));
}

@vertex fn vs_full(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
  let p = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u)); // one oversized triangle
  return vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0);
}

// Deferred lighting pass: rebuilds world position from the depth buffer and traces once per visible opaque pixel.
@fragment fn fs_light(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
  let p = vec2<i32>(pos.xy);
  let nd = textureLoad(g_nd, p, 0);
  if (nd.w <= 0.0) { return vec4<f32>(0.0); }
  if (all(textureLoad(g_base, p, 0).rgb == vec3<f32>(0.0))) { return vec4<f32>(0.0); }
  let size = vec2<f32>(textureDimensions(g_nd));
  let j = u.upscale.xy;
  let uv = pos.xy / size;
  let hit = uv - vec2<f32>(j.x, -j.y) / size;
  let d = textureLoad(g_depth, p, 0);
  let w4 = u.inv_vp * vec4<f32>(hit.x * 2.0 - 1.0, 1.0 - hit.y * 2.0, d * 2.0 - 1.0, 1.0); // GL clip z
  return vec4<f32>(light_at(w4.xyz / w4.w, normalize(nd.xyz), pos.xy), 0.0);
}

// Translucent and additive surfaces, over the denoised picture (their own light is not filtered).
// Only the water pipeline writes the motion.
struct Over { @location(0) color: vec4<f32>, @location(1) motion: vec2<f32> };
@fragment fn fs(i: VOut) -> Over {
  let s = shade(i);
  let kind = u32(i.info.z + 0.5);
  var c: vec4<f32>;
  if (kind >= 6u) {
    c = select(finish(s.add, s.alpha, u32(i.info.w + 0.5), s.depth), vec4<f32>(s.add, 1.0), u.sun.w > 0.5);
  } else {
    let light = light_at(i.world, s.n, i.clip.xy);
    c = select(finish(s.base * light + s.add, s.alpha, u32(i.info.w + 0.5), s.depth), vec4<f32>(light, 1.0), u.sun.w > 0.5);
  }
  return Over(c, motion(i));
}

// The sea, with its own entry point so the other surfaces do not carry its code.
@fragment fn fs_water(i: VOut) -> Over {
  let fw = max(length(dpdx(i.world)), length(dpdy(i.world))) * u.upscale.z;
  return Over(water(i, 1.0 / i.clip.w, fw), motion(i));
}
