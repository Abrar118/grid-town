# Build the Windows installer (NSIS .exe). Run from the project root in PowerShell on the Windows PC.
# Needs: Node LTS, Rust (rustup, MSVC toolchain), Visual Studio Build Tools 2022 "Desktop development with C++" plus the "C++ ATL for latest v143 build tools (x86 & x64)" component.
$ErrorActionPreference = 'Stop'
foreach ($t in 'node','npm','cargo') { if (-not (Get-Command $t -ErrorAction SilentlyContinue)) { throw "Missing $t - see docs/WINDOWS.md" } }
npm ci
# DLSS (RTX cards) is built in when DLSS_SDK points at NVIDIA's SDK (docs/WINDOWS.md).
$dlss = @()
if ($env:DLSS_SDK) {
  if (-not $env:VULKAN_SDK) { throw 'DLSS_SDK is set but VULKAN_SDK is not - see docs/WINDOWS.md' }
  $dll = Join-Path $env:DLSS_SDK 'lib\Windows_x86_64\rel\nvngx_dlss.dll'
  if (-not (Test-Path $dll)) { throw "Missing $dll - see docs/WINDOWS.md" }
  # The installer puts the DLL and NVIDIA's notices next to the exe.
  $notices = (Resolve-Path 'src-tauri\dlss-notices.txt').Path
  $conf = Join-Path $env:TEMP 'gridtown-dlss.conf.json'
  $json = @{ bundle = @{ resources = @{ $dll = 'nvngx_dlss.dll'; $notices = 'dlss-notices.txt' } } } | ConvertTo-Json -Depth 4
  [IO.File]::WriteAllText($conf, $json)
  $dlss = @('--features', 'dlss', '--config', $conf)
}
# The game shows NVIDIA's credit when this is set (src/ui/splash.ts).
$env:VITE_DLSS = if ($dlss) { '1' } else { $null }
Write-Host ('DLSS: ' + $(if ($dlss) { 'on' } else { 'off (DLSS_SDK is not set)' }))
npm run tauri -- build --bundles nsis @dlss
Get-ChildItem src-tauri\target\release\bundle\nsis\*.exe | Select-Object Name, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}
