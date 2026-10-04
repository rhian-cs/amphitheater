import type { FastifyInstance } from "fastify";
import { type RoomView } from "@amphi/shared/rooms";
import type { Auth } from "../auth.js";
import { type Room, type RoomRegistry } from "../rooms.js";
import { readSession } from "../session.js";

/** The room HTTP surface: minting (gated) and the slim public view. */
export function registerRoomRoutes(
  app: FastifyInstance,
  opts: { auth: Auth; rooms: RoomRegistry },
): void {
  app.post("/api/rooms", async (request, reply) => {
    // 3d: rooms are minted by accounts; joining stays open to anyone
    // with the link.
    const session = await readSession(opts.auth, request);

    if (!session) {
      return reply.code(401).send({ error: "sign in to create rooms" });
    }

    const created = opts.rooms.create();

    if (!created.ok) {
      return reply.code(503).send({ error: "room capacity reached" });
    }

    app.log.info(
      { roomId: created.room.id, by: session.user.name, total: opts.rooms.size },
      "room created",
    );
    reply.header("location", `/r/${created.room.id}`);

    return reply.code(201).send(roomView(created.room));
  });

  app.get("/api/rooms/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const room = opts.rooms.get(id);

    if (!room) {
      return reply.code(404).send({ error: "room not found" });
    }

    return roomView(room);
  });
}

function roomView(room: Room): RoomView {
  return {
    id: room.id,
    createdAt: room.createdAt,
    ttlMs: room.ttlMs,
    peerCount: room.peers.size,
  };
}
