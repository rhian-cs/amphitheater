import { useCallback, useEffect, useRef, useState } from "react";
import type { PeerId, PeerView, RoomErrorCode } from "@amphi/shared/protocol";
import { ensureDisplayName } from "./displayName";
import { connectToRoom, type RoomSocket } from "./roomSocket";

/** Why the connection ended: the server's code, or the network's silence. */
export type EndedReason = RoomErrorCode | "connection-lost";

/** The room connection as the UI sees it — one phase at a time. */
export type RoomConnection =
  | { phase: "connecting" }
  | { phase: "joined"; you: PeerId; yourName: string; peers: PeerView[] }
  | { phase: "ended"; reason: EndedReason };

function isJoined(
  connection: RoomConnection,
): connection is Extract<RoomConnection, { phase: "joined" }> {
  return connection.phase === "joined";
}

export type RoomSession = {
  connection: RoomConnection;
  /** Adopts a new display name; a no-op unless joined. */
  rename: (displayName: string) => void;
};

/**
 * Owns the room socket for a mounted room page: connect on mount (and on
 * roomId change) under this browser's persistent guest identity, translate
 * frames into connection state, hang up on unmount. No auto-reconnect in
 * v1 — a lost connection shows an explicit reload prompt; the room page
 * is short-lived enough for that to be honest.
 */
export function useRoomSocket(
  roomId: string,
  SocketCtor: typeof WebSocket = WebSocket,
): RoomSession {
  // Lazy init: the stored identity is read once per mount, not per render.
  const [displayName] = useState(() => ensureDisplayName());
  const [connection, setConnection] = useState<RoomConnection>({
    phase: "connecting",
  });
  const socketRef = useRef<RoomSocket | null>(null);

  useEffect(() => {
    // Reset when the roomId changes (mount included) — the socket IS an
    // external system, so the reset-in-effect pattern is the correct one.
    // oxlint-disable-next-line react(set-state-in-effect)
    setConnection({ phase: "connecting" });

    let isLive = true;

    socketRef.current = connectToRoom(
      roomId,
      displayName,
      {
        onJoined: (welcome, joinedAs) => {
          if (!isLive) return;

          setConnection({
            phase: "joined",
            you: welcome.you,
            yourName: joinedAs,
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
        // The renamer gets the echo too (server is the source of truth),
        // so your own name updates the same way everyone else's does.
        onPeerRenamed: (peerId, newDisplayName) => {
          if (!isLive) return;

          setConnection((current) => {
            if (!isJoined(current)) return current;

            if (peerId === current.you) {
              return { ...current, yourName: newDisplayName };
            }

            return {
              ...current,
              peers: current.peers.map((peer) =>
                peer.id === peerId ? { ...peer, displayName: newDisplayName } : peer,
              ),
            };
          });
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
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [roomId, SocketCtor, displayName]);

  const rename = useCallback((newName: string) => {
    socketRef.current?.rename(newName);
  }, []);

  return { connection, rename };
}
