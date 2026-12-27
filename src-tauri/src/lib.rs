#[cfg(target_os = "macos")]
mod fps;
mod rt;

// Phones have no window to size: the two fullscreen commands do nothing there.
#[tauri::command]
fn set_fullscreen(window: tauri::WebviewWindow, on: bool) {
    #[cfg(desktop)]
    let _ = window.set_fullscreen(on);
    #[cfg(mobile)]
    let _ = (window, on);
}

#[tauri::command]
fn is_fullscreen(window: tauri::WebviewWindow) -> bool {
    #[cfg(desktop)]
    return window.is_fullscreen().unwrap_or(false);
    #[cfg(mobile)]
    {
        let _ = window;
        false
    }
}

#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![rt::rt_probe, rt::rt_enable, rt::rt_geom, rt::rt_drop, rt::rt_tex, rt::rt_drop_tex, rt::rt_frame, rt::rt_timing, rt::rt_log, set_fullscreen, is_fullscreen, exit_app])
        .setup(|_app| {
            #[cfg(target_os = "macos")]
            {
                use tauri::Manager;
                if let Some(w) = _app.get_webview_window("main") {
                    fps::unlock(&w);
                }
            }
            Ok(())
        })
        .on_window_event(|_, event| {
            if let tauri::WindowEvent::Resized(size) = event {
                rt::resize(size.width, size.height);
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Grid Town");
}
