# Grid Town handoff (2026-12-20)

Stack: Vite + TypeScript + Three.js (WebGL) in a Tauri 2 shell; optional native ray-traced layer in Rust/wgpu
(`src-tauri/src/rt/`, see `HANDOFF-claude.md`). Pure game rules live in `src/core` (309 tests; the slow balance
test is separate). Run: `npm run dev` / `npm run desktop`. Checks: `npx tsc --noEmit`, `npx vitest run`.

## Done
Hand of 4 + seasons + ages + 28 cards, Cards/Achievements pages, blessings/power cards, Arcade (30 levels, story,
bridges, ships), Endless, Free build (Island card, free bridges, wider zoom while aiming an island).
Look upgrade: framed game cards, shared bevelled panel/button style, large-bust story dialogue (CSS in
`src/ui/styles.css`), richer materials/tilt-shift/colour grade/SSAO (Ultra)/water in `src/render/*` (High+ tiers).

## Mac build
`scripts/release-mac.sh` -> `src-tauri/target/release/bundle/dmg/Grid Town_0.1.0_aarch64.dmg` (Apple Silicon only;
Intel needs `rustup target add x86_64-apple-darwin` + `tauri build --target universal-apple-darwin`).
Bundle is ad-hoc signed (`bundle.macOS.signingIdentity: "-"`), so other Macs show a Gatekeeper warning.
To remove it: Apple Developer Program membership, a "Developer ID Application" certificate, then set
APPLE_SIGNING_IDENTITY, APPLE_ID, APPLE_PASSWORD (app-specific), APPLE_TEAM_ID and run the script (Tauri notarizes).
Workaround for testers without that: right-click > Open, or System Settings > Privacy & Security > Open Anyway,
or `xattr -dr com.apple.quarantine "/Applications/Grid Town.app"`.

## Unverified / open
Bridges and ships in Arcade (need levels 1-5 cleared); ray-traced mode on screen; real-GPU FPS of the new effects;
story-dialogue bust at other window sizes; Esc freeze in power-card pick; Windows/RTX path (next phase).
