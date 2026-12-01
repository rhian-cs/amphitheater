// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useViewportWidth } from "./useViewportWidth";

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(() => {
  cleanup();
  setViewport(1024);
});

/** jsdom's innerWidth is a plain 1024 and never changes on its own. */
function setViewport(width: number) {
  Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
}

describe("useViewportWidth", () => {
  it("reads the viewport's width", () => {
    const { result } = renderHook(() => useViewportWidth());

    expect(result.current).toBe(1024);
  });

  it("follows a resize live, with nothing to re-render by hand", () => {
    const { result } = renderHook(() => useViewportWidth());

    setViewport(640);
    act(() => window.dispatchEvent(new Event("resize")));

    expect(result.current).toBe(640);
  });

  it("stops listening on unmount", () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = renderHook(() => useViewportWidth());

    unmount();

    expect(remove).toHaveBeenCalledWith("resize", expect.any(Function));
  });
});
