import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import type { WebSocket } from "ws";
import { DESKTOP_ALLOWED_ORIGINS, DEV_ALLOWED_ORIGINS } from "../origins.js";
import type { Media } from "../media/index.js";
import { announceTeardown } from "../mediaSignaling/index.js";
import type { RoomRegistry } from "../rooms.js";
import { broadcastFrame, POLICY_CLOSE_CODE, rejectConnection } from "../wire.js";
import {
  completeJoinHandshake,
  type ResolveJoinIdentity,
  type Session,
} from "./wsJoin.js";
import { createSlidingWindowLimiter, handleFrame } from "./wsFrames.js";

/**
 * The ws room core (tasks 2c/2d): one endpoint, an origin gate, and
 * the per-connection state machine — unauthenticated until the join
 * handshake completes, then frames. The two phases live next door:
 * wsJoin.ts (the handshake, audit L3's stamped identities) and
 * wsFrames.ts (post-join frames + the rate limiter).
 */

/** How long a socket may sit connected without completing the join. */
const DEFAULT_JOIN_TIMEOUT_MS = 10_000;

export type WsOptions = {
  /** Extra origins allowed to open room sockets (AMPHI_ALLOWED_ORIGINS). */
  allowedOrigins?: readonly string[];
  /** Resolves join credentials to the account they belong to, or
   * null (audit L3) — session.ts builds the real one. */
  resolveJoinIdentity: ResolveJoinIdentity;
  /** Join-handshake timeout; tests shrink it. */
  joinTimeoutMs?: number;
  /** Injectable clock for rate-limit tests. */
  now?: () => number;
};

/** Per-connection policy + services, assembled by the route. */
type ConnectionGate = {
  origin: string | undefined;
  host: string | undefined;
  cookie: string | undefined;
  extraOrigins: readonly string[];
  resolveJoinIdentity: ResolveJoinIdentity;
  joinTimeoutMs: number;
  now: () => number;
  log: FastifyBaseLogger;
};

/**
 * True iff the upgrade's Origin may open a room socket: same host under
 * either scheme (https behind Caddy, plain http in dev/containers), or
 * an explicit extra origin. Browsers always send Origin on ws upgrades,
 * so a missing header means a non-browser client we did not invite.
 */
export function isOriginAllowed(
  origin: string | undefined,
  host: string | undefined,
  extraOrigins: readonly string[],
): boolean {
  if (!origin || !host) return false;

  return (
    origin === `http://${host}` ||
    origin === `https://${host}` ||
    // The desktop shell joins rooms from app://shell — same standing
    // as the dev Vite origins (its Origin has no http host, so the
    // same-host checks can't cover it).
    DESKTOP_ALLOWED_ORIGINS.includes(
      origin as (typeof DESKTOP_ALLOWED_ORIGINS)[number],
    ) ||
    extraOrigins.includes(origin)
  );
}

/** Registers the ws room endpoint on the app. */
export function registerRoomWebSocket(
  app: FastifyInstance,
  rooms: RoomRegistry,
  media: Media,
  opts: WsOptions,
): void {
  const extraOrigins = [...DEV_ALLOWED_ORIGINS, ...(opts.allowedOrigins ?? [])];
  const joinTimeoutMs = opts.joinTimeoutMs ?? DEFAULT_JOIN_TIMEOUT_MS;
  const now = opts.now ?? Date.now;
  const resolveJoinIdentity = opts.resolveJoinIdentity;

  app.get(
    "/api/rooms/:id/ws",
    { websocket: true },
    (socket, request) => {
      const { id } = request.params as { id: string };
      const { origin, host, cookie } = request.headers;

      handleConnection(socket, rooms, media, id, {
        origin,
        host,
        cookie: typeof cookie === "string" ? cookie : undefined,
        extraOrigins,
        resolveJoinIdentity,
        joinTimeoutMs,
        now,
        log: app.log,
      });
    },
  );
}

/** One connection's life: gate, join, frames, teardown — in order. */
function handleConnection(
  socket: WebSocket,
  rooms: RoomRegistry,
  media: Media,
  roomId: string,
  gate: ConnectionGate,
): void {
  // Security gate first: cross-origin pages and origin-less scripts
  // get closed before any room state is touched. No error frame —
  // browsers can't read it cross-origin anyway, and the log has the why.
  if (!isOriginAllowed(gate.origin, gate.host, gate.extraOrigins)) {
    gate.log.info({ roomId, origin: gate.origin }, "ws rejected: bad origin");
    socket.close(POLICY_CLOSE_CODE);

    return;
  }

  // Malformed and unknown ids are both just "no such room" (REST parity).
  if (!rooms.get(roomId)) {
    rejectConnection(socket, "room-not-found");

    return;
  }

  gate.log.info({ roomId }, "ws connected");

  let session: Session | null = null;

  // The join resolves credentials (async) before the peer is
  // registered; frames arriving during that gap are protocol misuse —
  // a client always waits for `welcome` — and get the same rejection
  // a second join attempt always got.
  let isJoinInFlight = false;

  // Scoped to this connection — dies with the socket, like the limiter.
  const limiter = createSlidingWindowLimiter({ now: gate.now });

  // Squatting guard: no join within the window, no socket.
  const joinTimer = setTimeout(() => {
    gate.log.info({ roomId }, "ws closed: join timeout");
    socket.close(POLICY_CLOSE_CODE);
  }, gate.joinTimeoutMs);

  joinTimer.unref(); // a pending timeout must not hold the process open

  socket.on("message", (data: Buffer) => {
    if (session !== null) {
      handleFrame({
        socket,
        rooms,
        media,
        roomId,
        session,
        limiter,
        log: gate.log,
        data,
      });

      return;
    }

    if (isJoinInFlight) {
      rejectConnection(socket, "invalid-message");

      return;
    }

    isJoinInFlight = true;

    void completeJoinHandshake({
      socket,
      rooms,
      media,
      roomId,
      cookie: gate.cookie,
      resolveJoinIdentity: gate.resolveJoinIdentity,
      log: gate.log,
      data,
    }).then((joined) => {
      isJoinInFlight = false;
      clearTimeout(joinTimer);
      session = joined;
    });
  });

  socket.on("close", () => {
    clearTimeout(joinTimer);

    if (!session) return;

    removePeerAndAnnounce(rooms, media, roomId, session.peerId, gate.log);
  });
}

function removePeerAndAnnounce(
  rooms: RoomRegistry,
  media: Media,
  roomId: string,
  peerId: string,
  log: FastifyBaseLogger,
): void {
  const wasInRoom = rooms.removePeer(roomId, peerId);

  if (!wasInRoom) return;

  // Their shares die with them; viewers learn via producer/consumer
  // closed frames before the peer-left ever reached them.
  const teardown = media.removePeer(roomId, peerId);

  announceTeardown(rooms, roomId, teardown);

  broadcastFrame(rooms, roomId, { type: "peer-left", peerId }, peerId);

  log.info(
    { roomId, peerId, closedProducers: teardown.closedProducers.length },
    "peer left",
  );
}
