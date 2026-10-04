import helmet from "@fastify/helmet";
import Fastify, { type FastifyInstance } from "fastify";
import { createRequire } from "node:module";
import type { HealthResponse, RoomView } from "@amphi/shared";
import { createRegistry, type Room, type RegistryOptions } from "./rooms.js";

const pkg = createRequire(import.meta.url)("../package.json") as {
  name: string;
  version: string;
};

/** Product name reported by /api/health (instance identity). */
export const INSTANCE_NAME = "amphitheater";

export type AppOptions = RegistryOptions;

/**
 * Builds the Fastify app without listening — what app.inject() tests use.
 * Each app gets its own room registry (test isolation). index.ts owns
 * listening; everything else registers here.
 */
export async function buildApp(
  opts: AppOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? "info" },
  });
  const rooms = createRegistry(opts);

  await app.register(helmet);

  app.get("/api/health", async (): Promise<HealthResponse> => {
    return {
      ok: true,
      name: INSTANCE_NAME,
      version: pkg.version,
      uptimeSec: Math.floor(process.uptime()),
    };
  });

  app.post("/api/rooms", async (_req, reply) => {
    const created = rooms.create();

    if (!created.ok) {
      return reply.code(503).send({ error: "room capacity reached" });
    }

    app.log.info(
      { roomId: created.room.id, total: rooms.size },
      "room created",
    );
    reply.header("location", `/r/${created.room.id}`);

    return reply.code(201).send(roomView(created.room));
  });

  app.get("/api/rooms/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const room = rooms.get(id);

    if (!room) {
      return reply.code(404).send({ error: "room not found" });
    }

    return roomView(room);
  });

  return app;
}

function roomView(room: Room): RoomView {
  return {
    id: room.id,
    createdAt: room.createdAt,
    ttlMs: room.ttlMs,
    peerCount: 0, // ws core arrives in task 2c
  };
}
