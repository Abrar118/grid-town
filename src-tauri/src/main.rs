// Hide the extra console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod rt;

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![rt::rt_probe, rt::rt_enable, rt::rt_geom, rt::rt_drop, rt::rt_tex, rt::rt_drop_tex, rt::rt_frame, rt::rt_timing, rt::rt_log])
        .on_window_event(|_, event| {
            if let tauri::WindowEvent::Resized(size) = event {
                rt::resize(size.width, size.height);
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Grid Town");
}
