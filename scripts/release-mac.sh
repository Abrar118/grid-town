#!/usr/bin/env bash
# Build the shareable macOS DMG. With a Developer ID certificate + Apple notary credentials in the
# environment, Tauri signs, notarizes and staples it (no Gatekeeper warning). Without them it falls back to
# an ad-hoc signed build that other Macs flag on first open (see docs/HANDOFF.md).
#   APPLE_SIGNING_IDENTITY="Developer ID Application: NAME (TEAMID)"
#   APPLE_ID=you@example.com  APPLE_PASSWORD=<app-specific password>  APPLE_TEAM_ID=TEAMID
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -n "${APPLE_SIGNING_IDENTITY:-}" && -n "${APPLE_ID:-}" && -n "${APPLE_PASSWORD:-}" && -n "${APPLE_TEAM_ID:-}" ]]; then
  echo "Developer ID build: sign + notarize"
else
  echo "WARNING: no Developer ID/notary env set; building ad-hoc signed (Gatekeeper will flag it on other Macs)"
fi
npm run desktop:build
APP="src-tauri/target/release/bundle/macos/Grid Town.app"
codesign --verify --deep --strict "$APP" && echo "signature ok"
spctl -a -t exec -vv "$APP" || true
ls -lh src-tauri/target/release/bundle/dmg/*.dmg
