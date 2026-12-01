import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ProducerView, ServerMessage } from "@amphi/shared/protocol";
import { useSessionUser } from "./auth";
import { accountDisplayName, ensureDisplayName } from "./displayName";
import {
  openRoomSession,
  type MediaClientMessage,
  type MediaRequestMessage,
  type RoomSocket,
} from "./roomSocket";
import {
  applyChatMessage,
  applyClosed,
  applyGaveUp,
  applyPeerDisconnected,
  applyPeerJoined,
  applyPeerLeft,
  applyPeerReconnected,
  applyPeerRenamed,
  applyProducerEvent,
  connectionFromWelcome,
  type ChatLog,
  emptyChatLog,
  type RoomConnection,
} from "./roomState";

/**
 * Owns the room socket for a mounted room page: connect on mount (and on
 * roomId change) under the identity this client carries — the account's
 * server-stamped name when signed in (audit L3), the persistent guest
 * identity otherwise — translate frames into connection state (the pure
 * transitions in roomState.ts), hang up on unmount. The session gate
 * latches once per mount: connection lifetime keys to IDENTITY, never
 * to the session fetch's pending state.
 *
 * ROOM4: a lost connection survives — the openRoomSession retry loop
 * (same identity, resume token, backoff to CLIENT_GIVE_UP_MS) surfaces
 * a reconnecting phase with a countdown, and only give-up or a server
 * verdict ends. `retry()` remounts the session for a manual second
 * chance after give-up.
 */
export type RoomSession = {
  connection: RoomConnection;
  /** Adopts a new display name; a no-op unless joined. */
  rename: (displayName: string) => void;
  /** Sends a chat draft (task 13) — trimmed, checked, and dropped
  * locally if it would be refused on the wire; a no-op unless joined. */
  chat: (text: string) => void;
  /** The room's chat log (task 13): newest `MAX_CHAT_ENTRIES`
   * messages, `isCropped` once anything was dropped. Ephemeral — it
   * lives in this mount's memory and resets with the session. */
  chatLog: ChatLog;
  /** The socket's media plumbing — stable identity, usable once joined. */
  media: {
    request: (message: MediaRequestMessage) => Promise<ServerMessage>;
    send: (message: MediaClientMessage) => void;
  };
  /** Live shares in the room (welcome snapshot + new/closed events), own producers included. */
  producers: ProducerView[];
  /** Present while the retry loop owns the session: whole seconds
   * until it gives up (the banner counts this down). */
  reconnect: { secondsLeft: number } | null;
  /** After give-up: a manual second chance — remounts the session
   * (fresh deadline, same identity). No-op-grade any other time. */
  retry: () => void;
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
  const [chatLog, setChatLog] = useState<ChatLog>(emptyChatLog);
  const socketRef = useRef<RoomSocket | null>(null);

  // The retry loop's clock, surfaced (ROOM4): the deadline arrives
  // with onReconnecting and a 1 s ticker turns it into a countdown;
  // a welcome (or a verdict, or give-up) clears it.
  const [reconnectDeadline, setReconnectDeadline] = useState<number | null>(
    null,
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (reconnectDeadline === null) return;

    const tick = setInterval(() => setNowMs(Date.now()), 1_000);

    return () => clearInterval(tick);
  }, [reconnectDeadline]);

  const reconnect = useMemo(() => {
    if (reconnectDeadline === null) return null;

    return {
      secondsLeft: Math.max(0, Math.ceil((reconnectDeadline - nowMs) / 1_000)),
    };
  }, [reconnectDeadline, nowMs]);

  // Manual retry (ROOM4): bumping the epoch tears down and rebuilds
  // the session effect — a fresh loop with a fresh deadline under the
  // same identity. Identity changes reconnect; intent can too.
  const [retryEpoch, setRetryEpoch] = useState(0);
  const retry = useCallback(() => setRetryEpoch((epoch) => epoch + 1), []);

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
    // The chat log is the session's (task 13): a new room, identity,
    // or manual retry starts it over — but a resume blip does NOT
    // (nothing resets it in onJoined), so the reader keeps their place.
    // oxlint-disable-next-line react(set-state-in-effect)
    setChatLog(emptyChatLog());
    // A fresh session has no outage to count down (roomId change or
    // manual retry — the loop reports a new deadline if one starts).
    // oxlint-disable-next-line react(set-state-in-effect)
    setReconnectDeadline(null);

    let isLive = true;

    // Frame handlers must die with the effect: `live` wraps each
    // in the isLive guard (variadic — renames carry two arguments).
    const live =
      <A extends unknown[]>(apply: (...args: A) => void) =>
      (...args: A): void => {
        if (isLive) apply(...args);
      };

    socketRef.current = openRoomSession(
      roomId,
      joinName,
      {
        onJoined: live((welcome) => {
          setConnection(connectionFromWelcome(welcome));
          // Late-join catch-up: shares that started before this peer
          // arrived, already shape-validated by the parser. On RESUME
          // (ROOM4) this snapshot is also the truth that rebuilds the
          // watcher — own producers included, idempotent by design.
          setProducers(welcome.producers);
          setReconnectDeadline(null);
        }),
        onPeerJoined: live((peer) =>
          setConnection((current) => applyPeerJoined(current, peer)),
        ),
        onPeerLeft: live((peerId) =>
          setConnection((current) => applyPeerLeft(current, peerId)),
        ),
        onPeerDisconnected: live((peerId) =>
          setConnection((current) => applyPeerDisconnected(current, peerId)),
        ),
        onPeerReconnected: live((peerId) =>
          setConnection((current) => applyPeerReconnected(current, peerId)),
        ),
        onPeerRenamed: live((peerId, displayName) =>
          setConnection((current) =>
            applyPeerRenamed(current, peerId, displayName),
          ),
        ),
        onChat: live((message) =>
          setChatLog((current) => applyChatMessage(current, message)),
        ),
        onProducerEvent: live((event) =>
          setProducers((current) => applyProducerEvent(current, event)),
        ),
        // Fatal error frames only — the media codes answer requests
        // and never reach this handler (roomSocket sorts them).
        onRejected: live((code) => {
          setConnection({ phase: "ended", reason: code });
          setReconnectDeadline(null);
        }),
        // The loop's first drop of an outage: freeze the joined view
        // under the reconnecting phase and start the countdown.
        onReconnecting: live((deadline) => {
          setConnection((current) => applyClosed(current));
          setReconnectDeadline(deadline);
        }),
        // The loop gave up (its deadline passed): the one client-made
        // ended state. Manual retry is the way back.
        onClosed: live(() => {
          setConnection((current) => applyGaveUp(current));
          setReconnectDeadline(null);
        }),
      },
      SocketCtor,
    );

    // ROOM4b: the page going away for good (window/tab close) is a
    // deliberate leave: receipt the
    // seat (keepalive beacon) so no grace ghost outlives the window.
    // A bfcache put is NOT a leave — the page may yet return.
    const onPageHide = (event: PageTransitionEvent): void => {
      if (event.persisted) return;

      // leave(), not close(): browsers do not guarantee ws close
      // frames survive page death, so the deliberate-leave signal
      // rides a keepalive beacon instead.
      socketRef.current?.leave();
    };

    window.addEventListener("pagehide", onPageHide);

    return () => {
      window.removeEventListener("pagehide", onPageHide);
      isLive = false;
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [roomId, SocketCtor, joinName, user, hasResolvedSession, retryEpoch]);

  const rename = useCallback((newName: string) => {
    socketRef.current?.rename(newName);
  }, []);

  const chat = useCallback((text: string) => {
    socketRef.current?.chat(text);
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

  return { connection, rename, chat, chatLog, media, producers, reconnect, retry };
}
