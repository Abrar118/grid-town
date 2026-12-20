//! WKWebView caps requestAnimationFrame at ~60 fps through the WebKit preference
//! `PreferPageRenderingUpdatesNear60FPSEnabled`. Safari's feature-flag UI does not reach embedded web views, so
//! turn it off through the private `WKPreferences _features` / `_setEnabled:forFeature:` API (macOS only).
//! Every selector is checked first; if WebKit changes, this does nothing and the game stays at 60 fps.
use objc2::runtime::{AnyClass, AnyObject, Bool, Sel};
use objc2::{msg_send, sel};
use std::ffi::{c_char, c_void, CStr};
use tauri::WebviewWindow;

const KEY: &str = "PreferPageRenderingUpdatesNear60FPSEnabled";

pub fn unlock(window: &WebviewWindow) {
    let _ = window.with_webview(|wv| {
        let ok = unsafe { disable_cap(wv.inner()) };
        eprintln!("grid-town: WebKit 60fps cap disabled = {ok}");
    });
}

unsafe fn disable_cap(webview: *mut c_void) -> bool {
    let wk = webview as *mut AnyObject;
    if wk.is_null() {
        return false;
    }
    let config: *mut AnyObject = msg_send![wk, configuration];
    let prefs: *mut AnyObject = msg_send![config, preferences];
    let Some(class) = AnyClass::get(c"WKPreferences") else { return false };
    let features_sel: Sel = sel!(_features);
    let set_sel: Sel = sel!(_setEnabled:forFeature:);
    let has_features: Bool = msg_send![class, respondsToSelector: features_sel];
    let has_set: Bool = msg_send![prefs, respondsToSelector: set_sel];
    if prefs.is_null() || !has_features.as_bool() || !has_set.as_bool() {
        return false;
    }
    let features: *mut AnyObject = msg_send![class, _features];
    if features.is_null() {
        return false;
    }
    let count: usize = msg_send![features, count];
    for i in 0..count {
        let feature: *mut AnyObject = msg_send![features, objectAtIndex: i];
        if feature.is_null() {
            continue;
        }
        let key: *mut AnyObject = msg_send![feature, key];
        if key.is_null() {
            continue;
        }
        let c: *const c_char = msg_send![key, UTF8String];
        if !c.is_null() && CStr::from_ptr(c).to_str() == Ok(KEY) {
            let _: () = msg_send![prefs, _setEnabled: Bool::NO, forFeature: feature];
            return true;
        }
    }
    false
}
