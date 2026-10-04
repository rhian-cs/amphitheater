import helmet from "@fastify/helmet";
import websocket from "@fastify/websocket";
import { fromNodeHeaders } from "better-auth/node";
import Fastify, { type FastifyInstance } from "fastify";
import { count } from "drizzle-orm";
import { createRequire } from "node:module";
import { type HealthResponse } from "@amphi/shared/health";
import { MAX_MESSAGE_BYTES } from "@amphi/shared/protocol";
import { type RoomView } from "@amphi/shared/rooms";
import { registerAdminApi } from "./admin.js";
import type { Auth } from "./auth.js";
import type { Db } from "./db/connection.js";
import { user as userTable } from "./db/schema.js";
import { createRegistry, type Room, type RegistryOptions } from "./rooms.js";
import { registerRoomWebSocket, type WsOptions } from "./roomWs.js";
import { registerStaticSpa } from "./static.js";

const pkg = createRequire(import.meta.url)("../package.json") as {
  name: string;
  version: string;
};

/** Product name reported by /api/health (instance identity). */
export const INSTANCE_NAME = "amphitheater";

export type AppOptions = RegistryOptions &
  WsOptions & {
    /** Built-SPA directory to serve; a missing dir means API-only mode. */
    clientDist?: string;
    /** Better Auth instance; mounts /api/auth/* and gates room creation. */
    auth?: Auth;
    /** Database for endpoints that read identity state (setup). */
    db?: Db;
  };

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
  const rooms = createRegistry({
    ...opts,
    onReap: (room) => app.log.info({ roomId: room.id }, "room reaped"),
  });

  await app.register(helmet);
  // `options` lands in the ws server constructor: oversized frames are
  // dropped with 1009 before any handler runs.
  await app.register(websocket, {
    options: { maxPayload: MAX_MESSAGE_BYTES },
  });

  registerRoomWebSocket(app, rooms, {
    allowedOrigins: opts.allowedOrigins,
    joinTimeoutMs: opts.joinTimeoutMs,
    now: opts.now,
  });

  // Better Auth's own route family (3b), mounted the documented
  // Fastify way: rebuild a Fetch Request from Fastify's parsed pieces
  // and forward auth.handler's Response verbatim (status, headers,
  // set-cookie included). Auth is JSON-only, so re-stringifying the
  // parsed body is lossless.
  if (opts.auth) {
    const auth = opts.auth;

    app.route({
      method: ["GET", "POST"],
      url: "/api/auth/*",
      handler: async (request, reply) => {
        const url = new URL(request.url, `http://${request.headers.host}`);
        const init: RequestInit = {
          method: request.method,
          headers: fromNodeHeaders(request.headers),
          ...(request.body !== undefined
            ? { body: JSON.stringify(request.body) }
            : {}),
        };

        const response = await auth.handler(new Request(url, init));

        reply.status(response.status);
        response.headers.forEach((value: string, key: string) =>
          reply.header(key, value),
        );

        return reply.send(response.body ? await response.text() : null);
      },
    });
  }

  // The instance's setup state (3c): the login page switches between
  // first-run administrator setup and everyday sign-in on this.
  if (opts.db) {
    app.get("/api/setup", async () => {
      const [row] = await opts.db!.select({ value: count() }).from(userTable);

      return { needsSetup: (row?.value ?? 0) === 0 };
    });
  }

  // The admin pane's API (3e): sessions + accounts + room views.
  // (db rides along whenever auth does — index.ts and tests wire both.)
  if (opts.auth && opts.db) {
    registerAdminApi(app, { auth: opts.auth, db: opts.db, rooms });
  }

  app.get("/api/health", async (): Promise<HealthResponse> => {
    return {
      ok: true,
      name: INSTANCE_NAME,
      version: pkg.version,
      uptimeSec: Math.floor(process.uptime()),
    };
  });

  app.post("/api/rooms", async (request, reply) => {
    // 3d: rooms are minted by accounts; joining stays open to anyone
    // with the link. (When auth isn't wired — unit tests — the gate is
    // skipped so registry behavior stays testable in isolation.)
    if (opts.auth) {
      const session = await opts.auth.api.getSession({
        headers: fromNodeHeaders(request.headers),
      });

      if (!session) {
        return reply.code(401).send({ error: "sign in to create rooms" });
      }
    }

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

  // Static SPA serving (task 2e): on exactly when a built client exists —
  // the container/prod shape (one process, one port). Dev runs Vite for
  // the client and never needs a dist.
  await registerStaticSpa(app, opts.clientDist);

  return app;
}

function roomView(room: Room): RoomView {
  return {
    id: room.id,
    createdAt: room.createdAt,
    ttlMs: room.ttlMs,
    peerCount: room.peers.size,
  };
}
