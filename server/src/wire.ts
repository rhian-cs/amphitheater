import type { ServerMessage } from "@amphi/shared/protocol";
import { WebSocket } from "ws";
import type { RoomRegistry } from "./rooms.js";

/**
 * Frame delivery for the room socket. Guards on OPEN because media
 * ops are async: a reply can land after its requester's socket died,
 * and a send to a closed socket throws.
 */

export function sendFrame(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState !== WebSocket.OPEN) return;

  socket.send(JSON.stringify(message));
}

/** To everyone in the room, or everyone but one peer. */
export function broadcastFrame(
  rooms: RoomRegistry,
  roomId: string,
  message: ServerMessage,
  exceptPeerId?: string,
): void {
  for (const peer of rooms.listPeers(roomId)) {
    if (exceptPeerId !== undefined && peer.id === exceptPeerId) continue;

    sendFrame(peer.socket, message);
  }
}
