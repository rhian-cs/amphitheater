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
import type { AppAudioBridge, DesktopAudioSelection } from "@amphi/shared/appaudio";

const TRANSPORT: ShareTransport = {
  request: () => Promise.reject(new Error("not used here")),
  send: () => {},
};

function fakeShare(): ScreenShare {
  const listeners: Array<() => void> = [];

  return {
    shareId: "share-1",
    stream: { getTracks: () => [] } as unknown as MediaStream,
    stop: () => {
      for (const listener of listeners) listener();
    },
    onEnded: (listener) => {
      listeners.push(listener);
    },
    republish: () => Promise.resolve(),
  };
}

function renderShareHook(
  starter: (transport: ShareTransport) => Promise<ScreenShare>,
) {
  return renderHook(() => useScreenShare(TRANSPORT, starter));
}

function fakeAudioBridge(): AppAudioBridge {
  return {
    getAudioApps: async () => [],
    refreshAudioApps: async () => [],
    onAudioApps: () => () => {},
    startShareAudio: () => {},
    stopShareAudio: () => {},
    setAudioDataHandler: () => {},
  };
}

describe("useScreenShare", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("hands the chosen profile to the starter", async () => {
    const starter = vi.fn().mockResolvedValue(fakeShare());
    const { result } = renderShareHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1440p30"]));

    expect(starter).toHaveBeenCalledWith(
      TRANSPORT,
      SHARE_PROFILES["1440p30"],
      undefined, // no audio deps ride along
    );
  });

  it("rides the per-app audio deps through to the starter — bridge included", async () => {
    const starter = vi.fn().mockResolvedValue(fakeShare());
    const { result } = renderShareHook(starter);
    const bridge = fakeAudioBridge();
    const audio: DesktopAudioSelection = { mode: "ids", ids: ["80"] };

    act(() =>
      result.current.start(SHARE_PROFILES["1440p30"], { audio, bridge }),
    );

    expect(starter).toHaveBeenCalledWith(TRANSPORT, SHARE_PROFILES["1440p30"], {
      audio,
      bridge,
    });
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

  it("republish() rides the live share; failure stops it and lands failed (ROOM6)", async () => {
    const listeners: Array<() => void> = [];
    const republish = vi.fn();

    const share: ScreenShare = {
      shareId: "share-1",
      stream: { getTracks: () => [] } as unknown as MediaStream,
      stop: () => {
        for (const listener of listeners) listener();
      },
      onEnded: (listener) => {
        listeners.push(listener);
      },
      republish,
    };
    const { result } = renderShareHook(vi.fn().mockResolvedValue(share));

    await act(async () => {
      result.current.start(SHARE_PROFILES["1080p30"]);
    });

    expect(result.current.share.phase).toBe("sharing");

    // The post-restart moment: same capture, new server identity.
    await act(async () => {
      await result.current.republish();
    });

    expect(republish).toHaveBeenCalledTimes(1);
    expect(result.current.share.phase).toBe("sharing"); // unbroken

    // A republish that fails must not leave a ghost preview: the
    // capture stops (onEnded fires) and the state lands in failed.
    republish.mockRejectedValueOnce(new ShareError("media-failed"));

    await act(async () => {
      await result.current.republish();
    });

    expect(result.current.share).toEqual({
      phase: "failed",
      code: "media-failed",
    });

    // No share left to republish — a quiet no-op.
    await act(async () => {
      await result.current.republish();
    });

    expect(republish).toHaveBeenCalledTimes(2);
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

  it("fails a start that never settles — the Electron portal-cancel hang", async () => {
    vi.useFakeTimers();

    // The real-world shape: a cancelled Wayland portal pick strands
    // the getDisplayMedia promise forever (electron#39112 / #47980
    // family). A starter that never settles IS the bug.
    const stranded = new Promise<ScreenShare>(() => {});
    const starter = vi.fn().mockReturnValue(stranded);
    const { result, rerender } = renderHook(
      (nextStarter?: typeof starter) =>
        useScreenShare(TRANSPORT, nextStarter ?? starter),
    );

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    expect(result.current.share.phase).toBe("starting");

    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    // Not stuck on "Starting…" — a failed, retryable state instead.
    expect(result.current.share).toEqual({
      phase: "failed",
      code: "capture-failed",
    });

    // The busy guard died with the watchdog — a retry works.
    const share = fakeShare();
    const retry = vi.fn().mockResolvedValue(share);
    rerender(retry);
    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    await act(async () => {});

    expect(retry).toHaveBeenCalledTimes(1);
    expect(result.current.share.phase).toBe("sharing");
  });

  it("cancel() abandons a starting attempt — and a late settle is stopped", async () => {
    let settle: (share: ScreenShare) => void = () => {};
    const starter = vi
      .fn()
      .mockImplementation(
        () => new Promise<ScreenShare>((resolve) => (settle = resolve)),
      );
    const { result, rerender } = renderHook(
      (nextStarter?: typeof starter) =>
        useScreenShare(TRANSPORT, nextStarter ?? starter),
    );

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    expect(result.current.share.phase).toBe("starting");

    act(() => result.current.cancel());

    expect(result.current.share).toEqual({ phase: "idle" });

    // The stranded attempt finally resolves: stopped, not adopted —
    // no ghost capture, and the state stays where cancel left it.
    const late = fakeShare();
    const stopSpy = vi.spyOn(late, "stop");
    await act(async () => {
      settle(late);
    });

    expect(stopSpy).toHaveBeenCalledOnce();
    expect(result.current.share.phase).toBe("idle");

    // The busy guard is free: a fresh start goes through.
    const retry = vi.fn().mockResolvedValue(fakeShare());
    rerender(retry);
    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    await act(async () => {});

    expect(retry).toHaveBeenCalledTimes(1);
    expect(result.current.share.phase).toBe("sharing");
  });

  it("stops — never adopts — a share that settles late, after the watchdog", async () => {
    vi.useFakeTimers();

    let settle: (share: ScreenShare) => void = () => {};
    const starter = vi
      .fn()
      .mockImplementation(
        () => new Promise<ScreenShare>((resolve) => (settle = resolve)),
      );
    const { result } = renderShareHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(result.current.share.phase).toBe("failed");

    // The stranded promise resolves a beat too late: the share must
    // be stopped on the spot, not half-tracked forever.
    const late = fakeShare();
    const stopSpy = vi.spyOn(late, "stop");
    await act(async () => {
      settle(late);
    });

    expect(stopSpy).toHaveBeenCalledOnce();
    expect(result.current.share.phase).toBe("failed");
  });
});
