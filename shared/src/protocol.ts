/**
 * The ws room wire protocol: version, message unions, and the two
 * frame parsers. Media signaling (share/offer/answer) grows here in
 * task 4 — the unions are extended per slice, never guessed ahead.
 */
import { isValidDisplayName } from "./names.js";

/**
 * Version of the ws room protocol. The server sends it in `welcome`;
 * a mismatch gets a clean "upgrade your client" error instead of a
 * mystery failure. v2 (task 2d): peers carry display names — join sends
 * one, `rename`/`peer-renamed` maintain it. Bump on any breaking change.
 */
export const PROTOCOL_VERSION = 2;

/** Server-assigned, opaque per-room peer id. No PII, no cross-room meaning. */
export type PeerId = string;

/** Public shape of a peer on the wire: an opaque id plus its display name. */
export type PeerView = { id: PeerId; displayName: string };

/**
 * How many post-join client messages one peer may send per window
 * (task 2d: `rename` made sustained traffic possible, so the limiter
 * became reachable). Generous for humans, decisive against floods.
 */
export const RATE_LIMIT_MAX_MESSAGES = 20;
export const RATE_LIMIT_WINDOW_MS = 10_000;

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
  | "invalid-message"
  | "rate-limited";

/* Client → server -------------------------------------------------- */

/** The join handshake (v2): protocol version plus the peer's chosen name. */
export interface JoinMessage {
  type: "join";
  /** The client's PROTOCOL_VERSION; a mismatch gets a clean upgrade error. */
  protocolVersion: number;
  /** The display name this peer wears; validated by isValidDisplayName. */
  displayName: string;
}

/** A peer adopting a new display name mid-room (task 2d). */
export interface RenameMessage {
  type: "rename";
  displayName: string;
}

export type ClientMessage = JoinMessage | RenameMessage;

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

/** A peer (possibly you — the server echoes renames to their author). */
export interface PeerRenamedMessage {
  type: "peer-renamed";
  peerId: PeerId;
  displayName: string;
}

export interface ErrorMessage {
  type: "error";
  code: RoomErrorCode;
}

export type ServerMessage =
  | WelcomeMessage
  | PeerJoinedMessage
  | PeerLeftMessage
  | PeerRenamedMessage
  | ErrorMessage;

/**
 * Parses one inbound ws frame as a ClientMessage. Returns null for
 * anything malformed — non-JSON, non-objects, unknown types, or fields
 * of the wrong shape (names included) — so callers treat "garbage" and
 * "absent" alike.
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

  const candidate = parsed as Record<string, unknown>;

  switch (candidate.type) {
    case "join":
      return parseJoin(candidate);
    case "rename":
      return typeof candidate.displayName === "string" &&
        isValidDisplayName(candidate.displayName)
        ? { type: "rename", displayName: candidate.displayName }
        : null;
    default:
      return null;
  }
}

function parseJoin(candidate: Record<string, unknown>): JoinMessage | null {
  const { protocolVersion, displayName } = candidate;

  if (typeof protocolVersion !== "number" || !Number.isInteger(protocolVersion)) {
    return null;
  }

  if (typeof displayName !== "string" || !isValidDisplayName(displayName)) {
    return null;
  }

  return { type: "join", protocolVersion, displayName };
}

/** Every valid RoomErrorCode — proves the parser's set is exhaustive. */
const ROOM_ERROR_CODES = [
  "protocol-mismatch",
  "room-full",
  "room-not-found",
  "invalid-message",
  "rate-limited",
] as const satisfies readonly RoomErrorCode[];

const ROOM_ERROR_CODE_SET = new Set<string>(ROOM_ERROR_CODES);

function isPeerView(value: unknown): value is PeerView {
  if (typeof value !== "object" || value === null) return false;

  const { id, displayName } = value as { id?: unknown; displayName?: unknown };

  return (
    typeof id === "string" &&
    typeof displayName === "string" &&
    isValidDisplayName(displayName)
  );
}

/**
 * Parses one server frame as a ServerMessage, or null for anything
 * malformed. Unknown-but-well-formed future message types also parse to
 * null — clients ignore what they do not recognize instead of crashing.
 */
export function parseServerMessage(raw: string): ServerMessage | null {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) return null;

  const candidate = parsed as Record<string, unknown>;

  switch (candidate.type) {
    case "welcome":
      return parseWelcome(candidate);
    case "peer-joined":
      return isPeerView(candidate.peer)
        ? { type: "peer-joined", peer: candidate.peer }
        : null;
    case "peer-left":
      return typeof candidate.peerId === "string"
        ? { type: "peer-left", peerId: candidate.peerId }
        : null;
    case "peer-renamed":
      return typeof candidate.peerId === "string" &&
        typeof candidate.displayName === "string" &&
        isValidDisplayName(candidate.displayName)
        ? {
            type: "peer-renamed",
            peerId: candidate.peerId,
            displayName: candidate.displayName,
          }
        : null;
    case "error":
      return typeof candidate.code === "string" &&
        ROOM_ERROR_CODE_SET.has(candidate.code)
        ? { type: "error", code: candidate.code as RoomErrorCode }
        : null;
    default:
      return null;
  }
}

function parseWelcome(candidate: Record<string, unknown>): WelcomeMessage | null {
  const { protocolVersion, you, peers } = candidate;

  if (typeof protocolVersion !== "number" || !Number.isInteger(protocolVersion)) {
    return null;
  }

  if (typeof you !== "string") return null;

  if (!Array.isArray(peers) || !peers.every(isPeerView)) return null;

  return { type: "welcome", protocolVersion, you, peers };
}
