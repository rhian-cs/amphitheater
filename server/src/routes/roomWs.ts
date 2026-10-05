import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import {
  parseClientMessage,
  PROTOCOL_VERSION,
  RATE_LIMIT_MAX_MESSAGES,
  RATE_LIMIT_WINDOW_MS,
  type RoomErrorCode,
} from "@amphi/shared/protocol";
import type { WebSocket } from "ws";
import {
  announceTeardown,
  handleMediaMessage,
  isMediaClientMessage,
} from "../mediaSignaling/index.js";
import type { Media } from "../media/index.js";
import { DESKTOP_ALLOWED_ORIGINS, DEV_ALLOWED_ORIGINS } from "../origins.js";
import type { RoomRegistry } from "../rooms.js";
import { broadcastFrame, sendFrame } from "../wire.js";

/**
 * The ws room core (tasks 2c/2d). One endpoint, an origin gate, a strict
 * join handshake, membership fan-out — and, since 2d gave peers names,
 * one sustained post-join message (`rename`) behind a sliding-window
 * rate limit. Media signaling arrives in task 4 by extending the union
 * in @amphi/shared/protocol.
 */

/** Close code for policy rejections; the error frame before it says why. */
const POLICY_CLOSE_CODE = 1008;

/** How long a socket may sit connected without completing the join. */
const DEFAULT_JOIN_TIMEOUT_MS = 10_000;

/** Membership for one connection; null until the join handshake succeeds. */
type Session = { peerId: string };

export type WsOptions = {
  /** Extra origins allowed to open room sockets (AMPHI_ALLOWED_ORIGINS). */
  allowedOrigins?: readonly string[];
  /** Join-handshake timeout; tests shrink it. */
  joinTimeoutMs?: number;
  /** Injectable clock for rate-limit tests. */
  now?: () => number;
};

/**
 * True iff the upgrade's Origin may open a room socket: same host under
 * either scheme (https behind Caddy, plain http in dev/containers), or
 * an explicit extra origin. Browsers always send Origin on ws upgrades,
 * so a missing header means a non-browser client we did not invite.
 */
export function isOriginAllowed(
  origin: string | undefined,
  host: string | undefined,
  extraOrigins: readonly string[],
): boolean {
  if (!origin || !host) return false;

  return (
    origin === `http://${host}` ||
    origin === `https://${host}` ||
    // The desktop shell joins rooms from app://shell — same standing
    // as the dev Vite origins (its Origin has no http host, so the
    // same-host checks can't cover it).
    DESKTOP_ALLOWED_ORIGINS.includes(
      origin as (typeof DESKTOP_ALLOWED_ORIGINS)[number],
    ) ||
    extraOrigins.includes(origin)
  );
}

/** Registers the ws room endpoint on the app. */
export function registerRoomWebSocket(
  app: FastifyInstance,
  rooms: RoomRegistry,
  media: Media,
  opts: WsOptions = {},
): void {
  const extraOrigins = [...DEV_ALLOWED_ORIGINS, ...(opts.allowedOrigins ?? [])];
  const joinTimeoutMs = opts.joinTimeoutMs ?? DEFAULT_JOIN_TIMEOUT_MS;
  const now = opts.now ?? Date.now;

  app.get(
    "/api/rooms/:id/ws",
    { websocket: true },
    (socket: WebSocket, request) => {
      const { id } = request.params as { id: string };
      const { origin, host } = request.headers;

      handleConnection(socket, rooms, media, id, {
        origin,
        host,
        extraOrigins,
        joinTimeoutMs,
        now,
        log: app.log,
      });
    },
  );
}

type ConnectionGate = {
  origin: string | undefined;
  host: string | undefined;
  extraOrigins: readonly string[];
  joinTimeoutMs: number;
  now: () => number;
  log: FastifyBaseLogger;
};

function handleConnection(
  socket: WebSocket,
  rooms: RoomRegistry,
  media: Media,
  roomId: string,
  gate: ConnectionGate,
): void {
  // Security gate first: cross-origin pages and origin-less scripts
  // get closed before any room state is touched. No error frame —
  // browsers can't read it cross-origin anyway, and the log has the why.
  if (!isOriginAllowed(gate.origin, gate.host, gate.extraOrigins)) {
    gate.log.info({ roomId, origin: gate.origin }, "ws rejected: bad origin");
    socket.close(POLICY_CLOSE_CODE);

    return;
  }

  // Malformed and unknown ids are both just "no such room" (REST parity).
  if (!rooms.get(roomId)) {
    rejectConnection(socket, "room-not-found");

    return;
  }

  gate.log.info({ roomId }, "ws connected");

  let session: Session | null = null;

  // Sliding-window rate limiter, scoped to this connection (it dies with
  // the socket — nothing to clean up). Reachable since 2d: `rename` is the
  // first message a peer can send more than once.
  const sendTimes: number[] = [];

  // Squatting guard: no join within the window, no socket.
  const joinTimer = setTimeout(() => {
    gate.log.info({ roomId }, "ws closed: join timeout");
    socket.close(POLICY_CLOSE_CODE);
  }, gate.joinTimeoutMs);

  joinTimer.unref(); // a pending timeout must not hold the process open

  socket.on("message", (data: Buffer) => {
    if (!session) {
      session = completeJoinHandshake(
        socket,
        rooms,
        media,
        roomId,
        data,
        gate.log,
      );
      clearTimeout(joinTimer);

      return;
    }

    handleMessage(socket, rooms, media, roomId, session, sendTimes, data, gate);
  });

  socket.on("close", () => {
    clearTimeout(joinTimer);

    if (!session) return;

    removePeerAndAnnounce(rooms, media, roomId, session.peerId, gate.log);
  });
}

/** The first frame must be a valid, current-version join. */
function completeJoinHandshake(
  socket: WebSocket,
  rooms: RoomRegistry,
  media: Media,
  roomId: string,
  data: Buffer,
  log: FastifyBaseLogger,
): Session | null {
  const message = parseClientMessage(data.toString());

  if (!message || message.type !== "join") {
    rejectConnection(socket, "invalid-message");
    return null;
  }

  if (message.protocolVersion !== PROTOCOL_VERSION) {
    rejectConnection(socket, "protocol-mismatch");
    return null;
  }

  const joined = rooms.addPeer(roomId, socket, message.displayName);

  if (!joined.ok) {
    rejectConnection(socket, "room-full");
    return null;
  }

  sendFrame(socket, {
    type: "welcome",
    protocolVersion: PROTOCOL_VERSION,
    you: joined.peer.id,
    peers: rooms
      .listPeers(roomId)
      .filter((peer) => peer.id !== joined.peer.id)
      .map((peer) => ({ id: peer.id, displayName: peer.displayName })),
    // Late-join catch-up: the shares already live in the room.
    producers: media.listProducers(roomId),
  });

  broadcastFrame(
    rooms,
    roomId,
    {
      type: "peer-joined",
      peer: { id: joined.peer.id, displayName: joined.peer.displayName },
    },
    joined.peer.id,
  );

  log.info(
    {
      roomId,
      peerId: joined.peer.id,
      displayName: joined.peer.displayName,
      peerCount: joined.peerCount,
    },
    "peer joined",
  );

  return { peerId: joined.peer.id };
}

/** One post-join inbound frame: rate-checked, then applied or rejected. */
function handleMessage(
  socket: WebSocket,
  rooms: RoomRegistry,
  media: Media,
  roomId: string,
  session: Session,
  sendTimes: number[],
  data: Buffer,
  gate: ConnectionGate,
): void {
  const message = parseClientMessage(data.toString());

  // Garbage self-terminates on the first frame; the limiter exists
  // for floods of *valid* messages — roster and media alike.
  if (!message) {
    rejectConnection(socket, "invalid-message");

    return;
  }

  // A post-join "join" is protocol misuse: same treatment as garbage.
  if (message.type !== "rename" && !isMediaClientMessage(message)) {
    rejectConnection(socket, "invalid-message");

    return;
  }

  const time = gate.now();

  while (sendTimes.length > 0) {
    const oldest = sendTimes[0];

    if (oldest === undefined || time - oldest < RATE_LIMIT_WINDOW_MS) {
      break;
    }

    sendTimes.shift();
  }

  if (sendTimes.length >= RATE_LIMIT_MAX_MESSAGES) {
    gate.log.info(
      { roomId, peerId: session.peerId },
      "ws closed: rate limited",
    );
    rejectConnection(socket, "rate-limited");

    return;
  }

  sendTimes.push(time);

  if (isMediaClientMessage(message)) {
    handleMediaMessage(
      { socket, rooms, media, roomId, peerId: session.peerId, log: gate.log },
      message,
    );

    return;
  }

  rooms.renamePeer(roomId, session.peerId, message.displayName);

  // Echoed to the renamer too: the server is the source of truth, so the
  // UI updates on confirmation rather than optimistic local state.
  broadcastFrame(rooms, roomId, {
    type: "peer-renamed",
    peerId: session.peerId,
    displayName: message.displayName,
  });

  gate.log.info(
    { roomId, peerId: session.peerId, displayName: message.displayName },
    "peer renamed",
  );
}

function removePeerAndAnnounce(
  rooms: RoomRegistry,
  media: Media,
  roomId: string,
  peerId: string,
  log: FastifyBaseLogger,
): void {
  const wasInRoom = rooms.removePeer(roomId, peerId);

  if (!wasInRoom) return;

  // Their shares die with them; viewers learn via producer/consumer
  // closed frames before the peer-left ever reached them.
  const teardown = media.removePeer(roomId, peerId);

  announceTeardown(rooms, roomId, teardown);

  broadcastFrame(rooms, roomId, { type: "peer-left", peerId }, peerId);

  log.info(
    { roomId, peerId, closedProducers: teardown.closedProducers.length },
    "peer left",
  );
}

function rejectConnection(socket: WebSocket, code: RoomErrorCode): void {
  sendFrame(socket, { type: "error", code });
  socket.close(POLICY_CLOSE_CODE);
}
