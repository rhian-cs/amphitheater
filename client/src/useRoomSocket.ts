import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ProducerView,
  ServerMessage,
} from "@amphi/shared/protocol";
import { useSessionUser } from "./auth";
import { currentInstanceOrigin, readAuthToken } from "./instance";
import { accountDisplayName, ensureDisplayName } from "./displayName";
import {
  connectToRoom,
  type MediaClientMessage,
  type MediaRequestMessage,
  type RoomSocket,
} from "./roomSocket";
import {
  applyClosed,
  applyPeerJoined,
  applyPeerLeft,
  applyPeerRenamed,
  applyProducerEvent,
  connectionFromWelcome,
  type RoomConnection,
} from "./roomState";

/**
 * Owns the room socket for a mounted room page: connect on mount (and on
 * roomId change) under the identity this client carries — the account's
 * server-stamped name when signed in (audit L3), the persistent guest
 * identity otherwise — translate frames into connection state (the pure
 * transitions in roomState.ts), hang up on unmount. The session gate
 * latches once per mount: connection lifetime keys to IDENTITY, never
 * to the session fetch's pending state. No auto-reconnect in v1 — a
 * lost connection shows an explicit reload prompt; the room page is
 * short-lived enough for that to be honest.
 */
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

export function useRoomSocket(
  roomId: string,
  SocketCtor: typeof WebSocket = WebSocket,
): RoomSession {
  // The join name must be known before the first frame: an account
  // joining under the guest identity is a stale-name bug, so the socket
  // waits out the session lookup — ONCE per mount. A resolved session
  // never un-resolves: better-auth flips isPending true again mid-flight
  // on every refetch when the data is null (all visitors — tab refocus,
  // online/broadcast triggers), and those flips are fetch state, not
  // identity. The latch keeps them away from the socket; only an
  // identity change (user/joinName in the effect deps) reconnects.
  const { isPending, user } = useSessionUser();
  const [hasResolvedSession, setHasResolvedSession] = useState(
    () => !isPending,
  );

  if (!isPending && !hasResolvedSession) {
    // Adjust-state-during-render (React's sanctioned pattern): the
    // latch transitions false → true exactly once per mount.
    setHasResolvedSession(true);
  }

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
    // Unresolved session = no name to join under yet (an account's
    // name arrives with the session). Stay on "connecting" until it
    // lands; after the first resolve this gate never closes again.
    if (!hasResolvedSession) return;

    // Reset when the roomId changes (mount included) — the socket IS an
    // external system, so the reset-in-effect pattern is the correct one.
    // oxlint-disable-next-line react(set-state-in-effect)
    setConnection({ phase: "connecting" });
    // oxlint-disable-next-line react(set-state-in-effect)
    setProducers([]);

    let isLive = true;

    // The token read is async (the shell's vault lives behind the
    // bridge) — resolve it before opening the socket so the FIRST
    // join frame carries it. A visitor (or a browser account, whose
    // token reads "") has no token to offer — `|| null` keeps the
    // join frame clean of an empty string.
    void (async () => {
      const token = user
        ? (await readAuthToken(currentInstanceOrigin())) || null
        : null;

      if (!isLive) return;

      // Frame handlers must die with the effect: `live` wraps each
      // in the isLive guard (variadic — renames carry two arguments).
      const live = <A extends unknown[]>(apply: (...args: A) => void) =>
        (...args: A): void => {
          if (isLive) apply(...args);
        };

      socketRef.current = connectToRoom(
        roomId,
        joinName,
        token,
        {
          onJoined: live((welcome) => {
            setConnection(connectionFromWelcome(welcome));
            // Late-join catch-up: shares that started before this peer
            // arrived, already shape-validated by the parser.
            setProducers(welcome.producers);
          }),
          onPeerJoined: live((peer) =>
            setConnection((current) => applyPeerJoined(current, peer)),
          ),
          onPeerLeft: live((peerId) =>
            setConnection((current) => applyPeerLeft(current, peerId)),
          ),
          onPeerRenamed: live((peerId, displayName) =>
            setConnection((current) =>
              applyPeerRenamed(current, peerId, displayName),
            ),
          ),
          onProducerEvent: live((event) =>
            setProducers((current) => applyProducerEvent(current, event)),
          ),
          // Fatal error frames only — the media codes answer requests
          // and never reach this handler (roomSocket sorts them).
          onRejected: live((code) =>
            setConnection({ phase: "ended", reason: code }),
          ),
          onClosed: live(() =>
            setConnection((current) => applyClosed(current)),
          ),
        },
        SocketCtor,
      );
    })();

    return () => {
      isLive = false;
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [roomId, SocketCtor, joinName, user, hasResolvedSession]);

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
