// @vitest-environment jsdom
import { CAMERA_PROFILE } from "./cameraCapture";
import { SHARE_PROFILES } from "./shareProfile";

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ShareError,
  type ScreenShare,
  type ShareTransport,
} from "./shareClient";
import { toShareControl, useScreenShares } from "./useScreenShares";
import type {
  AppAudioBridge,
  DesktopAudioSelection,
} from "@amphi/shared/appaudio";

const TRANSPORT: ShareTransport = {
  request: () => Promise.reject(new Error("not used here")),
  send: () => {},
};

/** A share double shaped like the real one: `stop()` fires its ended
 * listeners, `ended()` is the browser's stop bar (it fires them
 * without going through stop). The stream carries the id so a test
 * can tell two shares' streams apart. */
function fakeShare(shareId = "share-1"): ScreenShare & { ended: () => void } {
  const listeners: Array<() => void> = [];
  const fire = (): void => {
    for (const listener of listeners) listener();
  };

  return {
    shareId,
    stream: { getTracks: () => [], id: shareId } as unknown as MediaStream,
    stop: vi.fn(fire),
    onEnded: (listener) => {
      listeners.push(listener);
    },
    republish: vi.fn(() => Promise.resolve()),
    ended: fire,
  };
}

function renderSharesHook(
  starter: (transport: ShareTransport) => Promise<ScreenShare>,
) {
  return renderHook(() => useScreenShares(TRANSPORT, starter));
}

/** One microtask beat — enough for a settled starter to land. */
const beat = (): Promise<void> =>
  act(async () => {
    await Promise.resolve();
  });

function fakeAudioBridge(): AppAudioBridge {
  return {
    getAudioApps: async () => [],
    refreshAudioApps: async () => [],
    onAudioApps: () => () => {},
    openAudioTap: () => ({ setHandler: () => {}, close: () => {} }),
  };
}

describe("useScreenShares", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("hands the chosen profile to the starter", async () => {
    const starter = vi.fn().mockResolvedValue(fakeShare());
    const { result } = renderSharesHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1440p30"]));

    expect(starter).toHaveBeenCalledWith(
      TRANSPORT,
      SHARE_PROFILES["1440p30"],
      undefined, // no audio deps ride along
    );
  });

  it("rides the per-app audio deps through to the starter — bridge included", async () => {
    const starter = vi.fn().mockResolvedValue(fakeShare());
    const { result } = renderSharesHook(starter);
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
    const { result } = renderSharesHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));

    expect(result.current.attempting).toBe(true);

    await beat();

    expect(result.current.attempting).toBe(false);
    expect(result.current.failure).toBeNull();
    expect(result.current.shares).toEqual([
      { shareId: "share-1", stream: share.stream, source: "screen" },
    ]);
  });

  it("lands in failed with the error's code when the share can't start", async () => {
    const starter = vi.fn().mockRejectedValue(new ShareError("already-shared"));
    const { result } = renderSharesHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));

    await beat();

    expect(result.current.attempting).toBe(false);
    expect(result.current.failure).toBe("already-shared");
    expect(result.current.shares).toEqual([]);
  });

  it("republish() rides the live share; failure stops it and lands failed (ROOM6)", async () => {
    const share = fakeShare();
    const { result } = renderSharesHook(vi.fn().mockResolvedValue(share));

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    await beat();

    expect(result.current.shares).toHaveLength(1);

    // The post-restart moment: same capture, new server identity.
    await act(async () => {
      await result.current.republish();
    });

    expect(share.republish).toHaveBeenCalledTimes(1);
    expect(result.current.shares).toHaveLength(1); // unbroken

    // A republish that fails must not leave a ghost preview: the
    // capture stops (the double doesn't stop itself — the hook
    // guarantees it) and the state lands in failed.
    vi.mocked(share.republish).mockRejectedValueOnce(
      new ShareError("media-failed"),
    );

    await act(async () => {
      await result.current.republish();
    });

    expect(share.stop).toHaveBeenCalledOnce();
    expect(result.current.shares).toEqual([]);
    expect(result.current.failure).toBe("media-failed");

    // No share left to republish — a quiet no-op.
    await act(async () => {
      await result.current.republish();
    });

    expect(share.republish).toHaveBeenCalledTimes(2);
  });

  it("an ended share settles back to idle (stop or track death)", async () => {
    const share = fakeShare();
    const { result } = renderSharesHook(vi.fn().mockResolvedValue(share));

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    await beat();
    act(() => result.current.stop("share-1"));

    expect(result.current.shares).toEqual([]);
  });

  it("a cancelled capture quietly returns to idle", async () => {
    const starter = vi
      .fn()
      .mockRejectedValue(new ShareError("capture-cancelled"));
    const { result } = renderSharesHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));

    await beat();

    expect(result.current.shares).toEqual([]);
    expect(result.current.failure).toBeNull();
    expect(result.current.attempting).toBe(false);
  });

  it("ignores start while a start is already underway", async () => {
    let settle: (share: ScreenShare) => void = () => {};
    const starter = vi
      .fn()
      .mockImplementation(
        () => new Promise<ScreenShare>((resolve) => (settle = resolve)),
      );
    const { result } = renderSharesHook(starter);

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
    const { result, rerender } = renderHook((nextStarter?: typeof starter) =>
      useScreenShares(TRANSPORT, nextStarter ?? starter),
    );

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    expect(result.current.attempting).toBe(true);

    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    // Not stuck on "Starting…" — a failed, retryable state instead.
    expect(result.current.failure).toBe("capture-failed");
    expect(result.current.attempting).toBe(false);

    // The busy guard died with the watchdog — a retry works.
    const share = fakeShare();
    const retry = vi.fn().mockResolvedValue(share);
    rerender(retry);
    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    await act(async () => {});

    expect(retry).toHaveBeenCalledTimes(1);
    expect(result.current.failure).toBeNull();
    expect(result.current.shares).toHaveLength(1);
  });

  it("cancel() abandons a starting attempt — and a late settle is stopped", async () => {
    let settle: (share: ScreenShare) => void = () => {};
    const starter = vi
      .fn()
      .mockImplementation(
        () => new Promise<ScreenShare>((resolve) => (settle = resolve)),
      );
    const { result, rerender } = renderHook((nextStarter?: typeof starter) =>
      useScreenShares(TRANSPORT, nextStarter ?? starter),
    );

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    expect(result.current.attempting).toBe(true);

    act(() => result.current.cancel());

    expect(result.current.attempting).toBe(false);
    expect(result.current.shares).toEqual([]);

    // The stranded attempt finally resolves: stopped, not adopted —
    // no ghost capture, and the state stays where cancel left it.
    const late = fakeShare();
    await act(async () => {
      settle(late);
    });

    expect(late.stop).toHaveBeenCalledOnce();
    expect(result.current.shares).toEqual([]);

    // The busy guard is free: a fresh start goes through.
    const retry = vi.fn().mockResolvedValue(fakeShare());
    rerender(retry);
    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    await act(async () => {});

    expect(retry).toHaveBeenCalledTimes(1);
    expect(result.current.shares).toHaveLength(1);
  });

  it("stops — never adopts — a share that settles late, after the watchdog", async () => {
    vi.useFakeTimers();

    let settle: (share: ScreenShare) => void = () => {};
    const starter = vi
      .fn()
      .mockImplementation(
        () => new Promise<ScreenShare>((resolve) => (settle = resolve)),
      );
    const { result } = renderSharesHook(starter);

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(result.current.failure).toBe("capture-failed");

    // The stranded promise resolves a beat too late: the share must
    // be stopped on the spot, not half-tracked forever.
    const late = fakeShare();
    await act(async () => {
      settle(late);
    });

    expect(late.stop).toHaveBeenCalledOnce();
    expect(result.current.failure).toBe("capture-failed");
    expect(result.current.shares).toEqual([]);
  });

  describe("several streams from one sharer (v7)", () => {
    /** A starter that holds every attempt until `release()` (or
     * `fail()`) settles the oldest one — so a test can start one,
     * settle it, start the next, and hold it. */
    function queueStarter() {
      const pending: Array<{
        resolve: (share: ScreenShare) => void;
        reject: (error: unknown) => void;
      }> = [];
      const starter = vi.fn(
        () =>
          new Promise<ScreenShare>((resolve, reject) => {
            pending.push({ resolve, reject });
          }),
      );
      const release = (share: ScreenShare): void =>
        pending.shift()?.resolve(share);
      const fail = (error: unknown): void => pending.shift()?.reject(error);
      return { starter, release, fail };
    }

    it("a second start while live adds a second stream, each with its own id", async () => {
      const first = fakeShare("share-1");
      const second = fakeShare("share-2");
      const { starter, release } = queueStarter();
      const { result } = renderSharesHook(starter);

      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(first);
      });
      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      expect(result.current.attempting).toBe(true);
      expect(result.current.shares).toHaveLength(1); // the first stays live

      await act(async () => {
        release(second);
      });

      expect(result.current.shares.map((share) => share.shareId)).toEqual([
        "share-1",
        "share-2",
      ]);
      expect(result.current.shares[1]!.stream).toBe(second.stream);
    });

    it("carries each start's app-audio selection on its live share (v7)", async () => {
      const { starter, release } = queueStarter();
      const { result } = renderSharesHook(starter);
      const audio: DesktopAudioSelection = { mode: "ids", ids: ["80"] };

      // The first stream taps firefox; the second taps nothing.
      act(() => result.current.start(SHARE_PROFILES["1080p30"], { audio }));
      await act(async () => {
        release(fakeShare("share-1"));
      });
      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(fakeShare("share-2"));
      });

      // That record is what the next picker greys out by.
      expect(result.current.shares.map((share) => share.audio)).toEqual([
        audio,
        undefined,
      ]);
    });

    it("stopping one stream leaves the other", async () => {
      const first = fakeShare("share-1");
      const second = fakeShare("share-2");
      const { starter, release } = queueStarter();
      const { result } = renderSharesHook(starter);

      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(first);
      });
      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(second);
      });

      act(() => result.current.stop("share-1"));

      expect(first.stop).toHaveBeenCalledOnce();
      expect(second.stop).not.toHaveBeenCalled();
      expect(result.current.shares.map((share) => share.shareId)).toEqual([
        "share-2",
      ]);

      // A gone id is a no-op, and so is stopping it twice.
      act(() => result.current.stop("share-1"));
      expect(first.stop).toHaveBeenCalledOnce();
    });

    it("cancelling a second attempt leaves the live stream alone", async () => {
      const first = fakeShare("share-1");
      const { starter, release } = queueStarter();
      const { result } = renderSharesHook(starter);

      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(first);
      });
      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      act(() => result.current.cancel());

      expect(result.current.attempting).toBe(false);
      expect(result.current.failure).toBeNull();
      expect(first.stop).not.toHaveBeenCalled();
      expect(result.current.shares).toHaveLength(1);

      // The abandoned attempt settles late: stopped, and the live
      // stream is still the one share.
      const late = fakeShare("share-2");
      await act(async () => {
        release(late);
      });

      expect(late.stop).toHaveBeenCalledOnce();
      expect(result.current.shares.map((share) => share.shareId)).toEqual([
        "share-1",
      ]);
    });

    it("an ended track on the first stream leaves the second standing", async () => {
      const first = fakeShare("share-1");
      const second = fakeShare("share-2");
      const { starter, release } = queueStarter();
      const { result } = renderSharesHook(starter);

      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(first);
      });
      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(second);
      });

      // The browser's stop bar on the first: its tracks end without
      // stop() being called — the ended listener is the exit.
      act(() => first.ended());

      expect(result.current.shares.map((share) => share.shareId)).toEqual([
        "share-2",
      ]);
      expect(second.stop).not.toHaveBeenCalled();
    });

    it("a failed second attempt lands the code with the first still live", async () => {
      const first = fakeShare("share-1");
      const { starter, release, fail } = queueStarter();
      const { result } = renderSharesHook(starter);

      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(first);
      });

      // The sixth-stream refusal, say: request-scoped, so the live
      // streams are untouched and the code is the user's to read.
      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        fail(new ShareError("share-limit-reached"));
      });

      expect(result.current.failure).toBe("share-limit-reached");
      expect(result.current.shares).toHaveLength(1);
      expect(toShareControl(result.current)).toEqual({
        kind: "failed",
        code: "share-limit-reached",
      });
    });

    it("unmount stops every stream", async () => {
      const first = fakeShare("share-1");
      const second = fakeShare("share-2");
      const { starter, release } = queueStarter();
      const { result, unmount } = renderSharesHook(starter);

      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(first);
      });
      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(second);
      });

      unmount();

      expect(first.stop).toHaveBeenCalledOnce();
      expect(second.stop).toHaveBeenCalledOnce();
    });

    it("a stale attempt's failure is not news — cancel and the watchdog said the last word", async () => {
      const first = fakeShare("share-1");
      const { starter, release, fail } = queueStarter();
      const { result } = renderSharesHook(starter);

      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(first);
      });
      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      act(() => result.current.cancel());

      // The abandoned attempt fails late: the live stream must not
      // read a red line over a start the user already abandoned.
      await act(async () => {
        fail(new ShareError("media-failed"));
      });

      expect(result.current.failure).toBeNull();
      expect(result.current.shares).toHaveLength(1);
    });

    it("republish() walks the streams in order, one pipeline at a time; one failure doesn't strand the rest", async () => {
      const first = fakeShare("share-1");
      const second = fakeShare("share-2");
      const { starter, release } = queueStarter();
      const { result } = renderSharesHook(starter);

      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(first);
      });
      act(() => result.current.start(SHARE_PROFILES["1080p30"]));
      await act(async () => {
        release(second);
      });

      let finishFirst: () => void = () => {};
      vi.mocked(first.republish).mockImplementation(
        () => new Promise<void>((resolve) => (finishFirst = resolve)),
      );
      vi.mocked(second.republish).mockRejectedValueOnce(
        new ShareError("media-failed"),
      );

      let run: Promise<void> = Promise.resolve();
      act(() => {
        run = result.current.republish();
      });
      await beat();

      // Sequential: the second pipeline waits for the first.
      expect(first.republish).toHaveBeenCalledTimes(1);
      expect(second.republish).not.toHaveBeenCalled();

      await act(async () => {
        finishFirst();
        await run;
      });

      expect(second.republish).toHaveBeenCalledTimes(1);
      expect(first.stop).not.toHaveBeenCalled();
      expect(second.stop).toHaveBeenCalledOnce();
      expect(result.current.shares.map((share) => share.shareId)).toEqual([
        "share-1",
      ]);
      expect(result.current.failure).toBe("media-failed");
    });
  });
});

describe("a held stream — the dialog's camera (WC2)", () => {
  it("enters through the starter's capture seam: no picker, the same stream, source camera", async () => {
    const share = fakeShare();
    const starter = vi.fn().mockResolvedValue(share);
    const { result } = renderSharesHook(starter);
    const held = { id: "camera" } as unknown as MediaStream;

    act(() =>
      result.current.start(CAMERA_PROFILE, { source: "camera", stream: held }),
    );
    await beat();

    expect(starter).toHaveBeenCalledWith(
      TRANSPORT,
      CAMERA_PROFILE,
      expect.objectContaining({ capture: expect.any(Function) }),
    );

    // The seam hands back the held stream ITSELF — the pipeline
    // adopts it, never a fresh capture (no picker, no prompt).
    const deps = starter.mock.calls[0]?.[2] as
      { capture: () => Promise<MediaStream> } | undefined;

    await expect(deps?.capture()).resolves.toBe(held);
    expect(result.current.shares).toEqual([
      { shareId: "share-1", stream: share.stream, source: "camera" },
    ]);
  });

  it("a screen start records source screen — and opens no seam", async () => {
    const share = fakeShare();
    const starter = vi.fn().mockResolvedValue(share);
    const { result } = renderSharesHook(starter);
    const audio: DesktopAudioSelection = { mode: "ids", ids: ["80"] };

    act(() => result.current.start(SHARE_PROFILES["1080p30"], { audio }));
    await beat();

    expect(starter).toHaveBeenCalledWith(TRANSPORT, SHARE_PROFILES["1080p30"], {
      audio,
    });
    expect(starter.mock.calls[0]?.[2]).not.toHaveProperty("capture");
    expect(result.current.shares[0]?.source).toBe("screen");
  });

  it("a screen and a camera at once: two sources, stopping apart, republishing in order", async () => {
    const screen = fakeShare("share-1");
    const camera = fakeShare("share-2");
    const starter = vi
      .fn()
      .mockResolvedValueOnce(screen)
      .mockResolvedValueOnce(camera);
    const { result } = renderSharesHook(starter);
    const held = {} as MediaStream;

    act(() => result.current.start(SHARE_PROFILES["1080p30"]));
    await beat();
    act(() =>
      result.current.start(CAMERA_PROFILE, { source: "camera", stream: held }),
    );
    await beat();

    expect(
      result.current.shares.map((share) => [share.shareId, share.source]),
    ).toEqual([
      ["share-1", "screen"],
      ["share-2", "camera"],
    ]);

    // Each ends on its own — the camera's Stop never touches the screen.
    act(() => result.current.stop("share-2"));

    expect(result.current.shares.map((share) => share.shareId)).toEqual([
      "share-1",
    ]);
    expect(camera.stop).toHaveBeenCalledOnce();
    expect(screen.stop).not.toHaveBeenCalled();

    // A restart re-publishes the survivor like any capture (ROOM6).
    await act(async () => {
      await result.current.republish();
    });

    expect(screen.republish).toHaveBeenCalledOnce();
    expect(camera.republish).not.toHaveBeenCalled();
  });
});

describe("toShareControl (the header button's rule, v7)", () => {
  const stream = {} as MediaStream;
  const live = [{ shareId: "share-1", stream, source: "screen" as const }];
  const five = Array.from({ length: 5 }, (_, index) => ({
    shareId: `share-${index + 1}`,
    stream,
    source: "screen" as const,
  }));

  it("reads the rule in order: attempt, cap, failure, idle — live or not (D2)", () => {
    expect(
      toShareControl({ attempting: false, failure: null, shares: [] }),
    ).toEqual({ kind: "idle" });
    // A live stream changes nothing: the button is Start sharing still.
    expect(
      toShareControl({ attempting: false, failure: null, shares: live }),
    ).toEqual({ kind: "idle" });
    expect(
      toShareControl({
        attempting: false,
        failure: "share-limit-reached",
        shares: live,
      }),
    ).toEqual({ kind: "failed", code: "share-limit-reached" });
    expect(
      toShareControl({
        attempting: true,
        failure: "share-limit-reached",
        shares: live,
      }),
    ).toEqual({ kind: "starting" });
  });

  it("the cap is the server's number, and it outranks a failure", () => {
    expect(
      toShareControl({ attempting: false, failure: null, shares: five }),
    ).toEqual({ kind: "limit" });
    expect(
      toShareControl({
        attempting: false,
        failure: "share-limit-reached",
        shares: five,
      }),
    ).toEqual({ kind: "limit" });
    // One short of the cap is still a start — idle, like every non-cap state.
    expect(
      toShareControl({
        attempting: false,
        failure: null,
        shares: five.slice(0, 4),
      }),
    ).toEqual({ kind: "idle" });
  });
});
