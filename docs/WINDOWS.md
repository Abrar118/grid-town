# Windows build (first version: playable game, WebGL renderer)

Hardware ray tracing works on Windows too (wgpu ray queries on an RTX GPU, Vulkan or DX12): Settings -> Renderer -> Ray traced.
WebGL stays the default and the fallback when the GPU has no ray queries (see `native-rt.md`).

## One-time setup on the Windows PC
1. Node LTS (nodejs.org) and Rust via rustup (stable, `x86_64-pc-windows-msvc`).
2. Visual Studio Build Tools 2022 -> workload "Desktop development with C++", plus the individual component
   "C++ ATL for latest v143 build tools (x86 & x64)". Without it the link fails with `LNK1104: cannot open file 'atls.lib'`
   (the static DXC compiler needs ATL).
3. WebView2 runtime (already on Windows 11; the installer also downloads it if missing).

## Build
`git clone https://github.com/Abrar118/grid-town.git` (private repo: sign in when prompted), open PowerShell in the folder, then:
`powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1`
Output: `src-tauri\target\release\bundle\nsis\Grid Town_0.1.0_x64-setup.exe` (first build is slow: Rust compile).
The installer is unsigned, so SmartScreen shows "Windows protected your PC": More info -> Run anyway.

## Check after install
Title screen, Renderer -> Ray traced (island visible under the UI), Arcade level, cards fan, Free build Island card, story dialogue, Graphics settings tiers, FPS.
Report anything odd (fonts, DPI scaling, shader errors in the console via F12 is not enabled in release).
