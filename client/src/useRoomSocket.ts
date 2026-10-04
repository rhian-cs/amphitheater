import { useEffect, useState } from "react";
import type { PeerId, PeerView, RoomErrorCode } from "@amphi/shared";
import { connectToRoom } from "./roomSocket";

/** Why the connection ended: the server's code, or the network's silence. */
export type EndedReason = RoomErrorCode | "connection-lost";

/** The room connection as the UI sees it — one phase at a time. */
export type RoomConnection =
  | { phase: "connecting" }
  | { phase: "joined"; you: PeerId; peers: PeerView[] }
  | { phase: "ended"; reason: EndedReason };

function isJoined(
  connection: RoomConnection,
): connection is Extract<RoomConnection, { phase: "joined" }> {
  return connection.phase === "joined";
}

/**
 * Owns the room socket for a mounted room page: connect on mount (and on
 * roomId change), translate frames into connection state, hang up on
 * unmount. No auto-reconnect in v1 — a lost connection shows an explicit
 * reload prompt; the room page is short-lived enough for that to be honest.
 */
export function useRoomSocket(
  roomId: string,
  SocketCtor: typeof WebSocket = WebSocket,
): RoomConnection {
  const [connection, setConnection] = useState<RoomConnection>({
    phase: "connecting",
  });

  useEffect(() => {
    // Reset when the roomId changes (mount included) — the socket IS an
    // external system, so the reset-in-effect pattern is the correct one.
    // oxlint-disable-next-line react(set-state-in-effect)
    setConnection({ phase: "connecting" });

    let isLive = true;

    const roomSocket = connectToRoom(
      roomId,
      {
        onJoined: (welcome) => {
          if (!isLive) return;

          setConnection({
            phase: "joined",
            you: welcome.you,
            peers: welcome.peers,
          });
        },
        onPeerJoined: (peer) => {
          if (!isLive) return;

          setConnection((current) =>
            isJoined(current)
              ? { ...current, peers: [...current.peers, peer] }
              : current,
          );
        },
        onPeerLeft: (peerId) => {
          if (!isLive) return;

          setConnection((current) =>
            isJoined(current)
              ? {
                  ...current,
                  peers: current.peers.filter((peer) => peer.id !== peerId),
                }
              : current,
          );
        },
        onRejected: (code) => {
          if (!isLive) return;

          setConnection({ phase: "ended", reason: code });
        },
        // A close after a server error keeps the error (the code is the
        // story); any other close — mid-handshake or mid-room — is a lost
        // connection.
        onClosed: () => {
          if (!isLive) return;

          setConnection((current) =>
            current.phase === "ended"
              ? current
              : { phase: "ended", reason: "connection-lost" },
          );
        },
      },
      SocketCtor,
    );

    return () => {
      isLive = false;
      roomSocket.close();
    };
  }, [roomId, SocketCtor]);

  return connection;
}
