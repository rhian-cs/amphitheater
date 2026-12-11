import { useEffect, useState } from "react";
import {
  buildShareStatsView,
  type ShareStatsAccumulator,
  type ShareStatsView,
} from "../../media/streamStats";
import type { WatchedShare } from "../../media/watchClient";

/** Stats poll cadence: live enough to feel current, quiet enough to be cheap. */
const STATS_POLL_MS = 1_000;

/**
 * Polls a tile's stats view while the panel is open and visible.
 * Open state is owned above the tile (`useRoomTilePrefs`) so pinning
 * and unpinning preserve it; strip tiles pass `isOpen = false` to
 * suppress both polling and rendering until the tile returns to the
 * stage. The bitrate accumulator lives inside the poll effect — a new
 * readStats identity (the watcher rebuilt its shares) starts diffing
 * from scratch instead of mixing counters across consumers.
 */
export function useTileStats(
  readStats: WatchedShare["readStats"],
  isOpen: boolean,
): ShareStatsView | null {
  const [view, setView] = useState<ShareStatsView | null>(null);

  useEffect(() => {
    if (!isOpen || !readStats) return;

    // Parameters don't stay narrowed inside closures — pin the reader.
    const read = readStats;
    let accumulator: ShareStatsAccumulator | null = null;
    let isCancelled = false;

    async function poll(): Promise<void> {
      try {
        const built = buildShareStatsView(accumulator, await read());

        if (isCancelled) return;

        accumulator = built.next;
        setView(built.view);
      } catch {
        // A consumer closing mid-poll rejects its stats — keep the
        // last good numbers; that tile is on its way out anyway.
      }
    }

    void poll();
    const timer = setInterval(() => void poll(), STATS_POLL_MS);

    return () => {
      isCancelled = true;
      clearInterval(timer);
    };
  }, [isOpen, readStats]);

  return view;
}
