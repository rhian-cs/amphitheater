import { useEffect, useState } from "react";
import { listAdminRooms, listAdminUsers } from "../../api";
import type { AdminRoomView, AdminUserView } from "@amphi/shared/admin";

/** Admin-pane refresh cadence (plan 3e): read-mostly, 5 s poll. */
const POLL_INTERVAL_MS = 5_000;

export type AdminSnapshot = {
  rooms: AdminRoomView[];
  users: AdminUserView[];
};

/**
 * Polls the admin snapshot while enabled. A failed fetch is honest,
 * not fatal: the last good snapshot stays on screen with a flag.
 */
export function useAdminSnapshot(isEnabled: boolean): {
  snapshot: AdminSnapshot | null;
  loadFailed: boolean;
} {
  const [snapshot, setSnapshot] = useState<AdminSnapshot | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!isEnabled) {
      return;
    }

    let active = true;

    async function refresh() {
      try {
        const [rooms, users] = await Promise.all([
          listAdminRooms(),
          listAdminUsers(),
        ]);

        if (active) {
          setSnapshot({ rooms, users });
          setLoadFailed(false);
        }
      } catch {
        if (active) setLoadFailed(true);
      }
    }

    void refresh();
    const timer = setInterval(refresh, POLL_INTERVAL_MS);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isEnabled]);

  return { snapshot, loadFailed };
}
