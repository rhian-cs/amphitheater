/**
 * The ws room wire protocol: version, message unions, and the two
 * frame parsers. Media signaling (share/offer/answer) grows here in
 * task 4 — the unions are extended per slice, never guessed ahead.
 */
import { isValidDisplayName } from "./names.js";

/**
 * Version of the ws room protocol. The server sends it in `welcome`;
 * a mismatch gets a clean "upgrade your client" error instead of a
 * mystery failure. v2 (task 2d): peers carry display names. v3
 * (task 4a): media signaling — transport/produce/consume pairs, router
 * capabilities, and welcome's late-join producer snapshot. v4 (audit
 * L3): peers carry `isVisitor` (server-stamped — a name is either
 * server-guaranteed or honestly visitor-badged) and welcome's `you` is
 * a full PeerView so the client learns its server-stamped name. v5
 * (task 11): presence
 * and survival — peers carry `connected`, join may carry a
 * `resumeToken`, welcome answers with one, a dropped peer shows as
 * `peer-disconnected` (not left) during the server's grace window,
 * and both ends ping/pong. v6 (task 13): ephemeral text chat — `chat`
 * goes up, `chat-sent` comes back down to everyone in the room,
 * author included. v7 (multi-share): one peer may run several streams
 * at once — a send transport is created FOR a share (`shareId`),
 * capped at MAX_SHARES_PER_PEER, and every producer view carries the
 * share it belongs to, so viewers group tiles per share, not per
 * peer. Bump on any breaking change.
 */
export const PROTOCOL_VERSION = 7;

/** Server-assigned, opaque per-room peer id. No PII, no cross-room meaning. */
export type PeerId = string;

/**
 * Public shape of a peer on the wire: an opaque id, its display name,
 * whether it joined anonymously (audit L3), and whether its socket is
 * attached (task 11). `isVisitor` is STAMPED BY THE SERVER from a
 * verified session token — a client asserting it means nothing — so a
 * badge-less name is provably that account's name and a visitor can
 * never pass as one. `connected: false` appears ONLY during the
 * server's post-drop grace window: the peer's socket died, its roster
 * entry and media live on for SERVER_GRACE_MS awaiting a resume
 * (peer-disconnected said so; peer-reconnected flips it back). A
 * `peer-joined` peer is never false — that frame fires for live
 * sockets only.
 */
export type PeerView = {
  id: PeerId;
  displayName: string;
  isVisitor: boolean;
  connected: boolean;
};

/** One track of a live stream in a room: which sharer, which of
 * their streams, which kind, opaque producer id. */
export type ProducerView = {
  peerId: PeerId;
  /** The stream this track belongs to (v7) — the sharer's send
   * transport's id; a sharer's video and audio of one stream share it. */
  shareId: string;
  producerId: string;
  kind: MediaKind;
  /** The sharer's declared fps target (video shares) — what the
   * capture asked for, not what arrives; absent when unknown. */
  targetFps?: number;
};

/**
 * How many post-join client messages one peer may send per window
 * (task 2d: `rename` made sustained traffic possible, so the limiter
 * became reachable). Generous for humans, decisive against floods.
 *
 * v7 sized it against the stream cap: a sharer spends five frames per
 * start (caps, create, connect, two produces) and two per stop, so
 * "stop five, start five" inside one window is 35 — and a viewer one
 * consume per track, twenty streams being forty. Crossing it is fatal
 * (the server closes the socket), so the budget must clear every
 * legitimate burst with headroom: 100 is ten frames a second sustained,
 * and still a hard bound on floods.
 */
export const RATE_LIMIT_MAX_MESSAGES = 100;
export const RATE_LIMIT_WINDOW_MS = 10_000;

/**
 * v7: how many streams one peer may share at once (maintainer
 * ruling, 2026-11-30). Each is a send transport, an encoder and a
 * picker gesture — five is generous for a person and bounded for the
 * server. A sixth answers `share-limit-reached`.
 */
export const MAX_SHARES_PER_PEER = 5;

/**
 * v7: a share id — client-chosen, opaque, fanned out to every peer
 * and into log lines, so it is bounded and plain (a UUID fits).
 */
const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function isShareId(value: unknown): value is string {
  return typeof value === "string" && SHARE_ID_PATTERN.test(value);
}

/**
 * Task 11 timing contract — one shared truth both ends test against.
 * The grace/give-up asymmetry is deliberate: SERVER_GRACE_MS (75 s)
 * must OUTLIVE CLIENT_GIVE_UP_MS (60 s), so a client still inside its
 * own retry window always reclaims its peer rather than finding it
 * reaped — the server gives up last, on purpose.
 */
/** App-level heartbeat cadence: one `ping` per interval. Tuned
 * (ROOM4b) so a dead link is noticed in seconds, not half a minute —
 * worst-case detection is one interval plus the timeout below. Two
 * tiny frames per 10 s « the limiter's 100/10 s budget. */
export const PING_INTERVAL_MS = 5_000;
/** No `pong` (or any frame) for this long past a ping = the link is
 * dead, TCP's opinion notwithstanding. > PING_INTERVAL_MS so a
 * merely slow pong doesn't kill a live connection. */
export const PONG_TIMEOUT_MS = 8_000;
/** How long the server keeps a dropped peer's roster entry and media
 * alive, awaiting a resume. */
export const SERVER_GRACE_MS = 75_000;
/** How long a disconnected client keeps retrying before showing the
 * "try again later" dead end (with a countdown, plus manual retry). */
export const CLIENT_GIVE_UP_MS = 60_000;

/**
 * Hard cap on a single inbound ws frame. Signaling JSON is tiny and media
 * never crosses ws (that is mediasoup/SRTP), so anything big is garbage or
 * abuse — `ws` closes the socket (1009) before the app ever sees it.
 */
export const MAX_MESSAGE_BYTES = 64 * 1024;

/** ROOM4b — close-code honesty. The close code is the one honest
 * intent signal the wire carries, so this contract rides with the
 * timing constants both ends test against:
 *
 * - 1000/1001 (browsers emit these ONLY for page-chosen closes —
 *   ws.close(), tab close, navigation) = a deliberate leave: the
 *   server tears the seat down at once, no grace ghost row.
 * - everything else — 1006 (transport died, no close frame), 1005
 *   (bare close: node ws clients; browsers always code their closes —
 *   unknown intent conservatively waits), the server watchdog's
 *   terminate, the restart sweep's 4001, and CLIENT_RETRY_CLOSE_CODE
 *   below — = a broken or rotating link: grace, the seat waits for
 *   a resume.
 *
 * CLIENT_RETRY_CLOSE_CODE is the client's own recovery close (its
 * watchdog detected a half-open link and is rotating the socket to
 * retry): a close the server must read as "link trouble", never as
 * a leave. App-code range 4000–4999 — codes browsers never emit. */
export const CLIENT_RETRY_CLOSE_CODE = 4002;

/** The leave receipt's whole cargo (ROOM4b): the beacon body a
 * pagehide keepalive-fetch posts — the seat's current resume token,
 * the only authority a leave needs (128-bit per-join secret). */
export type LeaveReceipt = { resumeToken: string };

/** Parses the leave-receipt body with the join frame's presence
 * rule: absent or malformed is null — a receipt that doesn't parse
 * is a miss (the caller answers 204 and moves on), never a 500. */
export function parseLeaveReceipt(value: unknown): LeaveReceipt | null {
  if (typeof value !== "object" || value === null) return null;

  const { resumeToken } = value as Record<string, unknown>;

  return typeof resumeToken === "string" ? { resumeToken } : null;
}

/** Why a ws connection was rejected or a request failed. Clients map codes to copy, never prose. */
export type RoomErrorCode =
  | "protocol-mismatch"
  | "room-full"
  | "room-not-found"
  | "invalid-message"
  /** Well-formed message that this peer's state forbids (audit L3: an account join cannot rename). */
  | "invalid-state"
  | "rate-limited"
  /** Task 11: the server is shutting down (deploy/restart). Not a
   * client fault and not a dead link — reconnect immediately; the
   * room outlives the process and the token still works. */
  | "server-restarting"
  /** Media request aimed at a transport that is unknown, not yours, or of the wrong direction. */
  | "unknown-transport"
  /** Producer id unknown in your room — including stopped-while-requesting races and own producers (self-consume is not a thing: sharers preview locally). */
  | "unknown-producer"
  /** One send transport per share, one producer per kind per share — stop the current share first. */
  | "already-shared"
  /** v7: this peer already shares MAX_SHARES_PER_PEER streams — stop one first. */
  | "share-limit-reached"
  /** mediasoup rejected the call (bad parameters/capabilities). Generic retry copy. */
  | "media-failed";

/**
 * The REQUEST-SCOPED media codes: they answer one media request and
 * never end the connection. Every other code is fatal by contract (the
 * server follows it with a close), so both ends of the wire need this
 * split — the server to not close, the client to not hang up its UI.
 */
export const MEDIA_ERROR_CODES = [
  "unknown-transport",
  "unknown-producer",
  "already-shared",
  "share-limit-reached",
  "media-failed",
] as const satisfies readonly RoomErrorCode[];

export type MediaErrorCode = (typeof MEDIA_ERROR_CODES)[number];

const MEDIA_ERROR_CODE_SET = new Set<string>(MEDIA_ERROR_CODES);

export function isMediaErrorCode(code: RoomErrorCode): code is MediaErrorCode {
  return MEDIA_ERROR_CODE_SET.has(code);
}

/* Client → server -------------------------------------------------- */

/** The join handshake (v2): protocol version plus the peer's chosen name. */
export interface JoinMessage {
  type: "join";
  /** The client's PROTOCOL_VERSION; a mismatch gets a clean upgrade error. */
  protocolVersion: number;
  /** The display name this peer wears; validated by isValidDisplayName.
   * For account joins the server IGNORES this and stamps the
   * account's wire name (audit L3) — it stands only for visitors and
   * for the rare account whose name fits no wire rule. */
  displayName: string;
  /** Optional opaque resume token from a previous welcome (task 11):
   * present = "my socket behind that peer died — re-attach me to it".
   * Absent, unknown, or past-grace = plain fresh join. Optional, but
   * present-but-not-a-string is malformed. */
  resumeToken?: string;
}

/** A peer adopting a new display name mid-room (task 2d). */
export interface RenameMessage {
  type: "rename";
  displayName: string;
}

/** Client heartbeat (task 11): browsers cannot send ws protocol-level
 * pings, so liveness rides the app message stream. The server answers
 * `pong`; silence past PONG_TIMEOUT_MS means the link is dead even if
 * TCP hasn't noticed. Deliberately counts against the rate limiter
 * like any other frame — one ping per PING_INTERVAL_MS spends a small
 * fraction of the window's budget. */
export interface PingMessage {
  type: "ping";
}

/** Room text chat (task 13). Ephemeral by spec: the server relays and
 * forgets — nothing is stored, and nothing replays to a late joiner
 * or to a peer that sat out the message inside its grace window. */
export interface ChatMessage {
  type: "chat";
  text: string;
}

export type ClientMessage =
  | JoinMessage
  | RenameMessage
  | PingMessage
  | ChatMessage
  | CreateTransportMessage
  | ConnectTransportMessage
  | ProduceMessage
  | StopProduceMessage
  | ConsumeMessage
  | StopConsumeMessage
  | GetRouterCapabilitiesMessage;

/* Room text chat (v6) -----------------------------------------------
 *
 * The same rule on both ends, like a display name: a message is
 * either valid everywhere or refused at the border.
 */

/** Longest chat message, in UTF-16 code units — the unit a
 * textarea's `maxLength` counts, so the client's cap and the server's
 * agree on the dot. */
export const MAX_CHAT_LENGTH = 500;

/**
 * True iff `text` may cross the wire as a chat message: 1–500 units,
 * trimmed (no blank or padded messages — the client trims the draft
 * before sending), and no control characters except "\n" (Shift+Enter).
 * A tab counts as a control character: the client turns tabs into
 * spaces first, so a pasted tab never costs anyone their connection.
 */
export function isValidChatText(text: string): boolean {
  if (text.length < 1 || text.length > MAX_CHAT_LENGTH) {
    return false;
  }

  if (text !== text.trim()) return false;

  return ![...text].some((ch) => (ch < " " && ch !== "\n") || ch === "\u007f");
}

/* Media signaling (v3) --------------------------------------------------
 *
 * Request/reply pairs over the room socket. Replies carry no request
 * id: clients keep at most ONE media request outstanding at a time
 * (ours do — each UI action awaits its reply), so the next frame of
 * the matching type answers the pending request. Error frames for
 * media requests use the four media codes above and never close the
 * connection — races like "producer stopped while consuming" are
 * normal, unlike malformed frames, which still do.
 */

/** "audio" | "video", as captured from a screen share (never a mic). */
export type MediaKind = "audio" | "video";

/** A WebRTC transport per direction: one recv per peer, one send per
 * share (v7). */
export type MediaDirection = "send" | "recv";

/*
 * Media structs below are opaque on this wire: mediasoup(-client)
 * owns their shape and validates them authoritatively at the
 * transport call. The parser only checks presence and object-ness —
 * deep-validating RTP parameters by hand would drift from the
 * authority immediately.
 */
export type DtlsParameters = object;
export type RtpParameters = object;
export type RtpCapabilities = object;
export type IceParameters = object;
export type IceCandidate = object;

/** Asks the server for a transport of one direction: one recv per
 * peer, one send PER SHARE (v7) — the share's producers ride it, and
 * stopping the share retires it. */
export type CreateTransportMessage =
  | { type: "create-transport"; direction: "send"; shareId: string }
  | { type: "create-transport"; direction: "recv" };

/** Completes the server side of the transport's DTLS handshake. */
export interface ConnectTransportMessage {
  type: "connect-transport";
  transportId: string;
  dtlsParameters: DtlsParameters;
}

/** Starts sending one track (screen video, or screen audio). */
export interface ProduceMessage {
  type: "produce";
  transportId: string;
  kind: MediaKind;
  rtpParameters: RtpParameters;
  /** Sharer's frame-rate target for this share (video only) — pure
   * metadata for viewers' stats panels; nothing enforces it. */
  targetFps?: number;
}

/** Stops one of this peer's own producers (share stop / track ended). */
export interface StopProduceMessage {
  type: "stop-produce";
  producerId: string;
}

/** Starts receiving another peer's producer on a recv transport. */
export interface ConsumeMessage {
  type: "consume";
  transportId: string;
  producerId: string;
  rtpCapabilities: RtpCapabilities;
}

/** Stops receiving (viewer closed a tile). */
export interface StopConsumeMessage {
  type: "stop-consume";
  consumerId: string;
}

/** Loads the router's caps into a mediasoup-client Device (once per client, before first consume). */
export interface GetRouterCapabilitiesMessage {
  type: "get-router-capabilities";
}

/* Server → client -------------------------------------------------- */

export interface WelcomeMessage {
  type: "welcome";
  /** The server's PROTOCOL_VERSION (the client checks its own side of the skew). */
  protocolVersion: number;
  /** This connection, as the server sees it (audit L3): id plus the
   * STAMPED name — for account joins that's the account's wire name,
   * whatever the client asked to be called — and the server's verdict
   * on whether this join is a visitor. The client's own idea of its
   * name is never authoritative. */
  you: PeerView;
  /** Snapshot of the peers already in the room, excluding `you`. */
  peers: PeerView[];
  /** Live shares at join time — late-join catch-up (each also arrives live as `new-producer`). */
  producers: ProducerView[];
  /** Opaque resume token (task 11): keep it; after a connection loss,
  send it back as `join.resumeToken` to reclaim this peer. Every
  v5-server join carries one — absent means resuming is unavailable
  and the client should simply join fresh. */
  resumeToken?: string;
}

export interface PeerJoinedMessage {
  type: "peer-joined";
  peer: PeerView;
}

export interface PeerLeftMessage {
  type: "peer-left";
  peerId: PeerId;
}

/** A peer's socket dropped but the peer is NOT gone (task 11): its
 * roster entry and media survive SERVER_GRACE_MS, so the roster keeps
 * it — flagged — instead of dropping it. Followed eventually by
 * either `peer-reconnected` or `peer-left`. */
export interface PeerDisconnectedMessage {
  type: "peer-disconnected";
  peerId: PeerId;
}

/** A peer resumed within the grace window: same peerId, same name,
 * same media. Peers that kept its tiles can keep watching. */
export interface PeerReconnectedMessage {
  type: "peer-reconnected";
  peerId: PeerId;
}

/** A peer (possibly you — the server echoes renames to their author). */
export interface PeerRenamedMessage {
  type: "peer-renamed";
  peerId: PeerId;
  displayName: string;
}

/** A chat message, relayed (task 13). Sent to everyone in the room, the
 * author included — the echo is the author's only ack (there is no
 * optimistic send). `displayName` and `isVisitor` are the registry's
 * at relay time (a snapshot: a later rename never rewrites history),
 * and `sentAt` is the server's epoch ms — one clock orders the room,
 * whatever the clients' clocks say. */
export interface ChatSentMessage {
  type: "chat-sent";
  peerId: PeerId;
  displayName: string;
  isVisitor: boolean;
  text: string;
  sentAt: number;
}

export interface ErrorMessage {
  type: "error";
  code: RoomErrorCode;
}

/** The server's heartbeat answer (task 11). Sent for every `ping`
 * from a joined peer; the client's liveness verdict is "any frame
 * counts", so this mostly matters on an otherwise idle link. */
export interface PongMessage {
  type: "pong";
}

/** The server's half of the transport handshake, ready for a mediasoup-client transport. */
export interface TransportCreatedMessage {
  type: "transport-created";
  direction: MediaDirection;
  transportId: string;
  iceParameters: IceParameters;
  iceCandidates: IceCandidate[];
  dtlsParameters: DtlsParameters;
}

/** Ack for `connect-transport`. */
export interface TransportConnectedMessage {
  type: "transport-connected";
  transportId: string;
}

/** Ack for `produce`; the sharer now knows its own producer id. */
export interface ProducedMessage {
  type: "produced";
  producerId: string;
  kind: MediaKind;
}

/** Live fan-out: a peer in your room started sending a track. */
export interface NewProducerMessage {
  type: "new-producer";
  producerId: string;
  peerId: PeerId;
  /** The stream the track belongs to — viewers group tiles by it (v7). */
  shareId: string;
  kind: MediaKind;
  /** The sharer's declared fps target, when they sent one. */
  targetFps?: number;
}

/** A producer went away (stop-share or sharer left) — free its tiles. */
export interface ProducerClosedMessage {
  type: "producer-closed";
  producerId: string;
}

/** Ack for `consume`, carrying the track's server-side parameters. */
export interface ConsumedMessage {
  type: "consumed";
  consumerId: string;
  producerId: string;
  kind: MediaKind;
  rtpParameters: RtpParameters;
}

/** One of your consumers went away (producer stopped server-side). */
export interface ConsumerClosedMessage {
  type: "consumer-closed";
  consumerId: string;
}

/** Reply to `get-router-capabilities`. */
export interface RouterCapabilitiesMessage {
  type: "router-capabilities";
  rtpCapabilities: RtpCapabilities;
}

export type ServerMessage =
  | WelcomeMessage
  | PeerJoinedMessage
  | PeerLeftMessage
  | PeerDisconnectedMessage
  | PeerReconnectedMessage
  | PeerRenamedMessage
  | ChatSentMessage
  | ErrorMessage
  | PongMessage
  | TransportCreatedMessage
  | TransportConnectedMessage
  | ProducedMessage
  | NewProducerMessage
  | ProducerClosedMessage
  | ConsumedMessage
  | ConsumerClosedMessage
  | RouterCapabilitiesMessage;

/** True iff `value` is a non-null object (media structs are opaque here). */
function isStruct(value: unknown): value is object {
  return typeof value === "object" && value !== null;
}

function isMediaKind(value: unknown): value is MediaKind {
  return value === "audio" || value === "video";
}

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
    case "ping":
      return { type: "ping" };
    case "chat":
      return typeof candidate.text === "string" &&
        isValidChatText(candidate.text)
        ? { type: "chat", text: candidate.text }
        : null;
    case "create-transport":
      return parseCreateTransport(candidate);
    case "connect-transport":
      return typeof candidate.transportId === "string" &&
        isStruct(candidate.dtlsParameters)
        ? {
            type: "connect-transport",
            transportId: candidate.transportId,
            dtlsParameters: candidate.dtlsParameters,
          }
        : null;
    case "produce":
      return typeof candidate.transportId === "string" &&
        isMediaKind(candidate.kind) &&
        isStruct(candidate.rtpParameters) &&
        isOptionalFps(candidate.targetFps)
        ? {
            type: "produce",
            transportId: candidate.transportId,
            kind: candidate.kind,
            rtpParameters: candidate.rtpParameters,
            ...(typeof candidate.targetFps === "number"
              ? { targetFps: candidate.targetFps }
              : {}),
          }
        : null;
    case "stop-produce":
      return typeof candidate.producerId === "string"
        ? { type: "stop-produce", producerId: candidate.producerId }
        : null;
    case "consume":
      return typeof candidate.transportId === "string" &&
        typeof candidate.producerId === "string" &&
        isStruct(candidate.rtpCapabilities)
        ? {
            type: "consume",
            transportId: candidate.transportId,
            producerId: candidate.producerId,
            rtpCapabilities: candidate.rtpCapabilities,
          }
        : null;
    case "stop-consume":
      return typeof candidate.consumerId === "string"
        ? { type: "stop-consume", consumerId: candidate.consumerId }
        : null;
    case "get-router-capabilities":
      return { type: "get-router-capabilities" };
    default:
      return null;
  }
}

function parseJoin(candidate: Record<string, unknown>): JoinMessage | null {
  const { protocolVersion, displayName, resumeToken } = candidate;

  if (
    typeof protocolVersion !== "number" ||
    !Number.isInteger(protocolVersion)
  ) {
    return null;
  }

  if (typeof displayName !== "string" || !isValidDisplayName(displayName)) {
    return null;
  }

  // The resume token is optional, but present-but-not-a-string is
  // malformed (undefined slips through JSON.parse as absent — the
  // honest cases).
  if (resumeToken !== undefined && typeof resumeToken !== "string") {
    return null;
  }

  return {
    type: "join",
    protocolVersion,
    displayName,
    ...(resumeToken !== undefined ? { resumeToken } : {}),
  };
}

/**
 * v7: a send transport is created for ONE share (`shareId` present);
 * a recv transport never carries one. Either rule broken is a
 * malformed frame — the id is what the server keys its per-share rules
 * on, so a missing one must not arrive as a silently shareless send.
 */
function parseCreateTransport(
  candidate: Record<string, unknown>,
): CreateTransportMessage | null {
  const { direction, shareId } = candidate;

  if (direction === "recv") {
    return shareId === undefined
      ? { type: "create-transport", direction }
      : null;
  }

  if (direction === "send") {
    return isShareId(shareId)
      ? { type: "create-transport", direction, shareId }
      : null;
  }

  return null;
}

/** Every valid RoomErrorCode — proves the parser's set is exhaustive. */
const ROOM_ERROR_CODES = [
  "protocol-mismatch",
  "room-full",
  "room-not-found",
  "invalid-message",
  "invalid-state",
  "rate-limited",
  // ROOM3's shutdown sweep code — reconnect-class for the client
  // (ROOM4): a head start, not a verdict.
  "server-restarting",
  "unknown-transport",
  "unknown-producer",
  "already-shared",
  "share-limit-reached",
  "media-failed",
] as const satisfies readonly RoomErrorCode[];

const ROOM_ERROR_CODE_SET = new Set<string>(ROOM_ERROR_CODES);

function isPeerView(value: unknown): value is PeerView {
  if (typeof value !== "object" || value === null) return false;

  const { id, displayName, isVisitor, connected } = value as {
    id?: unknown;
    displayName?: unknown;
    isVisitor?: unknown;
    connected?: unknown;
  };

  return (
    typeof id === "string" &&
    typeof displayName === "string" &&
    typeof isVisitor === "boolean" &&
    typeof connected === "boolean" &&
    isValidDisplayName(displayName)
  );
}

function isProducerView(value: unknown): value is ProducerView {
  if (typeof value !== "object" || value === null) return false;

  const { peerId, shareId, producerId, kind, targetFps } = value as {
    peerId?: unknown;
    shareId?: unknown;
    producerId?: unknown;
    kind?: unknown;
    targetFps?: unknown;
  };

  return (
    typeof peerId === "string" &&
    isShareId(shareId) &&
    typeof producerId === "string" &&
    isMediaKind(kind) &&
    isOptionalFps(targetFps)
  );
}

/** Optional fps declaration on producer frames: absent, or a positive finite number. */
function isOptionalFps(value: unknown): boolean {
  return (
    value === undefined ||
    (typeof value === "number" && Number.isFinite(value) && value > 0)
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
    case "peer-disconnected":
      return typeof candidate.peerId === "string"
        ? { type: "peer-disconnected", peerId: candidate.peerId }
        : null;
    case "peer-reconnected":
      return typeof candidate.peerId === "string"
        ? { type: "peer-reconnected", peerId: candidate.peerId }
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
    case "chat-sent":
      return typeof candidate.peerId === "string" &&
        typeof candidate.displayName === "string" &&
        isValidDisplayName(candidate.displayName) &&
        typeof candidate.isVisitor === "boolean" &&
        typeof candidate.text === "string" &&
        isValidChatText(candidate.text) &&
        typeof candidate.sentAt === "number" &&
        Number.isFinite(candidate.sentAt)
        ? {
            type: "chat-sent",
            peerId: candidate.peerId,
            displayName: candidate.displayName,
            isVisitor: candidate.isVisitor,
            text: candidate.text,
            sentAt: candidate.sentAt,
          }
        : null;
    case "error":
      return typeof candidate.code === "string" &&
        ROOM_ERROR_CODE_SET.has(candidate.code)
        ? { type: "error", code: candidate.code as RoomErrorCode }
        : null;
    case "pong":
      return { type: "pong" };
    case "transport-created":
      return (candidate.direction === "send" ||
        candidate.direction === "recv") &&
        typeof candidate.transportId === "string" &&
        isStruct(candidate.iceParameters) &&
        Array.isArray(candidate.iceCandidates) &&
        candidate.iceCandidates.every(isStruct) &&
        isStruct(candidate.dtlsParameters)
        ? {
            type: "transport-created",
            direction: candidate.direction,
            transportId: candidate.transportId,
            iceParameters: candidate.iceParameters,
            iceCandidates: candidate.iceCandidates,
            dtlsParameters: candidate.dtlsParameters,
          }
        : null;
    case "transport-connected":
      return typeof candidate.transportId === "string"
        ? { type: "transport-connected", transportId: candidate.transportId }
        : null;
    case "produced":
      return typeof candidate.producerId === "string" &&
        isMediaKind(candidate.kind)
        ? {
            type: "produced",
            producerId: candidate.producerId,
            kind: candidate.kind,
          }
        : null;
    case "new-producer":
      return typeof candidate.producerId === "string" &&
        typeof candidate.peerId === "string" &&
        isShareId(candidate.shareId) &&
        isMediaKind(candidate.kind) &&
        isOptionalFps(candidate.targetFps)
        ? {
            type: "new-producer",
            producerId: candidate.producerId,
            peerId: candidate.peerId,
            shareId: candidate.shareId,
            kind: candidate.kind,
            ...(typeof candidate.targetFps === "number"
              ? { targetFps: candidate.targetFps }
              : {}),
          }
        : null;
    case "producer-closed":
      return typeof candidate.producerId === "string"
        ? { type: "producer-closed", producerId: candidate.producerId }
        : null;
    case "consumed":
      return typeof candidate.consumerId === "string" &&
        typeof candidate.producerId === "string" &&
        isMediaKind(candidate.kind) &&
        isStruct(candidate.rtpParameters)
        ? {
            type: "consumed",
            consumerId: candidate.consumerId,
            producerId: candidate.producerId,
            kind: candidate.kind,
            rtpParameters: candidate.rtpParameters,
          }
        : null;
    case "consumer-closed":
      return typeof candidate.consumerId === "string"
        ? { type: "consumer-closed", consumerId: candidate.consumerId }
        : null;
    case "router-capabilities":
      return isStruct(candidate.rtpCapabilities)
        ? {
            type: "router-capabilities",
            rtpCapabilities: candidate.rtpCapabilities,
          }
        : null;
    default:
      return null;
  }
}

function parseWelcome(
  candidate: Record<string, unknown>,
): WelcomeMessage | null {
  const { protocolVersion, you, peers, producers, resumeToken } = candidate;

  if (
    typeof protocolVersion !== "number" ||
    !Number.isInteger(protocolVersion)
  ) {
    return null;
  }

  if (!isPeerView(you)) return null;

  if (!Array.isArray(peers) || !peers.every(isPeerView)) return null;

  if (!Array.isArray(producers) || !producers.every(isProducerView)) {
    return null;
  }

  // Optional on the wire (task 11): absent = resuming unavailable,
  // present-but-not-a-string = malformed frame.
  if (resumeToken !== undefined && typeof resumeToken !== "string") {
    return null;
  }

  return {
    type: "welcome",
    protocolVersion,
    you,
    peers,
    producers,
    ...(resumeToken !== undefined ? { resumeToken } : {}),
  };
}
