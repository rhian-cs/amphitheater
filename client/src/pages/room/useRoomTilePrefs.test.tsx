// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DEFAULT_TILE_PREFS } from "./tilePrefs";
import { useRoomTilePrefs } from "./useRoomTilePrefs";

describe("useRoomTilePrefs", () => {
  it("defaults unseen streams to unmuted, full volume, stats closed", () => {
    const { result } = renderHook(() => useRoomTilePrefs("room-a"));

    expect(result.current.forShare("s1")).toEqual(DEFAULT_TILE_PREFS);
  });

  it("tracks mute, volume, and stats independently per shareId", () => {
    const { result } = renderHook(() => useRoomTilePrefs("room-a"));

    act(() => {
      result.current.setVolume("s1", 0.4);
      result.current.toggleMuted("s1");
      result.current.toggleStats("s2");
      result.current.setVolume("s2", 0.7);
    });

    expect(result.current.forShare("s1")).toEqual({
      isMuted: true,
      volume: 0.4,
      isStatsOpen: false,
    });
    expect(result.current.forShare("s2")).toEqual({
      isMuted: false,
      volume: 0.7,
      isStatsOpen: true,
    });
    expect(result.current.forShare("s3")).toEqual(DEFAULT_TILE_PREFS);
  });

  it("mute (autoplay fallback) is idempotent and keeps the remembered volume", () => {
    const { result } = renderHook(() => useRoomTilePrefs("room-a"));

    act(() => {
      result.current.setVolume("s1", 0.5);
      result.current.mute("s1");
    });

    const afterFirstMute = result.current;

    act(() => {
      result.current.mute("s1");
    });

    expect(result.current).toBe(afterFirstMute);
    expect(result.current.forShare("s1")).toEqual({
      isMuted: true,
      volume: 0.5,
      isStatsOpen: false,
    });
  });

  it("resets stored preferences when switching to a different room", () => {
    const { result, rerender } = renderHook(
      ({ roomId }: { roomId: string }) => useRoomTilePrefs(roomId),
      { initialProps: { roomId: "room-a" } },
    );

    act(() => {
      result.current.toggleMuted("s1");
      result.current.toggleStats("s1");
    });

    expect(result.current.forShare("s1").isMuted).toBe(true);

    rerender({ roomId: "room-b" });

    expect(result.current.forShare("s1")).toEqual(DEFAULT_TILE_PREFS);
  });
});
