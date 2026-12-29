export const FOCUSED_FRAME_MS = 1000 / 60;
export const UNFOCUSED_FRAME_MS = 100;
export const FRAME_TOLERANCE_MS = 4.2;
export const INPUT_WAKE_MS = 250;

export function shouldRenderFrame(
  nowMs: number,
  lastRenderMs: number,
  focused: boolean,
  recentInput = false,
): boolean {
  if (lastRenderMs <= 0) return true;
  const elapsed = nowMs - lastRenderMs;
  if (elapsed < 0) return true;
  const target = focused || recentInput ? FOCUSED_FRAME_MS : UNFOCUSED_FRAME_MS;
  return elapsed >= target - FRAME_TOLERANCE_MS;
}

export function frameDeltaSeconds(nowMs: number, lastRenderMs: number, focused: boolean): number {
  const rawMs = lastRenderMs > 0 ? Math.max(0, nowMs - lastRenderMs) : 0;
  return Math.min(focused ? 0.1 : 0.25, rawMs / 1000);
}
