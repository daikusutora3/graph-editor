/** Shared by loop routing, rendering and TikZ export. */
export const MIN_LOOP_STEP_PX = 40;
export const MAX_LOOP_STEP_PX = 180;

export function normalizeLoopStepSize(value = MIN_LOOP_STEP_PX) {
  return Number.isFinite(value)
    ? Math.max(MIN_LOOP_STEP_PX, Math.min(MAX_LOOP_STEP_PX, Math.round(value)))
    : MIN_LOOP_STEP_PX;
}
