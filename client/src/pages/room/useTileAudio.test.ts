// @vitest-environment jsdom
import { useEffect } from "react";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { gainFromVolume, useTileAudio } from "./useTileAudio";

function fakeVideo(
  play = vi.fn().mockResolvedValue(undefined),
): HTMLVideoElement {
  const video = document.createElement("video");

  Object.defineProperty(video, "play", { configurable: true, value: play });

  return video;
}

describe("useTileAudio", () => {
  it("applies muted and volume before sibling useEffects attach srcObject", () => {
    const video = fakeVideo();
    const videoRef = { current: video };
    let observedWhenAttaching: { muted: boolean; volume: number } | null = null;

    renderHook(() => {
      // Mirrors ShareTile's hook order: useShareVideo runs its useEffect
      // before useTileAudio is called, yet useTileAudio's useLayoutEffect
      // must have already set muted/volume so there is no unmuted blip.
      useEffect(() => {
        observedWhenAttaching = { muted: video.muted, volume: video.volume };
      }, []);

      useTileAudio(videoRef, { isMuted: true, volume: 0.4 }, vi.fn());
    });

    expect(observedWhenAttaching).toEqual({ muted: true, volume: 0 });
  });

  it("ignores a late NotAllowedError after the tile unmounts", async () => {
    let rejectPlay!: (error: unknown) => void;
    const play = vi.fn(
      () =>
        new Promise<void>((_, reject) => {
          rejectPlay = reject;
        }),
    );
    const video = fakeVideo(play);
    const onAutoplayBlocked = vi.fn();

    const { unmount } = renderHook(() =>
      useTileAudio(
        { current: video },
        { isMuted: false, volume: 1 },
        onAutoplayBlocked,
      ),
    );

    unmount();

    await act(async () => {
      rejectPlay(new DOMException("autoplay blocked", "NotAllowedError"));
    });

    expect(onAutoplayBlocked).not.toHaveBeenCalled();
  });

  it("does not re-trigger play() when only the callback identity changes", () => {
    const play = vi.fn().mockResolvedValue(undefined);
    const video = fakeVideo(play);
    const videoRef = { current: video };

    const { rerender } = renderHook(
      ({ onBlocked }: { onBlocked: () => void }) =>
        useTileAudio(videoRef, { isMuted: false, volume: 0.6 }, onBlocked),
      { initialProps: { onBlocked: () => {} } },
    );

    expect(play).toHaveBeenCalledTimes(1);
    expect(video.volume).toBeCloseTo(gainFromVolume(0.6));

    rerender({ onBlocked: () => {} });

    expect(play).toHaveBeenCalledTimes(1);
  });
});
