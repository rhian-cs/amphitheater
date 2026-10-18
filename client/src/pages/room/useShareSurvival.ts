import { useEffect, useRef } from "react";
import { currentYou, type RoomConnection } from "../../roomState";
import type { ScreenShareState } from "../../media/useScreenShare";

/**
 * The share's fate tied to the connection's fate (the ROOM survival
 * rules), so the room page stays a composition root:
 *
 * - A TERMINAL end takes the share with it (ROOM4): give-up or a
 *   server verdict — the socket is gone for good, so the producers
 *   are too, and the capture must not outlive the session as a ghost
 *   local preview. A reconnecting blip keeps it: server-side the
 *   producers ride out grace (ROOM3) and a resume re-attaches them.
 *
 * - A fresh identity while sharing re-publishes (ROOM6): a restart
 *   is a fresh join — new peer id, new transports server-side — so a
 *   share that was producing under the old seat must re-publish its
 *   (still-live) capture under the new one, or the streamer previews
 *   to nobody. A blip never lands here: resume keeps the peer id,
 *   and grace kept the producers.
 */
export function useShareSurvival(
  connection: RoomConnection,
  share: ScreenShareState,
  actions: { stop: () => void; republish: () => Promise<void> },
): void {
  useEffect(() => {
    if (connection.phase === "ended") actions.stop();
  }, [connection.phase, actions]);

  // The seat id the live share was published under — reset whenever
  // nothing is sharing, so the next share records its own seat.
  const publishedYouRef = useRef<string | null>(null);

  useEffect(() => {
    if (connection.phase !== "joined") return;

    const you = currentYou(connection) ?? null;

    if (share.phase !== "sharing") {
      publishedYouRef.current = null;
      return;
    }

    if (publishedYouRef.current === null) {
      // The share started under this seat — nothing to redo.
      publishedYouRef.current = you;
      return;
    }

    if (you !== publishedYouRef.current) {
      publishedYouRef.current = you;
      void actions.republish();
    }
  }, [connection, share.phase, actions]);
}
