/**
 * The chat dock's width policy (task 13, CHAT6) — pure, so the maths
 * is tested without a layout. The dock is resizable by its splitter:
 * dragged or arrow-keyed between a floor that keeps the rows legible
 * and a ceiling that leaves the stage the majority of the width —
 * the same 45% the CSS capped the fixed dock at, so the default looks
 * exactly as before at every viewport.
 */
export const DOCK_MIN_WIDTH = 240;
export const DEFAULT_DOCK_WIDTH = 320;
/** The ceiling as a fraction of the viewport width. */
export const DOCK_MAX_FRACTION = 0.45;
/** One ArrowLeft / ArrowRight on the splitter moves the edge this far. */
export const DOCK_KEYBOARD_STEP = 16;

/** The widest the dock may be at this viewport — never below the
 * floor, or a tiny window could clamp to nothing. */
export function maxDockWidth(viewportWidth: number): number {
  return Math.max(DOCK_MIN_WIDTH, Math.round(viewportWidth * DOCK_MAX_FRACTION));
}

export function clampDockWidth(width: number, viewportWidth: number): number {
  return Math.min(maxDockWidth(viewportWidth), Math.max(DOCK_MIN_WIDTH, Math.round(width)));
}
