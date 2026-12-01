import { useEffect, useRef } from "react";
import { currentYou, type RoomConnection } from "../../roomState";
import type { LiveShare } from "../../media/useScreenShares";

/**
 * The shares' fate tied to the connection's fate (the ROOM survival
 * rules), so the room page stays a composition root:
 *
 * - A TERMINAL end takes every share with it (ROOM4): give-up or a
 *   server verdict — the socket is gone for good, so the producers
 *   are too, and no capture may outlive the session as a ghost local
 *   preview. A reconnecting blip keeps them: server-side the
 *   producers ride out grace (ROOM3) and a resume re-attaches them.
 *
 * - A fresh identity while sharing re-publishes (ROOM6): a restart
 *   is a fresh join — new peer id, new transports server-side — so a
 *   share that was producing under the old seat must re-publish its
 *   (still-live) capture under the new one, or the streamer previews
 *   to nobody. Every live stream goes, one pipeline at a time (the
 *   collection's republish). A blip never lands here: resume keeps
 *   the peer id, and grace kept the producers.
 */
export function useShareSurvival(
  connection: RoomConnection,
  shares: readonly LiveShare[],
  actions: { stopAll: () => void; republish: () => Promise<void> },
): void {
  useEffect(() => {
    if (connection.phase === "ended") actions.stopAll();
  }, [connection.phase, actions]);

  // The seat id the live shares were published under — reset whenever
  // nothing is sharing, so the next share records its own seat.
  const publishedYouRef = useRef<string | null>(null);

  useEffect(() => {
    if (connection.phase !== "joined") return;

    const you = currentYou(connection) ?? null;

    if (shares.length === 0) {
      publishedYouRef.current = null;

      return;
    }

    if (publishedYouRef.current === null) {
      // The shares started under this seat — nothing to redo.
      publishedYouRef.current = you;

      return;
    }

    if (you !== publishedYouRef.current) {
      publishedYouRef.current = you;
      void actions.republish();
    }
  }, [connection, shares.length, actions]);
}
