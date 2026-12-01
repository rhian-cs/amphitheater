import type {
  ChatSentMessage,
  MediaErrorCode,
  PeerId,
  PeerView,
  ProducerView,
  RoomErrorCode,
  WelcomeMessage,
} from "@amphi/shared/protocol";
import type { ProducerEvent } from "./roomSocket";

/**
 * The room protocol as state, split out of useRoomSocket (SEC6
 * cleanup): every frame → state translation is a PURE function here,
 * so the edge cases (events before join, close after error, duplicate
 * producer announcements) are unit-testable without a component —
 * the hook stays about identity, the socket lifecycle, and a stable
 * imperative surface.
 */

/** Why the connection ended: the server's code, the network's silence,
 * or the reconnect loop running out of road (ROOM4). Media codes can't —
 * they answer requests, they don't kill connections. */
export type EndedReason =
  | Exclude<RoomErrorCode, MediaErrorCode>
  | "connection-lost"
  | "reconnect-timeout";

/** The joined view of the room, shared by `joined` and (frozen)
 * `reconnecting` — so a drop freezes the UI beneath the banner instead
 * of blanking it, and the watcher keeps its peer id through a blip
 * (server-side consumers survive grace; ROOM3). */
export type JoinedView = {
  you: PeerId;
  yourName: string;
  /** The server's verdict on this join (audit L3): true = joined
   * without a resolvable token, badge and all. From welcome.you —
   * never the client's own idea. */
  isSelfVisitor: boolean;
  peers: PeerView[];
};

/** The room connection as the UI sees it — one phase at a time. */
export type RoomConnection =
  | { phase: "connecting" }
  | { phase: "joined" } & JoinedView
  | { phase: "reconnecting"; joined: JoinedView | null }
  | { phase: "ended"; reason: EndedReason };

export function isJoined(
  connection: RoomConnection,
): connection is Extract<RoomConnection, { phase: "joined" }> {
  return connection.phase === "joined";
}

/* ---- connection transitions: state in, state out ------------------- */

/**
 * `welcome` → the joined state. Everything self-descriptive comes from
 * the SERVER's view of this peer (audit L3): stamped name and visitor
 * verdict alike — the client's own idea of its name is never used.
 */
export function connectionFromWelcome(
  welcome: WelcomeMessage,
): Extract<RoomConnection, { phase: "joined" }> {
  return {
    phase: "joined",
    you: welcome.you.id,
    yourName: welcome.you.displayName,
    isSelfVisitor: welcome.you.isVisitor,
    peers: welcome.peers,
  };
}

/** A peer arrived; inert until the join completes (frame-order honesty). */
export function applyPeerJoined(
  connection: RoomConnection,
  peer: PeerView,
): RoomConnection {
  return isJoined(connection)
    ? { ...connection, peers: [...connection.peers, peer] }
    : connection;
}

/** A peer left; unknown ids (races with the join) filter to nothing. */
export function applyPeerLeft(
  connection: RoomConnection,
  peerId: PeerId,
): RoomConnection {
  return isJoined(connection)
    ? {
        ...connection,
        peers: connection.peers.filter((peer) => peer.id !== peerId),
      }
    : connection;
}

/**
 * A peer (possibly you — the renamer gets the echo too) adopted a new
 * name. The server is the source of truth, so your own name updates
 * the same way everyone else's does.
 */
export function applyPeerRenamed(
  connection: RoomConnection,
  peerId: PeerId,
  displayName: string,
): RoomConnection {
  if (!isJoined(connection)) return connection;

  if (peerId === connection.you) {
    return { ...connection, yourName: displayName };
  }

  return {
    ...connection,
    peers: connection.peers.map((peer) =>
      peer.id === peerId ? { ...peer, displayName } : peer,
    ),
  };
}

/**
 * A peer's socket dropped: the seat stays (server grace, ROOM3), the
 * row just says so. Frames only arrive while joined — the frozen
 * reconnecting roster is rebuilt by the next welcome, not patched.
 */
export function applyPeerDisconnected(
  connection: RoomConnection,
  peerId: PeerId,
): RoomConnection {
  return isJoined(connection)
    ? {
        ...connection,
        peers: connection.peers.map((peer) =>
          peer.id === peerId ? { ...peer, connected: false } : peer,
        ),
      }
    : connection;
}

/** A grace-window peer came back on a new socket — icon off, row stays. */
export function applyPeerReconnected(
  connection: RoomConnection,
  peerId: PeerId,
): RoomConnection {
  return isJoined(connection)
    ? {
        ...connection,
        peers: connection.peers.map((peer) =>
          peer.id === peerId ? { ...peer, connected: true } : peer,
        ),
      }
    : connection;
}

/**
 * The socket closed. ROOM4: a close is no longer an obituary — the
 * joined view FREEZES under a reconnecting phase (the retry loop in
 * roomSocket.ts owns the clock and the attempts); only user ends and
 * server verdicts end, and the loop's give-up lands via applyGaveUp.
 */
export function applyClosed(connection: RoomConnection): RoomConnection {
  switch (connection.phase) {
    case "joined":
      return {
        phase: "reconnecting",
        joined: {
          you: connection.you,
          yourName: connection.yourName,
          isSelfVisitor: connection.isSelfVisitor,
          peers: connection.peers,
        },
      };
    case "connecting":
      return { phase: "reconnecting", joined: null };
    default:
      // Already reconnecting (a superseded attempt's late close) or
      // ended (a close after a verdict keeps the verdict).
      return connection;
  }
}

/** The retry loop ran out of road: this is the one ended state the
 * client itself manufactures (the banner's countdown hit zero). */
export function applyGaveUp(connection: RoomConnection): RoomConnection {
  return connection.phase === "ended"
    ? connection
    : { phase: "ended", reason: "reconnect-timeout" };
}

/** This peer's id while it holds a seat — through a blip too, so the
 * watcher (and its consumers) survive grace instead of blinking out
 * at the first dropped socket. Undefined before the first join and
 * after the session truly ends. */
export function currentYou(connection: RoomConnection): PeerId | undefined {
  if (connection.phase === "joined") return connection.you;
  if (connection.phase === "reconnecting") return connection.joined?.you;

  return undefined;
}

/* ---- producers transitions ------------------------------------------ */

/**
 * One producer event folded into the live-shares list. New arrivals
 * are idempotent by producer id — the welcome snapshot and a live
 * event can name the same share — and `consumer-closed` is inert for
 * tile state: the server always sends `producer-closed` alongside it
 * in the same teardown announcement, and tiles key off producers.
 */
export function applyProducerEvent(
  producers: ProducerView[],
  event: ProducerEvent,
): ProducerView[] {
  if (event.type === "new") {
    return producers.some(
      (existing) => existing.producerId === event.producer.producerId,
    )
      ? producers
      : [...producers, event.producer];
  }

  if (event.type === "closed") {
    return producers.filter(
      (existing) => existing.producerId !== event.producerId,
    );
  }

  return producers;
}

/* ---- chat log (task 13) -------------------------------------------- */

/**
 * The newest messages the client keeps — 10,000. Ephemeral by spec:
 * nothing persists, a reload starts empty; the cap only bounds
 * memory and render. Past it the OLDEST go, and the log says so.
 */
export const MAX_CHAT_ENTRIES = 10_000;

/** One relayed message plus its list key — the key is monotonic and
 * survives the cap, which array indices would not. */
export type ChatEntry = ChatSentMessage & { key: number };

export type ChatLog = {
  entries: ChatEntry[];
  /** Latched the first time anything is dropped; only a reset (a new
   * session) clears it. Drives the "older messages are gone" line. */
  isCropped: boolean;
};

export function emptyChatLog(): ChatLog {
  return { entries: [], isCropped: false };
}

/**
 * Folds one `chat-sent` into the log: appended with `key = last.key
 * + 1`, and past `maxEntries` the oldest entry goes and `isCropped`
 * latches. Pure — the input is never touched — so React's state
 * updates stay honest under StrictMode's double-invocation. The cap
 * is a parameter so tests crop with small numbers; production rides
 * the default.
 */
export function applyChatMessage(
  log: ChatLog,
  message: ChatSentMessage,
  maxEntries: number = MAX_CHAT_ENTRIES,
): ChatLog {
  const last = log.entries.at(-1);
  const entries = [...log.entries, { ...message, key: (last?.key ?? -1) + 1 }];

  if (entries.length <= maxEntries) {
    return { entries, isCropped: log.isCropped };
  }

  return { entries: entries.slice(entries.length - maxEntries), isCropped: true };
}
