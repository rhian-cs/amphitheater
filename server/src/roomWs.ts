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
 * The ws room core (task 2c-1). One endpoint, a strict join handshake,
 * membership fan-out — and nothing else: v1 has no client messages after
 * `join`, so anything post-join is a policy violation. Media signaling
 * arrives in tasks 2d/4 by extending the message union in @amphi/shared.
 */

/** Close code for policy rejections; the error frame before it says why. */
const POLICY_CLOSE_CODE = 1008;

/** Membership for one connection; null until the join handshake succeeds. */
type Session = { peerId: string };

/** Registers the ws room endpoint on the app. */
export function registerRoomWebSocket(
  app: FastifyInstance,
  rooms: RoomRegistry,
): void {
  app.get(
    "/api/rooms/:id/ws",
    { websocket: true },
    (socket: WebSocket, request) => {
      const { id } = request.params as { id: string };

      handleConnection(socket, rooms, id, app.log);
    },
  );
}

function handleConnection(
  socket: WebSocket,
  rooms: RoomRegistry,
  roomId: string,
  log: FastifyBaseLogger,
): void {
  // Malformed and unknown ids are both just "no such room" (REST parity).
  if (!rooms.get(roomId)) {
    rejectConnection(socket, "room-not-found");
    return;
  }

  log.info({ roomId }, "ws connected");

  let session: Session | null = null;

  socket.on("message", (data: Buffer) => {
    if (!session) {
      session = completeJoinHandshake(socket, rooms, roomId, data, log);
      return;
    }

    rejectConnection(socket, "invalid-message");
  });

  socket.on("close", () => {
    if (!session) return;

    removePeerAndAnnounce(rooms, roomId, session.peerId, log);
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
