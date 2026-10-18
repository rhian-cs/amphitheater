import type { RoomErrorCode, ServerMessage } from "@amphi/shared/protocol";
import { WebSocket } from "ws";
import type { RoomRegistry } from "./rooms.js";

/**
 * Frame delivery for the room socket. Guards on OPEN because media
 * ops are async: a reply can land after its requester's socket died,
 * and a send to a closed socket throws. The socket may also be null
 * (task 11): a peer inside its grace window is in the roster but
 * has nothing to deliver to — skipping it is exactly right.
 */

export function sendFrame(
  socket: WebSocket | null,
  message: ServerMessage,
): void {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;

  socket.send(JSON.stringify(message));
}

/** Close code for policy rejections; the error frame before it says why. */
export const POLICY_CLOSE_CODE = 1008;

/** Close code for server shutdown (task 11): distinct from every
 * policy rejection so clients can tell "reconnect now, this
 * instance is restarting" from "you did something wrong". */
export const RESTART_CLOSE_CODE = 4001;

/** To everyone in the room, or everyone but one peer. In-grace
 * peers (null socket) are skipped by sendFrame itself. */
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

/** Policy rejection: the error frame carries the code, then the
 * policy close. Every ws rejection path ends here — one shape, three
 * files' worth of callers. */
export function rejectConnection(
  socket: WebSocket,
  code: RoomErrorCode,
): void {
  sendFrame(socket, { type: "error", code });
  socket.close(POLICY_CLOSE_CODE);
}
