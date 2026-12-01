import { describe, expect, it } from "vitest";
import {
  clampDockWidth,
  DEFAULT_DOCK_WIDTH,
  DOCK_MIN_WIDTH,
  maxDockWidth,
} from "./chatDockWidth";

describe("chatDockWidth (CHAT6)", () => {
  it("the default sits inside the bounds at every viewport the dock appears at", () => {
    // 45% of 640 — the cap the fixed dock's CSS had at the breakpoint.
    expect(clampDockWidth(DEFAULT_DOCK_WIDTH, 640)).toBe(288);
    expect(clampDockWidth(DEFAULT_DOCK_WIDTH, 1280)).toBe(320);
    expect(clampDockWidth(DEFAULT_DOCK_WIDTH, 1920)).toBe(320);
  });

  it("clamps to the floor and to 45% of the viewport — never below the floor", () => {
    expect(clampDockWidth(10, 1280)).toBe(DOCK_MIN_WIDTH);
    expect(clampDockWidth(5000, 1280)).toBe(576);
    expect(maxDockWidth(640)).toBe(288);
    expect(maxDockWidth(400)).toBe(DOCK_MIN_WIDTH);
  });

  it("rounds to whole pixels", () => {
    expect(clampDockWidth(400.6, 1280)).toBe(401);
    expect(clampDockWidth(400.4, 1280)).toBe(400);
  });
});
