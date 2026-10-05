import type { PeerId, ServerMessage } from "@amphi/shared/protocol";
import type { FastifyBaseLogger } from "fastify";
import type { WebSocket } from "ws";
import type { Media } from "../media/index.js";
import type { RoomRegistry } from "../rooms.js";
import { sendFrame } from "../wire.js";

/** What every media frame handler operates on. */
export type SignalContext = {
  socket: WebSocket;
  rooms: RoomRegistry;
  media: Media;
  roomId: string;
  peerId: PeerId;
  log: FastifyBaseLogger;
};

/** Reply to the requester (OPEN-guarded by wire.ts). */
export function reply(ctx: SignalContext, message: ServerMessage): void {
  sendFrame(ctx.socket, message);
}
