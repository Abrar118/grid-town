fn main() {
    // MetalFX arrived in macOS 13 and the app still starts on 11: link it weakly (src/rt/upscale.rs checks).
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,MetalFX");
    }
    tauri_build::build()
}
