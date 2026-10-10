import { useCallback, useEffect, useState } from "react";
import {
  listAdminNetwork,
  type AdminNetworkWindow,
} from "../../api";
import type { AdminNetworkHistory } from "@amphi/shared/admin";

/** The history series doesn't need the pane's 5 s urgency, but sharing
 *  its cadence keeps the page one rhythm — and sqlite doesn't mind. */
const POLL_INTERVAL_MS = 5_000;

/**
 * Windowed network history for the pane's graph. The window is local
 * state: switching refetches immediately rather than waiting out the
 * poll. Fetch failures keep the last good history on screen, flagged.
 */
export function useNetworkHistory(isEnabled: boolean): {
  history: AdminNetworkHistory | null;
  window: AdminNetworkWindow;
  setWindow: (next: AdminNetworkWindow) => void;
  loadFailed: boolean;
} {
  const [window, setWindowState] = useState<AdminNetworkWindow>("24h");
  const [history, setHistory] = useState<AdminNetworkHistory | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const refresh = useCallback(
    async (which: AdminNetworkWindow) => {
      try {
        setHistory(await listAdminNetwork(which));
        setLoadFailed(false);
      } catch {
        setLoadFailed(true);
      }
    },
    [],
  );

  useEffect(() => {
    if (!isEnabled) return;

    void refresh(window);
    const timer = setInterval(() => void refresh(window), POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [isEnabled, window, refresh]);

  const setWindow = useCallback(
    (next: AdminNetworkWindow) => {
      setWindowState(next);
    },
    [],
  );

  return { history, window, setWindow, loadFailed };
}
