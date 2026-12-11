import { useCallback, useMemo, useState } from "react";
import {
  DEFAULT_TILE_PREFS,
  muteTile,
  setTileVolume,
  toggleTileMuted,
  toggleTileStats,
  type TilePrefs,
} from "./tilePrefs";

/**
 * Room-level viewer preferences for every watched stream (keyed by
 * shareId). Owned by RoomLive so mute, volume, and stats-panel state
 * survive tile remounts on pin/unpin, reconnect blips, and server
 * restarts that republish under the same shareId — and reset cleanly
 * when leaving or switching rooms (in memory only, never persisted).
 */
export type RoomTilePrefs = {
  /** Current preferences for one stream (default: unmuted, 100 %, stats closed). */
  forShare: (shareId: string) => TilePrefs;
  toggleMuted: (shareId: string) => void;
  setVolume: (shareId: string, volume: number) => void;
  /** Autoplay-refusal fallback: marks muted without forgetting the audible volume. */
  mute: (shareId: string) => void;
  toggleStats: (shareId: string) => void;
};

type PrefsMap = Readonly<Record<string, TilePrefs>>;

function updateShare(
  current: PrefsMap,
  shareId: string,
  transform: (prefs: TilePrefs) => TilePrefs,
): PrefsMap {
  const prev = current[shareId] ?? DEFAULT_TILE_PREFS;
  const next = transform(prev);

  return next === prev ? current : { ...current, [shareId]: next };
}

export function useRoomTilePrefs(roomId?: string): RoomTilePrefs {
  const [trackedRoomId, setTrackedRoomId] = useState(roomId);
  const [byShare, setByShare] = useState<PrefsMap>({});

  // Adjust-state-during-render when navigating directly between rooms
  // without unmounting RoomPage: a fresh room starts with a clean map.
  if (trackedRoomId !== roomId) {
    setTrackedRoomId(roomId);
    setByShare({});
  }

  const toggleMuted = useCallback((shareId: string) => {
    setByShare((current) => updateShare(current, shareId, toggleTileMuted));
  }, []);

  const setVolume = useCallback((shareId: string, volume: number) => {
    setByShare((current) =>
      updateShare(current, shareId, (prefs) => setTileVolume(prefs, volume)),
    );
  }, []);

  const mute = useCallback((shareId: string) => {
    setByShare((current) => updateShare(current, shareId, muteTile));
  }, []);

  const toggleStats = useCallback((shareId: string) => {
    setByShare((current) => updateShare(current, shareId, toggleTileStats));
  }, []);

  const forShare = useCallback(
    (shareId: string): TilePrefs => byShare[shareId] ?? DEFAULT_TILE_PREFS,
    [byShare],
  );

  return useMemo(
    () => ({ forShare, toggleMuted, setVolume, mute, toggleStats }),
    [forShare, toggleMuted, setVolume, mute, toggleStats],
  );
}
