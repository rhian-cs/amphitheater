import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { LAYER_DEFAULT_PORT } from "@amphi/shared/layer";
import { MAX_MESSAGE_BYTES } from "@amphi/shared/protocol";
import type { TransportListenIp } from "mediasoup/types";
import { type Auth } from "./auth.js";
import type { Db } from "./db/connection.js";
import { createRoomStore } from "./db/roomStore.js";
import { createMedia } from "./media/index.js";
import { createNetHistory } from "./netHistory.js";
import { DESKTOP_ALLOWED_ORIGINS, DEV_ALLOWED_ORIGINS } from "./origins.js";
import { createRegistry, type RegistryOptions } from "./rooms.js";
import { createJoinIdentityResolver } from "./session.js";
import { registerAdminApi } from "./routes/admin.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerHealthRoute } from "./routes/health.js";
import { registerRoomRoutes } from "./routes/rooms.js";
import { registerRoomWebSocket, closeAllRoomSockets, type WsOptions } from "./routes/roomWs.js";
import { registerStaticSpa } from "./routes/static.js";
import { registerSetupRoute } from "./routes/setup.js";

export type AppOptions = RegistryOptions &
  Omit<WsOptions, "resolveJoinIdentity"> & {
    /** Better Auth instance: /api/auth/*, room-creation gate, admin API. */
    auth: Auth;
    /** Database identity state lives in (setup check, admin queries). */
    db: Db;
    /** Metrics database (own file, own migration chain). */
    metricsDb: Db;
    /** Retention horizon for metrics history; default 14 days. */
    metricsRetentionMs?: number;
    /** Built-SPA directory to serve; a missing dir means API-only mode. */
    clientDist?: string;
    /** mediasoup knobs; the worker spawns lazily on first share. */
    media?: {
      listenIps?: TransportListenIp[];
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
  // ROOM1: room identity + TTL bookkeeping mirrored into the app
  // database so a deploy doesn't kill rooms. Best-effort by design —
  // the registry stays the source of truth while the process runs;
  // a failed write is loud, never fatal.
  const roomStore = createRoomStore(opts.db, {
    onError: (op, id, err) =>
      app.log.error(
        { err, op, roomId: id },
        "room persistence write failed — in-memory state stays authoritative",
      ),
  });

  const rooms = createRegistry({
    ...opts,
    store: roomStore,
    // Restore before netHistory.start() (below): the orphan sweep
    // skips rooms the registry still knows, so a restored room's
    // metrics session continues instead of being grave-stamped.
    initialRooms: roomStore.list(),
    onRestore: (summary) => {
      const total = summary.adopted.length + summary.reArmed.length;
      if (total > 0) {
        app.log.info({ total, adopted: summary.adopted.length, reArmed: summary.reArmed.length }, "rooms restored from disk");
      }
      if (summary.dropped.length > 0) {
        app.log.info(
          { dropped: summary.dropped.length },
          "persisted rooms dropped at restore (expired or malformed)",
        );
      }
    },
    onCreate: (room) => {
      netHistory.roomCreated(room.id);
    },
    onReap: (room) => {
      app.log.info({ roomId: room.id }, "room reaped");
      netHistory.roomEnded(room.id);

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

  // Per-room network history: samples transports on a fixed tick
  // (not the pane's poll) so history exists whether or not anyone is
  // watching, and persists across restarts for the after-the-fact
  // “why did my provider email me” question. Its own database —
  // high-churn, retention-pruned, backup-optional.
  const netHistory = createNetHistory({
    db: opts.metricsDb,
    media,
    rooms,
    retentionMs: opts.metricsRetentionMs,
  });
  netHistory.start();

  // Task 11: tell room clients the instance is going down BEFORE the
  // websocket plugin's own preClose sweeps them away with a generic
  // 1000. preClose hooks run in registration order and this one is
  // registered before the plugin below — its sweep arrives first,
  // clients see server-restarting + 4001, and the plugin's graceful
  // drain finishes the handshake. (In index.ts, SIGTERM/SIGINT call
  // app.close() so this path actually runs in production.)
  app.addHook("preClose", () => {
    closeAllRoomSockets(rooms);
  });

  app.addHook("onClose", () => {
    netHistory.close();
    media.close();
  });

  // Helmet's defaults carry `default-src 'self'` with no connect-src —
  // which CSP-blocks the Audio Layer's loopback probe and WebSocket
  // before they leave the page (found in the first real browser
  // pass; the dev-client smokes never see CSP). Two directives:
  //  - connect-src gains the daemon's fixed loopback port, http for
  //    the /health fetch, ws for the session;
  //  - upgrade-insecure-requests is REMOVED — it rewrites http(s)
  //    subresource URLs to https before connect-src matches, and the
  //    daemon is plain HTTP on loopback (no spec carve-out). The
  //    app ships no http subresources, so removing it costs nothing.
  const layerLoopback = [
    `http://127.0.0.1:${LAYER_DEFAULT_PORT}`,
    `ws://127.0.0.1:${LAYER_DEFAULT_PORT}`,
  ];

  // @fastify/helmet's types don't re-export helmet's helpers; the
  // runtime attaches them. Spreading the real defaults beats
  // copying them (helmet can evolve; a copy can't).
  const cspHelpers = (
    helmet as unknown as {
      contentSecurityPolicy: {
        getDefaultDirectives(): Record<string, string[]>;
      };
    }
  ).contentSecurityPolicy;

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        ...cspHelpers.getDefaultDirectives(),
        "connect-src": ["'self'", ...layerLoopback],
        "upgrade-insecure-requests": null,
      },
    },
  });

  // Cross-origin REST for the desktop shell (5b): the app://shell
  // origin — plus the dev Vite origins and any env extras — gets real
  // CORS. credentials stay on (harmless for token auth, correct for
  // any cookie flow), and set-auth-token must be EXPOSED or the
  // desktop could never read its sign-in token (3f). Same-origin
  // browsers never send an Origin on GET and are untouched.
  const corsOrigins = new Set<string>([
    ...DEV_ALLOWED_ORIGINS,
    ...DESKTOP_ALLOWED_ORIGINS,
    ...(opts.allowedOrigins ?? []),
  ]);

  await app.register(cors, {
    origin: (origin, callback) => {
      // No Origin header = same-origin/non-browser: no CORS headers
      // needed; the request proceeds untouched.
      if (origin === undefined) return callback(null, false);

      callback(null, corsOrigins.has(origin));
    },
    credentials: true,
    exposedHeaders: ["set-auth-token"],
  });

  // `options` lands in the ws server constructor: oversized frames are
  // dropped with 1009 before any handler runs.
  await app.register(websocket, {
    options: { maxPayload: MAX_MESSAGE_BYTES },
  });

  registerAuthRoutes(app, opts.auth);
  registerSetupRoute(app, opts.db);
  registerAdminApi(app, { auth: opts.auth, db: opts.db, rooms, media, netHistory });
  registerHealthRoute(app);
  registerRoomRoutes(app, { auth: opts.auth, rooms, media });
  registerRoomWebSocket(app, rooms, media, {
    allowedOrigins: opts.allowedOrigins,
    // Audit L3: account joins resolve through the sessions session.ts
    // owns — see createJoinIdentityResolver there.
    resolveJoinIdentity: createJoinIdentityResolver(opts.auth),
    joinTimeoutMs: opts.joinTimeoutMs,
    graceMs: opts.graceMs,
    heartbeatIntervalMs: opts.heartbeatIntervalMs,
    pongTimeoutMs: opts.pongTimeoutMs,
    now: opts.now,
  });

  // Static SPA serving (task 2e): on exactly when a built client exists —
  // the container/prod shape (one process, one port). Dev runs Vite for
  // the client and never needs a dist.
  await registerStaticSpa(app, opts.clientDist);

  return app;
}
