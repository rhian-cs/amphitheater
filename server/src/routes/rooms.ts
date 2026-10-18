import type { FastifyInstance } from "fastify";
import { parseLeaveReceipt } from "@amphi/shared/protocol";
import { type RoomView } from "@amphi/shared/rooms";
import type { Auth } from "../auth.js";
import type { Media } from "../media/index.js";
import { removePeerAndAnnounce } from "./roomWs.js";
import { type Room, type RoomRegistry } from "../rooms.js";
import { readSession } from "../session.js";

/** The room HTTP surface: minting (gated) and the slim public view. */
export function registerRoomRoutes(
  app: FastifyInstance,
  opts: { auth: Auth; rooms: RoomRegistry; media: Media },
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

  // ROOM4b — the leave receipt. Browsers do NOT guarantee ws close
  // frames survive page death (a closed window usually sends none at
  // all), so the client's pagehide fires a keepalive fetch here: the
  // ONE send the browser promises to flush during teardown. The
  // resume token is the authority — a 128-bit secret minted per join
  // — so no session, no cookie, no origin dance: whoever holds the
  // seat's current token may end it. Deliberately a uniform 204 for
  // every miss (unknown room, malformed body, stale token): a wrong
  // token must not learn whether the seat exists, and a receipt for
  // an already-gone seat is a success story, not an error.
  app.post("/api/rooms/:id/leave", async (request, reply) => {
    const { id } = request.params as { id: string };
    const receipt = parseLeaveReceipt(request.body);

    if (receipt !== null) {
      const peer = opts.rooms
        .listPeers(id)
        .find((candidate) => candidate.resumeToken === receipt.resumeToken);

      if (peer) {
        removePeerAndAnnounce(
          opts.rooms,
          opts.media,
          id,
          peer.id,
          request.log,
        );
      }
    }

    return reply.code(204).send();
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
