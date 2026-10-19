import { useCallback, useEffect, useState } from "react";
import {
  buildShareStatsView,
  type ShareStatsAccumulator,
  type ShareStatsView,
} from "../../media/streamStats";
import type { WatchedShare } from "../../media/watchClient";

/** Stats poll cadence: live enough to feel current, quiet enough to be cheap. */
const STATS_POLL_MS = 1_000;

/**
 * The tile's stats panel: an open flag the toggle button owns, plus a
 * stats view refreshed on every poll while open. The bitrate
 * accumulator lives inside the poll effect — a new readStats identity
 * (the watcher rebuilt its shares) starts diffing from scratch
 * instead of mixing counters across consumers.
 */
export function useTileStats(readStats: WatchedShare["readStats"]) {
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<ShareStatsView | null>(null);

  const toggle = useCallback(() => {
    setIsOpen((was) => !was);
  }, []);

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

  return { isOpen, view, toggle };
}
