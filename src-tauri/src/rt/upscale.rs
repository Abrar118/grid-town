//! Temporal upscaling (docs/native-rt.md): the scene renders small and is scaled up to the output size.
//! macOS uses MetalFX. Other systems have no upscaler yet; DLSS goes in as another `imp` for Windows.

/// What the scaler reads and writes. All but `output` are at render size. `depth` runs 0 (near) to 1 (far);
/// `motion` is where each pixel's surface was last frame minus where it is now, in texture coordinates.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))] // no upscaler there yet
pub struct Inputs<'a> {
    pub color: &'a wgpu::TextureView,
    pub depth: &'a wgpu::TextureView,
    pub motion: &'a wgpu::TextureView,
    pub output: &'a wgpu::TextureView,
}

/// The size the scene renders at for an `out` sized picture.
pub fn render_size(out: (u32, u32), factor: f32) -> (u32, u32) {
    let side = |v: u32| ((v as f32 * factor).round() as u32).max(1);
    (side(out.0), side(out.1))
}

/// How many jitter positions to cycle through: an output pixel needs about 8, and the fewer render pixels
/// there are per output pixel, the longer the cycle has to be. 16 at full size (our own anti-aliasing).
pub fn jitter_len(factor: f32) -> u32 {
    if factor >= 1.0 {
        16
    } else {
        (8.0 / (factor * factor)).ceil() as u32
    }
}

fn halton(mut n: u32, base: u32) -> f32 {
    let (mut f, mut r) = (1.0, 0.0);
    while n > 0 {
        f /= base as f32;
        r += f * (n % base) as f32;
        n /= base;
    }
    r
}

/// This frame's sub-pixel offset, in render pixels (-0.5 .. 0.5): the picture is shifted right by x and up by y.
pub fn jitter(frame: u32, factor: f32) -> [f32; 2] {
    let k = frame % jitter_len(factor) + 1;
    [halton(k, 2) - 0.5, halton(k, 3) - 0.5]
}

#[cfg(target_os = "macos")]
mod imp {
    use super::Inputs;
    use std::cell::RefCell;
    use objc2::{rc::Retained, runtime::AnyClass, runtime::ProtocolObject, AllocAnyThread, Message};
    use objc2_metal::{MTLCommandBuffer, MTLPixelFormat, MTLTexture};
    use objc2_metal_fx::{MTLFXTemporalScaler, MTLFXTemporalScalerBase, MTLFXTemporalScalerDescriptor};
    use wgpu::hal::api::Metal;

    /// "MetalFX" when this Mac can upscale, else "". MetalFX is weak-linked (build.rs): before macOS 13 it
    /// is missing, and so is the class.
    pub fn name(device: &wgpu::Device) -> &'static str {
        if AnyClass::get(c"MTLFXTemporalScalerDescriptor").is_none() {
            return "";
        }
        match unsafe { device.as_hal::<Metal>() } {
            Some(d) if unsafe { MTLFXTemporalScalerDescriptor::supportsDevice(d.raw_device()) } => "MetalFX",
            _ => "",
        }
    }

    pub struct Upscaler {
        scaler: Retained<ProtocolObject<dyn MTLFXTemporalScaler>>,
        /// The last command buffer it encoded into, for timing.
        last: RefCell<Option<Retained<ProtocolObject<dyn MTLCommandBuffer>>>>,
    }
    // Only used under the renderer's mutex.
    unsafe impl Send for Upscaler {}

    impl Upscaler {
        /// Colour and output are Rgba16Float, depth Depth32Float, motion Rg16Float. `input` is the render size.
        pub fn new(device: &wgpu::Device, input: (u32, u32), output: (u32, u32)) -> Option<Self> {
            if name(device).is_empty() {
                return None;
            }
            let device = unsafe { device.as_hal::<Metal>() }?;
            let scaler = unsafe {
                let d = MTLFXTemporalScalerDescriptor::init(MTLFXTemporalScalerDescriptor::alloc());
                d.setColorTextureFormat(MTLPixelFormat::RGBA16Float);
                d.setDepthTextureFormat(MTLPixelFormat::Depth32Float);
                d.setMotionTextureFormat(MTLPixelFormat::RG16Float);
                d.setOutputTextureFormat(MTLPixelFormat::RGBA16Float);
                d.setInputWidth(input.0 as usize);
                d.setInputHeight(input.1 as usize);
                d.setOutputWidth(output.0 as usize);
                d.setOutputHeight(output.1 as usize);
                d.newTemporalScalerWithDevice(device.raw_device())
            }?;
            Some(Upscaler { scaler, last: RefCell::new(None) })
        }

        /// Adds the upscale to `encoder`, which must not be used for anything else (wgpu does not allow its
        /// own commands next to raw ones). `jitter` is as returned by `super::jitter`.
        pub fn encode(&self, encoder: &mut wgpu::CommandEncoder, i: &Inputs, jitter: [f32; 2], reset: bool) {
            // One at a time: each as_hal guard holds wgpu's lock, which must not be taken twice.
            let raw = |v: &wgpu::TextureView| unsafe { v.texture().as_hal::<Metal>().map(|t| t.raw_handle().retain()) };
            let (Some(color), Some(depth), Some(motion), Some(output)) = (raw(i.color), raw(i.depth), raw(i.motion), raw(i.output)) else { return };
            let (w, h) = (color.width(), color.height());
            let s = &self.scaler;
            *self.last.borrow_mut() = unsafe {
                encoder.as_hal_mut::<Metal, _, _>(|e| {
                    let cmd = e.and_then(|e| e.raw_command_buffer())?;
                    s.setColorTexture(Some(&color));
                    s.setDepthTexture(Some(&depth));
                    s.setMotionTexture(Some(&motion));
                    s.setOutputTexture(Some(&output));
                    s.setInputContentWidth(w);
                    s.setInputContentHeight(h);
                    s.setDepthReversed(false);
                    s.setPreExposure(1.0); // the colour is plain linear light; exposure is applied after
                    // How far the picture was shifted: right and up, and y points down here. Tested on a still
                    // camera: any other sign blurs.
                    s.setJitterOffsetX(jitter[0]);
                    s.setJitterOffsetY(-jitter[1]);
                    // texture coordinates -> render pixels
                    s.setMotionVectorScaleX(w as f32);
                    s.setMotionVectorScaleY(h as f32);
                    s.setReset(reset);
                    s.encodeToCommandBuffer(cmd);
                    Some(cmd.retain())
                })
            };
        }

        /// GPU time of the last upscale, once its command buffer has completed.
        pub fn gpu_ms(&self) -> f64 {
            self.last.borrow().as_ref().map_or(0.0, |c| (c.GPUEndTime() - c.GPUStartTime()) * 1e3)
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod imp {
    use super::Inputs;

    pub fn name(_: &wgpu::Device) -> &'static str {
        ""
    }

    /// Never made.
    pub enum Upscaler {}

    impl Upscaler {
        pub fn new(_: &wgpu::Device, _: (u32, u32), _: (u32, u32)) -> Option<Self> {
            None
        }
        pub fn encode(&self, _: &mut wgpu::CommandEncoder, _: &Inputs, _: [f32; 2], _: bool) {
            match *self {}
        }
        pub fn gpu_ms(&self) -> f64 {
            match *self {}
        }
    }
}

pub use imp::{name, Upscaler};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn render_sizes_and_jitter_cycles() {
        assert_eq!(render_size((2880, 1800), 1.0), (2880, 1800));
        assert_eq!(render_size((2880, 1800), 2.0 / 3.0), (1920, 1200));
        assert_eq!(render_size((2880, 1800), 0.58), (1670, 1044));
        assert_eq!(render_size((2880, 1800), 0.5), (1440, 900));
        assert_eq!(render_size((1, 1), 0.5), (1, 1));
        assert_eq!([1.0, 2.0 / 3.0, 0.58, 0.5].map(jitter_len), [16, 18, 24, 32]);
        // a full cycle stays inside the pixel and repeats
        for k in 0..32 {
            let [x, y] = jitter(k, 0.5);
            assert!(x.abs() < 0.5 && y.abs() < 0.5);
            assert_eq!(jitter(k + 32, 0.5), [x, y]);
        }
    }
}
