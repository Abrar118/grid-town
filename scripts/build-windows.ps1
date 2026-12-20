# Build the Windows installer (NSIS .exe). Run from the project root in PowerShell on the Windows PC.
# Needs: Node LTS, Rust (rustup, MSVC toolchain), Visual Studio Build Tools 2022 "Desktop development with C++".
$ErrorActionPreference = 'Stop'
foreach ($t in 'node','npm','cargo') { if (-not (Get-Command $t -ErrorAction SilentlyContinue)) { throw "Missing $t - see docs/WINDOWS.md" } }
npm ci
npm run tauri -- build --bundles nsis
Get-ChildItem src-tauri\target\release\bundle\nsis\*.exe | Select-Object Name, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}
