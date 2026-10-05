// @vitest-environment jsdom
import { SHARE_PROFILES } from "./shareProfile";

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ShareError,
  type ScreenShare,
  type ShareTransport,
} from "./shareClient";
import { useScreenShare } from "./useScreenShare";

const TRANSPORT: ShareTransport = {
  request: () => Promise.reject(new Error("not used here")),
  send: () => {},
};

function fakeShare(): ScreenShare {
  const listeners: Array<() => void> = [];

  return {
    stream: { getTracks: () => [] } as unknown as MediaStream,
    stop: () => {
      for (const listener of listeners) listener();
    },
    onEnded: (listener) => {
      listeners.push(listener);
    },
  };
}

function renderShareHook(
  starter: (transport: ShareTransport) => Promise<ScreenShare>,
) {
  return renderHook(() => useScreenShare(TRANSPORT, starter));
}

describe("useScreenShare", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hands the chosen profile to the starter", async () => {
    const starter = vi.fn().mockResolvedValue(fakeShare());
    const { result } = renderShareHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1440p30"]));

    expect(starter).toHaveBeenCalledWith(
      TRANSPORT,
      SHARE_PROFILES["1440p30"],
      undefined, // no audio deps ride along (desktop-only, 5c)
    );
  });

  it("walks idle → starting → sharing with the live stream", async () => {
    const share = fakeShare();
    const starter = vi.fn().mockResolvedValue(share);
    const { result } = renderShareHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));

    expect(result.current.share.phase).toBe("starting");

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.share).toMatchObject({ phase: "sharing" });
    expect(
      result.current.share.phase === "sharing" && result.current.share.stream,
    ).toBe(share.stream);
  });

  it("lands in failed with the error's code when the share can't start", async () => {
    const starter = vi.fn().mockRejectedValue(new ShareError("already-shared"));
    const { result } = renderShareHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.share).toEqual({
      phase: "failed",
      code: "already-shared",
    });
  });

  it("an ended share settles back to idle (stop or track death)", async () => {
    const share = fakeShare();
    const starter = vi.fn().mockResolvedValue(share);
    const { result } = renderShareHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    await act(async () => {
      await Promise.resolve();
    });
    act(() => result.current.stop());

    expect(result.current.share).toEqual({ phase: "idle" });
  });

  it("a cancelled capture quietly returns to idle", async () => {
    const starter = vi
      .fn()
      .mockRejectedValue(new ShareError("capture-cancelled"));
    const { result } = renderShareHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.share).toEqual({ phase: "idle" });
  });

  it("ignores start while a start is already underway", async () => {
    let settle: (share: ScreenShare) => void = () => {};
    const starter = vi
      .fn()
      .mockImplementation(
        () => new Promise<ScreenShare>((resolve) => (settle = resolve)),
      );
    const { result } = renderShareHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    act(() => result.current.start(SHARE_PROFILES["1080p30"]));

    expect(starter).toHaveBeenCalledTimes(1);

    await act(async () => {
      settle(fakeShare());
    });
  });
});
