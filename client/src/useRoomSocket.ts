import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  MediaErrorCode,
  PeerId,
  PeerView,
  ProducerView,
  RoomErrorCode,
  ServerMessage,
} from "@amphi/shared/protocol";
import { useSessionUser } from "./auth";
import { accountDisplayName, ensureDisplayName } from "./displayName";
import {
  connectToRoom,
  type MediaClientMessage,
  type MediaRequestMessage,
  type RoomSocket,
} from "./roomSocket";

/** Why the connection ended: the server's code, or the network's silence. Media codes can't — they answer requests, they don't kill connections. */
export type EndedReason =
  Exclude<RoomErrorCode, MediaErrorCode> | "connection-lost";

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
  /** The socket's media plumbing — stable identity, usable once joined. */
  media: {
    request: (message: MediaRequestMessage) => Promise<ServerMessage>;
    send: (message: MediaClientMessage) => void;
  };
  /** Live shares in the room (welcome snapshot + new/closed events), own producers included. */
  producers: ProducerView[];
};

/**
 * Owns the room socket for a mounted room page: connect on mount (and on
 * roomId change) under the identity this client carries — the account's
 * name when signed in (the username IS the display name for accounts),
 * the persistent guest identity otherwise — translate frames into
 * connection state, hang up on unmount. No auto-reconnect in v1 — a
 * lost connection shows an explicit reload prompt; the room page
 * is short-lived enough for that to be honest.
 */
export function useRoomSocket(
  roomId: string,
  SocketCtor: typeof WebSocket = WebSocket,
): RoomSession {
  // The join name must be known before the first frame: an account
  // joining under the guest identity is a stale-name bug, so the
  // socket waits out the session lookup.
  const { isPending, user } = useSessionUser();

  // Lazy init: the stored identity is read once per mount, not per render.
  const [guestName] = useState(() => ensureDisplayName());
  const accountName = user
    ? accountDisplayName(user.name, user.username)
    : null;
  const joinName = accountName ?? guestName;

  const [connection, setConnection] = useState<RoomConnection>({
    phase: "connecting",
  });
  const [producers, setProducers] = useState<ProducerView[]>([]);
  const socketRef = useRef<RoomSocket | null>(null);

  useEffect(() => {
    // Pending session = no name to join under yet (an account's name
    // arrives with the session). Stay on "connecting" until it lands.
    if (isPending) return;

    // Reset when the roomId changes (mount included) — the socket IS an
    // external system, so the reset-in-effect pattern is the correct one.
    // oxlint-disable-next-line react(set-state-in-effect)
    setConnection({ phase: "connecting" });
    // oxlint-disable-next-line react(set-state-in-effect)
    setProducers([]);

    let isLive = true;

    socketRef.current = connectToRoom(
      roomId,
      joinName,
      {
        onJoined: (welcome, joinedAs) => {
          if (!isLive) return;

          setConnection({
            phase: "joined",
            you: welcome.you,
            yourName: joinedAs,
            peers: welcome.peers,
          });
          // Late-join catch-up: shares that started before this peer
          // arrived, already shape-validated by the parser.
          setProducers(welcome.producers);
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
                peer.id === peerId
                  ? { ...peer, displayName: newDisplayName }
                  : peer,
              ),
            };
          });
        },
        onProducerEvent: (event) => {
          if (!isLive) return;

          if (event.type === "new") {
            setProducers((current) =>
              // Idempotent by producer id: the welcome snapshot and a
              // live event can name the same share.
              current.some(
                (existing) => existing.producerId === event.producer.producerId,
              )
                ? current
                : [...current, event.producer],
            );

            return;
          }

          if (event.type === "closed") {
            setProducers((current) =>
              current.filter(
                (existing) => existing.producerId !== event.producerId,
              ),
            );

            return;
          }

          // consumer-closed is redundant for tile state — the server
          // always sends producer-closed alongside it in the same
          // teardown announcement, and tiles key off producers.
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
  }, [roomId, SocketCtor, joinName, isPending]);

  const rename = useCallback((newName: string) => {
    socketRef.current?.rename(newName);
  }, []);

  // Reads through socketRef at call time, so these stay stable while
  // the socket underneath churns (mount/roomId change).
  const mediaRequest = useCallback(
    (message: MediaRequestMessage) =>
      socketRef.current?.mediaRequest(message) ??
      Promise.reject("connection-lost"),
    [],
  );
  const mediaSend = useCallback(
    (message: MediaClientMessage) => socketRef.current?.mediaSend(message),
    [],
  );
  const media = useMemo(
    () => ({ request: mediaRequest, send: mediaSend }),
    [mediaRequest, mediaSend],
  );

  return { connection, rename, media, producers };
}
