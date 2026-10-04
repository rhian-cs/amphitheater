/**
 * The wire protocol and constants shared by client, server, and desktop.
 * The only package other packages may import (AGENTS.md rule 3).
 * Room membership messages arrived with task 2c; media signaling
 * (share/offer/answer) grows here in tasks 2d/4 — the union is extended
 * per slice, never guessed ahead.
 */

/**
 * Version of the ws room protocol. The server sends it in `welcome`
 * (task 2c); a mismatch gets a clean "upgrade your client" error instead
 * of a mystery failure. Bump on any breaking protocol change.
 */
export const PROTOCOL_VERSION = 1;

/* ------------------------------------------------------------------ *
 * Rooms (task 2a)
 * ------------------------------------------------------------------ */

/** Room ids: prefix-less 16-hex (64 random bits), minted by the server. */
export const ROOM_ID_LENGTH = 16;
export const ROOM_ID_BYTES = 8; // 16 hex chars = 64 random bits
export const ROOM_ID_PATTERN = /^[0-9a-f]{16}$/;

/** True iff `id` is a well-formed room id (lowercase 16-hex). */
export function isRoomId(id: string): boolean {
  return ROOM_ID_PATTERN.test(id);
}

/** Empty-room lifetime. Reaping starts with the ws core (task 2c). */
export const ROOM_TTL_MS = 60 * 60 * 1000;

/** Resource caps (values carried over from the prototype). */
export const MAX_ROOMS = 50;
export const MAX_PEERS_PER_ROOM = 20;

/**
 * Slim, public view of a room — counts only, never names or client ids.
 * Returned by POST /api/rooms (201) and GET /api/rooms/:id.
 */
export type RoomView = {
  id: string;
  createdAt: number;
  ttlMs: number;
  peerCount: number;
};

/* ------------------------------------------------------------------ *
 * ws room protocol (task 2c)
 * ------------------------------------------------------------------ */

/** Server-assigned, opaque per-room peer id. No PII, no cross-room meaning. */
export type PeerId = string;

/** Public shape of a peer on the wire — an id, nothing more (yet). */
export type PeerView = { id: PeerId };

/**
 * Hard cap on a single inbound ws frame. Signaling JSON is tiny and media
 * never crosses ws (that is mediasoup/SRTP), so anything big is garbage or
 * abuse — `ws` closes the socket (1009) before the app ever sees it.
 */
export const MAX_MESSAGE_BYTES = 64 * 1024;

/** Why a ws connection was rejected. Clients map codes to copy, never prose. */
export type RoomErrorCode =
  | "protocol-mismatch"
  | "room-full"
  | "room-not-found"
  | "invalid-message";

/* Client → server -------------------------------------------------- */

/** The one and only v1 client message: the join handshake. */
export interface JoinMessage {
  type: "join";
  /** The client's PROTOCOL_VERSION; a mismatch gets a clean upgrade error. */
  protocolVersion: number;
}

export type ClientMessage = JoinMessage;

/* Server → client -------------------------------------------------- */

export interface WelcomeMessage {
  type: "welcome";
  /** The server's PROTOCOL_VERSION (the client checks its own side of the skew). */
  protocolVersion: number;
  /** This connection's peer id. */
  you: PeerId;
  /** Snapshot of the peers already in the room, excluding `you`. */
  peers: PeerView[];
}

export interface PeerJoinedMessage {
  type: "peer-joined";
  peer: PeerView;
}

export interface PeerLeftMessage {
  type: "peer-left";
  peerId: PeerId;
}

export interface ErrorMessage {
  type: "error";
  code: RoomErrorCode;
}

export type ServerMessage =
  | WelcomeMessage
  | PeerJoinedMessage
  | PeerLeftMessage
  | ErrorMessage;

/**
 * Parses one inbound ws frame as a ClientMessage. Returns null for
 * anything malformed — non-JSON, non-objects, unknown types, or fields
 * of the wrong shape — so callers treat "garbage" and "absent" alike.
 */
export function parseClientMessage(raw: string): ClientMessage | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }

  const candidate = parsed as { type?: unknown; protocolVersion?: unknown };

  if (candidate.type !== "join") return null;

  const { protocolVersion } = candidate;

  if (typeof protocolVersion !== "number" || !Number.isInteger(protocolVersion)) {
    return null;
  }

  return { type: "join", protocolVersion };
}

/** GET /api/health — instance identity used by the desktop handshake. */
export type HealthResponse = {
  ok: true;
  /** Product name of the instance ("amphitheater"). */
  name: string;
  /** Server version (semver-ish string; informational). */
  version: string;
  uptimeSec: number;
};
