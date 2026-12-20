# Windows build (first version: playable game, WebGL renderer)

Ray tracing is Mac-only for now: `rt_probe` reports unsupported off macOS, so Windows always uses WebGL
(Graphics presets still apply). DX12 ray tracing on the RTX PC is a later phase (see `native-rt.md`).

## One-time setup on the Windows PC
1. Node LTS (nodejs.org) and Rust via rustup (stable, `x86_64-pc-windows-msvc`).
2. Visual Studio Build Tools 2022 -> workload "Desktop development with C++".
3. WebView2 runtime (already on Windows 11; the installer also downloads it if missing).

## Build
`git clone https://github.com/Abrar118/grid-town.git` (private repo: sign in when prompted), open PowerShell in the folder, then:
`powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1`
Output: `src-tauri\target\release\bundle\nsis\Grid Town_0.1.0_x64-setup.exe` (first build is slow: Rust compile).
The installer is unsigned, so SmartScreen shows "Windows protected your PC": More info -> Run anyway.

## Check after install
Title screen, Arcade level, cards fan, Free build Island card, story dialogue, Graphics settings tiers, FPS.
Report anything odd (fonts, DPI scaling, shader errors in the console via F12 is not enabled in release).
