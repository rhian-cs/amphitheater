import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import {
  parseClientMessage,
  PROTOCOL_VERSION,
  type RoomErrorCode,
  type ServerMessage,
} from "@amphi/shared";
import type { WebSocket } from "ws";
import type { RoomRegistry } from "./rooms.js";

/**
 * The ws room core (task 2c). One endpoint, an origin gate, a strict
 * join handshake, membership fan-out — and nothing else: v1 has no
 * client messages after `join`, so anything post-join is a policy
 * violation. (That same strictness makes a per-peer message rate limit
 * unreachable today — every peer tops out at two frames in its life —
 * so the limiter waits for 2d, when real post-join messages exist.)
 * Media signaling arrives in tasks 2d/4 by extending the union in
 * @amphi/shared.
 */

/** Close code for policy rejections; the error frame before it says why. */
const POLICY_CLOSE_CODE = 1008;

/**
 * Origins allowed beyond same-host: the documented dev client (Vite on
 * :5173). Harmless in production — nothing else can claim localhost —
 * and extendable via AMPHI_ALLOWED_ORIGINS.
 */
const DEV_ALLOWED_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"];

/** How long a socket may sit connected without completing the join. */
const DEFAULT_JOIN_TIMEOUT_MS = 10_000;

/** Membership for one connection; null until the join handshake succeeds. */
type Session = { peerId: string };

export type WsOptions = {
  /** Extra origins allowed to open room sockets (AMPHI_ALLOWED_ORIGINS). */
  allowedOrigins?: readonly string[];
  /** Join-handshake timeout; tests shrink it. */
  joinTimeoutMs?: number;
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
    extraOrigins.includes(origin)
  );
}

/** Registers the ws room endpoint on the app. */
export function registerRoomWebSocket(
  app: FastifyInstance,
  rooms: RoomRegistry,
  opts: WsOptions = {},
): void {
  const extraOrigins = [
    ...DEV_ALLOWED_ORIGINS,
    ...(opts.allowedOrigins ?? []),
  ];
  const joinTimeoutMs = opts.joinTimeoutMs ?? DEFAULT_JOIN_TIMEOUT_MS;

  app.get(
    "/api/rooms/:id/ws",
    { websocket: true },
    (socket: WebSocket, request) => {
      const { id } = request.params as { id: string };
      const { origin, host } = request.headers;

      handleConnection(socket, rooms, id, {
        origin,
        host,
        extraOrigins,
        joinTimeoutMs,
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
  log: FastifyBaseLogger;
};

function handleConnection(
  socket: WebSocket,
  rooms: RoomRegistry,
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

  // Squatting guard: no join within the window, no socket.
  const joinTimer = setTimeout(() => {
    gate.log.info({ roomId }, "ws closed: join timeout");
    socket.close(POLICY_CLOSE_CODE);
  }, gate.joinTimeoutMs);

  joinTimer.unref(); // a pending timeout must not hold the process open

  socket.on("message", (data: Buffer) => {
    if (!session) {
      session = completeJoinHandshake(socket, rooms, roomId, data, gate.log);
      clearTimeout(joinTimer);

      return;
    }

    rejectConnection(socket, "invalid-message");
  });

  socket.on("close", () => {
    clearTimeout(joinTimer);

    if (!session) return;

    removePeerAndAnnounce(rooms, roomId, session.peerId, gate.log);
  });
}

/** The first frame must be a valid, current-version join. */
function completeJoinHandshake(
  socket: WebSocket,
  rooms: RoomRegistry,
  roomId: string,
  data: Buffer,
  log: FastifyBaseLogger,
): Session | null {
  const message = parseClientMessage(data.toString());

  if (!message) {
    rejectConnection(socket, "invalid-message");
    return null;
  }

  if (message.protocolVersion !== PROTOCOL_VERSION) {
    rejectConnection(socket, "protocol-mismatch");
    return null;
  }

  const joined = rooms.addPeer(roomId, socket);

  if (!joined.ok) {
    rejectConnection(socket, "room-full");
    return null;
  }

  sendTo(socket, {
    type: "welcome",
    protocolVersion: PROTOCOL_VERSION,
    you: joined.peer.id,
    peers: rooms
      .listPeers(roomId)
      .filter((peer) => peer.id !== joined.peer.id)
      .map((peer) => ({ id: peer.id })),
  });

  broadcastToOthers(rooms, roomId, joined.peer.id, {
    type: "peer-joined",
    peer: { id: joined.peer.id },
  });

  log.info(
    { roomId, peerId: joined.peer.id, peerCount: joined.peerCount },
    "peer joined",
  );

  return { peerId: joined.peer.id };
}

function removePeerAndAnnounce(
  rooms: RoomRegistry,
  roomId: string,
  peerId: string,
  log: FastifyBaseLogger,
): void {
  const wasInRoom = rooms.removePeer(roomId, peerId);

  if (!wasInRoom) return;

  broadcastToOthers(rooms, roomId, peerId, {
    type: "peer-left",
    peerId,
  });

  log.info({ roomId, peerId }, "peer left");
}

function rejectConnection(socket: WebSocket, code: RoomErrorCode): void {
  sendTo(socket, { type: "error", code });
  socket.close(POLICY_CLOSE_CODE);
}

function sendTo(socket: WebSocket, message: ServerMessage): void {
  socket.send(JSON.stringify(message));
}

function broadcastToOthers(
  rooms: RoomRegistry,
  roomId: string,
  exceptPeerId: string,
  message: ServerMessage,
): void {
  for (const peer of rooms.listPeers(roomId)) {
    if (peer.id === exceptPeerId) continue;

    peer.socket.send(JSON.stringify(message));
  }
}
