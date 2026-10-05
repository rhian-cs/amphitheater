import helmet from "@fastify/helmet";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { MAX_MESSAGE_BYTES } from "@amphi/shared/protocol";
import type { Auth } from "./auth.js";
import type { Db } from "./db/connection.js";
import { createMedia } from "./media/index.js";
import { createRegistry, type RegistryOptions } from "./rooms.js";
import { registerAdminApi } from "./routes/admin.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerHealthRoute } from "./routes/health.js";
import { registerRoomRoutes } from "./routes/rooms.js";
import { registerRoomWebSocket, type WsOptions } from "./routes/roomWs.js";
import { registerStaticSpa } from "./routes/static.js";
import { registerSetupRoute } from "./routes/setup.js";

export type AppOptions = RegistryOptions &
  WsOptions & {
    /** Better Auth instance: /api/auth/*, room-creation gate, admin API. */
    auth: Auth;
    /** Database identity state lives in (setup check, admin queries). */
    db: Db;
    /** Built-SPA directory to serve; a missing dir means API-only mode. */
    clientDist?: string;
    /** mediasoup knobs; the worker spawns lazily on first share. */
    media?: {
      listenIp?: string;
      announcedIp?: string;
      rtcMinPort?: number;
      rtcMaxPort?: number;
    };
  };

/**
 * The composition root: builds the Fastify app without listening —
 * what app.inject() tests use. One shape, production included: auth
 * and db are always wired, so no subsystem can be silently forgotten.
 * Route handlers live in routes/; business logic in rooms.ts and
 * friends. index.ts owns listening.
 */
export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? "info" },
  });
  const rooms = createRegistry({
    ...opts,
    onReap: (room) => {
      app.log.info({ roomId: room.id }, "room reaped");

      // Rooms are empty at reap, so this is a no-announcement safety
      // net for any media state a missed close left behind.
      media.closeRoom(room.id);
    },
  });

  // The SFU: always wired (one app shape), but the worker subprocess
  // only exists once someone actually shares.
  const media = createMedia({
    ...opts.media,
    onWorkerSpawn: () => app.log.info("mediasoup worker started"),
    onWorkerDied: (error) =>
      app.log.error({ error }, "mediasoup worker died — restart the server"),
  });

  app.addHook("onClose", () => media.close());

  await app.register(helmet);
  // `options` lands in the ws server constructor: oversized frames are
  // dropped with 1009 before any handler runs.
  await app.register(websocket, {
    options: { maxPayload: MAX_MESSAGE_BYTES },
  });

  registerAuthRoutes(app, opts.auth);
  registerSetupRoute(app, opts.db);
  registerAdminApi(app, { auth: opts.auth, db: opts.db, rooms });
  registerHealthRoute(app);
  registerRoomRoutes(app, { auth: opts.auth, rooms });
  registerRoomWebSocket(app, rooms, media, {
    allowedOrigins: opts.allowedOrigins,
    joinTimeoutMs: opts.joinTimeoutMs,
    now: opts.now,
  });

  // Static SPA serving (task 2e): on exactly when a built client exists —
  // the container/prod shape (one process, one port). Dev runs Vite for
  // the client and never needs a dist.
  await registerStaticSpa(app, opts.clientDist);

  return app;
}
