//! Native ray-traced renderer (docs/native-rt.md). A wgpu surface on the window, under the
//! transparent webview. JS streams geometry and textures once and per-frame uniforms, lights and
//! instances (full or delta, see docs/native-rt.md); this rasterises them.
mod upscale;

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use tauri::{ipc::InvokeBody, AppHandle, Manager, WebviewWindow};

/// Floats per instance: mat4 (16), tint rgba, emissive rgb + snow, meta (geo id, tex id, surface kind, flags).
const INST_F32: usize = 28;
const INST: usize = INST_F32 * 4;
/// Frame uniforms: 40 vec4s. Frame header: magic, totals, light count, clear colour, then the uniforms.
const UNIFORM: usize = 40 * 16;
const HEAD: usize = 32 + UNIFORM;
const MAX_LIGHTS: usize = 128;
const LIGHT: usize = 32;
/// Point lights are binned in a `GRID` x `GRID` map over the ground, so a pixel only visits those near it.
const GRID: usize = 32;
/// The map's origin and cells per unit (vec4), then one bit per light for every cell.
const GRID_BYTES: usize = 16 + GRID * GRID * MAX_LIGHTS / 8;
const MAGIC_FULL: u32 = 0x5254_0000;
const MAGIC_DELTA: u32 = 0x5254_0001;
/// Instance flag bits: low two bits are the pass (0 opaque, 1 water, 2 translucent, 3 additive).
const FLAG_TLAS_SHADOW: u32 = 4;
const FLAG_TLAS_REFLECT: u32 = 8;
/// `rt_tex` flag: a normal map follows the colour image.
const TEX_HAS_NORMAL: u32 = 8;
const DEPTH: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;
/// The scene renders to linear HDR; post.wgsl anti-aliases, blooms and tone maps it into the surface.
const HDR: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;
/// G-buffer colour (albedo / PI, below 1).
const BASE: wgpu::TextureFormat = wgpu::TextureFormat::Rgb10a2Unorm;
const BLOOM_LEVELS: usize = 4;
/// Where each opaque or water pixel was last frame minus where it is now, in texture coordinates.
const MOTION: wgpu::TextureFormat = wgpu::TextureFormat::Rg16Float;
/// An instance that moved further than this in one frame is another one in the same slot.
const MAX_STEP: f32 = 0.5;

struct Gpu {
    instance: wgpu::Instance,
    adapter: wgpu::Adapter,
    device: wgpu::Device,
    queue: wgpu::Queue,
    /// group(1): one texture + sampler per draw run.
    tex_layout: wgpu::BindGroupLayout,
    /// Texture id 0, and the fallback for ids JS has not uploaded.
    white: wgpu::BindGroup,
}

/// Consecutive instances sharing a pass, geometry and texture: one instanced draw.
struct Run {
    pass: u32,
    geo: u32,
    tex: u32,
    first: u32,
    n: u32,
}

struct Target {
    surface: wgpu::Surface<'static>,
    config: wgpu::SurfaceConfiguration,
    post: Post,
    pipes: PostPipes,
    /// Which `post.hist` texture (and `post.nd`, `post.moments`) holds the last frame.
    hist: usize,
    bloom: bool,
    pipeline: wgpu::RenderPipeline,
    /// Fullscreen deferred lighting pass (scene.wgsl fs_light).
    light_pipe: wgpu::RenderPipeline,
    /// Alpha-blended, depth written (as three.js does for the transparent sea): water.
    water: wgpu::RenderPipeline,
    /// Alpha-blended, no depth write: translucent materials.
    blended: wgpu::RenderPipeline,
    /// One + One, no depth write: glows.
    additive: wgpu::RenderPipeline,
    /// What each ping-pong slot's frame draws from.
    slots: [Slot; 2],
    /// The last frame's uniforms, for redraws.
    un: Vec<u8>,
    /// Each instance's matrix in the frame before, for motion vectors; `moved` while any of them differs.
    prev: Vec<u8>,
    moved: bool,
    /// Bumped when `cpu`, and when `prev`, change: a slot behind them is brought up to date before it draws.
    gens: (u64, u64),
    layout: wgpu::BindGroupLayout,
    clear: wgpu::Color,
    /// CPU copy of the instance records, patched by delta frames.
    cpu: Vec<u8>,
    runs: Vec<Run>,
    prev_vp: [f32; 16],
    prev_cam: [f32; 3],
    history: bool,
    frame: u32,
    /// Output size / surface size (the Resolution setting), from JS.
    scale: f32,
    /// Render size / output size (the Upscaling setting), from JS; 1 = off.
    factor: f32,
    /// Forget the upscaler's history on the next draw.
    reset: bool,
    /// This frame's sub-pixel jitter in render pixels.
    jitter: [f32; 2],
    timing: Option<Timing>,
}

type View = wgpu::TextureView;
type Group = wgpu::BindGroup;

/// The buffers one frame reads. There are two, taking turns, so preparing a frame never writes what the one
/// before it is still being drawn from (that would make the GPU run one frame at a time).
struct Slot {
    uniforms: wgpu::Buffer,
    /// Point lights, `MAX_LIGHTS` slots, and which of them reach each ground cell (`light_grid`).
    lights: wgpu::Buffer,
    grid: wgpu::Buffer,
    instances: wgpu::Buffer,
    prev: wgpu::Buffer,
    /// Instances in the TLAS (see FLAG_TLAS_*); entries past `tlas_used` are cleared.
    tlas: wgpu::Tlas,
    tlas_used: usize,
    tlas_cap: u32,
    /// The scene's bind group.
    bind: wgpu::BindGroup,
    /// `Target::gens` as of what is in `instances` + `tlas`, and in `prev`.
    gens: (u64, u64),
}

/// Size-dependent post targets, rebuilt on resize.
struct Post {
    /// Render size.
    w: u32,
    h: u32,
    /// Depth (sampled by the temporal pass for reprojection), the linear HDR scene colour and motion. Like
    /// the uniforms, one per ping-pong slot: the upscaler (or temporal pass) of one frame still reads them
    /// while the next frame draws, so sharing them would make the GPU run one frame at a time.
    depth: [View; 2],
    hdr: [View; 2],
    motion: [View; 2],
    /// Present when upscaling: it replaces the temporal pass and writes `hist`, then at output size.
    upscaler: Option<upscale::Upscaler>,
    /// Ping-pong anti-aliasing history.
    hist: [View; 2],
    /// G-buffer of the opaque pass (scene.wgsl fs_gbuf) and the deferred light target (fs_light).
    /// `light` is also a denoiser scratch target.
    light: View,
    base: View,
    add: View,
    /// Ping-pong: geometric normal + view depth, and the denoiser's luminance moments.
    nd: [View; 2],
    moments: [View; 2],
    /// Denoiser: accumulated light + variance, and the first filter level (next frame's history).
    accum: View,
    filtered: View,
    /// Group 1 for fs_light (nd, depth, base); indexed by this frame's ping-pong slot.
    light_bind: [Group; 2],
    /// Groups for denoise.wgsl; the outer index is this frame's ping-pong slot.
    reproject: [Group; 2],
    atrous: [[Group; 4]; 2],
    resolve: Group,
    /// Bloom levels at 1/2, 1/4, ...
    mips: Vec<View>,
    /// temporal[i] reads hdr + hist[i] (+ depth); composite[i] reads hist[i] + mips[0].
    temporal: [Group; 2],
    composite: [Group; 2],
    /// Sample one texture: basic[0..2] = hist, basic[2 + k] = mips[k].
    basic: Vec<Group>,
}

/// Post pipelines and layouts, made once.
struct PostPipes {
    full: wgpu::BindGroupLayout,
    basic: wgpu::BindGroupLayout,
    /// Group 1 layout for scene.wgsl fs_light (bindings 3=nd, 4=depth, 5=base).
    light_layout: wgpu::BindGroupLayout,
    sampler: wgpu::Sampler,
    temporal: wgpu::RenderPipeline,
    /// denoise.wgsl: temporal accumulation of the ray-traced light, the edge-aware filter levels, resolve.
    reproject: wgpu::RenderPipeline,
    atrous: [wgpu::RenderPipeline; 4],
    resolve: wgpu::RenderPipeline,
    prefilter: wgpu::RenderPipeline,
    down: wgpu::RenderPipeline,
    up: wgpu::RenderPipeline,
    composite: wgpu::RenderPipeline,
}

/// One uploaded geometry: pos, nrm, col (f32x3 each), uv (f32x2), then u32 indices, in one buffer.
struct Geo {
    buf: wgpu::Buffer,
    verts: u64,
    indices: u32,
    blas: Option<wgpu::Blas>,
    /// Bounding box: centre and half size, for culling.
    center: [f32; 3],
    half: [f32; 3],
}

/// GRIDTOWN_RT_TIMING: log CPU / GPU frame costs every `TIMING_EVERY` frames.
fn timing_on() -> bool {
    static ON: OnceLock<bool> = OnceLock::new();
    *ON.get_or_init(|| std::env::var_os("GRIDTOWN_RT_TIMING").is_some())
}
const TIMING_EVERY: u32 = 60;
/// The stretches of a frame the GPU is timed over, in order. A timestamp ends each one and one more starts
/// the first; passes overlap on a tiled GPU, so each is the time it added. MetalFX is timed on its own.
const SPANS: [&str; 7] = ["gbuffer", "light", "denoise", "forward", "temporal", "bloom", "composite"];
const STAMPS: u32 = SPANS.len() as u32 + 1;

/// Is this the frame whose GPU times are read back (which stalls), one per log?
fn sampled(t: &Target) -> bool {
    t.timing.is_some() && t.frame % TIMING_EVERY == 1
}

/// Running sums (ms) between logs, plus GPU timestamp queries read back on the sampled frame.
struct Timing {
    qs: Option<wgpu::QuerySet>,
    resolve: wgpu::Buffer,
    read: wgpu::Buffer,
    last: Option<std::time::Instant>,
    n: u32,
    /// parse, upload + TLAS, acquire, encode + submit, whole rt_frame, interval between calls
    cpu: [f64; 6],
    /// TLAS build (submit -> done), whole frame (submit -> done on an idle queue), the upscaler's own command
    /// buffer (sampled frames only)
    gpu: [f64; 3],
    /// GPU time per `SPANS` (sampled frames only)
    spans: [f64; SPANS.len()],
}

impl Timing {
    fn new(g: &Gpu) -> Self {
        let buf = |usage| g.device.create_buffer(&wgpu::BufferDescriptor { label: Some("timing"), size: STAMPS as u64 * 8, usage, mapped_at_creation: false });
        let qs = g.device.features().contains(wgpu::Features::TIMESTAMP_QUERY).then(|| {
            g.device.create_query_set(&wgpu::QuerySetDescriptor { label: Some("timing"), ty: wgpu::QueryType::Timestamp, count: STAMPS })
        });
        Timing {
            qs,
            resolve: buf(wgpu::BufferUsages::QUERY_RESOLVE | wgpu::BufferUsages::COPY_SRC),
            read: buf(wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST),
            last: None,
            n: 0,
            cpu: [0.0; 6],
            gpu: [0.0; 3],
            spans: [0.0; SPANS.len()],
        }
    }
}

static GPU: OnceLock<Option<Gpu>> = OnceLock::new();
static TARGET: Mutex<Option<Target>> = Mutex::new(None);
static GEOS: Mutex<Option<HashMap<u32, Geo>>> = Mutex::new(None);
static TEXS: Mutex<Option<HashMap<u32, wgpu::BindGroup>>> = Mutex::new(None);

/// The device to ask `adapter` for; None when it lacks ray queries.
fn device_descriptor(adapter: &wgpu::Adapter) -> Option<wgpu::DeviceDescriptor<'static>> {
    let rt = wgpu::Features::EXPERIMENTAL_RAY_QUERY;
    if !adapter.features().contains(rt) {
        return None;
    }
    let ts = if timing_on() { adapter.features() & wgpu::Features::TIMESTAMP_QUERY } else { wgpu::Features::empty() };
    Some(wgpu::DeviceDescriptor {
        label: Some("grid-town-rt"),
        required_features: rt | ts,
        // The adapter's own limits: the minimum TLAS instance count is far below one island.
        required_limits: adapter.limits(),
        experimental_features: unsafe { wgpu::ExperimentalFeatures::enabled() },
        ..Default::default()
    })
}

/// Opens the GPU once with ray queries on; None when the adapter lacks them.
fn gpu() -> Option<&'static Gpu> {
    GPU.get_or_init(|| {
        let mut desc = wgpu::InstanceDescriptor::new_without_display_handle();
        desc.backends = desc.backends.with_env(); // WGPU_BACKEND=dx12|vulkan picks the backend
        let options = wgpu::RequestAdapterOptions { power_preference: wgpu::PowerPreference::HighPerformance, ..Default::default() };
        // DLSS has to open the GPU itself; where it cannot, this is None and wgpu opens it as usual.
        #[cfg(all(windows, feature = "dlss"))]
        let opened = upscale::open(&desc, &options, device_descriptor);
        #[cfg(not(all(windows, feature = "dlss")))]
        let opened = None;
        let (instance, adapter, device, queue) = match opened {
            Some(o) => o,
            None => {
                let instance = wgpu::Instance::new(desc);
                let adapter = pollster::block_on(instance.request_adapter(&options)).ok()?;
                let (device, queue) = pollster::block_on(adapter.request_device(&device_descriptor(&adapter)?)).ok()?;
                (instance, adapter, device, queue)
            }
        };
        // Log GPU validation errors instead of wgpu's default panic, which would kill the app.
        device.on_uncaptured_error(std::sync::Arc::new(|e| eprintln!("wgpu: {e}")));
        let tex_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("tex"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
                // normal map (flat when the texture has none)
                wgpu::BindGroupLayoutEntry {
                    binding: 2,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                        view_dimension: wgpu::TextureViewDimension::D2,
                        multisampled: false,
                    },
                    count: None,
                },
            ],
        });
        let white = make_tex(&device, &queue, &tex_layout, 1, 1, 0, &[255; 4]);
        Some(Gpu { instance, adapter, device, queue, tex_layout, white })
    })
    .as_ref()
}

/// The mipmap levels below a `w` x `h` RGBA8 image, box filtered down to 1 x 1, as (width, height, pixels).
/// sRGB colour is averaged as light (gamma 2 is close enough for that).
fn mip_chain(w: u32, h: u32, px: &[u8], srgb: bool) -> Vec<(u32, u32, Vec<u8>)> {
    let mut levels: Vec<(u32, u32, Vec<u8>)> = Vec::new();
    let (mut w, mut h) = (w as usize, h as usize);
    while w > 1 || h > 1 {
        let src: &[u8] = levels.last().map_or(px, |l| l.2.as_slice());
        let (nw, nh) = ((w / 2).max(1), (h / 2).max(1));
        let mut out = vec![0u8; nw * nh * 4];
        for y in 0..nh {
            for x in 0..nw {
                let taps = [(2 * x, 2 * y), (2 * x + 1, 2 * y), (2 * x, 2 * y + 1), (2 * x + 1, 2 * y + 1)];
                for c in 0..4 {
                    let light = srgb && c < 3;
                    let mut sum = 0u32;
                    for (tx, ty) in taps {
                        let v = src[(ty.min(h - 1) * w + tx.min(w - 1)) * 4 + c] as u32;
                        sum += if light { v * v } else { v };
                    }
                    let mean = sum as f32 / 4.0;
                    out[(y * nw + x) * 4 + c] = (if light { mean.sqrt() } else { mean }).round() as u8;
                }
            }
        }
        (w, h) = (nw, nh);
        levels.push((w as u32, h as u32, out));
    }
    levels
}

/// One mipmapped RGBA8 texture.
fn upload(d: &wgpu::Device, q: &wgpu::Queue, w: u32, h: u32, srgb: bool, px: &[u8]) -> wgpu::TextureView {
    let mips = mip_chain(w, h, px, srgb);
    let tex = d.create_texture(&wgpu::TextureDescriptor {
        label: Some("tex"),
        size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
        mip_level_count: 1 + mips.len() as u32,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: if srgb { wgpu::TextureFormat::Rgba8UnormSrgb } else { wgpu::TextureFormat::Rgba8Unorm },
        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
        texture_binding_view_dimension: None,
    });
    let levels = std::iter::once((w, h, px)).chain(mips.iter().map(|(w, h, p)| (*w, *h, p.as_slice())));
    for (level, (w, h, px)) in levels.enumerate() {
        q.write_texture(
            wgpu::TexelCopyTextureInfo { texture: &tex, mip_level: level as u32, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
            px,
            wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(w * 4), rows_per_image: Some(h) },
            wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
        );
    }
    tex.create_view(&Default::default())
}

/// Uploads RGBA8 pixels. `flags`: bit 0 / 1 repeat in s / t (else clamp), bit 2 sRGB, bit 3 a same-sized
/// normal map follows the colour image.
fn make_tex(d: &wgpu::Device, q: &wgpu::Queue, layout: &wgpu::BindGroupLayout, w: u32, h: u32, flags: u32, px: &[u8]) -> wgpu::BindGroup {
    let n = (w * h * 4) as usize;
    let view = upload(d, q, w, h, flags & 4 != 0, &px[..n]);
    let normal = if flags & TEX_HAS_NORMAL != 0 { upload(d, q, w, h, false, &px[n..]) } else { upload(d, q, 1, 1, false, &[128, 128, 255, 255]) };
    let wrap = |bit| if flags & bit != 0 { wgpu::AddressMode::Repeat } else { wgpu::AddressMode::ClampToEdge };
    let sampler = d.create_sampler(&wgpu::SamplerDescriptor {
        address_mode_u: wrap(1),
        address_mode_v: wrap(2),
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        mipmap_filter: wgpu::MipmapFilterMode::Linear,
        anisotropy_clamp: 4,
        ..Default::default()
    });
    d.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some("tex"),
        layout,
        entries: &[
            wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&view) },
            wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::Sampler(&sampler) },
            wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::TextureView(&normal) },
        ],
    })
}

#[derive(serde::Serialize)]
pub struct Probe {
    supported: bool,
    adapter: String,
    backend: String,
    /// The upscaling technique, or "" when there is none.
    upscaler: String,
}

/// GRIDTOWN_RT_TIMING set? (JS then logs its own frame costs through `rt_log`.)
#[tauri::command]
pub fn rt_timing() -> bool {
    timing_on()
}

#[tauri::command]
pub fn rt_log(msg: String) {
    eprintln!("{msg}");
}

/// Step 0 in-app: can this machine run the ray-traced renderer?
#[tauri::command]
pub async fn rt_probe() -> Probe {
    // The native layer composites under the webview on macOS and Windows; elsewhere the game uses WebGL.
    if !cfg!(any(target_os = "macos", target_os = "windows")) {
        return Probe { supported: false, adapter: String::new(), backend: String::new(), upscaler: String::new() };
    }
    match gpu() {
        Some(g) => {
            let info = g.adapter.get_info();
            Probe { supported: true, adapter: info.name, backend: format!("{:?}", info.backend), upscaler: upscale::name(&g.device).into() }
        }
        None => Probe { supported: false, adapter: String::new(), backend: String::new(), upscaler: String::new() },
    }
}

/// Turns the native layer on or off. Surface work runs on the main thread (required on macOS).
#[tauri::command]
pub fn rt_enable(app: AppHandle, on: bool) -> Result<(), String> {
    let window = app.get_webview_window("main").ok_or("no main window")?;
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(if on {
            start(window)
        } else {
            // Keep the surface: dropping it leaves its CAMetalLayer attached, and a second surface's
            // layer would end up under the stale one (a frozen picture). Just stop drawing.
            // JS numbers geometries and textures afresh on every switch, so forget the old ones too,
            // and the instance copy: the next delta frame must fail and be re-sent in full.
            if let Some(t) = TARGET.lock().unwrap().as_mut() {
                t.runs.clear();
                t.cpu.clear();
                t.history = false;
            }
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            webview_transparent(&window, false);
            GEOS.lock().unwrap().take();
            TEXS.lock().unwrap().take();
            Ok(())
        });
    })
    .map_err(|e| e.to_string())?;
    rx.recv().map_err(|e| e.to_string())?
}

fn start(window: WebviewWindow) -> Result<(), String> {
    let g = gpu().ok_or("ray queries unsupported")?;
    let mut slot = TARGET.lock().unwrap();
    if slot.is_some() {
        #[cfg(any(target_os = "macos", target_os = "windows"))]
        webview_transparent(&window, true);
        return Ok(());
    }
    let size = window.inner_size().map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    let view = window.ns_view().map_err(|e| e.to_string())?;

    #[cfg(any(target_os = "macos", target_os = "windows"))]
    let webview = window.clone();
    let surface = g.instance.create_surface(window).map_err(|e| e.to_string())?;
    #[cfg(target_os = "macos")]
    unsafe { metal_layer_to_back(view) };
    let config = surface
        .get_default_config(&g.adapter, size.width.max(1), size.height.max(1))
        .ok_or("surface not supported by adapter")?;
    // sRGB target: the shader works in linear light, like three.js before its output encode.
    let config = wgpu::SurfaceConfiguration { format: config.format.add_srgb_suffix(), ..config };
    surface.configure(&g.device, &config);
    *slot = Some(target(g, surface, config));
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    webview_transparent(&webview, true);
    draw(slot.as_mut().unwrap(), g);
    Ok(())
}

fn view(g: &Gpu, w: u32, h: u32, format: wgpu::TextureFormat, usage: wgpu::TextureUsages) -> View {
    g.device
        .create_texture(&wgpu::TextureDescriptor {
            label: Some("post"),
            size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format,
            usage,
            view_formats: &[],
            texture_binding_view_dimension: None,
        })
        .create_view(&Default::default())
}

fn post_targets(g: &Gpu, p: &PostPipes, uniforms: [&wgpu::Buffer; 2], c: &wgpu::SurfaceConfiguration, scale: f32, factor: f32) -> Post {
    use wgpu::TextureUsages as T;
    let out = (((c.width as f32 * scale) as u32).max(1), ((c.height as f32 * scale) as u32).max(1));
    let upscaler = (factor < 1.0).then(|| upscale::Upscaler::new(&g.device, upscale::render_size(out, factor), out)).flatten();
    // DLSS picks its own render size for a level.
    let (w, h) = upscaler.as_ref().map_or(out, |u| u.input());
    let rt = T::RENDER_ATTACHMENT | T::TEXTURE_BINDING;
    let both = |format| [view(g, w, h, format, rt), view(g, w, h, format, rt)];
    let (depth, hdr, motion) = (both(DEPTH), both(HDR), both(MOTION));
    // The upscaler writes its output from a compute shader.
    let hist_use = if upscaler.is_some() { rt | T::STORAGE_BINDING } else { rt };
    let hist = [view(g, out.0, out.1, HDR, hist_use), view(g, out.0, out.1, HDR, hist_use)];
    if upscaler.is_some() {
        // wgpu clears a texture it has not seen written before reading it, which would wipe the upscaler's
        // output: clear both through wgpu once, so it counts them as written.
        let mut enc = g.device.create_command_encoder(&Default::default());
        for v in &hist {
            enc.begin_render_pass(&wgpu::RenderPassDescriptor {
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: v,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store: wgpu::StoreOp::Store },
                })],
                ..Default::default()
            });
        }
        g.queue.submit([enc.finish()]);
    }
    let mips: Vec<View> = (1..=BLOOM_LEVELS).map(|k| view(g, (out.0 >> k).max(1), (out.1 >> k).max(1), HDR, rt)).collect();
    // New textures start zeroed, so a resize also forgets the denoiser's history.
    let full_size = || view(g, w, h, HDR, rt);
    let (light, add, accum, filtered) = (full_size(), full_size(), full_size(), full_size());
    let base = view(g, w, h, BASE, rt);
    let nd = [full_size(), full_size()];
    let moments = [full_size(), full_size()];
    let d = &g.device;
    fn tv(binding: u32, v: &View) -> wgpu::BindGroupEntry<'_> {
        wgpu::BindGroupEntry { binding, resource: wgpu::BindingResource::TextureView(v) }
    }
    let sampler = wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::Sampler(&p.sampler) };
    // `c`: the ping-pong slot of the frame that uses the group
    let full = |c: usize, a: &View, b: &View| {
        d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &p.full,
            entries: &[wgpu::BindGroupEntry { binding: 0, resource: uniforms[c].as_entire_binding() }, sampler.clone(), tv(2, a), tv(3, b), tv(4, &depth[c])],
        })
    };
    let basic = |a: &View| {
        d.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &p.basic, entries: &[sampler.clone(), tv(2, a)] })
    };
    let temporal = [full(1, &hdr[1], &hist[0]), full(0, &hdr[0], &hist[1])];
    let composite = [full(0, &hist[0], &mips[0]), full(1, &hist[1], &mips[0])];
    let basic = hist.iter().chain(mips.iter()).map(basic).collect();
    // denoise.wgsl groups, by binding number (see its declarations).
    let group = |pipe: &wgpu::RenderPipeline, extra: Option<wgpu::BindGroupEntry>, views: &[(u32, &View)]| {
        let mut entries: Vec<_> = views.iter().map(|&(b, v)| tv(b, v)).collect();
        entries.extend(extra);
        d.create_bind_group(&wgpu::BindGroupDescriptor { label: Some("denoise"), layout: &pipe.get_bind_group_layout(0), entries: &entries })
    };
    let reproject = [0, 1].map(|c: usize| {
        let uniform = wgpu::BindGroupEntry { binding: 0, resource: uniforms[c].as_entire_binding() };
        group(&p.reproject, Some(uniform), &[(1, &light), (2, &nd[c]), (3, &nd[1 - c]), (4, &depth[c]), (5, &filtered), (6, &moments[1 - c])])
    });
    // Filter chain: accum -> filtered -> light -> accum -> light (steps 1, 2, 4, 8).
    let from = [&accum, &filtered, &light, &accum];
    let atrous = [0, 1].map(|c: usize| {
        [0, 1, 2, 3].map(|k: usize| {
            let bilinear = wgpu::BindGroupEntry { binding: 10, resource: wgpu::BindingResource::Sampler(&p.sampler) };
            group(&p.atrous[k], Some(bilinear), &[(2, &nd[c]), (4, &depth[c]), (7, from[k])])
        })
    });
    let resolve = group(&p.resolve, None, &[(7, &light), (8, &base), (9, &add)]);
    let light_bind = [0, 1].map(|c: usize| {
        d.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("light"),
            layout: &p.light_layout,
            entries: &[tv(3, &nd[c]), tv(4, &depth[c]), tv(5, &base)],
        })
    });
    Post { w, h, depth, hdr, motion, upscaler, hist, mips, temporal, composite, basic, light, base, add, nd, moments, accum, filtered, light_bind, reproject, atrous, resolve }
}

fn post_pipes(g: &Gpu, format: wgpu::TextureFormat) -> PostPipes {
    let d = &g.device;
    let shader = d.create_shader_module(wgpu::include_wgsl!("post.wgsl"));
    let frag = wgpu::ShaderStages::FRAGMENT;
    let entry = |binding, ty| wgpu::BindGroupLayoutEntry { binding, visibility: frag, ty, count: None };
    let tex = |multisampled, sample_type| wgpu::BindingType::Texture { sample_type, view_dimension: wgpu::TextureViewDimension::D2, multisampled };
    let float = || tex(false, wgpu::TextureSampleType::Float { filterable: true });
    let samp = || wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering);
    let full = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("post"),
        entries: &[
            entry(0, wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: false, min_binding_size: None }),
            entry(1, samp()),
            entry(2, float()),
            entry(3, float()),
            entry(4, tex(false, wgpu::TextureSampleType::Depth)),
        ],
    });
    // Same binding numbers as `full`, so one shader serves both.
    let basic = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor { label: Some("post"), entries: &[entry(1, samp()), entry(2, float())] });
    let light_layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some("light"),
        entries: &[entry(3, float()), entry(4, tex(false, wgpu::TextureSampleType::Depth)), entry(5, float())],
    });
    let sampler = d.create_sampler(&wgpu::SamplerDescriptor {
        mag_filter: wgpu::FilterMode::Linear,
        min_filter: wgpu::FilterMode::Linear,
        ..Default::default()
    });
    let pipe = |layout: &wgpu::BindGroupLayout, fs: &str, format, blend| {
        let pl = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: None, bind_group_layouts: &[Some(layout)], immediate_size: 0 });
        d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some(fs),
            layout: Some(&pl),
            vertex: wgpu::VertexState { module: &shader, entry_point: Some("vs"), compilation_options: Default::default(), buffers: &[] },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some(fs),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState { format, blend, write_mask: wgpu::ColorWrites::ALL })],
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            multiview_mask: None,
            cache: None,
        })
    };
    let add = wgpu::BlendComponent { src_factor: wgpu::BlendFactor::One, dst_factor: wgpu::BlendFactor::One, operation: wgpu::BlendOperation::Add };
    let temporal = pipe(&full, "fs_temporal", HDR, None);
    let composite = pipe(&full, "fs_composite", format, None);
    let prefilter = pipe(&basic, "fs_prefilter", HDR, None);
    let down = pipe(&basic, "fs_down", HDR, None);
    let up = pipe(&basic, "fs_up", HDR, Some(wgpu::BlendState { color: add, alpha: add }));
    let denoise = d.create_shader_module(wgpu::include_wgsl!("denoise.wgsl"));
    let filter = |fs: &str, targets: &[Option<wgpu::ColorTargetState>], depth_stencil: Option<wgpu::DepthStencilState>| {
        d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some(fs),
            layout: None,
            vertex: wgpu::VertexState { module: &denoise, entry_point: Some("vs"), compilation_options: Default::default(), buffers: &[] },
            fragment: Some(wgpu::FragmentState {
                module: &denoise,
                entry_point: Some(fs),
                compilation_options: Default::default(),
                targets,
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil,
            multisample: wgpu::MultisampleState::default(),
            multiview_mask: None,
            cache: None,
        })
    };
    let one = [Some(HDR.into())];
    let reproject = filter("fs_reproject", &[Some(HDR.into()), Some(HDR.into())], None);
    let atrous = ["fs_atrous1", "fs_atrous2", "fs_atrous4", "fs_atrous8"].map(|fs| filter(fs, &one, None));
    // Resolve is the first draw of the forward pass, which has the depth buffer attached: leave it alone.
    let untouched = wgpu::DepthStencilState {
        format: DEPTH,
        depth_write_enabled: Some(false),
        depth_compare: Some(wgpu::CompareFunction::Always),
        stencil: Default::default(),
        bias: Default::default(),
    };
    let keep_motion = Some(wgpu::ColorTargetState { format: MOTION, blend: None, write_mask: wgpu::ColorWrites::empty() });
    let resolve = filter("fs_resolve", &[Some(HDR.into()), keep_motion], Some(untouched));
    PostPipes { full, basic, light_layout, sampler, temporal, reproject, atrous, resolve, prefilter, down, up, composite }
}

/// Display-referred colour -> the linear HDR value that exposure + Neutral tone mapping maps back to it
/// (below the shoulder). Fog and the clear colour are display colours; fog now runs before the tone map.
fn untone(c: [f32; 3], exposure: f32) -> [f32; 3] {
    let m = c[0].min(c[1]).min(c[2]).max(0.0);
    let x = if m < 0.04 { 0.4 * m.sqrt() } else { m + 0.04 };
    c.map(|v| (v + x - m) / exposure.max(0.001))
}

fn target(g: &Gpu, surface: wgpu::Surface<'static>, config: wgpu::SurfaceConfiguration) -> Target {
    let d = &g.device;
    let shader = d.create_shader_module(wgpu::include_wgsl!("scene.wgsl"));
    let buffer = |label, size: usize, usage| {
        d.create_buffer(&wgpu::BufferDescriptor { label: Some(label), size: size as u64, usage: usage | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false })
    };
    let entry = |binding, visibility, ty| wgpu::BindGroupLayoutEntry { binding, visibility, ty, count: None };
    let layout = d.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: None,
        entries: &[
            entry(0, wgpu::ShaderStages::VERTEX_FRAGMENT, wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: false, min_binding_size: None }),
            entry(1, wgpu::ShaderStages::FRAGMENT, wgpu::BindingType::AccelerationStructure { vertex_return: false }),
            entry(2, wgpu::ShaderStages::FRAGMENT, wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Storage { read_only: true }, has_dynamic_offset: false, min_binding_size: None }),
            entry(3, wgpu::ShaderStages::FRAGMENT, wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Storage { read_only: true }, has_dynamic_offset: false, min_binding_size: None }),
        ],
    });
    // Neutral defaults for the post uniforms until the first frame arrives (exposure, saturation, tint).
    let mut init = [0f32; UNIFORM / 4];
    init[75] = 1.0;
    init[78] = 1.0;
    init[80..83].fill(1.0);
    init[158] = 1.0;
    let un: Vec<u8> = init.iter().flat_map(|f| f.to_le_bytes()).collect();
    let slots = [0; 2].map(|_| {
        let uniforms = buffer("uniforms", UNIFORM, wgpu::BufferUsages::UNIFORM);
        g.queue.write_buffer(&uniforms, 0, &un);
        let lights = buffer("lights", MAX_LIGHTS * LIGHT, wgpu::BufferUsages::STORAGE);
        let grid = buffer("light grid", GRID_BYTES, wgpu::BufferUsages::STORAGE);
        let tlas = new_tlas(g, 1);
        let bind = bind_group(g, &layout, &uniforms, &tlas, &lights, &grid);
        let (instances, prev) = (instance_buffer(g, 4), instance_buffer(g, 4));
        Slot { uniforms, lights, grid, instances, prev, tlas, tlas_used: 0, tlas_cap: 1, bind, gens: (0, 0) }
    });
    let pipes = post_pipes(g, config.format);
    let post = post_targets(g, &pipes, [&slots[0].uniforms, &slots[1].uniforms], &config, 1.0, 1.0);
    let attr = |format, loc| [wgpu::VertexAttribute { format, offset: 0, shader_location: loc }];
    let v3 = |loc| attr(wgpu::VertexFormat::Float32x3, loc);
    let (a0, a1, a2, a3) = (v3(0), v3(1), v3(2), attr(wgpu::VertexFormat::Float32x2, 3));
    let inst = wgpu::vertex_attr_array![4 => Float32x4, 5 => Float32x4, 6 => Float32x4, 7 => Float32x4, 8 => Float32x4, 9 => Float32x4, 10 => Float32x4];
    let prev_mat = wgpu::vertex_attr_array![11 => Float32x4, 12 => Float32x4, 13 => Float32x4, 14 => Float32x4];
    let vb = |stride, attrs| wgpu::VertexBufferLayout { array_stride: stride, step_mode: wgpu::VertexStepMode::Vertex, attributes: attrs };
    let pipeline_layout = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: None,
        bind_group_layouts: &[Some(&layout), Some(&g.tex_layout)],
        immediate_size: 0,
    });
    let make = |entry: &str, targets: &[Option<wgpu::ColorTargetState>], depth_write: bool| d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("scene"),
        layout: Some(&pipeline_layout),
        vertex: wgpu::VertexState {
            module: &shader,
            entry_point: Some("vs"),
            compilation_options: Default::default(),
            buffers: &[
                Some(vb(12, &a0)),
                Some(vb(12, &a1)),
                Some(vb(12, &a2)),
                Some(vb(8, &a3)),
                Some(wgpu::VertexBufferLayout { array_stride: INST as u64, step_mode: wgpu::VertexStepMode::Instance, attributes: &inst }),
                Some(wgpu::VertexBufferLayout { array_stride: 64, step_mode: wgpu::VertexStepMode::Instance, attributes: &prev_mat }),
            ],
        },
        fragment: Some(wgpu::FragmentState {
            module: &shader,
            entry_point: Some(entry),
            compilation_options: Default::default(),
            targets,
        }),
        primitive: wgpu::PrimitiveState::default(),
        multisample: wgpu::MultisampleState::default(),
        depth_stencil: Some(wgpu::DepthStencilState {
            format: DEPTH,
            depth_write_enabled: Some(depth_write),
            depth_compare: Some(wgpu::CompareFunction::Less),
            stencil: Default::default(),
            bias: Default::default(),
        }),
        multiview_mask: None,
        cache: None,
    });
    // The shader premultiplies additive output by alpha; destination alpha is left alone.
    let one = |dst| wgpu::BlendComponent { src_factor: wgpu::BlendFactor::One, dst_factor: dst, operation: wgpu::BlendOperation::Add };
    let add = wgpu::BlendState {
        color: one(wgpu::BlendFactor::One),
        alpha: wgpu::BlendComponent { src_factor: wgpu::BlendFactor::Zero, dst_factor: wgpu::BlendFactor::One, operation: wgpu::BlendOperation::Add },
    };
    let alpha = Some(wgpu::BlendState::ALPHA_BLENDING);
    let target = |blend| Some(wgpu::ColorTargetState { format: HDR, blend, write_mask: wgpu::ColorWrites::ALL });
    let base = Some(wgpu::ColorTargetState { format: BASE, blend: None, write_mask: wgpu::ColorWrites::ALL });
    // Opaque surfaces fill the G-buffer (base, add, normal + depth, motion); fs_light traces light into `light`.
    let motion = |write_mask| Some(wgpu::ColorTargetState { format: MOTION, blend: None, write_mask });
    let (moves, stays) = (motion(wgpu::ColorWrites::ALL), motion(wgpu::ColorWrites::empty()));
    let pipeline = make("fs_gbuf", &[base, target(None), target(None), moves.clone()], true);
    let light_pl = d.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
        label: Some("light"),
        bind_group_layouts: &[Some(&layout), Some(&pipes.light_layout)],
        immediate_size: 0,
    });
    let light_pipe = d.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some("light"),
        layout: Some(&light_pl),
        vertex: wgpu::VertexState { module: &shader, entry_point: Some("vs_full"), compilation_options: Default::default(), buffers: &[] },
        fragment: Some(wgpu::FragmentState { module: &shader, entry_point: Some("fs_light"), compilation_options: Default::default(), targets: &[target(None)] }),
        primitive: wgpu::PrimitiveState::default(),
        depth_stencil: None,
        multisample: wgpu::MultisampleState::default(),
        multiview_mask: None,
        cache: None,
    });
    // The sea writes depth, so it writes motion too; see-through things keep the motion of what is behind.
    let water = make("fs_water", &[target(alpha), moves], true);
    let (blended, additive) = (make("fs", &[target(alpha), stays.clone()], false), make("fs", &[target(Some(add)), stays], false));
    let [r, gr, b] = untone([0.10, 0.32, 0.42], 1.0);
    let clear = wgpu::Color { r: r as f64, g: gr as f64, b: b as f64, a: 1.0 };
    Target {
        surface, config, post, pipes, hist: 0, bloom: false, pipeline, light_pipe, water, blended, additive, slots, un, prev: Vec::new(), moved: false, gens: (0, 0), layout,
        clear, cpu: Vec::new(), runs: Vec::new(),
        prev_vp: [0.0; 16], prev_cam: [0.0; 3], history: false, frame: 0, scale: 1.0, factor: 1.0, reset: true, jitter: [0.0; 2], timing: timing_on().then(|| Timing::new(g)),
    }
}

fn instance_buffer(g: &Gpu, size: u64) -> wgpu::Buffer {
    g.device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("instances"),
        size,
        usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
        mapped_at_creation: false,
    })
}

/// Each new instance's matrix in the frame before (16 floats each), and whether any differs from today's.
/// JS keeps instances in a stable order, so within a run of the same length the n-th is the n-th of the frame
/// before; a changed run, or a jump further than `MAX_STEP`, counts as not moved.
fn prev_mats(old: &[u8], old_runs: &[Run], new: &[u8], runs: &[Run]) -> (Vec<u8>, bool) {
    let mut out: Vec<u8> = new.chunks_exact(INST).flat_map(|c| c[..64].iter().copied()).collect();
    let mut moved = false;
    let before: HashMap<_, _> = old_runs.iter().map(|r| ((r.pass, r.geo, r.tex), r)).collect();
    for r in runs {
        let Some(o) = before.get(&(r.pass, r.geo, r.tex)).filter(|o| o.n == r.n) else { continue };
        for k in 0..r.n {
            let (i, j) = ((r.first + k) as usize, (o.first + k) as usize);
            let was = &old[j * INST..j * INST + 64];
            let now = &mut out[i * 64..(i + 1) * 64];
            if was == now {
                continue;
            }
            let step: f32 = f32s(&was[48..60]).zip(f32s(&now[48..60])).map(|(a, b)| (a - b) * (a - b)).sum();
            if step <= MAX_STEP * MAX_STEP {
                now.copy_from_slice(was);
                moved = true;
            }
        }
    }
    (out, moved)
}

/// Bins the lights (pos + radius, colour) by the ground square their radius covers: see `GRID_BYTES`.
fn light_grid(lights: &[u8]) -> Vec<u8> {
    let at: Vec<[f32; 3]> = lights.chunks_exact(LIGHT).map(|l| { let v: Vec<f32> = f32s(&l[..16]).collect(); [v[0], v[2], v[3]] }).collect();
    let lo = |k: usize| at.iter().map(|l| l[k] - l[2]).fold(f32::MAX, f32::min);
    let hi = |k: usize| at.iter().map(|l| l[k] + l[2]).fold(f32::MIN, f32::max);
    let (x0, z0) = (lo(0), lo(1));
    let per_unit = GRID as f32 / (hi(0) - x0).max(hi(1) - z0).max(1.0);
    let mut bits = vec![0u32; GRID * GRID * MAX_LIGHTS / 32];
    for (i, l) in at.iter().enumerate().take(MAX_LIGHTS) {
        let cell = |v: f32, origin: f32| (((v - origin) * per_unit).max(0.0) as usize).min(GRID - 1);
        for z in cell(l[1] - l[2], z0)..=cell(l[1] + l[2], z0) {
            for x in cell(l[0] - l[2], x0)..=cell(l[0] + l[2], x0) {
                bits[(z * GRID + x) * MAX_LIGHTS / 32 + i / 32] |= 1 << (i % 32);
            }
        }
    }
    let head = [x0, z0, per_unit, 0.0].into_iter().flat_map(f32::to_le_bytes);
    head.chain(bits.into_iter().flat_map(u32::to_le_bytes)).collect()
}

/// A TLAS with room for `cap` instances, built empty once so it is valid to bind before the first frame.
fn new_tlas(g: &Gpu, cap: u32) -> wgpu::Tlas {
    let tlas = g.device.create_tlas(&wgpu::CreateTlasDescriptor {
        label: Some("scene"),
        max_instances: cap,
        flags: wgpu::AccelerationStructureFlags::PREFER_FAST_BUILD,
        update_mode: wgpu::AccelerationStructureUpdateMode::Build,
    });
    let mut enc = g.device.create_command_encoder(&Default::default());
    enc.build_acceleration_structures(std::iter::empty(), std::iter::once(&tlas));
    g.queue.submit([enc.finish()]);
    tlas
}

fn bind_group(g: &Gpu, layout: &wgpu::BindGroupLayout, uniforms: &wgpu::Buffer, tlas: &wgpu::Tlas, lights: &wgpu::Buffer, grid: &wgpu::Buffer) -> wgpu::BindGroup {
    g.device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: None,
        layout,
        entries: &[
            wgpu::BindGroupEntry { binding: 0, resource: uniforms.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::AccelerationStructure(tlas) },
            wgpu::BindGroupEntry { binding: 2, resource: lights.as_entire_binding() },
            wgpu::BindGroupEntry { binding: 3, resource: grid.as_entire_binding() },
        ],
    })
}

fn f32s(bytes: &[u8]) -> impl Iterator<Item = f32> + '_ {
    bytes.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
}

fn u32_at(b: &[u8], i: usize) -> u32 {
    u32::from_le_bytes([b[i], b[i + 1], b[i + 2], b[i + 3]])
}

fn raw<'a>(request: &'a tauri::ipc::Request<'a>) -> Result<&'a [u8], String> {
    match request.body() {
        InvokeBody::Raw(b) => Ok(b),
        _ => Err("expected a binary body".into()),
    }
}

/// The box around `positions` (f32x3 each), as centre and half size.
fn bounds(positions: &[u8]) -> ([f32; 3], [f32; 3]) {
    let (mut lo, mut hi) = ([f32::MAX; 3], [f32::MIN; 3]);
    for (i, v) in f32s(positions).enumerate() {
        lo[i % 3] = lo[i % 3].min(v);
        hi[i % 3] = hi[i % 3].max(v);
    }
    (std::array::from_fn(|k| (lo[k] + hi[k]) / 2.0), std::array::from_fn(|k| (hi[k] - lo[k]) / 2.0))
}

/// Whether a geometry's box, moved by the instance matrix `m` (column-major), may show on screen: false only
/// when it is wholly outside one of the camera's clip planes. `vp` is the GL view-projection. Only the raster
/// passes skip what is not in view; rays still hit it (build_tlas).
fn in_view(vp: &[f32; 16], m: &[f32], center: [f32; 3], half: [f32; 3]) -> bool {
    let c: [f32; 3] = std::array::from_fn(|i| m[i] * center[0] + m[4 + i] * center[1] + m[8 + i] * center[2] + m[12 + i]);
    let e: [f32; 3] = std::array::from_fn(|i| m[i].abs() * half[0] + m[4 + i].abs() * half[1] + m[8 + i].abs() * half[2]);
    let row = |i: usize| [vp[i], vp[4 + i], vp[8 + i], vp[12 + i]];
    let w = row(3);
    (0..6).all(|k| {
        let r = row(k / 2);
        let sign = if k % 2 == 0 { 1.0 } else { -1.0 };
        // a hair wider than the screen, so the sub-pixel jitter cannot bring in something left out
        let p: [f32; 4] = std::array::from_fn(|i| w[i] * 1.01 + sign * r[i]);
        p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] >= -(p[0].abs() * e[0] + p[1].abs() * e[1] + p[2].abs() * e[2])
    })
}

/// Stores one geometry. Body: u32 id, u32 vertex count, u32 index count, then pos, nrm, col (f32x3),
/// uv (f32x2) as separate arrays, then u32 indices.
#[tauri::command]
pub fn rt_geom(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    use wgpu::util::DeviceExt;
    let b = raw(&request)?;
    let g = gpu().ok_or("ray queries unsupported")?;
    if b.len() < 12 {
        return Err("short geometry".into());
    }
    let (id, verts, indices) = (u32_at(b, 0), u32_at(b, 4) as u64, u32_at(b, 8));
    if b.len() as u64 != 12 + verts * 44 + indices as u64 * 4 {
        return Err("geometry size mismatch".into());
    }
    let buf = g.device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
        label: Some("geo"),
        contents: &b[12..],
        usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::INDEX | wgpu::BufferUsages::BLAS_INPUT,
    });
    let blas = (indices > 0).then(|| {
        let size = wgpu::BlasTriangleGeometrySizeDescriptor {
            vertex_format: wgpu::VertexFormat::Float32x3,
            vertex_count: verts as u32,
            index_format: Some(wgpu::IndexFormat::Uint32),
            index_count: Some(indices),
            flags: wgpu::AccelerationStructureGeometryFlags::OPAQUE,
        };
        let blas = g.device.create_blas(
            &wgpu::CreateBlasDescriptor {
                label: Some("geo"),
                flags: wgpu::AccelerationStructureFlags::PREFER_FAST_TRACE,
                update_mode: wgpu::AccelerationStructureUpdateMode::Build,
            },
            wgpu::BlasGeometrySizeDescriptors::Triangles { descriptors: vec![size.clone()] },
        );
        let mut enc = g.device.create_command_encoder(&Default::default());
        enc.build_acceleration_structures(
            std::iter::once(&wgpu::BlasBuildEntry {
                blas: &blas,
                geometry: wgpu::BlasGeometries::TriangleGeometries(vec![wgpu::BlasTriangleGeometry {
                    size: &size,
                    vertex_buffer: &buf,
                    first_vertex: 0,
                    vertex_stride: 12,
                    index_buffer: Some(&buf),
                    // Indices follow pos, nrm, col and uv: 11 floats per vertex, counted in u32s.
                    first_index: Some(verts as u32 * 11),
                    transform_buffer: None,
                    transform_buffer_offset: None,
                }]),
            }),
            std::iter::empty(),
        );
        g.queue.submit([enc.finish()]);
        blas
    });
    let (center, half) = bounds(&b[12..12 + verts as usize * 12]);
    GEOS.lock().unwrap().get_or_insert_with(HashMap::new).insert(id, Geo { buf, verts, indices, blas, center, half });
    Ok(())
}

/// Forgets geometries JS has disposed. Body: u32 ids.
#[tauri::command]
pub fn rt_drop(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let b = raw(&request)?;
    if let Some(m) = GEOS.lock().unwrap().as_mut() {
        for i in (0..b.len() / 4).map(|i| i * 4) {
            m.remove(&u32_at(b, i));
        }
    }
    Ok(())
}

/// Stores one texture. Body: u32 id, width, height, flags (see `make_tex`), then RGBA8 rows (twice with a normal map).
#[tauri::command]
pub fn rt_tex(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let b = raw(&request)?;
    let g = gpu().ok_or("ray queries unsupported")?;
    if b.len() < 16 {
        return Err("short texture".into());
    }
    let (id, w, h, flags) = (u32_at(b, 0), u32_at(b, 4), u32_at(b, 8), u32_at(b, 12));
    let images = if flags & TEX_HAS_NORMAL != 0 { 2 } else { 1 };
    if w == 0 || h == 0 || b.len() as u64 != 16 + w as u64 * h as u64 * 4 * images {
        return Err("texture size mismatch".into());
    }
    let bind = make_tex(&g.device, &g.queue, &g.tex_layout, w, h, flags, &b[16..]);
    TEXS.lock().unwrap().get_or_insert_with(HashMap::new).insert(id, bind);
    Ok(())
}

/// Forgets textures JS has disposed. Body: u32 ids.
#[tauri::command]
pub fn rt_drop_tex(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let b = raw(&request)?;
    if let Some(m) = TEXS.lock().unwrap().as_mut() {
        for i in (0..b.len() / 4).map(|i| i * 4) {
            m.remove(&u32_at(b, i));
        }
    }
    Ok(())
}

/// Writes floats into the uniform block at float index `at`.
fn put(un: &mut [u8], at: usize, v: &[f32]) {
    for (k, x) in v.iter().enumerate() {
        un[(at + k) * 4..(at + k) * 4 + 4].copy_from_slice(&x.to_le_bytes());
    }
}

/// One frame. Body: u32 magic, total instances, patch or instance count, light count; clear rgba;
/// the 40-vec4 uniform block; lights (pos+radius, colour); then all instances (MAGIC_FULL) or
/// patches of (u32 slot, instance record) (MAGIC_DELTA).
#[tauri::command]
pub fn rt_frame(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let t0 = std::time::Instant::now();
    let b = raw(&request)?;
    let g = gpu().ok_or("ray queries unsupported")?;
    let mut slot = TARGET.lock().unwrap();
    let Some(t) = slot.as_mut() else { return Ok(()) };
    if b.len() < HEAD {
        return Err("bad frame size".into());
    }
    let (magic, total, count, nl) = (u32_at(b, 0), u32_at(b, 4) as usize, u32_at(b, 8) as usize, u32_at(b, 12) as usize);
    let body_at = HEAD + nl * LIGHT;
    if nl > MAX_LIGHTS || b.len() < body_at {
        return Err("bad frame size".into());
    }
    let body = &b[body_at..];
    // The instances as they were, if this frame changes any: motion vectors need both.
    let before = (magic == MAGIC_FULL || count > 0).then(|| t.cpu.clone());
    let changed = match magic {
        MAGIC_FULL => {
            if count != total || body.len() != total * INST {
                return Err("bad frame size".into());
            }
            t.cpu.clear();
            t.cpu.extend_from_slice(body);
            true
        }
        MAGIC_DELTA => {
            if t.cpu.len() != total * INST {
                return Err("delta desync".into());
            }
            if body.len() != count * (INST + 4) {
                return Err("bad frame size".into());
            }
            for p in body.chunks_exact(INST + 4) {
                let s = u32_at(p, 0) as usize;
                if s >= total {
                    return Err("delta desync".into());
                }
                t.cpu[s * INST..(s + 1) * INST].copy_from_slice(&p[4..]);
            }
            count > 0
        }
        _ => return Err("bad frame magic".into()),
    };

    let c: Vec<f32> = f32s(&b[16..28]).collect();
    // Uniform 103 carries the Resolution setting as output size / surface size, 158 the Upscaling setting as
    // render size / output size; the targets follow them.
    let head = |i: usize| f32::from_bits(u32_at(b, 32 + i * 4));
    let scale = head(103).clamp(0.25, 1.0);
    // The debug view skips temporal accumulation, upscaling, bloom and the grade (post.wgsl checks sun.w too).
    let debug = std::env::var_os("GRIDTOWN_RT_DEBUG").is_some();
    let factor = if debug || upscale::name(&g.device).is_empty() { 1.0 } else { head(158).clamp(0.5, 1.0) };
    if (scale - t.scale).abs() > 0.005 || (factor - t.factor).abs() > 0.005 {
        t.scale = scale;
        t.factor = factor;
        t.post = post_targets(g, &t.pipes, [&t.slots[0].uniforms, &t.slots[1].uniforms], &t.config, scale, factor);
        t.history = false;
    }
    // JS leaves prev_vp, the debug flag, prev_cam, frame index, screen and jitter for us.
    let mut un = b[32..HEAD].to_vec();
    let uf: Vec<f32> = f32s(&un).collect();
    // Clear and fog colours are display colours; the main pass is linear HDR before the tone map.
    let [r, gr, bl] = untone([c[0], c[1], c[2]], uf[75]);
    t.clear = wgpu::Color { r: r as f64, g: gr as f64, b: bl as f64, a: 1.0 };
    put(&mut un, 72, &untone([uf[72], uf[73], uf[74]], uf[75]));
    let (vp, cam) = (&uf[0..16], &uf[52..55]);
    let (prev_vp, prev_cam) = if t.history { (t.prev_vp.as_slice(), t.prev_cam.as_slice()) } else { (vp, cam) };
    put(&mut un, 32, prev_vp);
    put(&mut un, 56, &[prev_cam[0], prev_cam[1], prev_cam[2], t.history as u32 as f32]);
    if debug {
        // sun.w = 1 makes scene.wgsl show ray hits: red = AO hits, green = sun visibility.
        put(&mut un, 51, &[1.0]);
    }
    t.bloom = uf[76] > 0.0 && !debug;
    put(&mut un, 83, &[(t.frame & 0xFF_FFFF) as f32]);
    let (w, h) = (t.post.w as f32, t.post.h as f32);
    put(&mut un, 96, &[w, h, 1.0 / w, 1.0 / h]);
    // The factor actually in use: the upscaler may be missing or refuse the size.
    let used = if t.post.upscaler.is_some() { t.factor } else { 1.0 };
    t.jitter = if debug { [0.0; 2] } else { upscale::jitter(t.frame, used) };
    put(&mut un, 156, &[t.jitter[0], t.jitter[1], used, 0.0]);
    t.reset |= !t.history;
    let cur = 1 - t.hist; // the slot this frame draws with
    g.queue.write_buffer(&t.slots[cur].uniforms, 0, &un);
    t.un = un;
    t.prev_vp.copy_from_slice(vp);
    t.prev_cam.copy_from_slice(cam);
    t.history = true;
    t.frame = t.frame.wrapping_add(1);

    let t_parse = t0.elapsed();
    if nl > 0 {
        g.queue.write_buffer(&t.slots[cur].lights, 0, &b[HEAD..body_at]);
        g.queue.write_buffer(&t.slots[cur].grid, 0, &light_grid(&b[HEAD..body_at]));
    }
    if changed {
        let runs = build_runs(&t.cpu);
        (t.prev, t.moved) = prev_mats(before.as_deref().unwrap_or(&[]), &t.runs, &t.cpu, &runs);
        t.runs = runs;
        t.gens = (t.gens.0 + 1, t.gens.1 + 1);
    } else if t.moved {
        // everything has come to rest
        t.prev = prev_mats(&[], &[], &t.cpu, &t.runs).0;
        t.moved = false;
        t.gens.1 += 1;
    }
    sync(t, g);
    let t_up = t0.elapsed();
    draw(t, g);
    if let Some(tm) = t.timing.as_mut() {
        let ms = |d: std::time::Duration| d.as_secs_f64() * 1e3;
        tm.cpu[0] += ms(t_parse);
        tm.cpu[1] += ms(t_up - t_parse);
        tm.cpu[4] += ms(t0.elapsed());
        if let Some(l) = tm.last {
            tm.cpu[5] += ms(t0.duration_since(l));
        }
        tm.last = Some(t0);
        tm.n += 1;
        if tm.n >= TIMING_EVERY {
            let n = tm.n as f64;
            let c = tm.cpu.map(|x| x / n);
            let sn = (tm.n / TIMING_EVERY).max(1) as f64;
            let spans = SPANS.iter().zip(tm.spans).map(|(n, ms)| format!("{n} {:.2}", ms / sn)).collect::<Vec<_>>().join(" ");
            eprintln!("rt gpu ms: tlas (submit->done) {:.2} | {spans} | upscale {:.2}", tm.gpu[0] / sn, tm.gpu[2] / sn);
            eprintln!(
                "rt timing ({} frames, {}x{} x{:.2}): cpu ms parse {:.2} upload+tlas {:.2} acquire {:.2} encode+submit {:.2} total {:.2} | interval {:.2} ({:.0} fps) | gpu ms frame (idle queue, submit->done) {:.2} upscale {:.2}",
                tm.n, t.post.w, t.post.h, t.post.upscaler.as_ref().map_or(1.0, |_| t.factor), c[0], c[1], c[2], c[3], c[4], c[5], 1000.0 / c[5].max(0.001),
                tm.gpu[1] / sn, tm.gpu[2] / sn
            );
            tm.n = 0;
            tm.cpu = [0.0; 6];
            tm.gpu = [0.0; 3];
            tm.spans = [0.0; SPANS.len()];
        }
    }
    Ok(())
}

/// Reconfigures and redraws after the window changes size. Called on the main thread.
pub fn resize(width: u32, height: u32) {
    let (Some(g), mut slot) = (GPU.get().and_then(|g| g.as_ref()), TARGET.lock().unwrap()) else { return };
    if let Some(t) = slot.as_mut() {
        t.config.width = width.max(1);
        t.config.height = height.max(1);
        t.surface.configure(&g.device, &t.config);
        t.post = post_targets(g, &t.pipes, [&t.slots[0].uniforms, &t.slots[1].uniforms], &t.config, t.scale, t.factor);
        t.history = false;
        t.reset = true;
        put(&mut t.un, 59, &[0.0]); // prev_cam.w: redraw without history
        g.queue.write_buffer(&t.slots[1 - t.hist].uniforms, 0, &t.un);
        sync(t, g);
        draw(t, g);
    }
}

/// An instance record's meta vec4: geometry id, texture id, surface kind, flags.
fn meta(inst: &[u8]) -> [u32; 4] {
    let mut m = [0; 4];
    for (o, f) in m.iter_mut().zip(f32s(&inst[96..112])) {
        *o = f as u32;
    }
    m
}

/// Groups consecutive instances (JS sorts them by pass, geometry, texture) into draws.
fn build_runs(cpu: &[u8]) -> Vec<Run> {
    let mut runs: Vec<Run> = Vec::new();
    for (i, c) in cpu.chunks_exact(INST).enumerate() {
        let [geo, tex, _, flags] = meta(c);
        let pass = flags & 3;
        match runs.last_mut() {
            Some(r) if r.pass == pass && r.geo == geo && r.tex == tex => r.n += 1,
            _ => runs.push(Run { pass, geo, tex, first: i as u32, n: 1 }),
        }
    }
    runs
}

/// Brings the slot about to draw up to date with the instances.
fn sync(t: &mut Target, g: &Gpu) {
    let cur = 1 - t.hist;
    let timed = sampled(t);
    let slot = &mut t.slots[cur];
    let size = t.cpu.len() as u64;
    if size > slot.instances.size() {
        slot.instances = instance_buffer(g, size.next_power_of_two());
        slot.prev = instance_buffer(g, size.next_power_of_two());
        slot.gens = (0, 0);
    }
    if slot.gens.1 != t.gens.1 && !t.prev.is_empty() {
        g.queue.write_buffer(&slot.prev, 0, &t.prev);
    }
    let rebuild = slot.gens.0 != t.gens.0;
    slot.gens = t.gens;
    if !rebuild {
        return;
    }
    if !t.cpu.is_empty() {
        g.queue.write_buffer(&slot.instances, 0, &t.cpu);
    }
    let enc = build_tlas(slot, &t.layout, &t.cpu, g);
    if timed {
        let _ = g.device.poll(wgpu::PollType::wait_indefinitely()); // drain, so the wait below is the build alone
    }
    let submitted = std::time::Instant::now();
    g.queue.submit([enc]);
    if timed {
        let _ = g.device.poll(wgpu::PollType::wait_indefinitely());
        if let Some(tm) = t.timing.as_mut() {
            tm.gpu[0] += submitted.elapsed().as_secs_f64() * 1e3;
        }
    }
}

/// Rebuilds the TLAS from the instances flagged as shadow casters or reflectors (PREFER_FAST_BUILD), returning
/// the commands to submit. The ray mask is 1 for shadows, 2 for reflections; instances with neither are left out.
fn build_tlas(slot: &mut Slot, layout: &wgpu::BindGroupLayout, cpu: &[u8], g: &Gpu) -> wgpu::CommandBuffer {
    let n = cpu.len() / INST;
    if n as u32 > slot.tlas_cap {
        slot.tlas_cap = (n as u32).next_power_of_two();
        slot.tlas = new_tlas(g, slot.tlas_cap);
        slot.bind = bind_group(g, layout, &slot.uniforms, &slot.tlas, &slot.lights, &slot.grid);
        slot.tlas_used = 0;
    }
    let geos = GEOS.lock().unwrap();
    for (i, c) in cpu.chunks_exact(INST).enumerate() {
        let [geo, _, _, flags] = meta(c);
        let mask = (flags & FLAG_TLAS_SHADOW != 0) as u8 | ((flags & FLAG_TLAS_REFLECT != 0) as u8) << 1;
        let blas = geos.as_ref().and_then(|m| m.get(&geo)).and_then(|geo| geo.blas.as_ref()).filter(|_| mask != 0);
        let f: Vec<f32> = f32s(&c[..64]).collect();
        // Column-major mat4 -> row-major 3x4.
        let x = [f[0], f[4], f[8], f[12], f[1], f[5], f[9], f[13], f[2], f[6], f[10], f[14]];
        slot.tlas[i] = blas.map(|b| wgpu::TlasInstance::new(b, x, i as u32, mask, 0, wgpu::AccelerationStructureInstanceFlags::empty()));
    }
    for i in n..slot.tlas_used {
        slot.tlas[i] = None;
    }
    slot.tlas_used = n;
    let mut enc = g.device.create_command_encoder(&Default::default());
    enc.build_acceleration_structures(std::iter::empty(), std::iter::once(&slot.tlas));
    enc.finish()
}

fn draw(t: &mut Target, g: &Gpu) {
    let t_acq = std::time::Instant::now();
    let frame = match t.surface.get_current_texture() {
        wgpu::CurrentSurfaceTexture::Success(f) | wgpu::CurrentSurfaceTexture::Suboptimal(f) => f,
        other => {
            eprintln!("rt draw skipped: {}", match other {
                wgpu::CurrentSurfaceTexture::Timeout => "timeout",
                wgpu::CurrentSurfaceTexture::Occluded => "occluded",
                wgpu::CurrentSurfaceTexture::Outdated => "outdated",
                wgpu::CurrentSurfaceTexture::Lost => "lost",
                _ => "other",
            });
            return;
        }
    };
    let t_enc = std::time::Instant::now();
    // GPU timestamps on one frame per log interval (its read-back stalls).
    let sample = sampled(t);
    let qs = t.timing.as_ref().filter(|_| sample).and_then(|tm| tm.qs.as_ref());
    let view = frame.texture.create_view(&wgpu::TextureViewDescriptor::default());
    let mut enc = g.device.create_command_encoder(&wgpu::CommandEncoderDescriptor::default());
    let (p, pp) = (&t.post, &t.pipes);
    let cur = 1 - t.hist;
    let attach = |view, load| Some(wgpu::RenderPassColorAttachment { view, depth_slice: None, resolve_target: None, ops: wgpu::Operations { load, store: wgpu::StoreOp::Store } });
    let depth = |load| Some(wgpu::RenderPassDepthStencilAttachment { view: &p.depth[cur], depth_ops: Some(wgpu::Operations { load, store: wgpu::StoreOp::Store }), stencil_ops: None });
    let zero = wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT);
    // The timestamps a pass writes: `begin` at its start, `end` at its end (see `SPANS`).
    let stamp = |begin: Option<u32>, end: Option<u32>| {
        qs.filter(|_| begin.is_some() || end.is_some())
            .map(|q| wgpu::RenderPassTimestampWrites { query_set: q, beginning_of_pass_write_index: begin, end_of_pass_write_index: end })
    };
    let seen = visible(t); // `prev_vp` holds this frame's view-projection by now
    {
        // The background is all `add`: no light on it, so it comes out as the clear colour.
        let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("gbuffer"),
            color_attachments: &[attach(&p.base, zero), attach(&p.add, wgpu::LoadOp::Clear(t.clear)), attach(&p.nd[cur], zero), attach(&p.motion[cur], zero)],
            depth_stencil_attachment: depth(wgpu::LoadOp::Clear(1.0)),
            timestamp_writes: stamp(Some(0), Some(1)),
            ..Default::default()
        });
        draw_runs(t, g, &mut pass, &t.slots[cur], true, &seen);
    }
    {
        // Light each visible opaque pixel once using the G-buffer.
        let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("light"),
            color_attachments: &[attach(&p.light, zero)],
            timestamp_writes: stamp(None, Some(2)),
            ..Default::default()
        });
        pass.set_pipeline(&t.light_pipe);
        pass.set_bind_group(0, &t.slots[cur].bind, &[]);
        pass.set_bind_group(1, &p.light_bind[cur], &[]);
        pass.draw(0..3, 0..1);
    }
    // Denoise the light, then put colour and light together.
    fullscreen(&mut enc, &[&p.accum, &p.moments[cur]], &pp.reproject, &p.reproject[cur], false, None);
    for (k, to) in [&p.filtered, &p.light, &p.accum, &p.light].into_iter().enumerate() {
        fullscreen(&mut enc, &[to], &pp.atrous[k], &p.atrous[cur][k], false, stamp(None, (k == 3).then_some(3)));
    }
    {
        // Resolve the lit opaque picture, then water, translucent and additive surfaces on top of it.
        let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("forward"),
            color_attachments: &[attach(&p.hdr[cur], wgpu::LoadOp::Clear(wgpu::Color::BLACK)), attach(&p.motion[cur], wgpu::LoadOp::Load)],
            depth_stencil_attachment: depth(wgpu::LoadOp::Load),
            timestamp_writes: stamp(None, Some(4)),
            ..Default::default()
        });
        pass.set_pipeline(&pp.resolve);
        pass.set_bind_group(0, &p.resolve, &[]);
        pass.draw(0..3, 0..1);
        draw_runs(t, g, &mut pass, &t.slots[cur], false, &seen);
    }
    // Anti-alias (or upscale) into the other history texture, bloom from it, then grade into the surface.
    let mut done: Vec<wgpu::CommandBuffer> = Vec::new();
    if let Some(up) = &p.upscaler {
        done.push(enc.finish());
        let mut raw = g.device.create_command_encoder(&Default::default());
        let inputs = upscale::Inputs { color: &p.hdr[cur], depth: &p.depth[cur], motion: &p.motion[cur], output: &p.hist[cur] };
        let own = up.encode(&mut raw, &inputs, t.jitter, t.reset);
        done.push(raw.finish());
        done.extend(own); // DLSS's own buffer: it has to run right after `raw`
        enc = g.device.create_command_encoder(&Default::default());
    } else {
        fullscreen(&mut enc, &[&p.hist[cur]], &pp.temporal, &p.temporal[t.hist], false, stamp(None, Some(5)));
    }
    t.reset = false;
    if t.bloom {
        fullscreen(&mut enc, &[&p.mips[0]], &pp.prefilter, &p.basic[cur], false, None);
        for k in 1..BLOOM_LEVELS {
            fullscreen(&mut enc, &[&p.mips[k]], &pp.down, &p.basic[2 + k - 1], false, None);
        }
        for k in (0..BLOOM_LEVELS - 1).rev() {
            fullscreen(&mut enc, &[&p.mips[k]], &pp.up, &p.basic[2 + k + 1], true, stamp(None, (k == 0).then_some(6)));
        }
    }
    fullscreen(&mut enc, &[&view], &pp.composite, &p.composite[cur], false, stamp(None, Some(7)));
    t.hist = cur;
    if sample {
        let _ = g.device.poll(wgpu::PollType::wait_indefinitely()); // drain, so the wait below is this frame alone
    }
    let submitted = std::time::Instant::now();
    done.push(enc.finish());
    g.queue.submit(done);
    g.queue.present(frame);
    if let Some(path) = shot_path(t.frame) {
        shoot(t, g, &path);
    }
    let Some(tm) = t.timing.as_mut() else { return };
    tm.cpu[2] += (t_enc - t_acq).as_secs_f64() * 1e3;
    tm.cpu[3] += t_enc.elapsed().as_secs_f64() * 1e3;
    if sample {
        let _ = g.device.poll(wgpu::PollType::wait_indefinitely());
        tm.gpu[1] += submitted.elapsed().as_secs_f64() * 1e3;
        tm.gpu[2] += t.post.upscaler.as_ref().map_or(0.0, |u| u.gpu_ms());
        if let Some(q) = &tm.qs {
            // Read back after the frame has finished: Metal does not order a resolve after the passes.
            let mut enc = g.device.create_command_encoder(&Default::default());
            enc.resolve_query_set(q, 0..STAMPS, &tm.resolve, 0);
            enc.copy_buffer_to_buffer(&tm.resolve, 0, &tm.read, 0, STAMPS as u64 * 8);
            g.queue.submit([enc.finish()]);
            tm.read.slice(..).map_async(wgpu::MapMode::Read, |_| {});
            let _ = g.device.poll(wgpu::PollType::wait_indefinitely());
            if let Ok(v) = tm.read.slice(..).get_mapped_range() {
                let ts: Vec<u64> = v.chunks_exact(8).map(|c| u64::from_le_bytes(c.try_into().unwrap())).collect();
                let p = g.queue.get_timestamp_period() as f64 / 1e6;
                // a pass that did not run (no temporal pass when upscaling, no bloom) leaves no later time
                let mut last = ts[0];
                for (span, &end) in tm.spans.iter_mut().zip(&ts[1..]) {
                    if end > last {
                        *span += (end - last) as f64 * p;
                        last = end;
                    }
                }
            }
            tm.read.unmap();
        }
    }
}

/// GRIDTOWN_RT_SHOT=<path>: saves the final image (PPM) of frame GRIDTOWN_RT_SHOT_FRAME (default 120),
/// and of 16 frames later (same jitter) to <path>.2, so the two can be compared for noise.
fn shot_path(frame: u32) -> Option<String> {
    let path = std::env::var("GRIDTOWN_RT_SHOT").ok()?;
    let at: u32 = std::env::var("GRIDTOWN_RT_SHOT_FRAME").ok().and_then(|s| s.parse().ok()).unwrap_or(120);
    match frame.checked_sub(at)? {
        0 => Some(path),
        16 => Some(path + ".2"),
        _ => None,
    }
}

/// Composites the last frame once more into a readable texture and writes it out.
fn shoot(t: &Target, g: &Gpu, path: &str) {
    let (w, h, format) = (t.config.width, t.config.height, t.config.format);
    let row = (w * 4).next_multiple_of(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT);
    let tex = g.device.create_texture(&wgpu::TextureDescriptor {
        label: Some("shot"),
        size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
        view_formats: &[],
        texture_binding_view_dimension: None,
    });
    let buf = g.device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("shot"),
        size: (row * h) as u64,
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    let mut enc = g.device.create_command_encoder(&Default::default());
    fullscreen(&mut enc, &[&tex.create_view(&Default::default())], &t.pipes.composite, &t.post.composite[t.hist], false, None);
    enc.copy_texture_to_buffer(
        tex.as_image_copy(),
        wgpu::TexelCopyBufferInfo { buffer: &buf, layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(row), rows_per_image: Some(h) } },
        tex.size(),
    );
    g.queue.submit([enc.finish()]);
    buf.slice(..).map_async(wgpu::MapMode::Read, |_| {});
    let _ = g.device.poll(wgpu::PollType::wait_indefinitely());
    let Ok(data) = buf.slice(..).get_mapped_range() else { return };
    let bgr = matches!(format, wgpu::TextureFormat::Bgra8Unorm | wgpu::TextureFormat::Bgra8UnormSrgb);
    let mut out = format!("P6\n{w} {h}\n255\n").into_bytes();
    for line in data.chunks_exact(row as usize) {
        for p in line[..w as usize * 4].chunks_exact(4) {
            out.extend_from_slice(&if bgr { [p[2], p[1], p[0]] } else { [p[0], p[1], p[2]] });
        }
    }
    match std::fs::write(path, out) {
        Ok(()) => eprintln!("rt shot: {path}"),
        Err(e) => eprintln!("rt shot failed: {e}"),
    }
}

/// Per instance: may it show on screen (`in_view`)?
fn visible(t: &Target) -> Vec<bool> {
    let geos = GEOS.lock().unwrap();
    t.cpu
        .chunks_exact(INST)
        .map(|c| {
            let m: [f32; 16] = std::array::from_fn(|i| f32::from_bits(u32_at(c, i * 4)));
            let geo = geos.as_ref().and_then(|g| g.get(&meta(c)[0]));
            geo.is_some_and(|g| in_view(&t.prev_vp, &m, g.center, g.half))
        })
        .collect()
}

/// Draws the opaque runs, or the rest, leaving out the instances not `seen`.
fn draw_runs(t: &Target, g: &Gpu, pass: &mut wgpu::RenderPass<'_>, slot: &Slot, opaque: bool, seen: &[bool]) {
    pass.set_bind_group(0, &slot.bind, &[]);
    pass.set_vertex_buffer(4, slot.instances.slice(..));
    pass.set_vertex_buffer(5, slot.prev.slice(..));
    let geos = GEOS.lock().unwrap();
    let texs = TEXS.lock().unwrap();
    // JS sends runs in pass order, so blended ones draw over a finished depth buffer.
    let (mut cur_pass, mut cur_tex) = (u32::MAX, u32::MAX);
    for r in t.runs.iter().filter(|r| (r.pass == 0) == opaque) {
        let Some(geo) = geos.as_ref().and_then(|m| m.get(&r.geo)) else { continue };
        let (mut i, end) = (r.first, r.first + r.n);
        if !seen[i as usize..end as usize].contains(&true) {
            continue;
        }
        if r.pass != cur_pass {
            pass.set_pipeline(match r.pass {
                0 => &t.pipeline,
                1 => &t.water,
                3 => &t.additive,
                _ => &t.blended,
            });
            cur_pass = r.pass;
        }
        if r.tex != cur_tex {
            pass.set_bind_group(1, texs.as_ref().and_then(|m| m.get(&r.tex)).unwrap_or(&g.white), &[]);
            cur_tex = r.tex;
        }
        let v = geo.verts * 12;
        pass.set_vertex_buffer(0, geo.buf.slice(0..v));
        pass.set_vertex_buffer(1, geo.buf.slice(v..2 * v));
        pass.set_vertex_buffer(2, geo.buf.slice(2 * v..3 * v));
        pass.set_vertex_buffer(3, geo.buf.slice(3 * v..3 * v + geo.verts * 8));
        pass.set_index_buffer(geo.buf.slice(3 * v + geo.verts * 8..), wgpu::IndexFormat::Uint32);
        // one draw per stretch of instances in view
        while i < end {
            let from = i;
            while i < end && seen[i as usize] {
                i += 1;
            }
            if i > from {
                pass.draw_indexed(0..geo.indices, 0, from..i);
            }
            i += 1;
        }
    }
}

/// One fullscreen-triangle pass into `targets`; `add` keeps the old contents (for additive blends).
fn fullscreen(enc: &mut wgpu::CommandEncoder, targets: &[&View], pipeline: &wgpu::RenderPipeline, bind: &Group, add: bool, timestamp_writes: Option<wgpu::RenderPassTimestampWrites<'_>>) {
    let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some("post"),
        color_attachments: &targets
            .iter()
            .map(|&view| {
                Some(wgpu::RenderPassColorAttachment {
                    view,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations { load: if add { wgpu::LoadOp::Load } else { wgpu::LoadOp::Clear(wgpu::Color::BLACK) }, store: wgpu::StoreOp::Store },
                })
            })
            .collect::<Vec<_>>(),
        timestamp_writes,
        ..Default::default()
    });
    pass.set_pipeline(pipeline);
    pass.set_bind_group(0, bind, &[]);
    pass.draw(0..3, 0..1);
}

/// wgpu adds its CAMetalLayer as the top sublayer of the window's content view, which would
/// cover the webview. Move it to index 0 so the HTML UI draws on top.
#[cfg(target_os = "macos")]
unsafe fn metal_layer_to_back(view: *mut std::ffi::c_void) {
    use objc2::{class, msg_send, runtime::AnyObject};
    let root: *mut AnyObject = msg_send![view as *mut AnyObject, layer];
    if root.is_null() {
        return;
    }
    let subs: *mut AnyObject = msg_send![root, sublayers];
    if subs.is_null() {
        return;
    }
    let n: usize = msg_send![subs, count];
    for i in (0..n).rev() {
        let l: *mut AnyObject = msg_send![subs, objectAtIndex: i];
        let metal: bool = msg_send![l, isKindOfClass: class!(CAMetalLayer)];
        if metal {
            let _: () = msg_send![root, insertSublayer: l, atIndex: 0u32];
            return;
        }
    }
}

/// Only the WKWebView goes see-through, and only in native mode: a non-opaque window or
/// webview in WebGL mode leaves ghost trails where web content moves. `drawsBackground` is the
/// same private key wry sets for transparent webviews.
#[cfg(target_os = "macos")]
fn webview_transparent(window: &WebviewWindow, on: bool) {
    let _ = window.with_webview(move |w| unsafe {
        use objc2::{class, msg_send, runtime::AnyObject};
        let view = w.inner() as *mut AnyObject;
        let flag: *mut AnyObject = msg_send![class!(NSNumber), numberWithBool: !on];
        let key: *mut AnyObject = msg_send![class!(NSString), stringWithUTF8String: c"drawsBackground".as_ptr()];
        let _: () = msg_send![view, setValue: flag, forKey: key];
    });
}

/// WebView2 version of the above: a zero-alpha default background lets the surface under it show.
#[cfg(target_os = "windows")]
fn webview_transparent(window: &WebviewWindow, on: bool) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2Controller2, COREWEBVIEW2_COLOR};
    use windows_core::Interface;
    let _ = window.with_webview(move |w| unsafe {
        let Ok(c2) = w.controller().cast::<ICoreWebView2Controller2>() else { return };
        let a = if on { 0 } else { 255 };
        let _ = c2.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR { A: a, R: 255, G: 255, B: 255 });
    });
}

#[cfg(test)]
mod tests {
    #[test]
    fn mip_chain_halves_down_to_one_pixel() {
        // 4x1: two black, two white
        let px = [0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255];
        let linear = super::mip_chain(4, 1, &px, false);
        assert_eq!(linear.len(), 2);
        assert_eq!((linear[0].0, linear[0].1), (2, 1));
        assert_eq!(linear[0].2, [0, 0, 0, 255, 255, 255, 255, 255]);
        assert_eq!(linear[1].2, [128, 128, 128, 255]);
        // sRGB pixels are averaged as light, not as stored numbers: the grey is brighter
        assert_eq!(super::mip_chain(4, 1, &px, true)[1].2, [180, 180, 180, 255]);
    }

    /// Parses, validates (as for DX12 / Vulkan too) and translates to Metal, without opening a GPU.
    fn compiles(wgsl: &str, entries: &[&str]) {
        let module = naga::front::wgsl::parse_str(wgsl).expect("parse");
        let info = naga::valid::Validator::new(naga::valid::ValidationFlags::all(), naga::valid::Capabilities::all())
            .validate(&module)
            .expect("validate");
        let have: Vec<&str> = module.entry_points.iter().map(|e| e.name.as_str()).collect();
        for e in entries {
            assert!(have.contains(e), "missing entry point {e}");
        }
        let opts = naga::back::msl::Options { lang_version: (2, 4), ..Default::default() };
        naga::back::msl::write_string(&module, &info, &opts, &naga::back::msl::PipelineOptions::default()).expect("msl");
    }

    #[test]
    fn motion_follows_an_instance_but_not_a_jump() {
        use super::{build_runs, f32s, prev_mats, INST, INST_F32};
        // two instances of geometry 1, `x` apart
        let inst = |x: [f32; 2]| -> Vec<u8> {
            x.iter()
                .flat_map(|&x| {
                    let mut f = [0f32; INST_F32];
                    f[12] = x;
                    f[24] = 1.0;
                    f.into_iter().flat_map(f32::to_le_bytes)
                })
                .collect()
        };
        let (old, new) = (inst([1.0, 5.0]), inst([1.1, 9.0]));
        let (prev, moved) = prev_mats(&old, &build_runs(&old), &new, &build_runs(&new));
        let x: Vec<f32> = prev.chunks_exact(64).map(|m| f32s(&m[48..52]).next().unwrap()).collect();
        assert_eq!((x, moved), (vec![1.0, 9.0], true));
        // a run that changed length is left alone
        let (_, moved) = prev_mats(&old[..INST], &build_runs(&old[..INST]), &new, &build_runs(&new));
        assert!(!moved);
    }

    #[test]
    fn only_boxes_wholly_outside_the_view_are_culled() {
        use super::{bounds, in_view};
        let bytes: Vec<u8> = [-1.0f32, 0.0, -2.0, 3.0, 4.0, 2.0].iter().flat_map(|f| f.to_le_bytes()).collect();
        assert_eq!(bounds(&bytes), ([1.0, 2.0, 0.0], [2.0, 2.0, 2.0]));
        // the identity as view-projection: the view is the cube -1..1
        let id: [f32; 16] = std::array::from_fn(|i| (i % 5 == 0) as u32 as f32);
        let at = |x: f32, y: f32, z: f32| {
            let mut m = id;
            (m[12], m[13], m[14]) = (x, y, z);
            in_view(&id, &m, [0.0; 3], [0.5; 3])
        };
        assert!(at(0.0, 0.0, 0.0) && at(1.4, 0.0, 0.0) && at(0.0, -1.4, 0.0) && at(0.0, 0.0, 1.4));
        assert!(!at(1.6, 0.0, 0.0) && !at(-1.6, 0.0, 0.0) && !at(0.0, 1.6, 0.0) && !at(0.0, 0.0, -1.6));
    }

    #[test]
    fn light_grid_puts_a_light_in_every_cell_it_reaches() {
        use super::{f32s, light_grid, u32_at, GRID, GRID_BYTES};
        // two lights of radius 1, 30 apart: the map spans 32 units, so a cell is one unit
        let lights: Vec<u8> = [[0.0f32, 0.0, 0.0, 1.0], [30.0, 0.0, 30.0, 1.0]]
            .iter()
            .flat_map(|l| l.iter().chain(&[0.0; 4]).flat_map(|f| f.to_le_bytes()).collect::<Vec<u8>>())
            .collect();
        let g = light_grid(&lights);
        assert_eq!(g.len(), GRID_BYTES);
        assert_eq!(f32s(&g[..12]).collect::<Vec<_>>(), [-1.0, -1.0, 1.0]);
        let cell = |x: usize, z: usize| u32_at(&g, 16 + (z * GRID + x) * 16);
        // light 0 covers x and z from -1 to 1, cells 0..=2; light 1 cells 30..=31
        assert_eq!([cell(0, 0), cell(2, 2), cell(3, 0), cell(16, 16), cell(30, 30), cell(31, 31)], [1, 1, 0, 0, 2, 2]);
    }

    #[test]
    fn scene_wgsl_compiles() {
        compiles(include_str!("scene.wgsl"), &["vs", "fs", "fs_water", "fs_gbuf", "vs_full", "fs_light"]);
    }

    #[test]
    fn denoise_wgsl_compiles() {
        compiles(include_str!("denoise.wgsl"), &["vs", "fs_reproject", "fs_atrous1", "fs_atrous2", "fs_atrous4", "fs_atrous8", "fs_resolve"]);
    }

    #[test]
    fn post_wgsl_compiles() {
        compiles(include_str!("post.wgsl"), &["vs", "fs_temporal", "fs_prefilter", "fs_down", "fs_up", "fs_composite"]);
    }
}
