// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useMediaQuery } from "./useMediaQuery";
import { installFakeMatchMedia } from "./testing/fakeMatchMedia";

// jsdom has no matchMedia — the fake answers "(min-width: 640px)" with
// true and everything else with false; tests flip either with setMatches.
const media = installFakeMatchMedia({ "(min-width: 640px)": true });

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const DESKTOP = "(min-width: 640px)";

describe("useMediaQuery", () => {
  it("reads the current match of its query", () => {
    const { result } = renderHook(() => useMediaQuery(DESKTOP));

    expect(result.current).toBe(true);
    expect(
      renderHook(() => useMediaQuery("(prefers-reduced-motion: reduce)"))
        .result.current,
    ).toBe(false);
  });

  it("follows the query live, with nothing to re-render by hand", () => {
    const { result } = renderHook(() => useMediaQuery(DESKTOP));

    expect(result.current).toBe(true);

    // A store change lands in a microtask; act flushes it.
    act(() => media.setMatches(DESKTOP, false));

    expect(result.current).toBe(false);

    act(() => media.setMatches(DESKTOP, true));

    expect(result.current).toBe(true);
  });

  it("subscribes to the new query and lets the old one go", () => {
    const { result, rerender, unmount } = renderHook(
      ({ query }: { query: string }) => useMediaQuery(query),
      { initialProps: { query: DESKTOP } },
    );

    expect(media.listenerCount(DESKTOP)).toBe(1);

    rerender({ query: "(orientation: landscape)" });

    expect(result.current).toBe(false);
    expect(media.listenerCount(DESKTOP)).toBe(0);
    expect(media.listenerCount("(orientation: landscape)")).toBe(1);

    unmount();

    expect(media.listenerCount("(orientation: landscape)")).toBe(0);
  });
});
