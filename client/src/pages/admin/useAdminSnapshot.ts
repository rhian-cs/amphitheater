import { useCallback, useEffect, useState } from "react";
import { listAdminRooms, listAdminUsers, listAdminVitals } from "../../api";
import type {
  AdminRoomView,
  AdminUserView,
  AdminVitals,
} from "@amphi/shared/admin";

/** Admin-pane refresh cadence (plan 3e): read-mostly, 5 s poll. */
const POLL_INTERVAL_MS = 5_000;

export type AdminSnapshot = {
  rooms: AdminRoomView[];
  users: AdminUserView[];
  vitals: AdminVitals;
};

/**
 * Polls the admin snapshot while enabled. A failed fetch is honest,
 * not fatal: the last good snapshot stays on screen with a flag.
 * `refresh` is the same fetch on demand — the pane calls it right
 * after a write so the tables repaint immediately instead of waiting
 * out the poll; the poll itself stays as catch-up.
 */
export function useAdminSnapshot(isEnabled: boolean): {
  snapshot: AdminSnapshot | null;
  loadFailed: boolean;
  refresh: () => Promise<void>;
} {
  const [snapshot, setSnapshot] = useState<AdminSnapshot | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [rooms, users, vitals] = await Promise.all([
        listAdminRooms(),
        listAdminUsers(),
        listAdminVitals(),
      ]);

      setSnapshot({ rooms, users, vitals });
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!isEnabled) {
      return;
    }

    void refresh();
    const timer = setInterval(() => void refresh(), POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [isEnabled, refresh]);

  return { snapshot, loadFailed, refresh };
}
