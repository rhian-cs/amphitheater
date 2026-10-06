// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DISPLAY_NAME_CHANGED_EVENT } from "../../displayName";
import { useRoomRenameSync } from "./useRoomRenameSync";

describe("useRoomRenameSync", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("forwards the announced name to the room socket's rename", () => {
    const rename = vi.fn();

    renderHook(() => useRoomRenameSync(rename));

    act(() => {
      window.dispatchEvent(
        new CustomEvent(DISPLAY_NAME_CHANGED_EVENT, { detail: "bold-lynx" }),
      );
    });

    expect(rename).toHaveBeenCalledWith("bold-lynx");
  });

  it("stops listening when the room page unmounts", () => {
    const rename = vi.fn();

    const { unmount } = renderHook(() => useRoomRenameSync(rename));

    unmount();

    act(() => {
      window.dispatchEvent(
        new CustomEvent(DISPLAY_NAME_CHANGED_EVENT, { detail: "bold-lynx" }),
      );
    });

    expect(rename).not.toHaveBeenCalled();
  });
});
