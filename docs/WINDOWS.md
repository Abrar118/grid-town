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
`git clone https://github.com/Abrar118/grid-town.git`, open PowerShell in the folder, then:
`powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1`
Output: `src-tauri\target\release\bundle\nsis\Grid Town_<version>_x64-setup.exe` (first build is slow: Rust compile).
The installer is unsigned, so SmartScreen shows "Windows protected your PC": More info -> Run anyway.

## DLSS (optional, RTX cards)
Without these steps the build is as above, with no Upscaling row. NVIDIA's SDK is not in this repo, and its
licence is yours to read and accept.

1. Install the current NVIDIA driver.
2. Install the Vulkan SDK: `winget install KhronosGroup.VulkanSDK`. It sets `VULKAN_SDK` itself.
3. Install clang: `winget install LLVM.LLVM`, then `setx LIBCLANG_PATH "C:\Program Files\LLVM\bin"`.
4. Run `rustup update stable` (the DLSS crate needs Rust 1.85 or newer).
5. Read `LICENSE.txt` at https://github.com/NVIDIA/DLSS/tree/v310.9.16. If you accept it:
   `git clone --depth 1 --branch v310.9.16 https://github.com/NVIDIA/DLSS C:\DLSS`, then `setx DLSS_SDK C:\DLSS`.
6. Open a new PowerShell in the project folder and run the build command above. It prints `DLSS: on`.
7. Run the new installer. `nvngx_dlss.dll` and `dlss-notices.txt` should sit next to `grid-town.exe`.

Test:
1. Settings -> Renderer -> Ray traced. The Upscaling row says "DLSS: ...".
2. Frame rate: in PowerShell, `$env:GRIDTOWN_RT_TIMING=1`, then
   `Start-Process "$env:LOCALAPPDATA\Grid Town\grid-town.exe" -RedirectStandardError rt.log`.
   Stay about 15 s on each level (Off, Quality, Balanced, Performance), close the game and read `rt.log`:
   `fps`, and the size and factor in brackets. The `upscale` time reads 0 with DLSS (it is not timed).
3. Camera still: edges and fine detail turn sharp within a second, with no shimmer or shaking.
4. Moving camera, boats and walkers: no trails or smearing. Check night windows and water too.
5. Resize the window and switch levels a few times: no black picture, no crash, no `rt: DLSS` line in `rt.log`.
6. Fallback: `$env:WGPU_BACKEND='dx12'`, start as in step 2: the game runs as before, with no Upscaling row.
   Then `Remove-Item Env:WGPU_BACKEND`.

No Upscaling row on the RTX card: `rt.log` has a line starting `rt: no DLSS:` that says why.

Before any public release, NVIDIA's licence also asks you to tell them first
(https://developer.nvidia.com/sw-notification) and to credit DLSS with NVIDIA's marks on the splash screen, about
box and credits. A DLSS build names DLSS in text on a launch splash and on the Credits page. The NVIDIA logo is not
included: using NVIDIA's marks needs their written approval of a sample, sent at least two weeks ahead.

## Check after install
Title screen, Renderer -> Ray traced (island visible under the UI), Arcade level, cards fan, Free build Island card, story dialogue, Graphics settings tiers, FPS.
Report anything odd (fonts, DPI scaling, shader errors in the console via F12 is not enabled in release).

## Add the installer to a GitHub release
Build without DLSS for a public release (NVIDIA's terms above are not met yet), and keep your Windows account name
out of the exe. In PowerShell, in the project folder, with `gh` signed in:

```powershell
git pull
$env:DLSS_SDK = $null
$env:CARGO_ENCODED_RUSTFLAGS = "--remap-path-prefix=$env:USERPROFILE=C:\build"
powershell -ExecutionPolicy Bypass -File scripts\build-windows.ps1
$v = (Get-Content package.json | ConvertFrom-Json).version
$out = "Grid-Town_${v}_windows_x64-setup.exe"
Copy-Item "src-tauri\target\release\bundle\nsis\Grid Town_${v}_x64-setup.exe" $out
Select-String -Path src-tauri\target\release\grid-town.exe -Pattern $env:USERNAME -SimpleMatch -Quiet  # must not print True
gh release upload "v$v" $out
```

Install and try it before uploading. Delete the copy in the project folder afterwards.
