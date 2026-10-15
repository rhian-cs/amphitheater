import type {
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

/** Why the connection ended: the server's code, or the network's silence. Media codes can't — they answer requests, they don't kill connections. */
export type EndedReason =
  Exclude<RoomErrorCode, MediaErrorCode> | "connection-lost";

/** The room connection as the UI sees it — one phase at a time. */
export type RoomConnection =
  | { phase: "connecting" }
  | {
      phase: "joined";
      you: PeerId;
      yourName: string;
      /** The server's verdict on this join (audit L3): true = joined
       * without a resolvable token, badge and all. From welcome.you —
       * never the client's own idea. */
      isSelfVisitor: boolean;
      peers: PeerView[];
    }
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
 * The socket closed. A close after a server error keeps the error
 * (the code is the story); any other close — mid-handshake or
 * mid-room — is a lost connection.
 */
export function applyClosed(connection: RoomConnection): RoomConnection {
  return connection.phase === "ended"
    ? connection
    : { phase: "ended", reason: "connection-lost" };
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
